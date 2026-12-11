import base64
import io
import time
from functools import lru_cache
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageEnhance, ImageFont, ImageOps

# Base character ramp from darkest ink to lightest ink
BASE_ASCII_CHARS: List[str] = ["@", "#", "%", "?", "*", "+", ";", ":", ",", "."]

# Cached rembg ONNX session (loaded once in RAM on first background-removal request)
_REMBG_SESSION = None


def _get_rembg_session():
    """Lazily initialize and cache the rembg session in RAM."""
    global _REMBG_SESSION
    if _REMBG_SESSION is None:
        from rembg import new_session

        _REMBG_SESSION = new_session("u2net")
    return _REMBG_SESSION


def _load_monospace_font(size: int) -> ImageFont.ImageFont:
    """Load a clean monospace font available on Windows/Linux/macOS, with fallback."""
    font_candidates = [
        "consola.ttf",
        "cour.ttf",
        "lucon.ttf",
        "DejaVuSansMono.ttf",
        "LiberationMono-Regular.ttf",
        "Menlo.ttc",
        "Courier New.ttf",
    ]
    for candidate in font_candidates:
        try:
            return ImageFont.truetype(candidate, size=size)
        except Exception:
            continue
    return ImageFont.load_default()


@lru_cache(maxsize=256)
def _measure_char_ink_density(ch: str) -> float:
    """
    Measure the visual ink density (0.0 = blank, 1.0 = solid) of a single character
    by rendering it onto a tiny grayscale canvas. Higher density = darker in ASCII art.
    """
    canvas_w, canvas_h = 24, 36
    img = Image.new("L", (canvas_w, canvas_h), 0)
    draw = ImageDraw.Draw(img)
    font = _load_monospace_font(24)
    draw.text((2, 4), ch, fill=255, font=font)
    pixels = list(img.getdata())
    return sum(pixels) / (len(pixels) * 255.0)


def build_merged_charset(custom_name: Optional[str] = None) -> Tuple[List[str], List[str]]:
    """
    Combine BASE_ASCII_CHARS with unique single lowercase characters extracted from custom_name.
    All name characters are strictly converted to lowercase and sorted by real visual ink density.
    """
    extracted_name_chars: List[str] = []
    seen_name = set()

    if custom_name:
        for ch in custom_name.lower():
            if ch.isspace() or not ch.isprintable():
                continue
            if ch not in seen_name:
                seen_name.add(ch)
                extracted_name_chars.append(ch)

    combined_unique: List[str] = []
    seen_all = set()
    for ch in BASE_ASCII_CHARS + extracted_name_chars:
        if ch not in seen_all:
            seen_all.add(ch)
            combined_unique.append(ch)

    merged_sorted = sorted(
        combined_unique,
        key=lambda c: _measure_char_ink_density(c),
        reverse=True,
    )
    return merged_sorted, extracted_name_chars


def _decode_raw_image(image_data: str) -> Image.Image:
    """Decode base64 data URI into an EXIF-corrected PIL Image purely in memory."""
    if not image_data:
        raise ValueError("No image data provided.")

    if "," in image_data:
        _, b64_part = image_data.split(",", 1)
    else:
        b64_part = image_data

    raw_bytes = base64.b64decode(b64_part)
    img = Image.open(io.BytesIO(raw_bytes))
    return ImageOps.exif_transpose(img)


def remove_image_background(image_data: str) -> Dict:
    """
    Stateless, in-memory AI background removal using rembg (U2-Net).
    Generates BOTH a pure White (#FFFFFF) background image and a pure Dark (#0D0E11)
    background image from a single AI pass, purely in memory (zero DB/disk storage).
    """
    start = time.perf_counter()
    from rembg import remove

    img = _decode_raw_image(image_data).convert("RGB")
    max_edge = 1024
    if max(img.size) > max_edge:
        img.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)

    session = _get_rembg_session()
    cutout_rgba = remove(img, session=session)
    if cutout_rgba.mode != "RGBA":
        cutout_rgba = cutout_rgba.convert("RGBA")

    alpha_mask = cutout_rgba.split()[3]

    # 1. Pure White (#FFFFFF) studio background
    white_canvas = Image.new("RGBA", cutout_rgba.size, (255, 255, 255, 255))
    white_canvas.paste(cutout_rgba, mask=alpha_mask)
    white_rgb = white_canvas.convert("RGB")
    white_buf = io.BytesIO()
    white_rgb.save(white_buf, format="JPEG", quality=92, optimize=True)
    white_bytes = white_buf.getvalue()
    white_data_url = "data:image/jpeg;base64," + base64.b64encode(white_bytes).decode("ascii")

    # 2. Pure Dark (#0D0E11) studio background
    dark_canvas = Image.new("RGBA", cutout_rgba.size, (13, 14, 17, 255))
    dark_canvas.paste(cutout_rgba, mask=alpha_mask)
    dark_rgb = dark_canvas.convert("RGB")
    dark_buf = io.BytesIO()
    dark_rgb.save(dark_buf, format="JPEG", quality=92, optimize=True)
    dark_bytes = dark_buf.getvalue()
    dark_data_url = "data:image/jpeg;base64," + base64.b64encode(dark_bytes).decode("ascii")

    elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
    return {
        "cutout_data_url": white_data_url,
        "white_bg_data_url": white_data_url,
        "dark_bg_data_url": dark_data_url,
        "width": white_rgb.width,
        "height": white_rgb.height,
        "size_bytes": len(white_bytes),
        "processing_ms": elapsed_ms,
    }


