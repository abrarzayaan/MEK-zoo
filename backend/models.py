import re
from typing import Optional
from pydantic import BaseModel, Field, field_validator
from backend.brand import DEFAULT_QR_TITLE

_HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
_TRANSPARENT_VALUES = {"transparent", "none", "rgba(0,0,0,0)", "rgba(0, 0, 0, 0)"}

# Approximate base64 overhead (~4/3x): 12 MB encoded ~ 9 MB raw image
MAX_IMAGE_DATA_LENGTH = 12 * 1024 * 1024
MAX_LOGO_DATA_LENGTH = 2 * 1024 * 1024
MAX_CSV_TEXT_LENGTH = 512 * 1024


def _validate_color(value: Optional[str], allow_transparent: bool = False) -> Optional[str]:
    if value is None:
        return None
    cleaned = value.strip()
    if allow_transparent and cleaned.lower() in _TRANSPARENT_VALUES:
        return "transparent"
    if not _HEX_COLOR_RE.match(cleaned):
        raise ValueError(f"Invalid color value: must be a hex color (e.g. #111827){' or transparent' if allow_transparent else ''}.")
    return cleaned


class QRCodeCreateRequest(BaseModel):
    title: str = Field(default=DEFAULT_QR_TITLE, max_length=100)
    qr_type: str = Field(default="static", max_length=20, description="Stateless direct QR code")
    content_type: str = Field(
        default="url",
        max_length=20,
        description="'url', 'vcard', 'wifi', 'whatsapp', 'email', 'sms', 'maps', 'applink', or 'text'",
    )
    target_url: str = Field(..., min_length=1, max_length=4096, description="Payload content to encode")

    # Visual styling
    fg_color: str = Field(default="#111827", max_length=32)
    bg_color: str = Field(default="#ffffff", max_length=32)
    gradient_type: str = Field(default="solid", max_length=20, description="'solid', 'horizontal', or 'radial'")
    fg_color_2: Optional[str] = Field(default="#3b82f6", max_length=32)
    dot_style: str = Field(
        default="rounded",
        max_length=20,
        description="'square', 'rounded', 'circle', 'gapped', 'classy', 'liquid'",
    )
    eye_frame: str = Field(default="square", max_length=20, description="'square', 'rounded', 'circle', 'leaf'")
    eye_ball: str = Field(default="square", max_length=20, description="'square', 'circle', 'diamond', 'leaf'")
    eye_color: Optional[str] = Field(default=None, max_length=32)

    error_correction: str = Field(default="H", max_length=1, description="'L', 'M', 'Q', or 'H'")
    margin: int = Field(default=2, ge=0, le=10)
    size: int = Field(default=800, ge=200, le=2400)

    # Branding & CTA Frame
    logo_type: str = Field(default="none", max_length=20)
    logo_data: Optional[str] = Field(default=None, max_length=MAX_LOGO_DATA_LENGTH)
    frame_style: str = Field(default="none", max_length=24, description="'none', 'bottom_banner', 'top_banner', 'badge'")
    frame_text: Optional[str] = Field(default="SCAN ME", max_length=40)
    frame_color: Optional[str] = Field(default="#111827", max_length=32)

    @field_validator("fg_color", "fg_color_2", "eye_color", "frame_color")
    @classmethod
    def check_solid_color(cls, v: Optional[str]) -> Optional[str]:
        return _validate_color(v, allow_transparent=False)

    @field_validator("bg_color")
    @classmethod
    def check_bg_color(cls, v: str) -> str:
        return _validate_color(v, allow_transparent=True) or "#ffffff"

    @field_validator("error_correction")
    @classmethod
    def check_ec(cls, v: str) -> str:
        upper = v.upper()
        if upper not in ("L", "M", "Q", "H"):
            raise ValueError("error_correction must be one of L, M, Q, H")
        return upper

    @field_validator("gradient_type")
    @classmethod
    def check_gradient(cls, v: str) -> str:
        low = v.lower()
        if low not in ("solid", "horizontal", "radial"):
            raise ValueError("gradient_type must be solid, horizontal, or radial")
        return low


