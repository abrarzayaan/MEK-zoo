import base64
import io
import time
from typing import Dict, Optional, Tuple

from PIL import Image, ImageEnhance, ImageFile, ImageOps

ImageFile.MAXBLOCK = max(ImageFile.MAXBLOCK, 4 * 1024 * 1024)


def _decode_image(image_data: str) -> Image.Image:
    """Decode base64 data URI into an EXIF-corrected PIL Image strictly in memory."""
    if not image_data:
        raise ValueError("No image data provided.")

    if "," in image_data:
        _, b64_part = image_data.split(",", 1)
    else:
        b64_part = image_data

    if len(b64_part) > 16 * 1024 * 1024:
        raise ValueError("Image payload exceeds 12 MB limit.")

    raw_bytes = base64.b64decode(b64_part, validate=False)
    if len(raw_bytes) > 12 * 1024 * 1024:
        raise ValueError("Decoded image exceeds 12 MB limit.")

    img = Image.open(io.BytesIO(raw_bytes))
    if img.width * img.height > 36_000_000:
        raise ValueError("Image resolution exceeds safe processing limit (36 MP).")
    return ImageOps.exif_transpose(img)


def _hex_to_rgb(hex_color: str) -> Tuple[int, int, int]:
    cleaned = (hex_color or "#ffffff").strip().lstrip("#")
    if len(cleaned) == 3:
        cleaned = "".join(c * 2 for c in cleaned)
    if len(cleaned) >= 6:
        return (int(cleaned[0:2], 16), int(cleaned[2:4], 16), int(cleaned[4:6], 16))
    return (255, 255, 255)


def _resize_with_fit(
    img: Image.Image,
    target_w: int,
    target_h: int,
    fit_mode: str,
    bg_color: str,
    preserve_alpha: bool,
) -> Image.Image:
    """
    Resize image to exact (target_w, target_h) with Lanczos resampling to preserve
    maximum sharpness and detail.
    """
    src_w, src_h = img.size
    has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
    work = img.convert("RGBA") if (has_alpha and preserve_alpha) else img.convert("RGBA")

    if fit_mode == "stretch":
        resized = work.resize((target_w, target_h), Image.Resampling.LANCZOS)
    elif fit_mode == "contain":
        scale = min(target_w / max(1, src_w), target_h / max(1, src_h))
        new_w = max(1, round(src_w * scale))
        new_h = max(1, round(src_h * scale))
        inner = work.resize((new_w, new_h), Image.Resampling.LANCZOS)

        if preserve_alpha and bg_color.lower() in ("transparent", "none"):
            canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
        else:
            r, g, b = _hex_to_rgb(bg_color)
            canvas = Image.new("RGBA", (target_w, target_h), (r, g, b, 255))

        offset_x = (target_w - new_w) // 2
        offset_y = (target_h - new_h) // 2
        canvas.paste(inner, (offset_x, offset_y), inner)
        resized = canvas
    else:
        # 'cover': smart center crop to exact AxB without distortion
        resized = ImageOps.fit(
            work,
            (target_w, target_h),
            method=Image.Resampling.LANCZOS,
            centering=(0.5, 0.5),
        )

    # Mild crispness recovery when downscaling significantly
    if target_w < src_w * 0.75 or target_h < src_h * 0.75:
        if resized.mode == "RGBA":
            rgb = resized.convert("RGB")
            alpha = resized.split()[3]
            rgb = ImageEnhance.Sharpness(rgb).enhance(1.12)
            resized = rgb.convert("RGBA")
            resized.putalpha(alpha)
        else:
            resized = ImageEnhance.Sharpness(resized).enhance(1.12)

    if not preserve_alpha:
        r, g, b = _hex_to_rgb(bg_color if bg_color.lower() not in ("transparent", "none") else "#ffffff")
        flat = Image.new("RGB", resized.size, (r, g, b))
        flat.paste(resized, mask=resized.split()[3])
        return flat

    return resized


def _encode_image(img: Image.Image, fmt: str, quality: int) -> bytes:
    buf = io.BytesIO()
    if fmt == "jpeg":
        rgb = img.convert("RGB") if img.mode != "RGB" else img
        subsampling = 0 if quality >= 90 else (1 if quality >= 75 else 2)
        rgb.save(
            buf,
            format="JPEG",
            quality=quality,
            optimize=True,
            subsampling=subsampling,
        )
    elif fmt == "webp":
        img.save(
            buf,
            format="WEBP",
            quality=quality,
            method=6,
        )
    else:
        # PNG (lossless)
        img.save(buf, format="PNG", optimize=True, compress_level=9)
    return buf.getvalue()


