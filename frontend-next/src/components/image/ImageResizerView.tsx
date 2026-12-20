"use client";

import React, { useState, useRef } from "react";
import {
  Upload,
  Download,
  Maximize2,
  Lock,
  Unlock,
  ArrowLeftRight,
  Loader2,
  Trash2,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Sliders,
  HardDrive,
  Sparkles,
  Image as ImageIcon,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { BRAND } from "@/lib/brand";
import { ImageFitMode, ImageOutputFormat, ImageResizeResponse } from "@/lib/types";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

const QUICK_DIMENSIONS: { label: string; w: number; h: number }[] = [
  { label: "300×300", w: 300, h: 300 },
  { label: "600×600", w: 600, h: 600 },
  { label: "1080×1080", w: 1080, h: 1080 },
  { label: "1280×720", w: 1280, h: 720 },
  { label: "1920×1080", w: 1920, h: 1080 },
  { label: "1080×1920", w: 1080, h: 1920 },
];

const QUICK_SIZES: { label: string; value: number; unit: "KB" | "MB" }[] = [
  { label: "50 KB", value: 50, unit: "KB" },
  { label: "100 KB", value: 100, unit: "KB" },
  { label: "200 KB", value: 200, unit: "KB" },
  { label: "500 KB", value: 500, unit: "KB" },
  { label: "1 MB", value: 1, unit: "MB" },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File): Promise<{
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
  fileName: string;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        resolve({
          dataUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
          sizeBytes: file.size,
          fileName: file.name.replace(/\.[^/.]+$/, "") || "image",
        });
      };
      img.onerror = () => reject(new Error("Unsupported or corrupted image file"));
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function ImageResizerView() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Source image
  const [source, setSource] = useState<{
    dataUrl: string;
    width: number;
    height: number;
    sizeBytes: number;
    fileName: string;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Custom AxB controls
  const [widthInput, setWidthInput] = useState<string>("1080");
  const [heightInput, setHeightInput] = useState<string>("1080");
  const [lockAspect, setLockAspect] = useState<boolean>(false);
  const [fitMode, setFitMode] = useState<ImageFitMode>("cover");
  const [bgColor, setBgColor] = useState<string>("#ffffff");
  const [outputFormat, setOutputFormat] = useState<ImageOutputFormat>("jpeg");

  // Size / Quality mode (completely variable)
  const [sizeMode, setSizeMode] = useState<"quality" | "target">("quality");
  const [quality, setQuality] = useState<number>(95);
  const [targetValue, setTargetValue] = useState<string>("100");
  const [targetUnit, setTargetUnit] = useState<"KB" | "MB">("KB");

  // Result state
  const [result, setResult] = useState<ImageResizeResponse | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file (JPG, PNG, WebP)");
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      toast.error("Image must be under 12 MB");
      return;
    }
    try {
      const info = await readFileAsDataUrl(file);
      setSource(info);
      setWidthInput(String(info.width));
      setHeightInput(String(info.height));
      setResult(null);
      setShowOriginal(false);
      toast.success(`Loaded ${info.width}×${info.height} (${formatBytes(info.sizeBytes)})`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to load image");
    }
  };

  const handleWidthChange = (val: string) => {
    setWidthInput(val);
    const num = parseInt(val, 10);
    if (lockAspect && source && !Number.isNaN(num) && num > 0) {
      const ratio = source.height / Math.max(1, source.width);
      setHeightInput(String(Math.max(1, Math.round(num * ratio))));
    }
  };

  const handleHeightChange = (val: string) => {
    setHeightInput(val);
    const num = parseInt(val, 10);
    if (lockAspect && source && !Number.isNaN(num) && num > 0) {
      const ratio = source.width / Math.max(1, source.height);
      setWidthInput(String(Math.max(1, Math.round(num * ratio))));
    }
  };

  const handleSwapDimensions = () => {
    setWidthInput(heightInput);
    setHeightInput(widthInput);
  };

  const handleApplyPreset = (w: number, h: number) => {
    setLockAspect(false);
    setWidthInput(String(w));
    setHeightInput(String(h));
  };

  const handleProcess = async () => {
    if (!source) return;
    const w = parseInt(widthInput, 10);
    const h = parseInt(heightInput, 10);
    if (Number.isNaN(w) || Number.isNaN(h) || w < 1 || h < 1 || w > 8000 || h > 8000) {
      toast.error("Enter valid Width & Height between 1 and 8000 px");
      return;
    }

    let targetKb: number | null = null;
    if (sizeMode === "target") {
      const rawVal = parseFloat(targetValue);
      if (Number.isNaN(rawVal) || rawVal <= 0) {
        toast.error("Enter a valid target file size");
        return;
      }
      targetKb = targetUnit === "MB" ? rawVal * 1024 : rawVal;
      if (targetKb < 5 || targetKb > 50000) {
        toast.error("Target size must be between 5 KB and 50 MB");
        return;
      }
    }

    setIsProcessing(true);
    setShowOriginal(false);
    try {
      const res = await api.resizeImage({
        image_data: source.dataUrl,
        width: w,
        height: h,
        output_format: outputFormat,
        fit_mode: fitMode,
        bg_color: bgColor,
        quality,
        target_kb: targetKb,
      });
      setResult(res);
      if (sizeMode === "target" && !res.target_met) {
        toast.warning("Reached smallest possible size", {
          description: `Kept ${res.width}×${res.height} resolution (${formatBytes(res.size_bytes)}). Try JPG/WebP for smaller size.`,
        });
      } else {
        toast.success(`Ready: ${res.width}×${res.height} • ${formatBytes(res.size_bytes)}`);
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to resize image");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownload = () => {
    if (!result || !source) return;
    const link = document.createElement("a");
    link.href = result.image_data_url;
    link.download = `${BRAND.filePrefix}-${source.fileName}-${result.width}x${result.height}.${result.ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Downloaded ${result.width}×${result.height} ${result.ext.toUpperCase()}`);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = "";
        }}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-ink tracking-tight">
            Custom Image Resizer
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
            Resize to any exact <strong className="text-ink-secondary">A × B</strong> resolution, convert format, and export in High Quality or under any custom KB/MB size.
          </p>
        </div>

        {source && (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              leftIcon={<Upload className="h-3.5 w-3.5" />}
            >
              Change Image
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSource(null);
                setResult(null);
              }}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              className="text-ink-muted hover:text-red-400"
            >
              Clear
            </Button>
          </div>
        )}
      </div>

      {/* Empty Upload Zone */}
      {!source ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "cursor-pointer rounded-2xl border-2 border-dashed p-8 sm:p-14 text-center transition-all bg-surface/60",
            isDragging
              ? "border-emerald-500 bg-emerald-500/10 scale-[1.01]"
              : "border-line hover:border-emerald-500/50 hover:bg-surface"
          )}
        >
          <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 mb-4">
            <Maximize2 className="h-6 w-6" />
          </div>
          <h2 className="text-base sm:text-lg font-semibold text-ink">
            Drop an image here or tap to upload
          </h2>
          <p className="text-xs sm:text-sm text-ink-muted mt-1 max-w-md mx-auto">
            Exact A×B dimensions with Lanczos sharpness + smart target KB/MB optimizer. Processed 100% in memory.
          </p>
          <div className="mt-5">
            <Button
              type="button"
              variant="primary"
              leftIcon={<Upload className="h-4 w-4" />}
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
            >
              Select Image
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-start">
          {/* Left: Controls */}
          <div className="lg:col-span-5 space-y-4">
            <Card>
              <CardContent className="p-4 sm:p-5 space-y-5">
                {/* 1. Custom A x B Dimensions */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Maximize2 className="h-4 w-4 text-emerald-400" />
                      <h3 className="text-sm font-semibold text-ink">Dimensions (A × B)</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLockAspect((v) => !v)}
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors",
                        lockAspect
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                          : "bg-canvas text-ink-muted border-line hover:text-ink"
                      )}
                    >
                      {lockAspect ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                      <span>{lockAspect ? "Ratio Locked" : "Free A×B"}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                    <div>
                      <label className="block text-[11px] text-ink-muted mb-1">Width (px)</label>
                      <input
                        type="number"
                        min={1}
                        max={8000}
                        value={widthInput}
                        onChange={(e) => handleWidthChange(e.target.value)}
                        className="w-full h-11 px-3 rounded-xl bg-canvas border border-line text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleSwapDimensions}
                      className="h-11 w-10 rounded-xl bg-canvas border border-line flex items-center justify-center text-ink-muted hover:text-ink hover:bg-elevated transition-colors"
                      title="Swap Width & Height"
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                    </button>
                    <div>
                      <label className="block text-[11px] text-ink-muted mb-1">Height (px)</label>
                      <input
                        type="number"
                        min={1}
                        max={8000}
                        value={heightInput}
                        onChange={(e) => handleHeightChange(e.target.value)}
                        className="w-full h-11 px-3 rounded-xl bg-canvas border border-line text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                      />
                    </div>
                  </div>

                  {/* Quick Dimension Presets */}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleApplyPreset(source.width, source.height)}
                      className="px-2 py-1 rounded-lg text-[11px] bg-canvas border border-line text-ink-secondary hover:text-ink hover:border-emerald-500/40 transition-colors"
                    >
                      Original ({source.width}×{source.height})
                    </button>
                    {QUICK_DIMENSIONS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => handleApplyPreset(p.w, p.h)}
                        className="px-2 py-1 rounded-lg text-[11px] font-mono bg-canvas border border-line text-ink-muted hover:text-ink hover:border-emerald-500/40 transition-colors"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Fit Mode & Output Format */}
                <div className="pt-4 border-t border-line space-y-3.5">
                  <div>
                    <label className="block text-[11px] font-medium text-ink-muted mb-1.5">
                      Resize Fit Mode
                    </label>
                    <div className="grid grid-cols-3 gap-1 bg-canvas border border-line p-1 rounded-xl">
                      {(
                        [
                          { id: "cover", label: "Smart Crop" },
                          { id: "contain", label: "Fit Inside" },
                          { id: "stretch", label: "Stretch" },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setFitMode(m.id)}
                          className={cn(
                            "h-8 rounded-lg text-xs font-medium transition-all",
                            fitMode === m.id
                              ? "bg-elevated text-ink shadow-sm"
                              : "text-ink-muted hover:text-ink"
                          )}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {fitMode === "contain" && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-canvas border border-line">
                      <span className="text-xs text-ink-secondary">Padding Fill Color</span>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={bgColor === "transparent" ? "#ffffff" : bgColor}
                          onChange={(e) => setBgColor(e.target.value)}
                          className="h-7 w-7 rounded cursor-pointer bg-transparent border-0"
                        />
                        {outputFormat !== "jpeg" && (
                          <button
                            type="button"
                            onClick={() =>
                              setBgColor((c) => (c === "transparent" ? "#ffffff" : "transparent"))
                            }
                            className={cn(
                              "px-2 py-1 rounded-md text-[11px] border",
                              bgColor === "transparent"
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                                : "text-ink-muted border-line"
                            )}
                          >
                            Transparent
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-medium text-ink-muted mb-1.5">
                      Output Format
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "jpeg", label: "JPG", sub: "Best for size" },
                          { id: "png", label: "PNG", sub: "Lossless" },
                          { id: "webp", label: "WEBP", sub: "Modern & light" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setOutputFormat(f.id)}
                          className={cn(
                            "py-2 px-2.5 rounded-xl border text-center transition-all",
                            outputFormat === f.id
                              ? "bg-emerald-500/10 border-emerald-500/60 text-emerald-300"
                              : "bg-canvas border-line text-ink-secondary hover:text-ink"
                          )}
                        >
                          <div className="text-xs font-semibold">{f.label}</div>
                          <div className="text-[10px] text-ink-muted">{f.sub}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 3. Quality vs Target File Size (Variable KB / MB) */}
                <div className="pt-4 border-t border-line space-y-3">
                  <div className="flex items-center gap-2">
                    <HardDrive className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-sm font-semibold text-ink">Quality / Target File Size</h3>
                  </div>

                  <div className="grid grid-cols-2 gap-1 bg-canvas border border-line p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setSizeMode("quality")}
                      className={cn(
                        "h-9 rounded-lg text-xs font-medium transition-all flex items-center justify-center gap-1.5",
                        sizeMode === "quality"
                          ? "bg-emerald-500 text-zinc-950 font-semibold shadow-sm"
                          : "text-ink-secondary hover:text-ink"
                      )}
                    >
                      <Sliders className="h-3.5 w-3.5" />
                      <span>High Quality</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSizeMode("target")}
                      className={cn(
                        "h-9 rounded-lg text-xs font-medium transition-all flex items-center justify-center gap-1.5",
                        sizeMode === "target"
                          ? "bg-emerald-500 text-zinc-950 font-semibold shadow-sm"
                          : "text-ink-secondary hover:text-ink"
                      )}
                    >
                      <HardDrive className="h-3.5 w-3.5" />
                      <span>Max File Size</span>
                    </button>
                  </div>

                  {sizeMode === "quality" ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-ink-secondary">Encoder Quality</span>
                        <span className="font-mono text-emerald-400 font-semibold">{quality}%</span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={100}
                        value={quality}
                        onChange={(e) => setQuality(Number(e.target.value))}
                        className="w-full accent-emerald-500 cursor-pointer"
                      />
                      <p className="text-[11px] text-ink-muted">
                        95% preserves maximum sharpness with zero visible quality loss.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex gap-2">
                        <input
                          type="number"
                          min={5}
                          max={50000}
                          step="any"
                          value={targetValue}
                          onChange={(e) => setTargetValue(e.target.value)}
                          placeholder="e.g. 100"
                          className="flex-1 h-11 px-3 rounded-xl bg-canvas border border-line text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                        />
                        <div className="grid grid-cols-2 bg-canvas border border-line p-1 rounded-xl shrink-0">
                          {(["KB", "MB"] as const).map((u) => (
                            <button
                              key={u}
                              type="button"
                              onClick={() => setTargetUnit(u)}
                              className={cn(
                                "px-3 rounded-lg text-xs font-semibold transition-all",
                                targetUnit === u
                                  ? "bg-elevated text-ink"
                                  : "text-ink-muted hover:text-ink"
                              )}
                            >
                              {u}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_SIZES.map((s) => (
                          <button
                            key={s.label}
                            type="button"
                            onClick={() => {
                              setTargetValue(String(s.value));
                              setTargetUnit(s.unit);
                            }}
                            className="px-2 py-1 rounded-lg text-[11px] font-mono bg-canvas border border-line text-ink-muted hover:text-ink hover:border-emerald-500/40 transition-colors"
                          >
                            ≤ {s.label}
                          </button>
                        ))}
                      </div>
                      <p className="text-[11px] text-ink-muted">
                        Automatically finds the highest quality that fits under your target size while keeping exact {widthInput || "A"}×{heightInput || "B"} pixels.
                      </p>
                    </div>
                  )}
                </div>

                {/* Primary Convert Button */}
                <Button
                  variant="primary"
                  disabled={isProcessing}
                  onClick={handleProcess}
                  leftIcon={
                    isProcessing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )
                  }
                  className="w-full h-11"
                >
                  {isProcessing
                    ? "Converting..."
                    : `Resize to ${widthInput || "A"}×${heightInput || "B"} (${outputFormat.toUpperCase()})`}
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Right: Live Preview & Output Stats */}
          <div className="lg:col-span-7 space-y-4">
            <Card className="overflow-hidden">
              <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-2 bg-canvas/50">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-medium text-ink truncate">
                    {source.fileName}
                  </span>
                </div>

                {result && (
                  <button
                    type="button"
                    onClick={() => setShowOriginal((v) => !v)}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors",
                      showOriginal
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                        : "bg-canvas text-ink-secondary border-line hover:text-ink"
                    )}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{showOriginal ? "Showing Original" : "Compare Original"}</span>
                  </button>
                )}
              </div>

              <div className="p-4 sm:p-6 bg-canvas/60 flex items-center justify-center min-h-[280px] sm:min-h-[380px]">
                <img
                  src={showOriginal || !result ? source.dataUrl : result.image_data_url}
                  alt="Resized image preview"
                  className="max-h-[420px] max-w-full object-contain rounded-xl border border-line bg-checkerboard"
                />
              </div>

              {/* Metadata & Download Footer */}
              <div className="p-4 border-t border-line bg-surface space-y-3">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-canvas border border-line">
                    <p className="text-[10px] uppercase tracking-wider text-ink-muted">Original</p>
                    <p className="font-mono text-ink mt-0.5">
                      {source.width}×{source.height}
                    </p>
                    <p className="text-[11px] text-ink-muted">{formatBytes(source.sizeBytes)}</p>
                  </div>

                  <div
                    className={cn(
                      "p-2.5 rounded-xl border",
                      result
                        ? "bg-emerald-500/5 border-emerald-500/30"
                        : "bg-canvas border-line"
                    )}
                  >
                    <p className="text-[10px] uppercase tracking-wider text-ink-muted">Output</p>
                    {result ? (
                      <>
                        <p className="font-mono text-emerald-300 font-semibold mt-0.5">
                          {result.width}×{result.height} • {result.ext.toUpperCase()}
                        </p>
                        <div className="flex items-center gap-1.5 text-[11px] text-ink-secondary">
                          <span>{formatBytes(result.size_bytes)}</span>
                          <span>•</span>
                          <span>Q{result.quality_used}%</span>
                          {result.target_kb ? (
                            result.target_met ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                            )
                          ) : null}
                        </div>
                      </>
                    ) : (
                      <p className="text-[11px] text-ink-muted mt-1">
                        Click Resize to generate output
                      </p>
                    )}
                  </div>
                </div>

                <Button
                  variant="primary"
                  disabled={!result || isProcessing}
                  onClick={handleDownload}
                  leftIcon={<Download className="h-4 w-4" />}
                  className="w-full h-11"
                >
                  {result
                    ? `Download ${result.width}×${result.height} ${result.ext.toUpperCase()} (${formatBytes(result.size_bytes)})`
                    : "Resize Image to Enable Download"}
                </Button>
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
