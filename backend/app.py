import csv
import io
import os
import re
import zipfile
from datetime import datetime
from typing import Optional

from fastapi import BackgroundTasks, FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from backend.ascii_service import (
    generate_ascii_art,
    remove_background_transparent,
    remove_image_background,
    render_ascii_to_png,
)
from backend.brand import (
    APP_DESCRIPTION,
    APP_NAME,
    APP_TAGLINE,
    DEFAULT_QR_TITLE,
    DEFAULT_QR_URL,
    FILE_PREFIX,
)
from backend.image_service import resize_custom_image
from backend.models import (
    AsciiGenerateRequest,
    AsciiRemoveBgRequest,
    BulkQRCreateRequest,
    ImageResizeRequest,
    QRCodeCreateRequest,
    VideoDownloadRequest,
    VideoInfoRequest,
)
from backend.qr_service import generate_qr_image, generate_qr_pdf, generate_qr_svg
from backend.video_service import (
    cancel_download_job,
    cleanup_temp_dir,
    download_video_to_temp,
    extract_video_info,
    finalize_job,
    get_job_status,
    pop_job_file,
    start_download_job,
)

_DEBUG = os.getenv("DEBUG", "false").lower() in ("1", "true", "yes")
_ENABLE_DOCS = _DEBUG or os.getenv("ENABLE_DOCS", "false").lower() in ("1", "true", "yes")

_HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
_JOB_ID_RE = re.compile(r"^[a-f0-9]{32}$")


def _safe_csv_cell(value: str) -> str:
    """Neutralize CSV formula injection (Excel/Sheets)."""
    if value and value[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


def _validate_job_id(job_id: str) -> str:
    if not _JOB_ID_RE.match(job_id or ""):
        raise HTTPException(status_code=400, detail="Invalid job ID")
    return job_id


app = FastAPI(
    title=f"{APP_NAME} API",
    description=APP_DESCRIPTION,
    version="3.0.0",
    docs_url="/docs" if _ENABLE_DOCS else None,
    redoc_url="/redoc" if _ENABLE_DOCS else None,
    openapi_url="/openapi.json" if _ENABLE_DOCS else None,
)

_raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
_allowed_origins = [o.strip() for o in _raw_origins.split(",") if o.strip() and o.strip() != "*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Accept"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    return response


@app.get("/")
def health_check():
    return {
        "name": APP_NAME,
        "tagline": APP_TAGLINE,
        "status": "running",
        "mode": "stateless (no database)",
        "tools": ["qr-studio", "ascii-art", "bg-remover", "image-resizer", "video-downloader"],
    }


# --- STATELESS QR STUDIO ENDPOINTS (ZERO DB STORAGE) ---

@app.post("/api/qr/preview")
def preview_qr(
    payload: QRCodeCreateRequest,
    format: str = "png",
    size: Optional[int] = None,
):
    """Generate instant live QR code (PNG, SVG vector, or 300 DPI Print PDF) purely in memory."""
    try:
        content = payload.target_url or DEFAULT_QR_URL
        fmt = format.lower()
        if fmt not in ("png", "svg", "pdf"):
            raise HTTPException(status_code=400, detail="Unsupported format. Use png, svg, or pdf.")
        ec = "H" if (payload.logo_type != "none" or payload.logo_data) else payload.error_correction

        if fmt == "svg":
            svg_content = generate_qr_svg(
                data=content,
                fg_color=payload.fg_color,
                bg_color=payload.bg_color,
                error_correction=ec,
                margin=payload.margin,
                logo_type=payload.logo_type or "none",
            )
            return Response(
                content=svg_content,
                media_type="image/svg+xml",
                headers={"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline';"},
            )

        if fmt == "pdf":
            pdf_size = max(800, min(size, 2400)) if size else 2400
            pdf_bytes = generate_qr_pdf(
                data=content,
                title=payload.title or DEFAULT_QR_TITLE,
                fg_color=payload.fg_color,
                bg_color=payload.bg_color,
                gradient_type=payload.gradient_type,
                fg_color_2=payload.fg_color_2,
                dot_style=payload.dot_style,
                eye_frame=payload.eye_frame,
                eye_ball=payload.eye_ball,
                eye_color=payload.eye_color,
                error_correction=ec,
                margin=payload.margin,
                size=pdf_size,
                logo_type=payload.logo_type,
                logo_data=payload.logo_data,
                frame_style=payload.frame_style,
                frame_text=payload.frame_text or "SCAN ME",
                frame_color=payload.frame_color or "#111827",
            )
            return Response(content=pdf_bytes, media_type="application/pdf")

        render_size = max(200, min(size, 2400)) if size else min(payload.size, 600)
        img_bytes = generate_qr_image(
            data=content,
            fg_color=payload.fg_color,
            bg_color=payload.bg_color,
            gradient_type=payload.gradient_type,
            fg_color_2=payload.fg_color_2,
            dot_style=payload.dot_style,
            eye_frame=payload.eye_frame,
            eye_ball=payload.eye_ball,
            eye_color=payload.eye_color,
            error_correction=ec,
            margin=payload.margin,
            size=render_size,
            logo_type=payload.logo_type,
            logo_data=payload.logo_data,
            frame_style=payload.frame_style,
            frame_text=payload.frame_text or "SCAN ME",
            frame_color=payload.frame_color or "#111827",
        )
        return Response(content=img_bytes, media_type="image/png")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e) if _DEBUG else "Failed to generate QR code.")