def _encode_png_to_target(img: Image.Image, target_bytes: int) -> Tuple[bytes, int, bool]:
    """
    Try lossless PNG first; if larger than target_bytes, step through adaptive
    palette quantization (256 -> 128 -> 64 -> 32 -> 16 colors) to keep exact AxB resolution.
    """
    best_bytes = _encode_image(img, "png", 100)
    if len(best_bytes) <= target_bytes:
        return best_bytes, 100, True

    for colors, approx_q in ((256, 85), (128, 70), (64, 55), (32, 40), (16, 25)):
        quant = img.quantize(colors=colors, method=Image.Quantize.FASTOCTREE if img.mode == "RGBA" else Image.Quantize.MEDIANCUT)
        buf = io.BytesIO()
        quant.save(buf, format="PNG", optimize=True, compress_level=9)
        candidate = buf.getvalue()
        if len(candidate) < len(best_bytes):
            best_bytes = candidate
        if len(candidate) <= target_bytes:
            return candidate, approx_q, True

    return best_bytes, 25, False


def _encode_lossy_to_target(img: Image.Image, fmt: str, target_bytes: int) -> Tuple[bytes, int, bool]:
    """
    Binary search encoder quality (10..98) to find the HIGHEST visual quality
    whose encoded byte size fits strictly within target_bytes at the exact AxB resolution.
    """
    high_bytes = _encode_image(img, fmt, 98)
    if len(high_bytes) <= target_bytes:
        return high_bytes, 98, True

    lo, hi = 10, 97
    best_fit: Optional[Tuple[bytes, int]] = None

    while lo <= hi:
        mid = (lo + hi) // 2
        candidate = _encode_image(img, fmt, mid)
        if len(candidate) <= target_bytes:
            best_fit = (candidate, mid)
            lo = mid + 1  # push for higher quality
        else:
            hi = mid - 1

    if best_fit is not None:
        return best_fit[0], best_fit[1], True

    # Even quality=10 exceeded target_bytes (e.g. very tiny KB limit for huge AxB)
    min_bytes = _encode_image(img, fmt, 8)
    return min_bytes, 8, len(min_bytes) <= target_bytes


def resize_custom_image(
    image_data: str,
    width: int,
    height: int,
    output_format: str = "jpeg",
    fit_mode: str = "cover",
    bg_color: str = "#ffffff",
    quality: int = 95,
    target_kb: Optional[float] = None,
) -> Dict:
    """
    Stateless in-memory custom AxB image resizer & format converter.
    Supports either High Quality mode or Target File Size (e.g. under 100 KB) mode
    while preserving the exact AxB resolution.
    """
    start = time.perf_counter()
    fmt = (output_format or "jpeg").lower()
    if fmt == "jpg":
        fmt = "jpeg"
    if fmt not in ("jpeg", "png", "webp"):
        raise ValueError("Unsupported format. Choose jpeg, png, or webp.")

    img = _decode_image(image_data)
    orig_w, orig_h = img.size

    preserve_alpha = fmt in ("png", "webp")
    resized = _resize_with_fit(
        img=img,
        target_w=width,
        target_h=height,
        fit_mode=fit_mode,
        bg_color=bg_color,
        preserve_alpha=preserve_alpha,
    )

    target_met = True
    used_quality = quality

    if target_kb is not None and target_kb > 0:
        # Leave tiny 1% safety margin so OS file explorer stays strictly under target
        target_bytes = max(1024, int(target_kb * 1024 * 0.99))
        if fmt == "png":
            out_bytes, used_quality, target_met = _encode_png_to_target(resized, target_bytes)
        else:
            out_bytes, used_quality, target_met = _encode_lossy_to_target(resized, fmt, target_bytes)
    else:
        out_bytes = _encode_image(resized, fmt, max(1, min(100, quality)))

    mime_map = {
        "jpeg": "image/jpeg",
        "png": "image/png",
        "webp": "image/webp",
    }
    ext_map = {
        "jpeg": "jpg",
        "png": "png",
        "webp": "webp",
    }
    mime = mime_map[fmt]
    data_url = f"data:{mime};base64," + base64.b64encode(out_bytes).decode("ascii")
    elapsed_ms = round((time.perf_counter() - start) * 1000, 1)

    return {
        "image_data_url": data_url,
        "format": fmt,
        "ext": ext_map[fmt],
        "mime_type": mime,
        "width": resized.width,
        "height": resized.height,
        "original_width": orig_w,
        "original_height": orig_h,
        "size_bytes": len(out_bytes),
        "quality_used": used_quality,
        "target_kb": target_kb,
        "target_met": target_met,
        "processing_ms": elapsed_ms,
    }
