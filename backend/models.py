from typing import Optional
from pydantic import BaseModel, Field
from backend.brand import DEFAULT_QR_TITLE


class QRCodeCreateRequest(BaseModel):
    title: str = Field(default=DEFAULT_QR_TITLE, max_length=100)
    qr_type: str = Field(default="static", description="Stateless direct QR code")
    content_type: str = Field(
        default="url",
        description="'url', 'vcard', 'wifi', 'whatsapp', 'email', 'sms', 'maps', 'applink', or 'text'",
    )
    target_url: str = Field(..., min_length=1, description="Payload content to encode")

    # Visual styling
    fg_color: str = Field(default="#111827")
    bg_color: str = Field(default="#ffffff")
    gradient_type: str = Field(default="solid", description="'solid', 'horizontal', or 'radial'")
    fg_color_2: Optional[str] = Field(default="#3b82f6")
    dot_style: str = Field(
        default="rounded",
        description="'square', 'rounded', 'circle', 'gapped', 'gem', 'liquid'",
    )
    eye_frame: str = Field(default="square", description="'square', 'rounded', 'circle', 'leaf'")
    eye_ball: str = Field(default="square", description="'square', 'circle', 'diamond', 'leaf'")
    eye_color: Optional[str] = Field(default=None)

    error_correction: str = Field(default="H", description="'L', 'M', 'Q', or 'H'")
    margin: int = Field(default=2, ge=0, le=10)
    size: int = Field(default=800, ge=200, le=3000)

    # Branding & CTA Frame
    logo_type: str = Field(default="none")
    logo_data: Optional[str] = Field(default=None)
    frame_style: str = Field(default="none", description="'none', 'bottom_banner', 'top_banner', 'badge'")
    frame_text: Optional[str] = Field(default="SCAN ME", max_length=40)
    frame_color: Optional[str] = Field(default="#111827")


class BulkQRCreateRequest(BaseModel):
    csv_text: str = Field(..., description="CSV content containing title and destination target_url rows")
    fg_color: str = Field(default="#111827")
    bg_color: str = Field(default="#ffffff")
    gradient_type: str = Field(default="solid")
    fg_color_2: Optional[str] = Field(default="#3b82f6")
    dot_style: str = Field(default="rounded")
    eye_frame: str = Field(default="square")
    eye_ball: str = Field(default="square")
    eye_color: Optional[str] = Field(default=None)
    error_correction: str = Field(default="H")
    margin: int = Field(default=2)
    size: int = Field(default=800)


class AsciiGenerateRequest(BaseModel):
    image_data: str = Field(..., description="Base64 encoded image data URI (processed in RAM, never saved)")
    custom_name: Optional[str] = Field(default="", description="Optional name embedded once inside the subject")
    width: int = Field(default=130, ge=40, le=260, description="Character columns width (higher = sharper detail)")
    contrast: float = Field(default=1.25, ge=0.5, le=2.5)
    sharpness: float = Field(default=1.4, ge=0.5, le=3.0)
    invert: bool = Field(default=False, description="Invert luminance ramp (True for light canvas, False for dark canvas)")
    color_mode: bool = Field(default=False, description="Return colored pixel-tinted ASCII spans")
    bg_fill: str = Field(default="original", description="'original', 'white', 'black', or 'transparent'")
    preset: str = Field(default="original", description="'original', 'desktop' (2560x1440), 'tablet' (2048x2732), 'mobile' (1440x3120)")


class AsciiRemoveBgRequest(BaseModel):
    image_data: str = Field(..., description="Base64 encoded image data URI for stateless AI background removal")
    model_name: str = Field(default="birefnet-general", description="'birefnet-general' or 'isnet-general-use'")
    auto_crop: bool = Field(default=True, description="Trim excess empty margins around subject")


class VideoInfoRequest(BaseModel):
    url: str = Field(..., min_length=4, description="Public video URL (YouTube, Facebook, Instagram, TikTok, etc.)")


class VideoDownloadRequest(BaseModel):
    url: str = Field(..., min_length=4, description="Public video URL to download")
    format_id: Optional[str] = Field(default="best_auto", description="Format selector returned by /api/video/info")
    audio_only: bool = Field(default=False, description="Download audio only")
