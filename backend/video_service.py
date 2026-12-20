import ipaddress
import mimetypes
import os
import re
import shutil
import socket
import tempfile
import threading
import time
import uuid
from typing import Dict, List, Optional, Tuple
from urllib.parse import urlparse

import yt_dlp
from backend.brand import FILE_PREFIX


class DownloadCancelledError(Exception):
    """Raised inside yt-dlp progress hook to abort an active download immediately."""


# In-memory stateless job registry (auto-cleaned on completion/cancel; zero DB usage)
_JOBS: Dict[str, dict] = {}
_JOBS_LOCK = threading.Lock()
_JOB_TTL_SECONDS = 1800  # auto-prune stale jobs after 30 minutes
_MAX_CONCURRENT_JOBS = int(os.getenv("MAX_VIDEO_JOBS", "5"))
_MAX_DOWNLOAD_BYTES = int(os.getenv("MAX_VIDEO_DOWNLOAD_MB", "500")) * 1024 * 1024
_FORMAT_ID_RE = re.compile(r"^[a-zA-Z0-9_+/\[\]<=.,-]{1,64}$")


def _has_ffmpeg() -> bool:
    return shutil.which("ffmpeg") is not None


def _sanitize_filename(name: str, fallback: str = "video") -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", name or "").strip(" ._")
    if not cleaned:
        cleaned = fallback
    return cleaned[:100]


def _format_duration(seconds: Optional[float]) -> str:
    if seconds is None:
        return ""
    total = int(seconds)
    h, rem = divmod(total, 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m}:{s:02d}"


def _format_speed(speed_bps: Optional[float]) -> str:
    if not speed_bps or speed_bps <= 0:
        return ""
    if speed_bps >= 1024 * 1024:
        return f"{speed_bps / (1024 * 1024):.1f} MB/s"
    if speed_bps >= 1024:
        return f"{speed_bps / 1024:.0f} KB/s"
    return f"{speed_bps:.0f} B/s"


def _format_eta(eta_seconds: Optional[float]) -> str:
    if eta_seconds is None or eta_seconds < 0:
        return ""
    total = int(eta_seconds)
    m, s = divmod(total, 60)
    h, m = divmod(m, 60)
    if h > 0:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def _is_blocked_ip(ip_obj: ipaddress._BaseAddress) -> bool:
    return (
        ip_obj.is_private
        or ip_obj.is_loopback
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    )


def _validate_url(url: str) -> str:
    clean = (url or "").strip()
    if not clean:
        raise ValueError("Please enter a valid video URL.")
    parsed = urlparse(clean)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("URL must start with http:// or https://")
    if parsed.username or parsed.password:
        raise ValueError("URLs containing embedded credentials are not allowed.")
    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        raise ValueError("Please enter a valid video URL.")
    if hostname in ("localhost", "localhost.localdomain") or hostname.endswith(".local"):
        raise ValueError("Local or internal URLs are not allowed.")

    # Resolve hostname and reject private/loopback/link-local/metadata IPs (SSRF protection)
    try:
        ip_literal = ipaddress.ip_address(hostname)
        if _is_blocked_ip(ip_literal):
            raise ValueError("Private or internal network URLs are not allowed.")
    except ValueError as exc:
        if "not allowed" in str(exc):
            raise
        try:
            addr_info = socket.getaddrinfo(hostname, parsed.port or (443 if parsed.scheme == "https" else 80), proto=socket.IPPROTO_TCP)
        except socket.gaierror:
            raise ValueError("Could not resolve video host domain.")
        for entry in addr_info:
            ip_str = entry[4][0]
            try:
                ip_obj = ipaddress.ip_address(ip_str)
                if _is_blocked_ip(ip_obj):
                    raise ValueError("Private or internal network URLs are not allowed.")
            except ValueError as ip_exc:
                if "not allowed" in str(ip_exc):
                    raise
    return clean


def _validate_format_id(format_id: Optional[str]) -> Optional[str]:
    if not format_id:
        return None
    cleaned = format_id.strip()
    if not _FORMAT_ID_RE.match(cleaned):
        raise ValueError("Invalid video format selector.")
    return cleaned


def _prune_stale_jobs() -> None:
    now = time.time()
    stale_ids = []
    with _JOBS_LOCK:
        for jid, job in _JOBS.items():
            if now - job.get("updated_at", now) > _JOB_TTL_SECONDS:
                stale_ids.append(jid)
        for jid in stale_ids:
            job = _JOBS.pop(jid, None)
            if job and job.get("temp_dir"):
                cleanup_temp_dir(job["temp_dir"])


