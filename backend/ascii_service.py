import base64
import io
import time
from functools import lru_cache
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageEnhance, ImageFont, ImageOps

# Base character ramp from darkest ink to lightest ink
BASE_ASCII_CHARS: List[str] = ["@", "#", "%", "?", "*", "+", ";", ":", ",", "."]


def _load_monospace_font(size: int) -> ImageFont.ImageFont:
    """Load a clean monospace font available on Windows/Linux/macOS, with fallback."""
    font_candidates = [
        "consola.ttf",       # Windows Consolas
        "cour.ttf",          # Windows Courier New
        "lucon.ttf",         # Windows Lucida Console
        "DejaVuSansMono.ttf",  # Linux
        "LiberationMono-Regular.ttf",
        "Menlo.ttc",         # macOS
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
    Returns (merged_sorted_chars, extracted_name_chars):
      - All name characters are strictly converted to lowercase.
      - Spaces and control characters are ignored.
      - Merged charset is sorted from highest visual ink density (darkest) to lowest (lightest)
        so image clarity and shading remain razor-sharp.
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

    # Deduplicate union while preserving all base chars + lowercase name chars
    combined_unique: List[str] = []
    seen_all = set()
    for ch in BASE_ASCII_CHARS + extracted_name_chars:
        if ch not in seen_all:
            seen_all.add(ch)
            combined_unique.append(ch)

    # Sort from densest ink (darkest) to lightest ink (brightest) for crisp tonal gradation
    merged_sorted = sorted(
        combined_unique,
        key=lambda c: _measure_char_ink_density(c),
        reverse=True,
    )
    return merged_sorted, extracted_name_chars


def _decode_image_from_base64(image_data: str) -> Image.Image:
    """Decode base64 data URI or raw base64 string into a PIL Image purely in memory."""
    if not image_data:
        raise ValueError("No image data provided.")

    if "," in image_data:
        _, b64_part = image_data.split(",", 1)
    else:
        b64_part = image_data

    raw_bytes = base64.b64decode(b64_part)
    img = Image.open(io.BytesIO(raw_bytes))
    # Auto-rotate phone photos according to EXIF orientation tag
    img = ImageOps.exif_transpose(img)

    # Flatten transparency onto dark background if RGBA/P so transparent PNGs stay clean
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (17, 18, 21, 255))
        bg.paste(rgba, mask=rgba.split()[3])
        img = bg.convert("RGB")
    else:
        img = img.convert("RGB")

    return img


def _prepare_working_images(
    img: Image.Image,
    width: int,
    contrast: float,
    sharpness: float,
) -> Tuple[Image.Image, Image.Image]:
    """
    Compress/resize the image in memory to the exact optimal ASCII grid dimensions
    with aspect-ratio compensation and tonal enhancement for maximum clarity.
    Returns (enhanced_grayscale_img, color_rgb_img).
    """
    orig_w, orig_h = img.size
    if orig_w == 0 or orig_h == 0:
        raise ValueError("Invalid image dimensions.")

    # Pre-compress huge images to max 1400px working buffer before grid downsampling
    max_working_edge = 1400
    if max(orig_w, orig_h) > max_working_edge:
        img.thumbnail((max_working_edge, max_working_edge), Image.Resampling.LANCZOS)
        orig_w, orig_h = img.size

    # Monospace character aspect ratio correction (~0.48 height-to-width ratio)
    char_aspect_ratio = 0.48
    target_w = max(40, min(260, int(width)))
    target_h = max(12, int((orig_h / orig_w) * target_w * char_aspect_ratio))

    # High-quality LANCZOS downsampling
    resized_rgb = img.resize((target_w, target_h), Image.Resampling.LANCZOS)

    # Enhance sharpness & contrast on luminance channel for crisp edges & portraits
    gray = resized_rgb.convert("L")
    gray = ImageOps.autocontrast(gray, cutoff=1)

    if abs(sharpness - 1.0) > 0.01:
        gray = ImageEnhance.Sharpness(gray).enhance(max(0.5, min(3.0, sharpness)))
    if abs(contrast - 1.0) > 0.01:
        gray = ImageEnhance.Contrast(gray).enhance(max(0.5, min(2.5, contrast)))

    # Slightly boost color saturation for rich colored ASCII
    color_rgb = ImageEnhance.Color(resized_rgb).enhance(1.15)
    return gray, color_rgb