def _flatten_with_bg(img: Image.Image, bg_fill: str) -> Tuple[Image.Image, Optional[Image.Image]]:
    """
    Prepare RGB image + optional alpha mask depending on bg_fill:
      - 'white': composite transparent pixels onto pure white (#FFFFFF)
      - 'black': composite transparent pixels onto pure dark (#111215)
      - 'transparent': keep alpha mask so removed background renders as pure empty spaces ' '
      - 'original': default flatten onto dark if image already has alpha
    """
    has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
    if not has_alpha:
        return img.convert("RGB"), None

    rgba = img.convert("RGBA")
    alpha = rgba.split()[3]

    if bg_fill == "white":
        bg = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        bg.paste(rgba, mask=alpha)
        return bg.convert("RGB"), None
    elif bg_fill == "black":
        bg = Image.new("RGBA", rgba.size, (17, 18, 21, 255))
        bg.paste(rgba, mask=alpha)
        return bg.convert("RGB"), None
    elif bg_fill == "transparent":
        # Composite onto mid-dark for color continuity, and pass alpha mask for clean empty space
        bg = Image.new("RGBA", rgba.size, (17, 18, 21, 255))
        bg.paste(rgba, mask=alpha)
        return bg.convert("RGB"), alpha
    else:
        bg = Image.new("RGBA", rgba.size, (17, 18, 21, 255))
        bg.paste(rgba, mask=alpha)
        return bg.convert("RGB"), None


def _prepare_working_images(
    img: Image.Image,
    width: int,
    contrast: float,
    sharpness: float,
    bg_fill: str = "original",
) -> Tuple[Image.Image, Image.Image, Optional[Image.Image]]:
    """
    Resize in memory to optimal ASCII grid dimensions with aspect-ratio correction
    and tonal enhancement for razor-sharp output.
    Returns (enhanced_gray_img, color_rgb_img, optional_alpha_mask).
    """
    rgb_img, alpha_mask = _flatten_with_bg(img, bg_fill)
    orig_w, orig_h = rgb_img.size
    if orig_w == 0 or orig_h == 0:
        raise ValueError("Invalid image dimensions.")

    max_working_edge = 1400
    if max(orig_w, orig_h) > max_working_edge:
        rgb_img.thumbnail((max_working_edge, max_working_edge), Image.Resampling.LANCZOS)
        if alpha_mask is not None:
            alpha_mask.thumbnail((max_working_edge, max_working_edge), Image.Resampling.LANCZOS)
        orig_w, orig_h = rgb_img.size

    char_aspect_ratio = 0.48
    target_w = max(40, min(260, int(width)))
    target_h = max(12, int((orig_h / orig_w) * target_w * char_aspect_ratio))

    resized_rgb = rgb_img.resize((target_w, target_h), Image.Resampling.LANCZOS)
    resized_alpha = (
        alpha_mask.resize((target_w, target_h), Image.Resampling.LANCZOS)
        if alpha_mask is not None
        else None
    )

    gray = resized_rgb.convert("L")
    gray = ImageOps.autocontrast(gray, cutoff=1)

    if abs(sharpness - 1.0) > 0.01:
        gray = ImageEnhance.Sharpness(gray).enhance(max(0.5, min(3.0, sharpness)))
    if abs(contrast - 1.0) > 0.01:
        gray = ImageEnhance.Contrast(gray).enhance(max(0.5, min(2.5, contrast)))

    color_rgb = ImageEnhance.Color(resized_rgb).enhance(1.15)
    return gray, color_rgb, resized_alpha