def _build_format_options(info: dict, ffmpeg_available: bool) -> List[Dict]:
    """
    Build clean, user-friendly format options deduplicated by resolution.
    If ffmpeg is available, we can merge separate high-res video+audio streams (1080p/1440p/4K).
    Without ffmpeg, we prefer progressive pre-merged formats so audio is always included.
    """
    formats = info.get("formats") or []
    options: List[Dict] = []

    best_by_height: Dict[int, dict] = {}
    for f in formats:
        vcodec = f.get("vcodec") or "none"
        acodec = f.get("acodec") or "none"
        height = f.get("height")
        if vcodec == "none" or not height:
            continue

        if not ffmpeg_available and acodec == "none":
            continue

        ext = (f.get("ext") or "").lower()
        filesize = f.get("filesize") or f.get("filesize_approx") or 0
        score = (
            100 if (acodec != "none" and ext == "mp4") else 0,
            60 if acodec != "none" else 0,
            40 if ext == "mp4" else 0,
            int(f.get("tbr") or 0),
            filesize,
        )
        prev = best_by_height.get(height)
        if prev is None or score > prev["_score"]:
            best_by_height[height] = {**f, "_score": score}

    options.append(
        {
            "format_id": "best_auto",
            "label": "Best Available",
            "quality": "Auto",
            "ext": "mp4",
            "has_audio": True,
            "filesize_bytes": None,
            "audio_only": False,
        }
    )

    for height in sorted(best_by_height.keys(), reverse=True):
        if height < 144:
            continue
        f = best_by_height[height]
        ext = (f.get("ext") or "mp4").lower()
        filesize = f.get("filesize") or f.get("filesize_approx")
        acodec = f.get("acodec") or "none"

        if ffmpeg_available and acodec == "none":
            fmt_selector = f"{f['format_id']}+bestaudio/best[height<={height}]"
            out_ext = "mp4"
        else:
            fmt_selector = str(f["format_id"])
            out_ext = ext if ext in ("mp4", "webm", "mkv") else "mp4"

        label = f"{height}p"
        if height >= 2160:
            label = f"{height}p (4K)"
        elif height >= 1440:
            label = f"{height}p (2K)"
        elif height >= 1080:
            label = f"{height}p (Full HD)"
        elif height >= 720:
            label = f"{height}p (HD)"

        options.append(
            {
                "format_id": fmt_selector,
                "label": label,
                "quality": f"{height}p",
                "ext": out_ext,
                "has_audio": True,
                "filesize_bytes": int(filesize) if filesize else None,
                "audio_only": False,
            }
        )

    options.append(
        {
            "format_id": "bestaudio",
            "label": "Audio Only (MP3)" if ffmpeg_available else "Audio Only (M4A/WebM)",
            "quality": "Audio",
            "ext": "mp3" if ffmpeg_available else "m4a",
            "has_audio": True,
            "filesize_bytes": None,
            "audio_only": True,
        }
    )
    return options


def extract_video_info(url: str) -> Dict:
    """
    Fetch video metadata & available download qualities without saving anything to disk/DB.
    """
    clean_url = _validate_url(url)
    ffmpeg_available = _has_ffmpeg()

    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
        "socket_timeout": 20,
    }

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(clean_url, download=False)

    if not info:
        raise ValueError("Could not extract video information from this URL.")

    if info.get("_type") == "playlist" and info.get("entries"):
        first = next((e for e in info["entries"] if e), None)
        if first:
            info = first

    formats = _build_format_options(info, ffmpeg_available)
    duration_sec = info.get("duration")

    return {
        "url": clean_url,
        "title": info.get("title") or "Untitled Video",
        "thumbnail": info.get("thumbnail"),
        "duration": duration_sec,
        "duration_text": _format_duration(duration_sec),
        "uploader": info.get("uploader") or info.get("channel") or "",
        "platform": info.get("extractor_key") or info.get("extractor") or "Web",
        "view_count": info.get("view_count"),
        "ffmpeg_available": ffmpeg_available,
        "formats": formats,
    }


def _build_ydl_download_opts(
    temp_dir: str,
    format_id: Optional[str],
    audio_only: bool,
    ffmpeg_available: bool,
    progress_hooks: Optional[list] = None,
) -> dict:
    outtmpl = os.path.join(temp_dir, "%(title).90s.%(ext)s")
    safe_format_id = _validate_format_id(format_id)
    ydl_opts: dict = {
        "outtmpl": outtmpl,
        "quiet": True,
        "no_warnings": True,
        "noprogress": True,
        "noplaylist": True,
        "socket_timeout": 30,
        "retries": 3,
        "fragment_retries": 3,
        "max_filesize": _MAX_DOWNLOAD_BYTES,
    }
    if progress_hooks:
        ydl_opts["progress_hooks"] = progress_hooks

    if audio_only or safe_format_id == "bestaudio":
        if ffmpeg_available:
            ydl_opts["format"] = "bestaudio/best"
            ydl_opts["postprocessors"] = [
                {
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                    "preferredquality": "192",
                }
            ]
        else:
            ydl_opts["format"] = "bestaudio[ext=m4a]/bestaudio/best"
    elif not safe_format_id or safe_format_id == "best_auto":
        if ffmpeg_available:
            ydl_opts["format"] = "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best"
            ydl_opts["merge_output_format"] = "mp4"
        else:
            ydl_opts["format"] = "best[ext=mp4]/best"
    else:
        ydl_opts["format"] = safe_format_id
        if ffmpeg_available and "+" in safe_format_id:
            ydl_opts["merge_output_format"] = "mp4"
    return ydl_opts


