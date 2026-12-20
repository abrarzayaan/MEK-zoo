export type QRType = "dynamic" | "static";

export type ContentType =
  | "url"
  | "vcard"
  | "wifi"
  | "whatsapp"
  | "email"
  | "sms"
  | "maps"
  | "applink"
  | "text";

export type GradientType = "solid" | "horizontal" | "radial";
export type DotStyle = "rounded" | "circle" | "gem" | "liquid" | "gapped" | "square";
export type EyeFrame = "square" | "rounded" | "circle" | "leaf";
export type EyeBall = "square" | "circle" | "diamond" | "leaf";
export type FrameStyle = "none" | "bottom_banner" | "top_banner" | "badge";

export interface QRCodeRecord {
  id: number;
  short_code: string;
  title: string;
  qr_type: QRType;
  content_type: ContentType;
  target_url: string;
  dynamic_url?: string;
  fg_color: string;
  bg_color: string;
  gradient_type: GradientType;
  fg_color_2?: string;
  dot_style: DotStyle;
  eye_frame: EyeFrame;
  eye_ball: EyeBall;
  eye_color?: string | null;
  error_correction: "L" | "M" | "Q" | "H";
  margin: number;
  size: number;
  logo_type?: string;
  logo_data?: string | null;
  frame_style: FrameStyle;
  frame_text?: string;
  frame_color?: string;
  folder_id?: number | null;
  is_password_protected?: boolean;
  scan_limit?: number | null;
  expires_at?: string | null;
  scan_count: number;
  rules_count?: number;
  created_at: string;
  updated_at: string;
}

export interface QRCodeCreatePayload {
  title: string;
  qr_type: QRType;
  content_type: ContentType;
  target_url: string;
  fg_color: string;
  bg_color: string;
  gradient_type: GradientType;
  fg_color_2?: string;
  dot_style: DotStyle;
  eye_frame: EyeFrame;
  eye_ball: EyeBall;
  eye_color?: string | null;
  error_correction: "L" | "M" | "Q" | "H";
  margin: number;
  size: number;
  logo_type?: string;
  logo_data?: string | null;
  frame_style: FrameStyle;
  frame_text?: string;
  frame_color?: string;
  folder_id?: number | null;
  password?: string | null;
  scan_limit?: number | null;
  expires_at?: string | null;
}

export interface FolderRecord {
  id: number;
  name: string;
  color: string;
  qr_count: number;
  created_at: string;
  updated_at: string;
}

export interface BrandKitRecord {
  id: number;
  name: string;
  fg_color: string;
  bg_color: string;
  gradient_type: GradientType;
  fg_color_2?: string;
  dot_style: DotStyle;
  eye_frame: EyeFrame;
  eye_ball: EyeBall;
  eye_color?: string | null;
  logo_data?: string | null;
  created_at: string;
}

export interface RoutingRule {
  id: number;
  qr_id: number;
  rule_type: "os" | "time" | "date";
  condition_key: string;
  condition_value: string;
  redirect_url: string;
  priority: number;
  is_active: boolean;
  created_at: string;
}

export interface HourlyStat {
  hour: string;
  count: number;
}

export interface TopLocation {
  country?: string;
  city?: string;
  count: number;
}

export interface ScanLog {
  id: number;
  qr_id: number;
  scanned_at: string;
  ip_address?: string;
  device_type?: string;
  os_name?: string;
  browser_name?: string;
  country?: string;
  city?: string;
  user_agent?: string;
}

export interface ScanAnalytics {
  total_scans: number;
  unique_scans: number;
  mobile_percentage: number;
  peak_hour: string;
  hourly_breakdown: HourlyStat[];
  recent_scans: ScanLog[];
  device_breakdown: Record<string, number>;
  os_breakdown: Record<string, number>;
  browser_breakdown: Record<string, number>;
  country_breakdown: Record<string, number>;
  top_countries: TopLocation[];
  top_cities: TopLocation[];
}

export interface WorkspaceStats {
  total_qrs: number;
  total_scans: number;
  unique_scans: number;
  dynamic_qrs: number;
  top_qr_title: string;
  top_qr_scans: number;
}

export type AsciiBgFill = "original" | "transparent" | "white" | "black";
export type AsciiExportPreset = "original" | "desktop" | "tablet" | "mobile";

export interface AsciiGeneratePayload {
  image_data: string;
  custom_name?: string;
  width?: number;
  contrast?: number;
  sharpness?: number;
  invert?: boolean;
  color_mode?: boolean;
  bg_fill?: AsciiBgFill;
  preset?: AsciiExportPreset;
}

export interface AsciiRemoveBgResponse {
  cutout_data_url: string;
  white_bg_data_url: string;
  dark_bg_data_url: string;
  width: number;
  height: number;
  size_bytes: number;
  processing_ms: number;
}

export interface BgRemoveResponse {
  transparent_data_url: string;
  model_used: string;
  width: number;
  height: number;
  size_bytes: number;
  processing_ms: number;
}

export type ImageOutputFormat = "jpeg" | "png" | "webp";
export type ImageFitMode = "cover" | "contain" | "stretch";

export interface ImageResizePayload {
  image_data: string;
  width: number;
  height: number;
  output_format: ImageOutputFormat;
  fit_mode: ImageFitMode;
  bg_color?: string;
  quality?: number;
  target_kb?: number | null;
}

export interface ImageResizeResponse {
  image_data_url: string;
  format: ImageOutputFormat;
  ext: string;
  mime_type: string;
  width: number;
  height: number;
  original_width: number;
  original_height: number;
  size_bytes: number;
  quality_used: number;
  target_kb?: number | null;
  target_met: boolean;
  processing_ms: number;
}

export interface AsciiGenerateResponse {
  ascii_text: string;
  colored_rows?: [string, string][][] | null;
  cols: number;
  rows: number;
  original_width: number;
  original_height: number;
  charset: string[];
  name_chars: string[];
  signature?: string;
  signature_pos?: { row: number; col: number } | null;
  processing_ms: number;
}

export interface VideoFormatOption {
  format_id: string;
  label: string;
  quality: string;
  ext: string;
  has_audio: boolean;
  filesize_bytes?: number | null;
  audio_only: boolean;
}

export interface VideoInfoResponse {
  url: string;
  title: string;
  thumbnail?: string | null;
  duration?: number | null;
  duration_text: string;
  uploader: string;
  platform: string;
  view_count?: number | null;
  ffmpeg_available: boolean;
  formats: VideoFormatOption[];
}

export interface VideoJobProgress {
  job_id: string;
  status: "starting" | "downloading" | "processing" | "ready" | "cancelled" | "error";
  percent: number | null;
  downloaded_bytes: number;
  total_bytes: number | null;
  speed_text: string;
  eta_text: string;
  filename?: string | null;
  error?: string | null;
}