@app.get("/api/qr/bulk/template")
def download_bulk_template():
    """Return a clean sample CSV template for stateless bulk QR generation."""
    sample_csv = (
        "title,target_url\n"
        "Website Home,https://example.com\n"
        "Product Page,https://example.com/product\n"
        "Support Chat,https://wa.me/8801700000000\n"
    )
    return Response(
        content=sample_csv,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{FILE_PREFIX}_bulk_template.csv"'},
    )


@app.post("/api/qr/bulk")
def generate_bulk_qrs(payload: BulkQRCreateRequest):
    """
    Generate up to 500 static QR codes purely in memory from CSV text and return a ZIP
    containing individual PNGs plus manifest.csv. Nothing is written to disk or DB.
    """
    csv_text = (payload.csv_text or "").strip()
    if not csv_text:
        raise HTTPException(status_code=400, detail="CSV content is empty.")

    reader = csv.DictReader(io.StringIO(csv_text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV header row is missing.")

    rows = [r for r in reader if any((v or "").strip() for v in r.values())]
    if not rows:
        raise HTTPException(status_code=400, detail="No valid data rows found in CSV.")
    if len(rows) > 500:
        raise HTTPException(status_code=400, detail="Maximum 500 QR codes per batch.")

    zip_buffer = io.BytesIO()
    manifest_io = io.StringIO()
    manifest_writer = csv.writer(manifest_io)
    manifest_writer.writerow(["index", "title", "target_url", "filename"])

    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for idx, row in enumerate(rows, start=1):
            norm = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
            target_url = (norm.get("target_url") or norm.get("url") or norm.get("content") or norm.get("data") or "")[:4096]
            if not target_url:
                continue
            title = (norm.get("title") or norm.get("name") or f"QR_{idx}")[:100]
            safe_title = "".join(c for c in title if c.isalnum() or c in ("-", "_")).strip() or f"QR_{idx}"
            filename = f"{idx:03d}_{safe_title[:40]}.png"

            raw_fg = norm.get("fg_color") or ""
            raw_bg = norm.get("bg_color") or ""
            fg = raw_fg if _HEX_COLOR_RE.match(raw_fg) else payload.fg_color
            bg = raw_bg if (_HEX_COLOR_RE.match(raw_bg) or raw_bg.lower() in ("transparent", "none")) else payload.bg_color

            png_bytes = generate_qr_image(
                data=target_url,
                fg_color=fg,
                bg_color=bg,
                gradient_type=payload.gradient_type,
                fg_color_2=payload.fg_color_2,
                dot_style=payload.dot_style,
                eye_frame=payload.eye_frame,
                eye_ball=payload.eye_ball,
                eye_color=payload.eye_color,
                error_correction=payload.error_correction,
                margin=payload.margin,
                size=payload.size,
            )
            zf.writestr(filename, png_bytes)
            manifest_writer.writerow([idx, _safe_csv_cell(title), _safe_csv_cell(target_url), filename])

        zf.writestr("manifest.csv", manifest_io.getvalue())

    zip_buffer.seek(0)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    return Response(
        content=zip_buffer.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{FILE_PREFIX}_bulk_{timestamp}.zip"'},
    )


# --- STATELESS CUSTOM IMAGE RESIZER ENDPOINT (ZERO DB STORAGE) ---

@app.post("/api/image/resize")
def resize_image_endpoint(payload: ImageResizeRequest):
    """Resize & convert image to exact custom AxB dimensions and optional target KB size in RAM."""
    try:
        return resize_custom_image(
            image_data=payload.image_data,
            width=payload.width,
            height=payload.height,
            output_format=payload.output_format,
            fit_mode=payload.fit_mode,
            bg_color=payload.bg_color,
            quality=payload.quality,
            target_kb=payload.target_kb,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Image resize failed: {str(e)}" if _DEBUG else "Image resize failed. Please try another image.",
        )


# --- STATELESS BACKGROUND REMOVER ENDPOINT (ZERO DB STORAGE) ---

@app.post("/api/bg/remove")
def remove_bg_standalone(payload: AsciiRemoveBgRequest):
    """Standalone stateless in-memory AI background remover returning transparent RGBA PNG."""
    try:
        return remove_background_transparent(
            image_data=payload.image_data,
            model_name=payload.model_name,
            auto_crop=payload.auto_crop,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Background removal failed: {str(e)}" if _DEBUG else "Background removal failed. Please try another image.",
        )


# --- STATELESS ASCII ART ENGINE ENDPOINTS (ZERO DB STORAGE) ---

@app.post("/api/ascii/remove-bg")
def strip_ascii_background(payload: AsciiRemoveBgRequest):
    """Studio-grade stateless in-memory AI background removal (BiRefNet)."""
    try:
        return remove_image_background(
            image_data=payload.image_data,
            model_name=payload.model_name,
            auto_crop=payload.auto_crop,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Background removal failed: {str(e)}" if _DEBUG else "Background removal failed. Please try another image.",
        )


@app.post("/api/ascii/generate")
def create_ascii_art(payload: AsciiGenerateRequest):
    """Convert an uploaded image to high-quality ASCII art strictly in memory."""
    try:
        return generate_ascii_art(
            image_data=payload.image_data,
            custom_name=payload.custom_name,
            width=payload.width,
            contrast=payload.contrast,
            sharpness=payload.sharpness,
            invert=payload.invert,
            color_mode=payload.color_mode,
            bg_fill=payload.bg_fill,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"ASCII conversion failed: {str(e)}" if _DEBUG else "ASCII conversion failed. Please try another image.",
        )


@app.post("/api/ascii/export/png")
def export_ascii_png(payload: AsciiGenerateRequest):
    """Render Original HD or 2K Desktop/Tablet/Mobile ASCII PNG purely in memory."""
    try:
        png_bytes = render_ascii_to_png(
            image_data=payload.image_data,
            custom_name=payload.custom_name,
            width=payload.width,
            contrast=payload.contrast,
            sharpness=payload.sharpness,
            invert=payload.invert,
            color_mode=payload.color_mode,
            bg_fill=payload.bg_fill,
            preset=payload.preset,
        )
        safe_preset = payload.preset.lower() if payload.preset in ("original", "desktop", "tablet", "mobile") else "original"
        filename = (
            f"{FILE_PREFIX}_ascii_{safe_preset}_2k.png"
            if safe_preset != "original"
            else f"{FILE_PREFIX}_ascii_hd.png"
        )
        return Response(
            content=png_bytes,
            media_type="image/png",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"ASCII PNG export failed: {str(e)}" if _DEBUG else "ASCII PNG export failed.",
        )


# --- STATELESS VIDEO DOWNLOADER ENDPOINTS (ZERO DB STORAGE) ---

@app.post("/api/video/info")
def get_video_metadata(payload: VideoInfoRequest):
    """Fetch public video metadata and selectable download formats using yt-dlp."""
    try:
        return extract_video_info(payload.url)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Could not fetch video details: {str(e)}" if _DEBUG else "Could not fetch video details from this URL.",
        )


@app.post("/api/video/start")
def start_video_job(payload: VideoDownloadRequest):
    """Start a background video download job and return job_id for live progress polling."""
    try:
        return start_download_job(
            url=payload.url,
            format_id=payload.format_id,
            audio_only=payload.audio_only,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except RuntimeError as e:
        raise HTTPException(status_code=429, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Could not start download: {str(e)}" if _DEBUG else "Could not start video download.",
        )


@app.get("/api/video/progress/{job_id}")
def get_video_job_progress(job_id: str):
    """Return live yt-dlp download progress (percent, speed, ETA, bytes) for a job."""
    valid_id = _validate_job_id(job_id)
    status = get_job_status(valid_id)
    if not status:
        raise HTTPException(status_code=404, detail="Download job not found")
    return status


@app.post("/api/video/cancel/{job_id}")
def cancel_video_job(job_id: str):
    """Immediately cancel an active video download job and delete temp files."""
    valid_id = _validate_job_id(job_id)
    ok = cancel_download_job(valid_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Download job not found")
    return {"success": True, "job_id": valid_id, "status": "cancelled"}


@app.get("/api/video/file/{job_id}")
def get_video_job_file(job_id: str, background_tasks: BackgroundTasks):
    """Stream the completed temporary video file and delete it right after sending."""
    valid_id = _validate_job_id(job_id)
    item = pop_job_file(valid_id)
    if not item:
        raise HTTPException(status_code=404, detail="File not ready or already cleaned up")
    file_path, filename, media_type, temp_dir = item
    background_tasks.add_task(finalize_job, valid_id, temp_dir)
    ascii_safe_name = filename.encode("ascii", "ignore").decode("ascii").strip() or "video.mp4"
    return FileResponse(
        path=file_path,
        media_type=media_type,
        filename=ascii_safe_name,
        headers={
            "Content-Disposition": f'attachment; filename="{ascii_safe_name}"',
            "X-Download-Filename": ascii_safe_name,
        },
    )


@app.post("/api/video/download")
def stream_video_download(payload: VideoDownloadRequest, background_tasks: BackgroundTasks):
    """Direct download fallback that cleans up temp files immediately after streaming."""
    try:
        file_path, filename, media_type, temp_dir = download_video_to_temp(
            url=payload.url,
            format_id=payload.format_id,
            audio_only=payload.audio_only,
        )
        background_tasks.add_task(cleanup_temp_dir, temp_dir)
        ascii_safe_name = filename.encode("ascii", "ignore").decode("ascii").strip() or (
            "audio.mp3" if payload.audio_only else "video.mp4"
        )
        return FileResponse(
            path=file_path,
            media_type=media_type,
            filename=ascii_safe_name,
            headers={
                "Content-Disposition": f'attachment; filename="{ascii_safe_name}"',
                "X-Download-Filename": ascii_safe_name,
            },
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Video download failed: {str(e)}" if _DEBUG else "Video download failed.",
        )