def generate_ascii_art(
    image_data: str,
    custom_name: Optional[str] = None,
    width: int = 130,
    contrast: float = 1.25,
    sharpness: float = 1.4,
    invert: bool = False,
    color_mode: bool = False,
    bg_fill: str = "original",
) -> Dict:
    """
    Stateless, in-memory high-quality ASCII generator.
    """
    start = time.perf_counter()

    img = _decode_raw_image(image_data)
    orig_w, orig_h = img.size

    charset, name_chars = build_merged_charset(custom_name)
    ramp = list(charset) if invert else list(reversed(charset))
    ramp_len = len(ramp)

    gray_img, rgb_img, alpha_mask = _prepare_working_images(
        img=img,
        width=width,
        contrast=contrast,
        sharpness=sharpness,
        bg_fill=bg_fill,
    )
    cols, rows = gray_img.size

    gray_pixels = list(gray_img.getdata())
    alpha_pixels = list(alpha_mask.getdata()) if alpha_mask is not None else None
    ascii_lines: List[str] = []

    for r in range(rows):
        row_start = r * cols
        line_chars: List[str] = []
        for c in range(cols):
            idx = row_start + c
            if alpha_pixels is not None and alpha_pixels[idx] < 48:
                line_chars.append(" ")
            else:
                line_chars.append(
                    ramp[min(ramp_len - 1, (gray_pixels[idx] * ramp_len) // 256)]
                )
        ascii_lines.append("".join(line_chars))

    ascii_text = "\n".join(ascii_lines)

    colored_html_lines: Optional[List[List[Tuple[str, str]]]] = None
    if color_mode:
        rgb_pixels = list(rgb_img.getdata())
        colored_html_lines = []
        for r in range(rows):
            row_start = r * cols
            line = ascii_lines[r]
            spans: List[Tuple[str, str]] = []
            prev_hex: Optional[str] = None
            buf: List[str] = []
            for c in range(cols):
                idx = row_start + c
                ch = line[c]
                if ch == " ":
                    hex_col = "transparent"
                else:
                    rv, gv, bv = rgb_pixels[idx]
                    hex_col = f"#{rv & 0xF8:02x}{gv & 0xF8:02x}{bv & 0xF8:02x}"
                if hex_col == prev_hex:
                    buf.append(ch)
                else:
                    if buf and prev_hex is not None:
                        spans.append(("".join(buf), prev_hex))
                    prev_hex = hex_col
                    buf = [ch]
            if buf and prev_hex is not None:
                spans.append(("".join(buf), prev_hex))
            colored_html_lines.append(spans)

    elapsed_ms = round((time.perf_counter() - start) * 1000, 1)

    return {
        "ascii_text": ascii_text,
        "colored_rows": colored_html_lines,
        "cols": cols,
        "rows": rows,
        "original_width": orig_w,
        "original_height": orig_h,
        "charset": charset,
        "name_chars": name_chars,
        "processing_ms": elapsed_ms,
    }


def render_ascii_to_png(
    image_data: str,
    custom_name: Optional[str] = None,
    width: int = 130,
    contrast: float = 1.25,
    sharpness: float = 1.4,
    invert: bool = False,
    color_mode: bool = False,
    bg_fill: str = "original",
) -> bytes:
    """
    Render crisp, high-resolution shareable PNG directly from the ASCII matrix in memory.
    """
    img = _decode_raw_image(image_data)
    charset, _ = build_merged_charset(custom_name)
    ramp = list(charset) if invert else list(reversed(charset))
    ramp_len = len(ramp)

    gray_img, rgb_img, alpha_mask = _prepare_working_images(
        img=img,
        width=width,
        contrast=contrast,
        sharpness=sharpness,
        bg_fill=bg_fill,
    )
    cols, rows = gray_img.size
    gray_pixels = list(gray_img.getdata())
    rgb_pixels = list(rgb_img.getdata()) if color_mode else None
    alpha_pixels = list(alpha_mask.getdata()) if alpha_mask is not None else None

    font_size = 14
    font = _load_monospace_font(font_size)

    bbox = font.getbbox("M")
    cell_w = max(8, bbox[2] - bbox[0])
    cell_h = max(14, int((bbox[3] - bbox[1]) * 1.25))

    pad = 24
    out_w = cols * cell_w + pad * 2
    out_h = rows * cell_h + pad * 2

    bg_color = (248, 249, 251) if invert else (17, 18, 21)
    default_fg = (24, 24, 27) if invert else (238, 242, 246)

    out_img = Image.new("RGB", (out_w, out_h), bg_color)
    draw = ImageDraw.Draw(out_img)

    for r in range(rows):
        row_start = r * cols
        y = pad + r * cell_h
        if color_mode and rgb_pixels is not None:
            for c in range(cols):
                idx = row_start + c
                if alpha_pixels is not None and alpha_pixels[idx] < 48:
                    continue
                ch = ramp[min(ramp_len - 1, (gray_pixels[idx] * ramp_len) // 256)]
                draw.text((pad + c * cell_w, y), ch, fill=rgb_pixels[idx], font=font)
        else:
            line = "".join(
                " "
                if (alpha_pixels is not None and alpha_pixels[row_start + c] < 48)
                else ramp[min(ramp_len - 1, (gray_pixels[row_start + c] * ramp_len) // 256)]
                for c in range(cols)
            )
            draw.text((pad, y), line, fill=default_fg, font=font)

    buf = io.BytesIO()
    out_img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
