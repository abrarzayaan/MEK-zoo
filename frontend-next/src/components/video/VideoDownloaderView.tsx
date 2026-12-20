"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import {
  Download,
  Link2,
  Film,
  Music,
  Clock,
  User,
  Globe,
  Loader2,
  AlertCircle,
  ClipboardPaste,
  X,
  CheckCircle2,
  Ban,
  RotateCcw,
  Trash2,
  ArrowUp,
  ArrowRight,
  ListPlus,
  HardDrive,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { VideoFormatOption, VideoInfoResponse } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

const MAX_CONCURRENT_DOWNLOADS = 2;

const SUPPORTED_PLATFORMS = [
  "YouTube",
  "Instagram",
  "TikTok",
  "Facebook",
  "X",
  "Vimeo",
  "SoundCloud",
];

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatViews(views?: number | null): string {
  if (!views) return "";
  if (views >= 1_000_000) return `${(views / 1_000_000).toFixed(1)}M views`;
  if (views >= 1_000) return `${(views / 1_000).toFixed(1)}K views`;
  return `${views} views`;
}

function getQualityBadge(fmt: VideoFormatOption): string {
  if (fmt.audio_only) return "AUDIO";
  const q = fmt.quality.toLowerCase();
  if (q === "auto") return "AUTO";
  const num = parseInt(q, 10);
  if (!Number.isNaN(num)) {
    if (num >= 2160) return "4K";
    if (num >= 1440) return "2K";
    if (num >= 1080) return "FHD";
    if (num >= 720) return "HD";
  }
  return "SD";
}

type QueueItemStatus =
  | "queued"
  | "starting"
  | "downloading"
  | "processing"
  | "done"
  | "error"
  | "cancelled";

interface QueueItem {
  id: string;
  jobId: string | null;
  url: string;
  title: string;
  thumbnail?: string | null;
  platform: string;
  formatId: string;
  formatLabel: string;
  ext: string;
  audioOnly: boolean;
  status: QueueItemStatus;
  percent: number | null;
  downloadedBytes: number;
  totalBytes: number | null;
  speedText: string;
  etaText: string;
  error?: string | null;
  addedAt: number;
}

function isActiveStatus(status: QueueItemStatus): boolean {
  return status === "starting" || status === "downloading" || status === "processing";
}