class BulkQRCreateRequest(BaseModel):
    csv_text: str = Field(..., min_length=1, max_length=MAX_CSV_TEXT_LENGTH, description="CSV content containing title and destination target_url rows")
    fg_color: str = Field(default="#111827", max_length=32)
    bg_color: str = Field(default="#ffffff", max_length=32)
    gradient_type: str = Field(default="solid", max_length=20)
    fg_color_2: Optional[str] = Field(default="#3b82f6", max_length=32)
    dot_style: str = Field(default="rounded", max_length=20)
    eye_frame: str = Field(default="square", max_length=20)
    eye_ball: str = Field(default="square", max_length=20)
    eye_color: Optional[str] = Field(default=None, max_length=32)
    error_correction: str = Field(default="H", max_length=1)
    margin: int = Field(default=2, ge=0, le=10)
    size: int = Field(default=800, ge=200, le=2000)

    @field_validator("fg_color", "fg_color_2", "eye_color")
    @classmethod
    def check_solid_color(cls, v: Optional[str]) -> Optional[str]:
        return _validate_color(v, allow_transparent=False)

    @field_validator("bg_color")
    @classmethod
    def check_bg_color(cls, v: str) -> str:
        return _validate_color(v, allow_transparent=True) or "#ffffff"


class AsciiGenerateRequest(BaseModel):
    image_data: str = Field(..., min_length=10, max_length=MAX_IMAGE_DATA_LENGTH, description="Base64 encoded image data URI (processed in RAM, never saved)")
    custom_name: Optional[str] = Field(default="", max_length=60, description="Optional name embedded once inside the subject")
    width: int = Field(default=130, ge=40, le=260, description="Character columns width (higher = sharper detail)")
    contrast: float = Field(default=1.25, ge=0.5, le=2.5)
    sharpness: float = Field(default=1.4, ge=0.5, le=3.0)
    invert: bool = Field(default=False, description="Invert luminance ramp (True for light canvas, False for dark canvas)")
    color_mode: bool = Field(default=False, description="Return colored pixel-tinted ASCII spans")
    bg_fill: str = Field(default="original", max_length=20, description="'original', 'white', 'black', or 'transparent'")
    preset: str = Field(default="original", max_length=20, description="'original', 'desktop', 'tablet', 'mobile'")

    @field_validator("bg_fill")
    @classmethod
    def check_bg_fill(cls, v: str) -> str:
        low = v.lower()
        if low not in ("original", "white", "black", "transparent"):
            raise ValueError("Invalid bg_fill option")
        return low

    @field_validator("preset")
    @classmethod
    def check_preset(cls, v: str) -> str:
        low = v.lower()
        if low not in ("original", "desktop", "tablet", "mobile"):
            raise ValueError("Invalid preset option")
        return low


class AsciiRemoveBgRequest(BaseModel):
    image_data: str = Field(..., min_length=10, max_length=MAX_IMAGE_DATA_LENGTH, description="Base64 encoded image data URI for stateless AI background removal")
    model_name: str = Field(default="birefnet-general", max_length=40, description="'birefnet-general' or 'isnet-general-use'")
    auto_crop: bool = Field(default=True, description="Trim excess empty margins around subject")


class ImageResizeRequest(BaseModel):
    image_data: str = Field(..., min_length=10, max_length=16 * 1024 * 1024, description="Base64 image data URI")
    width: int = Field(..., ge=1, le=8000, description="Custom target width (A)")
    height: int = Field(..., ge=1, le=8000, description="Custom target height (B)")
    output_format: str = Field(default="jpeg", max_length=10, description="'jpeg', 'png', or 'webp'")
    fit_mode: str = Field(default="cover", max_length=16, description="'cover', 'contain', or 'stretch'")
    bg_color: str = Field(default="#ffffff", max_length=32, description="Fill color for contain mode or transparent->JPEG")
    quality: int = Field(default=95, ge=1, le=100, description="Output quality when not using target_kb")
    target_kb: Optional[float] = Field(default=None, ge=5, le=50000, description="Optional target max file size in KB")

    @field_validator("output_format")
    @classmethod
    def check_format(cls, v: str) -> str:
        low = v.strip().lower()
        if low == "jpg":
            low = "jpeg"
        if low not in ("jpeg", "png", "webp"):
            raise ValueError("output_format must be jpeg, png, or webp")
        return low

    @field_validator("fit_mode")
    @classmethod
    def check_fit(cls, v: str) -> str:
        low = v.strip().lower()
        if low not in ("cover", "contain", "stretch"):
            raise ValueError("fit_mode must be cover, contain, or stretch")
        return low

    @field_validator("bg_color")
    @classmethod
    def check_bg(cls, v: str) -> str:
        return _validate_color(v, allow_transparent=True) or "#ffffff"


class VideoInfoRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=2048, description="Public video URL (YouTube, Facebook, Instagram, TikTok, etc.)")


class VideoDownloadRequest(BaseModel):
    url: str = Field(..., min_length=4, max_length=2048, description="Public video URL to download")
    format_id: Optional[str] = Field(default="best_auto", max_length=128, description="Format selector returned by /api/video/info")
    audio_only: bool = Field(default=False, description="Download audio only")
