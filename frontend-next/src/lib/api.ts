import {
  QRCodeRecord,
  QRCodeCreatePayload,
  FolderRecord,
  BrandKitRecord,
  RoutingRule,
  ScanAnalytics,
  WorkspaceStats,
  AsciiGeneratePayload,
  AsciiGenerateResponse,
  AsciiRemoveBgResponse,
  VideoInfoResponse,
  VideoJobProgress,
} from "./types";

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "";

export const api = {
  // Live Preview Image
  async preview(payload: QRCodeCreatePayload): Promise<Blob> {
    const res = await fetch(`${BASE_URL}/api/qr/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("Preview generation failed");
    return res.blob();
  },

  // QR CRUD
  async getAllQrs(params?: {
    search?: string;
    qr_type?: string;
    folder_id?: number | null;
  }): Promise<QRCodeRecord[]> {
    const query = new URLSearchParams();
    if (params?.search) query.set("search", params.search);
    if (params?.qr_type && params.qr_type !== "all") query.set("qr_type", params.qr_type);
    if (params?.folder_id !== undefined && params?.folder_id !== null) {
      query.set("folder_id", params.folder_id.toString());
    }

    const res = await fetch(`${BASE_URL}/api/qr?${query.toString()}`);
    if (!res.ok) throw new Error("Failed to fetch QR codes");
    return res.json();
  },

  async getQr(id: number): Promise<QRCodeRecord> {
    const res = await fetch(`${BASE_URL}/api/qr/${id}`);
    if (!res.ok) throw new Error("Failed to fetch QR details");
    return res.json();
  },

  async createQr(payload: QRCodeCreatePayload): Promise<QRCodeRecord> {
    const res = await fetch(`${BASE_URL}/api/qr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error("Failed to create QR code");
    return res.json();
  },

  async updateQr(id: number, updates: Partial<QRCodeCreatePayload>): Promise<QRCodeRecord> {
    const res = await fetch(`${BASE_URL}/api/qr/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    if (!res.ok) throw new Error("Failed to update QR code");
    return res.json();
  },

  async deleteQr(id: number): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/api/qr/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Failed to delete QR code");
    return res.json();
  },

  // Analytics & Stats
  async getAnalytics(id: number): Promise<ScanAnalytics> {
    const res = await fetch(`${BASE_URL}/api/qr/${id}/analytics`);
    if (!res.ok) throw new Error("Failed to fetch analytics");
    return res.json();
  },

  async getWorkspaceStats(): Promise<WorkspaceStats> {
    const res = await fetch(`${BASE_URL}/api/stats`);
    if (!res.ok) throw new Error("Failed to fetch workspace stats");
    return res.json();
  },

  // Folders
  async getFolders(): Promise<FolderRecord[]> {
    const res = await fetch(`${BASE_URL}/api/folders`);
    if (!res.ok) throw new Error("Failed to fetch folders");
    return res.json();
  },

  async createFolder(name: string, color: string = "#3b82f6"): Promise<FolderRecord> {
    const res = await fetch(`${BASE_URL}/api/folders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color }),
    });
    if (!res.ok) throw new Error("Failed to create folder");
    return res.json();
  },

  async deleteFolder(id: number): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/api/folders/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Failed to delete folder");
    return res.json();
  },

  // Brand Kits
  async getBrandKits(): Promise<BrandKitRecord[]> {
    const res = await fetch(`${BASE_URL}/api/brand-kits`);
    if (!res.ok) throw new Error("Failed to fetch brand kits");
    return res.json();
  },

  async createBrandKit(data: Partial<BrandKitRecord>): Promise<BrandKitRecord> {
    const res = await fetch(`${BASE_URL}/api/brand-kits`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error("Failed to save brand kit");
    return res.json();
  },

  async deleteBrandKit(id: number): Promise<{ success: boolean }> {
    const res = await fetch(`${BASE_URL}/api/brand-kits/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Failed to delete brand kit");
    return res.json();
  },

  // Routing Rules
  async getRules(qrId: number): Promise<RoutingRule[]> {
    const res = await fetch(`${BASE_URL}/api/qr/${qrId}/rules`);
    if (!res.ok) throw new Error("Failed to fetch routing rules");
    return res.json();
  },

  async addRule(
    qrId: number,
    rule: Omit<RoutingRule, "id" | "qr_id" | "created_at">
  ): Promise<RoutingRule> {
    const res = await fetch(`${BASE_URL}/api/qr/${qrId}/rules`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(rule),
    });
    if (!res.ok) throw new Error("Failed to add routing rule");
    return res.json();
  },

  async createRule(
    qrId: number,
    rule: Omit<RoutingRule, "id" | "qr_id" | "created_at">
  ): Promise<RoutingRule> {
    return api.addRule(qrId, rule);
  },

  async deleteRule(first: number, second?: number): Promise<{ success: boolean }> {
    const ruleId = second !== undefined ? second : first;
    const res = await fetch(`${BASE_URL}/api/rules/${ruleId}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Failed to delete rule");
    return res.json();
  },

  // Bulk Generator
  async getBulkTemplate(): Promise<Blob> {
    const res = await fetch(`${BASE_URL}/api/qr/bulk/template`);
    if (!res.ok) throw new Error("Failed to download bulk template");
    return res.blob();
  },

  async generateBulkZip(
    file: File,
    options?: Partial<{
      folder_id: number | null;
      qr_type: string;
      fg_color: string;
      bg_color: string;
      dot_style: string;
      eye_frame: string;
      eye_ball: string;
    }>
  ): Promise<Blob> {
    const csv_text = await file.text();
    return api.bulkGenerate({
      csv_text,
      ...options,
    });
  },

  async bulkGenerate(payload: {
    csv_text: string;
    folder_id?: number | null;
    qr_type?: string;
    fg_color?: string;
    bg_color?: string;
    gradient_type?: string;
    fg_color_2?: string;
    dot_style?: string;
    eye_frame?: string;
    eye_ball?: string;
    eye_color?: string | null;
    error_correction?: string;
    margin?: number;
    size?: number;
  }): Promise<Blob> {
    const res = await fetch(`${BASE_URL}/api/qr/bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Bulk generation failed" }));
      throw new Error(err.detail || "Bulk generation failed");
    }
    return res.blob();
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

  // Stateless Video Downloader (zero DB persistence)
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

  // Stateless Video Downloader — Live progress & cancel support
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

  async downloadVideo(
    payload: {
      url: string;
      format_id?: string;
      audio_only?: boolean;
    },
    onProgress?: (progress: {
      phase: "preparing" | "downloading";
      loaded: number;
      total: number | null;
      percent: number | null;
    }) => void
  ): Promise<{ blob: Blob; filename: string }> {
    onProgress?.({ phase: "preparing", loaded: 0, total: null, percent: null });

    const res = await fetch(`${BASE_URL}/api/video/download`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Video download failed" }));
      throw new Error(err.detail || "Video download failed");
    }

    const headerName = res.headers.get("x-download-filename");
    const disp = res.headers.get("content-disposition") || "";
    const match = disp.match(/filename="?([^";]+)"?/i);
    const filename =
      headerName || (match ? match[1] : payload.audio_only ? "audio.mp3" : "video.mp4");

    const totalHeader = res.headers.get("content-length");
    const total = totalHeader ? parseInt(totalHeader, 10) : null;

    if (!res.body) {
      onProgress?.({ phase: "downloading", loaded: 0, total, percent: null });
      const blob = await res.blob();
      return { blob, filename };
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        const percent = total && total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : null;
        onProgress?.({ phase: "downloading", loaded, total, percent });
      }
    }

    const contentType = res.headers.get("content-type") || (payload.audio_only ? "audio/mpeg" : "video/mp4");
    const blob = new Blob(chunks as BlobPart[], { type: contentType });
    return { blob, filename };
  },
};

