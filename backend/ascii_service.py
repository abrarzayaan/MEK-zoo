import base64
import io
import os
import time
from functools import lru_cache
from typing import Dict, List, Optional, Tuple

from PIL import Image, ImageDraw, ImageEnhance, ImageFont, ImageOps

# Base character ramp from darkest ink to lightest ink
BASE_ASCII_CHARS: List[str] = ["@", "#", "%", "?", "*", "+", ";", ":", ",", "."]

# Cached rembg ONNX sessions keyed by model name (loaded once in RAM)
_REMBG_SESSIONS: Dict[str, object] = {}


def _get_rembg_session(model_name: str = "birefnet-general"):
    """Lazily initialize and cache an optimized ONNX Runtime rembg session in RAM."""
    if model_name not in _REMBG_SESSIONS:
        import onnxruntime as ort
        from rembg import new_session

        sess_opts = ort.SessionOptions()
        sess_opts.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        sess_opts.intra_op_num_threads = max(1, os.cpu_count() or 4)
        sess_opts.inter_op_num_threads = 1
        sess_opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL

        _REMBG_SESSIONS[model_name] = new_session(model_name, sess_opts=sess_opts)
    return _REMBG_SESSIONS[model_name]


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
    Returns the base ASCII_CHARS sorted by real visual ink density (darkest to lightest).
    Name characters are NOT scattered across the rest of the image; instead, the exact
    lowercase name sequence is embedded once inside the main subject via _embed_signature_once.
    """
    extracted_name_chars: List[str] = []
    if custom_name:
        seen = set()
        for ch in custom_name.lower():
            if not ch.isspace() and ch.isprintable() and ch not in seen:
                seen.add(ch)
                extracted_name_chars.append(ch)

    base_sorted = sorted(
        BASE_ASCII_CHARS,
        key=lambda c: _measure_char_ink_density(c),
        reverse=True,
    )
    return base_sorted, extracted_name_chars


def _decode_raw_image(image_data: str) -> Image.Image:
    """Decode base64 data URI into an EXIF-corrected PIL Image purely in memory with strict size guards."""
    if not image_data:
        raise ValueError("No image data provided.")

    if "," in image_data:
        _, b64_part = image_data.split(",", 1)
    else:
        b64_part = image_data

    if len(b64_part) > 12 * 1024 * 1024:
        raise ValueError("Image payload is too large (max ~9 MB).")

    raw_bytes = base64.b64decode(b64_part, validate=False)
    if len(raw_bytes) > 9 * 1024 * 1024:
        raise ValueError("Decoded image exceeds 9 MB limit.")

    img = Image.open(io.BytesIO(raw_bytes))
    if img.width * img.height > 25_000_000:
        raise ValueError("Image resolution exceeds safe processing limit (25 MP).")
    return ImageOps.exif_transpose(img)


def _auto_crop_subject(cutout_rgba: Image.Image, pad_ratio: float = 0.08) -> Image.Image:
    """
    Tightly frame the cut-out subject by trimming excess empty transparent border
    while keeping clean studio padding around the subject for sharper ASCII detail.
    """
    alpha = cutout_rgba.split()[3]
    # Threshold faint ghost pixels so bounding box ignores stray noise
    mask = alpha.point(lambda p: 255 if p > 24 else 0)
    bbox = mask.getbbox()
    if not bbox:
        return cutout_rgba

    left, top, right, bottom = bbox
    subj_w = max(1, right - left)
    subj_h = max(1, bottom - top)

    pad_x = int(subj_w * pad_ratio)
    pad_y = int(subj_h * pad_ratio)

    crop_box = (
        max(0, left - pad_x),
        max(0, top - pad_y),
        min(cutout_rgba.width, right + pad_x),
        min(cutout_rgba.height, bottom + pad_y),
    )
    return cutout_rgba.crop(crop_box)


def remove_image_background(
    image_data: str,
    model_name: str = "birefnet-general",
    auto_crop: bool = True,
) -> Dict:
    """
    Optimized, stateless in-memory AI background removal using full BiRefNet-general (SOTA).
    Uses full ONNX graph optimization + multi-threaded CPU execution, skips redundant
    CPU-heavy alpha_matting (BiRefNet's native mask + post_process_mask is already crisp),
    and scales working input to 800px max edge for fast turnaround with 100% BiRefNet accuracy.
    Generates BOTH pure White (#FFFFFF) and pure Dark (#0D0E11) background images in one pass.
    """
    start = time.perf_counter()
    from rembg import remove

    allowed_models = {"birefnet-general", "isnet-general-use", "u2net"}
    safe_model = model_name if model_name in allowed_models else "birefnet-general"

    img = _decode_raw_image(image_data).convert("RGB")
    max_edge = 800
    if max(img.size) > max_edge:
        img.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)

    session = _get_rembg_session(safe_model)

    # BiRefNet natively produces studio-grade hair & edge masks;
    # post_process_mask cleans stray noise without PyMatting's 10-15s CPU penalty.
    cutout_rgba = remove(
        img,
        session=session,
        post_process_mask=True,
        alpha_matting=False,
    )

    if cutout_rgba.mode != "RGBA":
        cutout_rgba = cutout_rgba.convert("RGBA")

    # Fast lookup-table alpha halo cleanup (< 16 -> 0, > 245 -> 255) for crisp studio edges
    r_ch, g_ch, b_ch, a_ch = cutout_rgba.split()
    lut = [0 if i < 16 else (255 if i > 245 else i) for i in range(256)]
    a_clean = a_ch.point(lut)
    cutout_rgba = Image.merge("RGBA", (r_ch, g_ch, b_ch, a_clean))

    if auto_crop:
        cutout_rgba = _auto_crop_subject(cutout_rgba, pad_ratio=0.08)

    alpha_mask = cutout_rgba.split()[3]

    # 1. Pure White (#FFFFFF) studio background
    white_canvas = Image.new("RGBA", cutout_rgba.size, (255, 255, 255, 255))
    white_canvas.paste(cutout_rgba, mask=alpha_mask)
    white_rgb = white_canvas.convert("RGB")
    white_buf = io.BytesIO()
    white_rgb.save(white_buf, format="JPEG", quality=92)
    white_bytes = white_buf.getvalue()
    white_data_url = "data:image/jpeg;base64," + base64.b64encode(white_bytes).decode("ascii")

    # 2. Pure Dark (#0D0E11) studio background
    dark_canvas = Image.new("RGBA", cutout_rgba.size, (13, 14, 17, 255))
    dark_canvas.paste(cutout_rgba, mask=alpha_mask)
    dark_rgb = dark_canvas.convert("RGB")
    dark_buf = io.BytesIO()
    dark_rgb.save(dark_buf, format="JPEG", quality=92)
    dark_bytes = dark_buf.getvalue()
    dark_data_url = "data:image/jpeg;base64," + base64.b64encode(dark_bytes).decode("ascii")

    elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
    return {
        "cutout_data_url": white_data_url,
        "white_bg_data_url": white_data_url,
        "dark_bg_data_url": dark_data_url,
        "model_used": safe_model,
        "width": white_rgb.width,
        "height": white_rgb.height,
        "size_bytes": len(white_bytes),
        "processing_ms": elapsed_ms,
    }


def remove_background_transparent(
    image_data: str,
    model_name: str = "birefnet-general",
    auto_crop: bool = False,
) -> Dict:
    """
    Standalone studio-grade stateless AI background remover.
    Returns a lossless transparent RGBA PNG data URL so the client can preview
    and export with transparency, any custom solid color, or gradients instantly.
    """
    start = time.perf_counter()
    from rembg import remove

    allowed_models = {"birefnet-general", "isnet-general-use", "u2net"}
    safe_model = model_name if model_name in allowed_models else "birefnet-general"

    img = _decode_raw_image(image_data).convert("RGB")
    max_edge = 1600
    if max(img.size) > max_edge:
        img.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)

    session = _get_rembg_session(safe_model)
    cutout_rgba = remove(
        img,
        session=session,
        post_process_mask=True,
        alpha_matting=False,
    )

    if cutout_rgba.mode != "RGBA":
        cutout_rgba = cutout_rgba.convert("RGBA")

    # Crisp edge halo cleanup
    r_ch, g_ch, b_ch, a_ch = cutout_rgba.split()
    lut = [0 if i < 16 else (255 if i > 245 else i) for i in range(256)]
    a_clean = a_ch.point(lut)
    cutout_rgba = Image.merge("RGBA", (r_ch, g_ch, b_ch, a_clean))

    if auto_crop:
        cutout_rgba = _auto_crop_subject(cutout_rgba, pad_ratio=0.05)

    png_buf = io.BytesIO()
    cutout_rgba.save(png_buf, format="PNG", optimize=True)
    png_bytes = png_buf.getvalue()
    transparent_data_url = "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")

    elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
    return {
        "transparent_data_url": transparent_data_url,
        "model_used": safe_model,
        "width": cutout_rgba.width,
        "height": cutout_rgba.height,
        "size_bytes": len(png_bytes),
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


def format_name_signature(custom_name: Optional[str]) -> str:
    """
    Convert user's custom name into a clean lowercase single-line ASCII signature,
    replacing spaces with '_' (e.g. 'Abrar Dil' -> 'abrar_dil').
    """
    if not custom_name:
        return ""
    cleaned_words = []
    for word in custom_name.lower().strip().split():
        printable = "".join(ch for ch in word if ch.isprintable() and not ch.isspace())
        if printable:
            cleaned_words.append(printable)
    return "_".join(cleaned_words)


def _embed_signature_once(
    ascii_lines: List[str],
    gray_pixels: List[int],
    cols: int,
    rows: int,
    signature: str,
    invert: bool = False,
    alpha_pixels: Optional[List[int]] = None,
) -> Optional[Tuple[int, int]]:
    """
    Embed the exact lowercase signature sequence ONCE inside the main object
    (choosing a smooth, visible, non-background horizontal span near the center/body
    of the subject so it never distorts facial edges and blends cleanly into the ASCII art).
    Mutates ascii_lines in place and returns (row, col) if embedded.
    """
    sig_len = len(signature)
    if not signature or sig_len == 0 or cols < sig_len + 4 or rows < 6:
        return None

    # Estimate background gray luminance from outer border pixels
    border_vals: List[int] = []
    for c in range(cols):
        border_vals.append(gray_pixels[c])
        border_vals.append(gray_pixels[(rows - 1) * cols + c])
    for r in range(rows):
        border_vals.append(gray_pixels[r * cols])
        border_vals.append(gray_pixels[r * cols + (cols - 1)])
    border_vals.sort()
    bg_luma = border_vals[len(border_vals) // 2] if border_vals else 0

    # Compute center-of-mass of foreground (subject) pixels
    fg_r_sum = 0.0
    fg_c_sum = 0.0
    fg_count = 0
    for r in range(rows):
        row_start = r * cols
        for c in range(cols):
            idx = row_start + c
            if alpha_pixels is not None and alpha_pixels[idx] < 48:
                continue
            if abs(gray_pixels[idx] - bg_luma) > 28:
                fg_r_sum += r
                fg_c_sum += c
                fg_count += 1

    if fg_count > 10:
        center_r = fg_r_sum / fg_count
        center_c = fg_c_sum / fg_count
    else:
        center_r = rows * 0.55
        center_c = cols * 0.5

    # Aim slightly below exact subject center (~+8% down) so on portraits it lands on
    # a clean chest/lower-center zone instead of cutting across eyes.
    target_r = min(rows - 3, center_r + rows * 0.08)
    target_c = center_c

    r_min = max(2, int(rows * 0.15))
    r_max = min(rows - 2, int(rows * 0.88))
    c_min = max(2, int(cols * 0.08))
    c_max = min(cols - sig_len - 2, int(cols * 0.92) - sig_len)

    if c_max < c_min:
        c_min = max(0, (cols - sig_len) // 2)
        c_max = c_min

    best_score = -1e18
    best_pos: Optional[Tuple[int, int]] = None

    for r in range(r_min, max(r_min + 1, r_max)):
        row_start = r * cols
        line = ascii_lines[r]
        for c in range(c_min, max(c_min + 1, c_max + 1), 2):
            # Skip any window overlapping transparent empty background
            if alpha_pixels is not None:
                if any(alpha_pixels[row_start + c + k] < 120 for k in range(sig_len)):
                    continue
            if " " in line[c : c + sig_len]:
                continue

            window = [gray_pixels[row_start + c + k] for k in range(sig_len)]
            mean_luma = sum(window) / sig_len
            bg_diff = sum(abs(v - bg_luma) for v in window) / sig_len
            variance = sum((v - mean_luma) ** 2 for v in window) / sig_len

            # Reward windows clearly inside the subject (far from bg_luma),
            # smooth (low variance -> doesn't cross sharp edges/eyes),
            # visible on the canvas, and near target_r / target_c.
            mid_c = c + sig_len / 2.0
            dist_penalty = (
                ((r - target_r) / max(1.0, rows)) ** 2 * 90.0
                + ((mid_c - target_c) / max(1.0, cols)) ** 2 * 70.0
            )
            smooth_penalty = (variance ** 0.5) * 0.9
            subject_bonus = min(bg_diff, 140.0) * 1.4
            # Slight bonus for readable mid-to-bright tone on dark canvas (or mid-to-dark on light)
            visibility_bonus = (255 - abs(mean_luma - (95 if invert else 160))) * 0.15

            score = subject_bonus + visibility_bonus - smooth_penalty - dist_penalty
            if score > best_score:
                best_score = score
                best_pos = (r, c)

    if best_pos is None:
        best_pos = (rows // 2, max(0, (cols - sig_len) // 2))

    br, bc = best_pos
    orig_line = ascii_lines[br]
    ascii_lines[br] = orig_line[:bc] + signature + orig_line[bc + sig_len :]
    return best_pos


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

    signature = format_name_signature(custom_name)
    signature_pos = _embed_signature_once(
        ascii_lines=ascii_lines,
        gray_pixels=gray_pixels,
        cols=cols,
        rows=rows,
        signature=signature,
        invert=invert,
        alpha_pixels=alpha_pixels,
    )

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
        "signature": signature,
        "signature_pos": {"row": signature_pos[0], "col": signature_pos[1]} if signature_pos else None,
        "processing_ms": elapsed_ms,
    }


# Standard 2K Wallpaper Presets (exact pixel dimensions + safe framing ratio)
WALLPAPER_PRESETS: Dict[str, Tuple[int, int, float, float]] = {
    # preset: (canvas_w, canvas_h, safe_w_ratio, safe_h_ratio)
    "desktop": (2560, 1440, 0.78, 0.84),  # 2K QHD 16:9 Desktop Monitor
    "tablet": (2048, 2732, 0.84, 0.78),   # 2K 3:4 Tablet / iPad Pro
    "mobile": (1440, 3120, 0.88, 0.66),   # 2K QHD+ Smartphone (leaves top room for lockscreen clock)
}


def _detect_border_bg_color(rgb_img: Image.Image) -> Tuple[int, int, int]:
    """
    Sample the 4 outer border strips of an RGB image and return the median RGB color
    so extended wallpaper margins blend seamlessly with White BG, Dark BG, or Original photos.
    """
    w, h = rgb_img.size
    px = rgb_img.load()
    samples: List[Tuple[int, int, int]] = []

    step_x = max(1, w // 40)
    step_y = max(1, h // 40)
    for x in range(0, w, step_x):
        samples.append(px[x, 0])
        samples.append(px[x, h - 1])
    for y in range(0, h, step_y):
        samples.append(px[0, y])
        samples.append(px[w - 1, y])

    if not samples:
        return (13, 14, 17)

    rs = sorted(c[0] for c in samples)
    gs = sorted(c[1] for c in samples)
    bs = sorted(c[2] for c in samples)
    mid = len(samples) // 2
    r, g, b = rs[mid], gs[mid], bs[mid]

    # Snap near-pure white or near-pure dark studio backgrounds cleanly to exact values
    if r > 242 and g > 242 and b > 242:
        return (255, 255, 255)
    if r < 22 and g < 22 and b < 24:
        return (13, 14, 17)
    return (r, g, b)


def _compose_centered_wallpaper_source(
    rgb_img: Image.Image,
    target_w: int,
    target_h: int,
    safe_w_ratio: float,
    safe_h_ratio: float,
    preset: str,
) -> Image.Image:
    """
    Frame the subject proportionally centered on a full-bleed (target_w x target_h) canvas
    using the seamlessly matched border background color, with subtle soft edge blending
    if the photo is an un-cutout original image.
    """
    bg_rgb = _detect_border_bg_color(rgb_img)
    canvas = Image.new("RGB", (target_w, target_h), bg_rgb)

    src_w, src_h = rgb_img.size
    max_box_w = int(target_w * safe_w_ratio)
    max_box_h = int(target_h * safe_h_ratio)

    # Preserve exact aspect ratio — zero stretching or distortion
    scale = min(max_box_w / max(1, src_w), max_box_h / max(1, src_h))
    fit_w = max(1, int(round(src_w * scale)))
    fit_h = max(1, int(round(src_h * scale)))

    resized = rgb_img.resize((fit_w, fit_h), Image.Resampling.LANCZOS)

    paste_x = (target_w - fit_w) // 2
    if preset == "mobile":
        # Slightly below exact geometric center (+3%) so mobile lock-screen clock doesn't overlap face
        paste_y = int((target_h - fit_h) * 0.54)
    else:
        paste_y = (target_h - fit_h) // 2

    # For non-solid backgrounds, apply a gentle 18px feathered alpha border so the centered frame
    # blends cleanly into the wallpaper background without a harsh rectangular seam.
    is_uniform_studio_bg = bg_rgb in ((255, 255, 255), (13, 14, 17))
    if is_uniform_studio_bg:
        canvas.paste(resized, (paste_x, paste_y))
    else:
        feather = min(24, max(8, min(fit_w, fit_h) // 25))
        mask = Image.new("L", (fit_w, fit_h), 255)
        draw_m = ImageDraw.Draw(mask)
        for i in range(feather):
            val = int(255 * (i + 1) / (feather + 1))
            draw_m.rectangle((i, i, fit_w - 1 - i, fit_h - 1 - i), outline=val)
        canvas.paste(resized, (paste_x, paste_y), mask=mask)

    return canvas


def render_ascii_to_png(
    image_data: str,
    custom_name: Optional[str] = None,
    width: int = 130,
    contrast: float = 1.25,
    sharpness: float = 1.4,
    invert: bool = False,
    color_mode: bool = False,
    bg_fill: str = "original",
    preset: str = "original",
) -> bytes:
    """
    Render crisp, high-resolution shareable PNG directly from the ASCII matrix in memory.
    Supports:
      - 'original': natural image aspect ratio HD PNG
      - 'desktop':  2560 x 1440 (2K QHD Desktop Wallpaper, subject centered & framed)
      - 'tablet':   2048 x 2732 (2K Tablet Wallpaper, subject centered & framed)
      - 'mobile':   1440 x 3120 (2K QHD+ Mobile Wallpaper, subject centered & framed)
    """
    img = _decode_raw_image(image_data)
    charset, _ = build_merged_charset(custom_name)
    ramp = list(charset) if invert else list(reversed(charset))
    ramp_len = len(ramp)

    preset_key = (preset or "original").lower()
    bg_color = (248, 249, 251) if invert else (13, 14, 17)
    default_fg = (24, 24, 27) if invert else (238, 242, 246)

    if preset_key in WALLPAPER_PRESETS:
        target_w, target_h, safe_w_ratio, safe_h_ratio = WALLPAPER_PRESETS[preset_key]

        # Flatten source cleanly first, then frame & center on full 2K canvas
        rgb_flat, _ = _flatten_with_bg(img, bg_fill)
        framed_rgb = _compose_centered_wallpaper_source(
            rgb_img=rgb_flat,
            target_w=target_w,
            target_h=target_h,
            safe_w_ratio=safe_w_ratio,
            safe_h_ratio=safe_h_ratio,
            preset=preset_key,
        )

        # Choose crisp 2K font size scaled smoothly from user's Detail (width) slider:
        # Higher width slider -> finer font -> even more crisp detail on 2K screen!
        detail_factor = max(60, min(220, int(width)))
        # Target columns proportional to screen width & user detail preference
        if preset_key == "desktop":
            desired_cols = max(140, min(280, int(detail_factor * 1.45)))
        elif preset_key == "tablet":
            desired_cols = max(120, min(230, int(detail_factor * 1.2)))
        else:  # mobile
            desired_cols = max(90, min(175, int(detail_factor * 0.9)))

        # Pick font size whose cell_w matches target_w / desired_cols closely
        est_cell_w = max(7.0, target_w / desired_cols)
        font_size = max(10, min(26, int(round(est_cell_w * 1.72))))
        font = _load_monospace_font(font_size)

        bbox = font.getbbox("M")
        cell_w = max(6, bbox[2] - bbox[0])
        cell_h = max(10, int(round((bbox[3] - bbox[1]) * 1.32)))

        # Exact grid filling the 2K canvas edge-to-edge with 1:1 physical aspect ratio!
        cols = max(40, target_w // cell_w)
        rows = max(20, target_h // cell_h)

        grid_w = cols * cell_w
        grid_h = rows * cell_h
        offset_x = (target_w - grid_w) // 2
        offset_y = (target_h - grid_h) // 2

        # Downsample the 2K framed image directly to (cols, rows) — ZERO aspect distortion!
        resized_rgb = framed_rgb.resize((cols, rows), Image.Resampling.LANCZOS)
        gray = resized_rgb.convert("L")
        gray = ImageOps.autocontrast(gray, cutoff=1)
        if abs(sharpness - 1.0) > 0.01:
            gray = ImageEnhance.Sharpness(gray).enhance(max(0.5, min(3.0, sharpness)))
        if abs(contrast - 1.0) > 0.01:
            gray = ImageEnhance.Contrast(gray).enhance(max(0.5, min(2.5, contrast)))

        color_rgb = ImageEnhance.Color(resized_rgb).enhance(1.15) if color_mode else None

        gray_pixels = list(gray.getdata())
        rgb_pixels = list(color_rgb.getdata()) if color_rgb is not None else None

        ascii_lines = [
            "".join(
                ramp[min(ramp_len - 1, (gray_pixels[r * cols + c] * ramp_len) // 256)]
                for c in range(cols)
            )
            for r in range(rows)
        ]

        signature = format_name_signature(custom_name)
        _embed_signature_once(
            ascii_lines=ascii_lines,
            gray_pixels=gray_pixels,
            cols=cols,
            rows=rows,
            signature=signature,
            invert=invert,
            alpha_pixels=None,
        )

        out_img = Image.new("RGB", (target_w, target_h), bg_color)
        draw = ImageDraw.Draw(out_img)

        for r in range(rows):
            row_start = r * cols
            y = offset_y + r * cell_h
            line = ascii_lines[r]
            if color_mode and rgb_pixels is not None:
                for c in range(cols):
                    draw.text((offset_x + c * cell_w, y), line[c], fill=rgb_pixels[row_start + c], font=font)
            else:
                draw.text((offset_x, y), line, fill=default_fg, font=font)

        buf = io.BytesIO()
        out_img.save(buf, format="PNG", optimize=True)
        return buf.getvalue()

    # Default 'original' natural-aspect HD PNG export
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

    ascii_lines = [
        "".join(
            " "
            if (alpha_pixels is not None and alpha_pixels[r * cols + c] < 48)
            else ramp[min(ramp_len - 1, (gray_pixels[r * cols + c] * ramp_len) // 256)]
            for c in range(cols)
        )
        for r in range(rows)
    ]

    signature = format_name_signature(custom_name)
    _embed_signature_once(
        ascii_lines=ascii_lines,
        gray_pixels=gray_pixels,
        cols=cols,
        rows=rows,
        signature=signature,
        invert=invert,
        alpha_pixels=alpha_pixels,
    )

    font_size = 14
    font = _load_monospace_font(font_size)

    bbox = font.getbbox("M")
    cell_w = max(8, bbox[2] - bbox[0])
    cell_h = max(14, int((bbox[3] - bbox[1]) * 1.25))

    pad = 24
    out_w = cols * cell_w + pad * 2
    out_h = rows * cell_h + pad * 2

    out_img = Image.new("RGB", (out_w, out_h), bg_color)
    draw = ImageDraw.Draw(out_img)

    for r in range(rows):
        row_start = r * cols
        y = pad + r * cell_h
        line = ascii_lines[r]
        if color_mode and rgb_pixels is not None:
            for c in range(cols):
                idx = row_start + c
                if alpha_pixels is not None and alpha_pixels[idx] < 48:
                    continue
                draw.text((pad + c * cell_w, y), line[c], fill=rgb_pixels[idx], font=font)
        else:
            draw.text((pad, y), line, fill=default_fg, font=font)

    buf = io.BytesIO()
    out_img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()