export function VideoDownloaderView() {
  const [url, setUrl] = useState("");
  const [isFetching, setIsFetching] = useState(false);
  const [videoInfo, setVideoInfo] = useState<VideoInfoResponse | null>(null);
  const [mediaMode, setMediaMode] = useState<"video" | "audio">("video");
  const [error, setError] = useState<string | null>(null);
  const [queue, setQueue] = useState<QueueItem[]>([]);

  const pollersRef = useRef<Map<string, ReturnType<typeof setInterval>>>(new Map());
  const startingIdsRef = useRef<Set<string>>(new Set());
  const cancelledIdsRef = useRef<Set<string>>(new Set());
  const queueRef = useRef<QueueItem[]>([]);
  queueRef.current = queue;

  const clearPoller = useCallback((itemId: string) => {
    const timer = pollersRef.current.get(itemId);
    if (timer) {
      clearInterval(timer);
      pollersRef.current.delete(itemId);
    }
  }, []);

  useEffect(() => {
    const pollers = pollersRef.current;
    return () => {
      pollers.forEach((timer) => clearInterval(timer));
      pollers.clear();
    };
  }, []);

  const updateItem = useCallback((itemId: string, patch: Partial<QueueItem>) => {
    setQueue((prev) => prev.map((it) => (it.id === itemId ? { ...it, ...patch } : it)));
  }, []);

  const triggerBrowserFileDownload = useCallback((jobId: string, fallbackName: string) => {
    const fileUrl = `/api/video/file/${encodeURIComponent(jobId)}`;
    const link = document.createElement("a");
    link.href = fileUrl;
    link.download = fallbackName;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, []);

  const launchQueueItem = useCallback(
    async (item: QueueItem) => {
      if (startingIdsRef.current.has(item.id) || cancelledIdsRef.current.has(item.id)) {
        return;
      }
      startingIdsRef.current.add(item.id);
      updateItem(item.id, {
        status: "starting",
        percent: 0,
        error: null,
        speedText: "",
        etaText: "",
      });

      try {
        const { job_id } = await api.startVideoDownload({
          url: item.url,
          format_id: item.formatId,
          audio_only: item.audioOnly,
        });

        if (cancelledIdsRef.current.has(item.id)) {
          await api.cancelVideoDownload(job_id).catch(() => undefined);
          return;
        }

        updateItem(item.id, { jobId: job_id, status: "downloading" });

        const timer = setInterval(async () => {
          if (cancelledIdsRef.current.has(item.id)) {
            clearPoller(item.id);
            return;
          }
          try {
            const prog = await api.getVideoProgress(job_id);
            if (cancelledIdsRef.current.has(item.id)) {
              clearPoller(item.id);
              return;
            }

            if (prog.status === "ready") {
              clearPoller(item.id);
              const fallbackName = prog.filename || `${item.title}.${item.ext}`;
              updateItem(item.id, {
                status: "done",
                percent: 100,
                downloadedBytes: prog.downloaded_bytes ?? item.totalBytes ?? 0,
                totalBytes: prog.total_bytes ?? prog.downloaded_bytes ?? item.totalBytes,
                speedText: "",
                etaText: "",
              });
              triggerBrowserFileDownload(job_id, fallbackName);
              toast.success("Download ready", { description: item.title });
            } else if (prog.status === "error") {
              clearPoller(item.id);
              updateItem(item.id, {
                status: "error",
                error: prog.error || "Download failed",
                speedText: "",
                etaText: "",
              });
              toast.error("Download failed", {
                description: prog.error || item.title,
              });
            } else if (prog.status === "cancelled") {
              clearPoller(item.id);
              updateItem(item.id, { status: "cancelled", speedText: "", etaText: "" });
            } else {
              updateItem(item.id, {
                status:
                  prog.status === "processing"
                    ? "processing"
                    : prog.status === "starting"
                    ? "starting"
                    : "downloading",
                percent: prog.percent ?? null,
                downloadedBytes: prog.downloaded_bytes ?? 0,
                totalBytes: prog.total_bytes ?? null,
                speedText: prog.speed_text || "",
                etaText: prog.eta_text || "",
              });
            }
          } catch (pollErr: any) {
            const msg = String(pollErr?.message || "");
            if (msg.toLowerCase().includes("not found")) {
              clearPoller(item.id);
              updateItem(item.id, {
                status: "error",
                error: "Download session expired",
              });
            }
          }
        }, 900);

        pollersRef.current.set(item.id, timer);
      } catch (err: any) {
        if (!cancelledIdsRef.current.has(item.id)) {
          const msg = err?.message || "Could not start download";
          updateItem(item.id, { status: "error", error: msg });
          toast.error("Could not start download", { description: msg });
        }
      } finally {
        startingIdsRef.current.delete(item.id);
      }
    },
    [clearPoller, triggerBrowserFileDownload, updateItem]
  );

  // Automatic queue scheduler: keeps up to 2 downloads active concurrently
  useEffect(() => {
    const activeCount = queue.filter((it) => isActiveStatus(it.status)).length;
    const freeSlots = MAX_CONCURRENT_DOWNLOADS - activeCount;
    if (freeSlots <= 0) return;

    const nextItems = queue
      .filter((it) => it.status === "queued" && !startingIdsRef.current.has(it.id))
      .slice(0, freeSlots);

    for (const item of nextItems) {
      void launchQueueItem(item);
    }
  }, [queue, launchQueueItem]);

  const videoFormats = useMemo(
    () => (videoInfo?.formats || []).filter((f) => !f.audio_only),
    [videoInfo]
  );

  const audioFormats = useMemo(
    () => (videoInfo?.formats || []).filter((f) => f.audio_only),
    [videoInfo]
  );

  const displayedFormats = mediaMode === "video" ? videoFormats : audioFormats;

  const stats = useMemo(() => {
    let active = 0;
    let queued = 0;
    let finished = 0;
    for (const it of queue) {
      if (isActiveStatus(it.status)) active += 1;
      else if (it.status === "queued") queued += 1;
      else finished += 1;
    }
    return { active, queued, finished };
  }, [queue]);

  const queueFull = stats.active >= MAX_CONCURRENT_DOWNLOADS;

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text.trim());
        toast.success("Link pasted");
      }
    } catch {
      toast.info("Press Ctrl+V to paste your link");
    }
  };

  const handleFetchInfo = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanUrl = url.trim();
    if (!cleanUrl) {
      toast.error("Paste a link first");
      return;
    }
    if (!/^https?:\/\//i.test(cleanUrl)) {
      toast.error("URL must start with http:// or https://");
      return;
    }

    setIsFetching(true);
    setError(null);
    setVideoInfo(null);
    try {
      const info = await api.getVideoInfo(cleanUrl);
      setVideoInfo(info);
      setMediaMode("video");
      toast.success("Ready — pick a quality to download");
    } catch (err: any) {
      const msg = err?.message || "Could not fetch media details";
      setError(msg);
      toast.error(msg);
    } finally {
      setIsFetching(false);
    }
  };

  const enqueueFormat = (fmt: VideoFormatOption) => {
    if (!videoInfo) return;
    const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const willQueue = queueRef.current.filter((it) => isActiveStatus(it.status)).length >= MAX_CONCURRENT_DOWNLOADS;

    const newItem: QueueItem = {
      id: itemId,
      jobId: null,
      url: videoInfo.url,
      title: videoInfo.title,
      thumbnail: videoInfo.thumbnail,
      platform: videoInfo.platform,
      formatId: fmt.format_id,
      formatLabel: fmt.label,
      ext: fmt.ext,
      audioOnly: fmt.audio_only,
      status: "queued",
      percent: 0,
      downloadedBytes: 0,
      totalBytes: fmt.filesize_bytes ?? null,
      speedText: "",
      etaText: "",
      addedAt: Date.now(),
    };

    setQueue((prev) => [...prev, newItem]);
    toast[willQueue ? "info" : "success"](
      willQueue ? "Added to queue" : "Download started",
      { description: `${fmt.audio_only ? "Audio" : "Video"} • ${fmt.label}` }
    );
  };

  const handleCancelItem = async (item: QueueItem) => {
    cancelledIdsRef.current.add(item.id);
    clearPoller(item.id);
    updateItem(item.id, { status: "cancelled", speedText: "", etaText: "" });
    if (item.jobId) {
      await api.cancelVideoDownload(item.jobId).catch(() => undefined);
    }
    toast.info("Cancelled");
  };

  const handleRetryItem = (item: QueueItem) => {
    cancelledIdsRef.current.delete(item.id);
    updateItem(item.id, {
      status: "queued",
      jobId: null,
      percent: 0,
      downloadedBytes: 0,
      speedText: "",
      etaText: "",
      error: null,
    });
  };

  const handleRemoveItem = async (item: QueueItem) => {
    if (isActiveStatus(item.status)) {
      cancelledIdsRef.current.add(item.id);
      clearPoller(item.id);
      if (item.jobId) {
        await api.cancelVideoDownload(item.jobId).catch(() => undefined);
      }
    }
    setQueue((prev) => prev.filter((it) => it.id !== item.id));
  };

  const handleMoveUp = (itemId: string) => {
    setQueue((prev) => {
      const idx = prev.findIndex((it) => it.id === itemId);
      if (idx <= 0) return prev;
      let targetIdx = idx - 1;
      while (targetIdx >= 0 && prev[targetIdx].status !== "queued") targetIdx -= 1;
      if (targetIdx < 0) return prev;
      const copy = [...prev];
      const temp = copy[targetIdx];
      copy[targetIdx] = copy[idx];
      copy[idx] = temp;
      return copy;
    });
  };

  const handleClearFinished = () => {
    setQueue((prev) =>
      prev.filter((it) => it.status !== "done" && it.status !== "cancelled" && it.status !== "error")
    );
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8 py-1 sm:py-3">
      {/* Minimal Open Hero + Search Bar */}
      <section className="text-center space-y-4 sm:space-y-5">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
            Video &amp; Audio Downloader
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted max-w-lg mx-auto">
            Paste a link, pick your exact quality, and download — up to 2 at once with automatic queue.
          </p>
        </div>

        <form onSubmit={handleFetchInfo} className="max-w-2xl mx-auto">
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-0 sm:bg-surface sm:border sm:border-line sm:rounded-2xl sm:p-1.5 sm:focus-within:border-emerald-500/60 sm:focus-within:ring-2 sm:focus-within:ring-emerald-500/20 transition-all shadow-card">
            <div className="relative flex-1 flex items-center bg-surface border border-line rounded-xl sm:bg-transparent sm:border-0 sm:rounded-none">
              <Link2 className="ml-3.5 h-4 w-4 text-ink-muted shrink-0" />
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://youtube.com/watch?v=..."
                className="w-full h-12 sm:h-11 bg-transparent px-3 pr-20 text-sm text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <div className="absolute right-2 flex items-center gap-1">
                {url ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUrl("");
                      setError(null);
                    }}
                    className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-elevated transition-colors"
                    title="Clear"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handlePaste}
                    className="h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink bg-elevated/80 hover:bg-elevated transition-colors"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span>Paste</span>
                  </button>
                )}
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              disabled={isFetching}
              rightIcon={
                isFetching ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )
              }
              className="h-11 px-5 rounded-xl shrink-0 w-full sm:w-auto"
            >
              {isFetching ? "Fetching" : "Get Formats"}
            </Button>
          </div>
        </form>

        {/* Quiet platform strip when idle */}
        {!videoInfo && !error && (
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] text-ink-muted">
            {SUPPORTED_PLATFORMS.map((p, i) => (
              <React.Fragment key={p}>
                <span>{p}</span>
                {i < SUPPORTED_PLATFORMS.length - 1 && (
                  <span className="text-line-strong hidden sm:inline">•</span>
                )}
              </React.Fragment>
            ))}
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="max-w-2xl mx-auto flex items-start gap-2.5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-left text-xs sm:text-sm text-red-300">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span className="flex-1">{error}</span>
          </div>
        )}
      </section>

      {/* Clean Fetched Media + One-Click Quality Table */}
      {videoInfo && (
        <section className="bg-surface border border-line rounded-2xl overflow-hidden shadow-card">
          {/* Media Header */}
          <div className="p-4 sm:p-5 flex flex-col sm:flex-row gap-4 border-b border-line bg-canvas/40">
            <div className="relative aspect-video w-full sm:w-48 shrink-0 rounded-xl overflow-hidden bg-elevated border border-line">
              {videoInfo.thumbnail ? (
                <img
                  src={videoInfo.thumbnail}
                  alt={videoInfo.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-ink-muted">
                  <Film className="h-8 w-8" />
                </div>
              )}
              {videoInfo.duration_text && (
                <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-zinc-950/85 text-[10px] font-mono text-zinc-100">
                  {videoInfo.duration_text}
                </span>
              )}
            </div>

            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400">
                    <Globe className="h-3 w-3" />
                    <span>{videoInfo.platform}</span>
                  </div>
                  <h2 className="text-sm sm:text-base font-semibold text-ink line-clamp-2 leading-snug">
                    {videoInfo.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setVideoInfo(null)}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-elevated transition-colors shrink-0"
                  title="Dismiss"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                {videoInfo.uploader && (
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3 w-3" />
                    <span className="truncate max-w-[180px]">{videoInfo.uploader}</span>
                  </span>
                )}
                {videoInfo.view_count ? (
                  <span>{formatViews(videoInfo.view_count)}</span>
                ) : null}
                {videoInfo.duration_text ? (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {videoInfo.duration_text}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Underline Video / Audio Tabs */}
          <div className="px-4 sm:px-5 border-b border-line flex items-center justify-between gap-4">
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setMediaMode("video")}
                className={cn(
                  "relative flex items-center gap-1.5 py-3 text-xs sm:text-sm font-medium transition-colors",
                  mediaMode === "video" ? "text-ink" : "text-ink-muted hover:text-ink-secondary"
                )}
              >
                <Film className="h-4 w-4" />
                <span>Video</span>
                <span className="text-[11px] text-ink-muted">({videoFormats.length})</span>
                {mediaMode === "video" && (
                  <span className="absolute bottom-0 inset-x-0 h-0.5 bg-emerald-500 rounded-full" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setMediaMode("audio")}
                className={cn(
                  "relative flex items-center gap-1.5 py-3 text-xs sm:text-sm font-medium transition-colors",
                  mediaMode === "audio" ? "text-ink" : "text-ink-muted hover:text-ink-secondary"
                )}
              >
                <Music className="h-4 w-4" />
                <span>Audio</span>
                <span className="text-[11px] text-ink-muted">({audioFormats.length})</span>
                {mediaMode === "audio" && (
                  <span className="absolute bottom-0 inset-x-0 h-0.5 bg-emerald-500 rounded-full" />
                )}
              </button>
            </div>

            {queueFull && (
              <span className="text-[11px] text-amber-300 hidden sm:inline">
                2/2 active — new picks will queue
              </span>
            )}
          </div>

          {/* One-Click Quality Rows */}
          <div className="divide-y divide-line">
            {displayedFormats.map((fmt) => {
              const badge = getQualityBadge(fmt);
              const sizeStr = formatBytes(fmt.filesize_bytes);
              return (
                <div
                  key={fmt.format_id}
                  className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-canvas/50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={cn(
                        "w-12 text-center py-1 rounded-lg text-[10px] font-bold tracking-wide shrink-0 border",
                        fmt.audio_only
                          ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/25"
                          : badge === "4K" || badge === "2K"
                          ? "bg-purple-500/10 text-purple-300 border-purple-500/25"
                          : badge === "FHD" || badge === "HD"
                          ? "bg-sky-500/10 text-sky-300 border-sky-500/25"
                          : "bg-elevated text-ink-secondary border-line"
                      )}
                    >
                      {badge}
                    </span>

                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-ink truncate">
                        {fmt.label}
                      </p>
                      <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                        <span className="uppercase font-mono">{fmt.ext}</span>
                        {sizeStr && (
                          <>
                            <span>•</span>
                            <span className="inline-flex items-center gap-1">
                              <HardDrive className="h-3 w-3" />
                              ~{sizeStr}
                            </span>
                          </>
                        )}
                        {!sizeStr && fmt.audio_only && (
                          <>
                            <span>•</span>
                            <span>{videoInfo.ffmpeg_available ? "192 kbps" : "Original"}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <Button
                    variant={queueFull ? "outline" : "secondary"}
                    size="sm"
                    onClick={() => enqueueFormat(fmt)}
                    leftIcon={
                      queueFull ? (
                        <ListPlus className="h-3.5 w-3.5" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )
                    }
                    className="h-9 px-3.5 shrink-0 hover:bg-emerald-500 hover:text-zinc-950 hover:border-emerald-500 transition-colors"
                  >
                    {queueFull ? "Queue" : "Download"}
                  </Button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Active Downloads & Auto Queue */}
      {queue.length > 0 && (
        <section className="bg-surface border border-line rounded-2xl overflow-hidden shadow-card">
          <div className="px-4 sm:px-5 py-3 border-b border-line flex items-center justify-between gap-2 bg-canvas/40">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-semibold text-ink">Downloads</h3>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-medium">
                {stats.active}/{MAX_CONCURRENT_DOWNLOADS} active
              </span>
              {stats.queued > 0 && (
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 font-medium">
                  {stats.queued} queued
                </span>
              )}
            </div>

            {stats.finished > 0 && (
              <button
                type="button"
                onClick={handleClearFinished}
                className="text-xs text-ink-muted hover:text-ink inline-flex items-center gap-1 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear done</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-line">
            {queue.map((item, idx) => {
              const active = isActiveStatus(item.status);
              const pct =
                item.status === "done"
                  ? 100
                  : item.percent !== null
                  ? Math.max(0, Math.min(100, item.percent))
                  : null;

              return (
                <div key={item.id} className="px-4 sm:px-5 py-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-9 w-9 rounded-lg bg-elevated border border-line flex items-center justify-center shrink-0">
                        {item.status === "done" ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : item.status === "error" ? (
                          <AlertCircle className="h-4 w-4 text-red-400" />
                        ) : item.audioOnly ? (
                          <Music className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Film className="h-4 w-4 text-sky-400" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-medium text-ink truncate">
                          {item.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted">
                          <span>
                            {item.formatLabel} • {item.ext.toUpperCase()}
                          </span>
                          <span>•</span>
                          <span
                            className={cn(
                              item.status === "done"
                                ? "text-emerald-400"
                                : item.status === "error"
                                ? "text-red-400"
                                : item.status === "queued"
                                ? "text-amber-300"
                                : active
                                ? "text-emerald-300"
                                : "text-ink-muted"
                            )}
                          >
                            {item.status === "queued" && `Queued #${idx + 1}`}
                            {item.status === "starting" && "Starting..."}
                            {item.status === "downloading" &&
                              (pct !== null ? `${pct.toFixed(1)}%` : "Downloading...")}
                            {item.status === "processing" && "Finalizing..."}
                            {item.status === "done" && "Completed"}
                            {item.status === "cancelled" && "Cancelled"}
                            {item.status === "error" && (item.error || "Failed")}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {item.status === "queued" && (
                        <button
                          type="button"
                          onClick={() => handleMoveUp(item.id)}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-elevated transition-colors"
                          title="Move up"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {active && (
                        <button
                          type="button"
                          onClick={() => handleCancelItem(item)}
                          className="h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-medium text-red-300 hover:bg-red-500/15 transition-colors"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Cancel</span>
                        </button>
                      )}
                      {(item.status === "error" || item.status === "cancelled") && (
                        <button
                          type="button"
                          onClick={() => handleRetryItem(item)}
                          className="h-8 px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/15 transition-colors"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Retry</span>
                        </button>
                      )}
                      {!active && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item)}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink hover:bg-elevated transition-colors"
                          title="Remove"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {active && (
                    <div className="space-y-1 pl-12">
                      <div className="h-1.5 w-full rounded-full bg-elevated overflow-hidden">
                        {pct !== null ? (
                          <div
                            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        ) : (
                          <div className="h-full w-1/3 rounded-full bg-emerald-500 animate-pulse" />
                        )}
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono text-ink-muted">
                        <span>
                          {formatBytes(item.downloadedBytes)}
                          {item.totalBytes ? ` / ${formatBytes(item.totalBytes)}` : ""}
                        </span>
                        <span className="flex items-center gap-2">
                          {item.speedText && <span>{item.speedText}</span>}
                          {item.etaText && <span>ETA {item.etaText}</span>}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
