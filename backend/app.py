import csv
import io
import zipfile
from datetime import datetime
from typing import Optional

from fastapi import BackgroundTasks, FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from backend.ascii_service import (
    generate_ascii_art,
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
from backend.models import (
    AsciiGenerateRequest,
    AsciiRemoveBgRequest,
    BulkQRCreateRequest,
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

app = FastAPI(
    title=f"{APP_NAME} API",
    description=APP_DESCRIPTION,
    version="3.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def health_check():
    return {
        "name": APP_NAME,
        "tagline": APP_TAGLINE,
        "status": "running",
        "mode": "stateless (no database)",
        "tools": ["qr-studio", "ascii-art", "video-downloader"],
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
            return Response(content=svg_content, media_type="image/svg+xml")

        if fmt == "pdf":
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
                size=size or 2400,
                logo_type=payload.logo_type,
                logo_data=payload.logo_data,
                frame_style=payload.frame_style,
                frame_text=payload.frame_text or "SCAN ME",
                frame_color=payload.frame_color or "#111827",
            )
            return Response(content=pdf_bytes, media_type="application/pdf")

        render_size = min(size, 2400) if size else min(payload.size, 600)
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
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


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
            target_url = norm.get("target_url") or norm.get("url") or norm.get("content") or norm.get("data") or ""
            if not target_url:
                continue
            title = norm.get("title") or norm.get("name") or f"QR_{idx}"
            safe_title = "".join(c for c in title if c.isalnum() or c in ("-", "_")).strip() or f"QR_{idx}"
            filename = f"{idx:03d}_{safe_title[:40]}.png"

            fg = norm.get("fg_color") or payload.fg_color
            bg = norm.get("bg_color") or payload.bg_color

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
            manifest_writer.writerow([idx, title, target_url, filename])

        zf.writestr("manifest.csv", manifest_io.getvalue())

    zip_buffer.seek(0)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    return Response(
        content=zip_buffer.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{FILE_PREFIX}_bulk_{timestamp}.zip"'},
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
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Background removal failed: {str(e)}")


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
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"ASCII conversion failed: {str(e)}")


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
        safe_preset = payload.preset.lower() if payload.preset else "original"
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
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"ASCII PNG export failed: {str(e)}")


# --- STATELESS VIDEO DOWNLOADER ENDPOINTS (ZERO DB STORAGE) ---

@app.post("/api/video/info")
def get_video_metadata(payload: VideoInfoRequest):
    """Fetch public video metadata and selectable download formats using yt-dlp."""
    try:
        return extract_video_info(payload.url)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not fetch video details: {str(e)}")


@app.post("/api/video/start")
def start_video_job(payload: VideoDownloadRequest):
    """Start a background video download job and return job_id for live progress polling."""
    try:
        return start_download_job(
            url=payload.url,
            format_id=payload.format_id,
            audio_only=payload.audio_only,
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not start download: {str(e)}")


@app.get("/api/video/progress/{job_id}")
def get_video_job_progress(job_id: str):
    """Return live yt-dlp download progress (percent, speed, ETA, bytes) for a job."""
    status = get_job_status(job_id)
    if not status:
        raise HTTPException(status_code=404, detail="Download job not found")
    return status


@app.post("/api/video/cancel/{job_id}")
def cancel_video_job(job_id: str):
    """Immediately cancel an active video download job and delete temp files."""
    ok = cancel_download_job(job_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Download job not found")
    return {"success": True, "job_id": job_id, "status": "cancelled"}


@app.get("/api/video/file/{job_id}")
def get_video_job_file(job_id: str, background_tasks: BackgroundTasks):
    """Stream the completed temporary video file and delete it right after sending."""
    item = pop_job_file(job_id)
    if not item:
        raise HTTPException(status_code=404, detail="File not ready or already cleaned up")
    file_path, filename, media_type, temp_dir = item
    background_tasks.add_task(finalize_job, job_id, temp_dir)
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
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Video download failed: {str(e)}")