def _run_download_job(
    job_id: str,
    url: str,
    format_id: Optional[str],
    audio_only: bool,
) -> None:
    ffmpeg_available = _has_ffmpeg()
    temp_dir = tempfile.mkdtemp(prefix=f"{FILE_PREFIX}_vid_")

    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if not job or job.get("cancelled"):
            cleanup_temp_dir(temp_dir)
            return
        job["temp_dir"] = temp_dir
        job["status"] = "starting"
        job["updated_at"] = time.time()

    def progress_hook(d: dict) -> None:
        with _JOBS_LOCK:
            j = _JOBS.get(job_id)
            if not j or j.get("cancelled"):
                raise DownloadCancelledError("Download cancelled by user.")

            state = d.get("status")
            if state == "downloading":
                downloaded = int(d.get("downloaded_bytes") or 0)
                total = int(d.get("total_bytes") or d.get("total_bytes_estimate") or 0)
                percent = round((downloaded / total) * 100, 1) if total > 0 else None
                j["status"] = "downloading"
                j["downloaded_bytes"] = downloaded
                j["total_bytes"] = total if total > 0 else None
                j["percent"] = min(99.9, percent) if percent is not None else None
                j["speed_text"] = _format_speed(d.get("speed"))
                j["eta_text"] = _format_eta(d.get("eta"))
                j["updated_at"] = time.time()
            elif state == "finished":
                j["status"] = "processing"
                j["percent"] = 100.0
                j["speed_text"] = ""
                j["eta_text"] = ""
                j["updated_at"] = time.time()

    try:
        ydl_opts = _build_ydl_download_opts(
            temp_dir=temp_dir,
            format_id=format_id,
            audio_only=audio_only,
            ffmpeg_available=ffmpeg_available,
            progress_hooks=[progress_hook],
        )

        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)

        with _JOBS_LOCK:
            j = _JOBS.get(job_id)
            if not j or j.get("cancelled"):
                raise DownloadCancelledError("Download cancelled by user.")

        files = [
            os.path.join(temp_dir, f)
            for f in os.listdir(temp_dir)
            if os.path.isfile(os.path.join(temp_dir, f)) and not f.endswith((".part", ".ytdl"))
        ]
        if not files:
            raise RuntimeError("Download finished but no output file was produced.")

        file_path = max(files, key=os.path.getsize)
        ext = os.path.splitext(file_path)[1].lower() or (".mp3" if audio_only else ".mp4")
        safe_title = _sanitize_filename(info.get("title") if isinstance(info, dict) else "video")
        download_filename = f"{safe_title}{ext}"
        file_size = os.path.getsize(file_path)

        media_type, _ = mimetypes.guess_type(file_path)
        if not media_type:
            media_type = "audio/mpeg" if ext == ".mp3" else "video/mp4"

        with _JOBS_LOCK:
            j = _JOBS.get(job_id)
            if not j or j.get("cancelled"):
                cleanup_temp_dir(temp_dir)
                return
            j["status"] = "ready"
            j["percent"] = 100.0
            j["downloaded_bytes"] = file_size
            j["total_bytes"] = file_size
            j["file_path"] = file_path
            j["filename"] = download_filename
            j["media_type"] = media_type
            j["speed_text"] = ""
            j["eta_text"] = ""
            j["updated_at"] = time.time()

    except DownloadCancelledError:
        cleanup_temp_dir(temp_dir)
        with _JOBS_LOCK:
            j = _JOBS.get(job_id)
            if j:
                j["status"] = "cancelled"
                j["temp_dir"] = None
                j["file_path"] = None
                j["updated_at"] = time.time()
    except Exception as exc:
        cleanup_temp_dir(temp_dir)
        with _JOBS_LOCK:
            j = _JOBS.get(job_id)
            if j:
                if j.get("cancelled"):
                    j["status"] = "cancelled"
                else:
                    j["status"] = "error"
                    j["error"] = str(exc)
                j["temp_dir"] = None
                j["file_path"] = None
                j["updated_at"] = time.time()


