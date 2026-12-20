import {
  QRCodeCreatePayload,
  AsciiGeneratePayload,
  AsciiGenerateResponse,
  AsciiRemoveBgResponse,
  BgRemoveResponse,
  ImageResizePayload,
  ImageResizeResponse,
  VideoInfoResponse,
  VideoJobProgress,
} from "./types";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "";

export const api = {
  // Stateless QR Live Preview
  async preview(payload: QRCodeCreatePayload): Promise<Blob> {
    const res = await fetch(`${BASE_URL}/api/qr/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("Preview generation failed");
    return res.blob();
  },

  // Stateless Bulk CSV -> ZIP Generator
  async getBulkTemplate(): Promise<Blob> {
    const res = await fetch(`${BASE_URL}/api/qr/bulk/template`);
    if (!res.ok) throw new Error("Failed to download bulk template");
    return res.blob();
  },

  async generateBulkZip(
    file: File,
    options?: Partial<{
      fg_color: string;
      bg_color: string;
      dot_style: string;
      eye_frame: string;
      eye_ball: string;
    }>
  ): Promise<Blob> {
    const csv_text = await file.text();
    const res = await fetch(`${BASE_URL}/api/qr/bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csv_text, ...options }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Bulk generation failed" }));
      throw new Error(err.detail || "Bulk generation failed");
    }
    return res.blob();
  },

  // Stateless Custom AxB Image Resizer & Target-KB Optimizer
  async resizeImage(payload: ImageResizePayload): Promise<ImageResizeResponse> {
    const res = await fetch(`${BASE_URL}/api/image/resize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Image resize failed" }));
      throw new Error(err.detail || "Image resize failed");
    }
    return res.json();
  },

  // Standalone Stateless AI Background Remover (transparent RGBA PNG)
  async removeBackground(
    image_data: string,
    options?: { model_name?: string; auto_crop?: boolean }
  ): Promise<BgRemoveResponse> {
    const res = await fetch(`${BASE_URL}/api/bg/remove`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image_data,
        model_name: options?.model_name ?? "birefnet-general",
        auto_crop: options?.auto_crop ?? false,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Background removal failed" }));
      throw new Error(err.detail || "Background removal failed");
    }
    return res.json();
  },

  // Stateless ASCII Art Studio (zero DB persistence)
  async removeAsciiBackground(
    image_data: string,
    options?: { model_name?: string; auto_crop?: boolean }
  ): Promise<AsciiRemoveBgResponse> {
    const res = await fetch(`${BASE_URL}/api/ascii/remove-bg`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image_data,
        model_name: options?.model_name ?? "birefnet-general",
        auto_crop: options?.auto_crop ?? true,
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Background removal failed" }));
      throw new Error(err.detail || "Background removal failed");
    }
    return res.json();
  },

  async generateAscii(payload: AsciiGeneratePayload): Promise<AsciiGenerateResponse> {
    const res = await fetch(`${BASE_URL}/api/ascii/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "ASCII generation failed" }));
      throw new Error(err.detail || "ASCII generation failed");
    }
    return res.json();
  },

  async exportAsciiPng(payload: AsciiGeneratePayload): Promise<Blob> {
    const res = await fetch(`${BASE_URL}/api/ascii/export/png`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "ASCII PNG export failed" }));
      throw new Error(err.detail || "ASCII PNG export failed");
    }
    return res.blob();
  },

  // Stateless Video Downloader — Live progress & cancel support
  async getVideoInfo(url: string): Promise<VideoInfoResponse> {
    const res = await fetch(`${BASE_URL}/api/video/info`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Could not fetch video info" }));
      throw new Error(err.detail || "Could not fetch video info");
    }
    return res.json();
  },

  async startVideoDownload(payload: {
    url: string;
    format_id?: string;
    audio_only?: boolean;
  }): Promise<{ job_id: string; status: string }> {
    const res = await fetch(`${BASE_URL}/api/video/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Could not start video download" }));
      throw new Error(err.detail || "Could not start video download");
    }
    return res.json();
  },

  async getVideoProgress(jobId: string): Promise<VideoJobProgress> {
    const res = await fetch(`${BASE_URL}/api/video/progress/${jobId}`, {
      cache: "no-store",
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Could not check download progress" }));
      throw new Error(err.detail || "Could not check download progress");
    }
    return res.json();
  },

  async cancelVideoDownload(jobId: string): Promise<void> {
    await fetch(`${BASE_URL}/api/video/cancel/${jobId}`, {
      method: "POST",
    }).catch(() => {});
  },

  getVideoFileUrl(jobId: string): string {
    return `${BASE_URL}/api/video/file/${jobId}`;
  },
};
