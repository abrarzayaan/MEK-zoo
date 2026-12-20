"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Download,
  Link2,
  Film,
  Music,
  Clock,
  User,
  Globe,
  ShieldCheck,
  Search,
  Loader2,
  AlertCircle,
  ClipboardPaste,
  X,
  CheckCircle2,
  Ban,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { VideoFormatOption, VideoInfoResponse } from "@/lib/types";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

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

interface DownloadBannerState {
  jobId: string;
  label: string;
  status: "starting" | "downloading" | "processing" | "done" | "cancelled";
  percent: number | null;
  downloadedBytes: number;
  totalBytes: number | null;
  speedText: string;
  etaText: string;
  filename?: string;
}

export function VideoDownloaderView() {
  const [url, setUrl] = useState("");
  const [isFetching, setIsFetching] = useState(false);
  const [videoInfo, setVideoInfo] = useState<VideoInfoResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadStatus, setDownloadStatus] = useState<DownloadBannerState | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeJobIdRef = useRef<string | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopPolling();
    };
  }, []);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUrl(text.trim());
        toast.success("Link pasted from clipboard");
      }
    } catch {
      toast.info("Press Ctrl+V to paste your video link");
    }
  };

  const handleFetchInfo = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanUrl = url.trim();
    if (!cleanUrl) {
      toast.error("Please paste a video URL first");
      return;
    }
    if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
      toast.error("URL must start with http:// or https://");
      return;
    }

    stopPolling();
    setIsFetching(true);
    setError(null);
    setVideoInfo(null);
    setDownloadStatus(null);
    try {
      const info = await api.getVideoInfo(cleanUrl);
      setVideoInfo(info);
      toast.success("Video details loaded!");
    } catch (err: any) {
      const msg = err?.message || "Could not fetch video details";
      setError(msg);
      toast.error(msg);
    } finally {
      setIsFetching(false);
    }
  };

  const handleCancelDownload = async () => {
    const jobId = activeJobIdRef.current;
    stopPolling();
    setIsCancelling(true);
    try {
      if (jobId) {
        await api.cancelVideoDownload(jobId);
      }
      setDownloadStatus((prev) =>
        prev
          ? {
              ...prev,
              status: "cancelled",
              speedText: "",
              etaText: "",
            }
          : null
      );
      toast.info("Download cancelled", { id: "video-dl-toast" });
    } finally {
      activeJobIdRef.current = null;
      setDownloadingId(null);
      setIsCancelling(false);
    }
  };

  const handleDownload = async (fmt: VideoFormatOption) => {
    if (!videoInfo || downloadingId) return;
    stopPolling();
    setError(null);
    setDownloadingId(fmt.format_id);

    toast.loading(`Starting download: ${fmt.label}...`, {
      id: "video-dl-toast",
      description: "Connecting to video source...",
    });

    try {
      const { job_id } = await api.startVideoDownload({
        url: videoInfo.url,
        format_id: fmt.format_id,
        audio_only: fmt.audio_only,
      });

      activeJobIdRef.current = job_id;
      setDownloadStatus({
        jobId: job_id,
        label: fmt.label,
        status: "starting",
        percent: 0,
        downloadedBytes: 0,
        totalBytes: fmt.filesize_bytes ?? null,
        speedText: "",
        etaText: "",
      });

      pollTimerRef.current = setInterval(async () => {
        if (activeJobIdRef.current !== job_id) {
          stopPolling();
          return;
        }
        try {
          const p = await api.getVideoProgress(job_id);

          if (p.status === "starting" || p.status === "downloading" || p.status === "processing") {
            setDownloadStatus({
              jobId: job_id,
              label: fmt.label,
              status: p.status,
              percent: p.percent,
              downloadedBytes: p.downloaded_bytes,
              totalBytes: p.total_bytes,
              speedText: p.speed_text,
              etaText: p.eta_text,
            });
          } else if (p.status === "ready") {
            stopPolling();
            const safeName = p.filename || (fmt.audio_only ? "audio.mp3" : "video.mp4");

            // Trigger direct browser file download from backend stream
            const link = document.createElement("a");
            link.href = api.getVideoFileUrl(job_id);
            link.download = safeName;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            activeJobIdRef.current = null;
            setDownloadingId(null);
            setDownloadStatus({
              jobId: job_id,
              label: fmt.label,
              status: "done",
              percent: 100,
              downloadedBytes: p.downloaded_bytes,
              totalBytes: p.total_bytes,
              speedText: "",
              etaText: "",
              filename: safeName,
            });
            toast.success(`Download started in browser: ${safeName}`, {
              id: "video-dl-toast",
            });
          } else if (p.status === "cancelled") {
            stopPolling();
            activeJobIdRef.current = null;
            setDownloadingId(null);
            setDownloadStatus((prev) =>
              prev ? { ...prev, status: "cancelled", speedText: "", etaText: "" } : null
            );
            toast.info("Download cancelled", { id: "video-dl-toast" });
          } else if (p.status === "error") {
            stopPolling();
            activeJobIdRef.current = null;
            setDownloadingId(null);
            setDownloadStatus(null);
            const msg = p.error || "Video download failed";
            setError(msg);
            toast.error(msg, { id: "video-dl-toast" });
          }
        } catch (pollErr: any) {
          stopPolling();
          activeJobIdRef.current = null;
          setDownloadingId(null);
          const msg = pollErr?.message || "Lost connection while tracking download";
          setError(msg);
          toast.error(msg, { id: "video-dl-toast" });
        }
      }, 500);
    } catch (err: any) {
      activeJobIdRef.current = null;
      setDownloadingId(null);
      setDownloadStatus(null);
      const msg = err?.message || "Could not start video download";
      setError(msg);
      toast.error(msg, { id: "video-dl-toast" });
    }
  };

  const clearAll = () => {
    if (activeJobIdRef.current) {
      handleCancelDownload();
    }
    setUrl("");
    setVideoInfo(null);
    setError(null);
    setDownloadStatus(null);
  };

  const isActiveDownload =
    downloadStatus !== null &&
    (downloadStatus.status === "starting" ||
      downloadStatus.status === "downloading" ||
      downloadStatus.status === "processing");

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-ink tracking-tight">Video Downloader</h1>
            <Badge variant="success">
              <ShieldCheck className="h-3 w-3" />
              Stateless • Auto-Cleaned
            </Badge>
          </div>
          <p className="text-xs text-ink-muted mt-1">
            Paste any public link from YouTube, Facebook, Instagram, TikTok, X, or 1000+ sites with live download progress and instant cancel.
          </p>
        </div>
      </div>

      {/* URL Input Card */}
      <Card>
        <CardContent className="p-4 sm:p-6">
          <form onSubmit={handleFetchInfo} autoComplete="off" className="space-y-3">
            <Label htmlFor="video-url-input">Video URL</Label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Link2 className="h-4 w-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  id="video-url-input"
                  name="video_url_no_autofill"
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  data-lpignore="true"
                  data-form-type="other"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... or any video link"
                  className="pl-10 pr-20 font-mono text-xs sm:text-sm"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {url ? (
                    <button
                      type="button"
                      onClick={clearAll}
                      className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-elevated transition-colors"
                      title="Clear URL"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handlePaste}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-elevated hover:bg-line text-[11px] font-medium text-ink-secondary hover:text-ink transition-colors"
                      title="Paste from clipboard"
                    >
                      <ClipboardPaste className="h-3 w-3" />
                      <span>Paste</span>
                    </button>
                  )}
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={isFetching}
                leftIcon={<Search className="h-4 w-4" />}
                className="h-10 sm:w-auto w-full shrink-0"
              >
                {isFetching ? "Fetching..." : "Fetch Video"}
              </Button>
            </div>
          </form>

          {/* Supported platforms chips */}
          <div className="flex flex-wrap items-center gap-1.5 mt-4 pt-3 border-t border-line">
            <span className="text-[11px] text-ink-muted mr-1">Supports:</span>
            {["YouTube", "Facebook", "Instagram", "TikTok", "X / Twitter", "Reddit", "Vimeo"].map(
              (site) => (
                <Badge key={site} variant="outline" className="text-[10px]">
                  {site}
                </Badge>
              )
            )}
          </div>
        </CardContent>
      </Card>

      {/* Error State */}
      {error && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-red-500/10 border border-red-500/25 text-xs text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
          <div className="space-y-0.5">
            <p className="font-semibold text-red-200">Could not load this video</p>
            <p className="text-red-300/90 break-words">{error}</p>
          </div>
        </div>
      )}

      {/* Video Info & Format Picker */}
      {videoInfo && (
        <Card className="overflow-hidden">
          <CardContent className="p-4 sm:p-6 space-y-5">
            {/* Metadata Header */}
            <div className="flex flex-col sm:flex-row gap-4">
              {videoInfo.thumbnail ? (
                <div className="sm:w-60 aspect-video rounded-xl overflow-hidden border border-line bg-canvas shrink-0">
                  <img
                    src={videoInfo.thumbnail}
                    alt={videoInfo.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="sm:w-60 aspect-video rounded-xl border border-line bg-canvas shrink-0 flex items-center justify-center text-ink-muted">
                  <Film className="h-8 w-8" />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="info">
                    <Globe className="h-3 w-3" />
                    {videoInfo.platform}
                  </Badge>
                  {videoInfo.duration_text && (
                    <Badge variant="default" className="font-mono">
                      <Clock className="h-3 w-3" />
                      {videoInfo.duration_text}
                    </Badge>
                  )}
                  {videoInfo.view_count ? (
                    <Badge variant="outline">{formatViews(videoInfo.view_count)}</Badge>
                  ) : null}
                </div>

                <h2 className="text-sm sm:text-base font-semibold text-ink leading-snug break-words">
                  {videoInfo.title}
                </h2>

                {videoInfo.uploader && (
                  <p className="text-xs text-ink-muted flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{videoInfo.uploader}</span>
                  </p>
                )}

                {!videoInfo.ffmpeg_available && (
                  <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                    Note: <code className="font-mono">ffmpeg</code> is not installed on this PC, so pre-merged MP4/M4A streams with audio are shown. Install ffmpeg anytime to unlock 1080p/4K merging & MP3 conversion.
                  </p>
                )}
              </div>
            </div>

            {/* Live Backend Download Progress Banner + Cancel Button */}
            {downloadStatus && (
              <div
                className={cn(
                  "rounded-xl border p-3.5 sm:p-4 space-y-2.5 transition-all",
                  downloadStatus.status === "done"
                    ? "bg-emerald-500/10 border-emerald-500/35"
                    : downloadStatus.status === "cancelled"
                    ? "bg-amber-500/10 border-amber-500/30"
                    : "bg-elevated border-emerald-500/45"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {downloadStatus.status === "done" ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                    ) : downloadStatus.status === "cancelled" ? (
                      <Ban className="h-4 w-4 text-amber-400 shrink-0" />
                    ) : (
                      <Loader2 className="h-4 w-4 animate-spin text-emerald-400 shrink-0" />
                    )}
                    <span className="font-semibold text-ink truncate">
                      {downloadStatus.status === "starting"
                        ? `Starting download (${downloadStatus.label})...`
                        : downloadStatus.status === "downloading"
                        ? `Downloading ${downloadStatus.label}...`
                        : downloadStatus.status === "processing"
                        ? `Finalizing file (${downloadStatus.label})...`
                        : downloadStatus.status === "cancelled"
                        ? `Download cancelled (${downloadStatus.label})`
                        : `Ready! Saving ${downloadStatus.filename}`}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] text-emerald-300 font-semibold">
                      {downloadStatus.status === "cancelled"
                        ? "Stopped"
                        : downloadStatus.percent !== null
                        ? `${downloadStatus.percent.toFixed(1)}%`
                        : "Working..."}
                    </span>
                    {isActiveDownload && (
                      <Button
                        variant="danger"
                        size="xs"
                        loading={isCancelling}
                        onClick={handleCancelDownload}
                        leftIcon={<X className="h-3 w-3" />}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                {downloadStatus.status !== "cancelled" && (
                  <div className="h-2.5 w-full rounded-full bg-canvas overflow-hidden">
                    {downloadStatus.percent !== null ? (
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                        style={{ width: `${Math.max(2, downloadStatus.percent)}%` }}
                      />
                    ) : (
                      <div className="h-full w-2/3 bg-emerald-500/80 rounded-full animate-pulse" />
                    )}
                  </div>
                )}

                {/* Live Stats Row: Downloaded / Total • Speed • ETA */}
                {downloadStatus.status === "downloading" && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ink-muted">
                    <span>
                      {formatBytes(downloadStatus.downloadedBytes) || "0 KB"}
                      {downloadStatus.totalBytes ? ` / ${formatBytes(downloadStatus.totalBytes)}` : ""}
                    </span>
                    <div className="flex items-center gap-3">
                      {downloadStatus.speedText && (
                        <span className="text-emerald-300">{downloadStatus.speedText}</span>
                      )}
                      {downloadStatus.etaText && <span>ETA {downloadStatus.etaText}</span>}
                    </div>
                  </div>
                )}

                {downloadStatus.status === "done" && downloadStatus.downloadedBytes > 0 && (
                  <p className="text-[11px] text-emerald-300/90 font-mono">
                    Total size: {formatBytes(downloadStatus.downloadedBytes)} • Browser download triggered
                  </p>
                )}
              </div>
            )}

            {/* Download Qualities Grid */}
            <div className="pt-4 border-t border-line space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">Choose Download Quality</span>
                <span className="text-[11px] text-ink-muted">
                  {videoInfo.formats.length} options
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {videoInfo.formats.map((fmt) => {
                  const isDownloading = downloadingId === fmt.format_id;
                  const isBusy = downloadingId !== null;
                  return (
                    <button
                      key={fmt.format_id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDownload(fmt)}
                      className={cn(
                        "flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition-all",
                        "bg-canvas border-line hover:border-emerald-500/50 hover:bg-elevated",
                        "disabled:opacity-50 disabled:pointer-events-none",
                        fmt.format_id === "best_auto" && "border-emerald-500/40 bg-emerald-500/5"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={cn(
                            "h-9 w-9 rounded-lg flex items-center justify-center shrink-0",
                            fmt.audio_only
                              ? "bg-amber-500/15 text-amber-400"
                              : fmt.format_id === "best_auto"
                              ? "bg-emerald-500 text-zinc-950"
                              : "bg-elevated text-emerald-400"
                          )}
                        >
                          {fmt.audio_only ? (
                            <Music className="h-4 w-4" />
                          ) : (
                            <Film className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink truncate">
                            {fmt.label}
                          </div>
                          <div className="text-[10px] text-ink-muted font-mono uppercase">
                            {fmt.ext}
                            {fmt.filesize_bytes ? ` • ${formatBytes(fmt.filesize_bytes)}` : ""}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-ink-secondary">
                        {isDownloading ? (
                          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                        ) : (
                          <Download className="h-4 w-4" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Empty Hint State */}
      {!videoInfo && !error && !isFetching && (
        <Card>
          <CardContent className="p-8 sm:p-12 text-center space-y-2.5">
            <div className="h-12 w-12 rounded-2xl bg-elevated border border-line text-emerald-400 flex items-center justify-center mx-auto">
              <Download className="h-5 w-5" />
            </div>
            <h3 className="text-sm font-semibold text-ink">
              Ready to download any public video
            </h3>
            <p className="text-xs text-ink-muted max-w-md mx-auto leading-relaxed">
              Live backend progress, speed, ETA, and instant cancel are built in. Temporary files are automatically deleted right after your download finishes.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