def generate_ascii_art(
    image_data: str,
    custom_name: Optional[str] = None,
    width: int = 130,
    contrast: float = 1.25,
    sharpness: float = 1.4,
    invert: bool = False,
    color_mode: bool = False,
) -> Dict:
    """
    Stateless, in-memory high-quality ASCII generator.
    Returns plain ASCII text, optional per-cell color data, charset metadata, and timing.
    """
    start = time.perf_counter()

    img = _decode_image_from_base64(image_data)
    orig_w, orig_h = img.size

    charset, name_chars = build_merged_charset(custom_name)
    # On a dark background, bright pixels should use dense/bright ink chars (index 0),
    # whereas on a light background (invert=True), dark pixels use dense ink chars.
    ramp = list(charset) if invert else list(reversed(charset))
    ramp_len = len(ramp)

    gray_img, rgb_img = _prepare_working_images(
        img=img,
        width=width,
        contrast=contrast,
        sharpness=sharpness,
    )
    cols, rows = gray_img.size

    gray_pixels = list(gray_img.getdata())
    ascii_lines: List[str] = []

    for r in range(rows):
        row_start = r * cols
        line_chars = [
            ramp[min(ramp_len - 1, (gray_pixels[row_start + c] * ramp_len) // 256)]
            for c in range(cols)
        ]
        ascii_lines.append("".join(line_chars))

    ascii_text = "\n".join(ascii_lines)

    colored_html_lines: Optional[List[List[Tuple[str, str]]]] = None
    if color_mode:
        rgb_pixels = list(rgb_img.getdata())
        colored_html_lines = []
        for r in range(rows):
            row_start = r * cols
            line = ascii_lines[r]
            # Compress adjacent pixels with similar hex colors into spans for fast DOM rendering
            spans: List[Tuple[str, str]] = []
            prev_hex: Optional[str] = None
            buf: List[str] = []
            for c in range(cols):
                rv, gv, bv = rgb_pixels[row_start + c]
                # Slight quantization (step 8) keeps color faithful while cutting DOM nodes by ~60%
                hex_col = f"#{rv & 0xF8:02x}{gv & 0xF8:02x}{bv & 0xF8:02x}"
                if hex_col == prev_hex:
                    buf.append(line[c])
                else:
                    if buf and prev_hex is not None:
                        spans.append(("".join(buf), prev_hex))
                    prev_hex = hex_col
                    buf = [line[c]]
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
) -> bytes:
    """
    Render crisp, high-resolution shareable PNG directly from the ASCII matrix in memory.
    Never writes to disk or database.
    """
    img = _decode_image_from_base64(image_data)
    charset, _ = build_merged_charset(custom_name)
    ramp = list(charset) if invert else list(reversed(charset))
    ramp_len = len(ramp)

    gray_img, rgb_img = _prepare_working_images(
        img=img,
        width=width,
        contrast=contrast,
        sharpness=sharpness,
    )
    cols, rows = gray_img.size
    gray_pixels = list(gray_img.getdata())
    rgb_pixels = list(rgb_img.getdata()) if color_mode else None

    font_size = 14
    font = _load_monospace_font(font_size)

    # Measure single character cell accurately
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
                ch = ramp[min(ramp_len - 1, (gray_pixels[idx] * ramp_len) // 256)]
                draw.text((pad + c * cell_w, y), ch, fill=rgb_pixels[idx], font=font)
        else:
            line = "".join(
                ramp[min(ramp_len - 1, (gray_pixels[row_start + c] * ramp_len) // 256)]
                for c in range(cols)
            )
            draw.text((pad, y), line, fill=default_fg, font=font)

    buf = io.BytesIO()
    out_img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