def start_download_job(
    url: str,
    format_id: Optional[str] = "best_auto",
    audio_only: bool = False,
) -> Dict:
    """Start an async background download job with live progress reporting & cancel support."""
    _prune_stale_jobs()
    clean_url = _validate_url(url)
    safe_format_id = _validate_format_id(format_id)
    with _JOBS_LOCK:
        active_count = sum(
            1 for j in _JOBS.values() if j.get("status") in ("starting", "downloading", "processing")
        )
        if active_count >= _MAX_CONCURRENT_JOBS:
            raise RuntimeError("Too many active downloads right now. Please wait a moment and try again.")
    job_id = uuid.uuid4().hex

    with _JOBS_LOCK:
        _JOBS[job_id] = {
            "job_id": job_id,
            "status": "starting",
            "percent": 0.0,
            "downloaded_bytes": 0,
            "total_bytes": None,
            "speed_text": "",
            "eta_text": "",
            "filename": None,
            "media_type": None,
            "file_path": None,
            "temp_dir": None,
            "error": None,
            "cancelled": False,
            "updated_at": time.time(),
        }

    thread = threading.Thread(
        target=_run_download_job,
        args=(job_id, clean_url, safe_format_id, audio_only),
        daemon=True,
    )
    thread.start()
    return {"job_id": job_id, "status": "starting"}


def get_job_status(job_id: str) -> Optional[Dict]:
    with _JOBS_LOCK:
        j = _JOBS.get(job_id)
        if not j:
            return None
        return {
            "job_id": j["job_id"],
            "status": j["status"],
            "percent": j["percent"],
            "downloaded_bytes": j["downloaded_bytes"],
            "total_bytes": j["total_bytes"],
            "speed_text": j["speed_text"],
            "eta_text": j["eta_text"],
            "filename": j["filename"],
            "error": j["error"],
        }


def cancel_download_job(job_id: str) -> bool:
    with _JOBS_LOCK:
        j = _JOBS.get(job_id)
        if not j:
            return False
        j["cancelled"] = True
        temp_dir = j.get("temp_dir")
        if j.get("status") in ("ready", "error", "cancelled") and temp_dir:
            cleanup_temp_dir(temp_dir)
            j["temp_dir"] = None
            j["file_path"] = None
        j["status"] = "cancelled"
        j["updated_at"] = time.time()
        return True


def pop_job_file(job_id: str) -> Optional[Tuple[str, str, str, str]]:
    """
    Retrieve the completed temp file details for streaming to the client.
    Returns (file_path, filename, media_type, temp_dir).
    """
    with _JOBS_LOCK:
        j = _JOBS.get(job_id)
        if not j or j.get("status") != "ready" or not j.get("file_path"):
            return None
        return (
            j["file_path"],
            j["filename"] or "video.mp4",
            j["media_type"] or "video/mp4",
            j["temp_dir"] or "",
        )


def finalize_job(job_id: str, temp_dir: str) -> None:
    """Remove temp directory and drop job metadata after streaming completes."""
    if temp_dir:
        cleanup_temp_dir(temp_dir)
    with _JOBS_LOCK:
        _JOBS.pop(job_id, None)


def download_video_to_temp(
    url: str,
    format_id: Optional[str] = "best_auto",
    audio_only: bool = False,
) -> Tuple[str, str, str, str]:
    """Direct synchronous download fallback (kept for compatibility)."""
    clean_url = _validate_url(url)
    ffmpeg_available = _has_ffmpeg()
    temp_dir = tempfile.mkdtemp(prefix=f"{FILE_PREFIX}_vid_")

    try:
        ydl_opts = _build_ydl_download_opts(
            temp_dir=temp_dir,
            format_id=format_id,
            audio_only=audio_only,
            ffmpeg_available=ffmpeg_available,
        )
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(clean_url, download=True)

        files = [
            os.path.join(temp_dir, f)
            for f in os.listdir(temp_dir)
            if os.path.isfile(os.path.join(temp_dir, f)) and not f.endswith((".part", ".ytdl"))
        ]
        if not files:
            raise RuntimeError("Download finished but no output file was produced.")

        file_path = max(files, key=os.path.getsize)
        ext = os.path.splitext(file_path)[1].lower() or (".mp3" if audio_only else ".mp4")
        safe_title = _sanitize_filename(info.get("title") if isinstance(info, dict) else "video")
        download_filename = f"{safe_title}{ext}"

        media_type, _ = mimetypes.guess_type(file_path)
        if not media_type:
            media_type = "audio/mpeg" if ext == ".mp3" else "video/mp4"

        return file_path, download_filename, media_type, temp_dir
    except Exception:
        shutil.rmtree(temp_dir, ignore_errors=True)
        raise


def cleanup_temp_dir(temp_dir: str) -> None:
    """Safely remove temporary download directory after streaming finishes."""
    try:
        shutil.rmtree(temp_dir, ignore_errors=True)
    except Exception:
        pass
