"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Upload,
  Download,
  Copy,
  Check,
  Scissors,
  Loader2,
  Trash2,
  Eye,
  Sparkles,
  RefreshCw,
  Image as ImageIcon,
  Palette,
  Layers,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { BRAND } from "@/lib/brand";
import { BgRemoveResponse } from "@/lib/types";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

type BgMode = "transparent" | "solid" | "gradient";
type GradientDir = "diagonal" | "vertical" | "radial";

const SOLID_PRESETS: { name: string; hex: string }[] = [
  { name: "Pure White", hex: "#ffffff" },
  { name: "Soft Light", hex: "#f3f4f6" },
  { name: "Pure Black", hex: "#000000" },
  { name: "Studio Dark", hex: "#111215" },
  { name: "Slate", hex: "#1e293b" },
  { name: "Emerald", hex: "#10b981" },
  { name: "Sky", hex: "#0ea5e9" },
  { name: "Indigo", hex: "#6366f1" },
  { name: "Rose", hex: "#f43f5e" },
  { name: "Amber", hex: "#f59e0b" },
  { name: "Cream", hex: "#fef3c7" },
  { name: "Mint", hex: "#d1fae5" },
];

const GRADIENT_PRESETS: { name: string; c1: string; c2: string }[] = [
  { name: "Emerald Glow", c1: "#064e3b", c2: "#10b981" },
  { name: "Ocean", c1: "#0f172a", c2: "#0284c7" },
  { name: "Sunset", c1: "#be123c", c2: "#f59e0b" },
  { name: "Violet", c1: "#312e81", c2: "#a855f7" },
  { name: "Soft Studio", c1: "#f8fafc", c2: "#cbd5e1" },
  { name: "Carbon", c1: "#09090b", c2: "#27272a" },
];

function isValidHex(val: string): boolean {
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(val.trim());
}

async function compressForBgRemoval(
  file: File,
  maxEdge: number = 1600,
  quality: number = 0.9
): Promise<{ dataUrl: string; fileName: string; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read image file"));
      el.src = objectUrl;
    });

    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (Math.max(w, h) > maxEdge) {
      const scale = maxEdge / Math.max(w, h);
      w = Math.max(1, Math.round(w * scale));
      h = Math.max(1, Math.round(h * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);

    // Preserve PNG if input already has transparency, else crisp JPEG
    const isPng = file.type === "image/png" || file.type === "image/webp";
    const dataUrl = isPng
      ? canvas.toDataURL("image/png")
      : canvas.toDataURL("image/jpeg", quality);

    return { dataUrl, fileName: file.name, width: w, height: h };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function BgRemoverView() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cutoutImgRef = useRef<HTMLImageElement | null>(null);

  const [sourceDataUrl, setSourceDataUrl] = useState<string | null>(null);
  const [sourceFileName, setSourceFileName] = useState<string>("image");
  const [cutout, setCutout] = useState<BgRemoveResponse | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);

  // AI Options
  const [modelName, setModelName] = useState<"birefnet-general" | "isnet-general-use">("birefnet-general");
  const [autoCrop, setAutoCrop] = useState(false);

  // Custom Background Engine
  const [bgMode, setBgMode] = useState<BgMode>("solid");
  const [solidColor, setSolidColor] = useState("#ffffff");
  const [hexInput, setHexInput] = useState("#ffffff");
  const [gradColor1, setGradColor1] = useState("#0f172a");
  const [gradColor2, setGradColor2] = useState("#10b981");
  const [gradDir, setGradDir] = useState<GradientDir>("diagonal");
  const [paddingPct, setPaddingPct] = useState(0);

  // Export state
  const [copied, setCopied] = useState(false);

  // Preload decoded cutout image for fast canvas compositing
  useEffect(() => {
    if (!cutout?.transparent_data_url) {
      cutoutImgRef.current = null;
      return;
    }
    const img = new Image();
    img.onload = () => {
      cutoutImgRef.current = img;
    };
    img.src = cutout.transparent_data_url;
  }, [cutout?.transparent_data_url]);

  const runRemoval = useCallback(
    async (
      imgDataUrl: string,
      opts?: { model?: "birefnet-general" | "isnet-general-use"; crop?: boolean }
    ) => {
      setIsProcessing(true);
      setShowOriginal(false);
      try {
        const res = await api.removeBackground(imgDataUrl, {
          model_name: opts?.model ?? modelName,
          auto_crop: opts?.crop ?? autoCrop,
        });
        setCutout(res);
        toast.success(`Background removed (${(res.processing_ms / 1000).toFixed(1)}s)`);
      } catch (err: any) {
        toast.error(err?.message || "Failed to remove background");
      } finally {
        setIsProcessing(false);
      }
    },
    [modelName, autoCrop]
  );

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please upload an image file (PNG, JPG, WebP)");
      return;
    }
    try {
      const prepared = await compressForBgRemoval(file);
      setSourceDataUrl(prepared.dataUrl);
      setSourceFileName(prepared.fileName.replace(/\.[^/.]+$/, "") || "image");
      setCutout(null);
      await runRemoval(prepared.dataUrl);
    } catch (err: any) {
      toast.error(err?.message || "Could not load image");
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleSelectSolid = (hex: string) => {
    setBgMode("solid");
    setSolidColor(hex);
    setHexInput(hex);
  };

  const handleHexChange = (val: string) => {
    setHexInput(val);
    const normalized = val.startsWith("#") ? val : `#${val}`;
    if (isValidHex(normalized)) {
      setSolidColor(normalized);
      setBgMode("solid");
    }
  };

  const renderCompositeCanvas = async (forceOpaqueBg?: boolean): Promise<HTMLCanvasElement> => {
    if (!cutout?.transparent_data_url) {
      throw new Error("No cutout ready");
    }

    const img =
      cutoutImgRef.current ||
      (await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Could not load cutout"));
        el.src = cutout.transparent_data_url;
      }));

    const w = img.naturalWidth || cutout.width;
    const h = img.naturalHeight || cutout.height;
    const padX = Math.round((w * paddingPct) / 100);
    const padY = Math.round((h * paddingPct) / 100);
    const outW = w + padX * 2;
    const outH = h + padY * 2;

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");

    if (bgMode === "solid") {
      ctx.fillStyle = solidColor;
      ctx.fillRect(0, 0, outW, outH);
    } else if (bgMode === "gradient") {
      let grad: CanvasGradient;
      if (gradDir === "radial") {
        grad = ctx.createRadialGradient(
          outW / 2,
          outH / 2,
          Math.min(outW, outH) * 0.05,
          outW / 2,
          outH / 2,
          Math.max(outW, outH) * 0.72
        );
      } else if (gradDir === "vertical") {
        grad = ctx.createLinearGradient(0, 0, 0, outH);
      } else {
        grad = ctx.createLinearGradient(0, 0, outW, outH);
      }
      grad.addColorStop(0, gradColor1);
      grad.addColorStop(1, gradColor2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, outW, outH);
    } else if (forceOpaqueBg) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outW, outH);
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, padX, padY, w, h);
    return canvas;
  };

  const handleDownload = async (format: "png" | "jpeg") => {
    try {
      const canvas = await renderCompositeCanvas(format === "jpeg");
      const mime = format === "png" ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, mime, format === "jpeg" ? 0.94 : undefined)
      );
      if (!blob) throw new Error("Export failed");

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const suffix = bgMode === "transparent" && format === "png" ? "transparent" : bgMode;
      link.download = `${BRAND.filePrefix}-${sourceFileName}-${suffix}.${format === "jpeg" ? "jpg" : "png"}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${format.toUpperCase()}`);
    } catch {
      toast.error("Failed to export image");
    }
  };

  const handleCopyImage = async () => {
    try {
      const canvas = await renderCompositeCanvas(false);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png")
      );
      if (!blob) throw new Error("Copy failed");
      if (typeof window !== "undefined" && navigator.clipboard && (window as any).ClipboardItem) {
        const item = new (window as any).ClipboardItem({ "image/png": blob });
        await navigator.clipboard.write([item]);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
        toast.success("Image copied to clipboard");
      } else {
        toast.info("Image clipboard copy is not supported in this browser");
      }
    } catch {
      toast.error("Could not copy image to clipboard");
    }
  };

  const handleReset = () => {
    setSourceDataUrl(null);
    setCutout(null);
    setShowOriginal(false);
  };

  const previewBgStyle: React.CSSProperties =
    showOriginal || bgMode === "transparent"
      ? {}
      : bgMode === "solid"
      ? { backgroundColor: solidColor }
      : gradDir === "radial"
      ? { backgroundImage: `radial-gradient(circle, ${gradColor1}, ${gradColor2})` }
      : gradDir === "vertical"
      ? { backgroundImage: `linear-gradient(180deg, ${gradColor1}, ${gradColor2})` }
      : { backgroundImage: `linear-gradient(135deg, ${gradColor1}, ${gradColor2})` };

  return (
    <div className="max-w-6xl mx-auto space-y-5 sm:space-y-6">
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileInputChange}
        className="hidden"
      />

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-semibold text-ink tracking-tight">
            AI Background Remover
          </h1>
          <p className="text-xs sm:text-sm text-ink-muted mt-0.5">
            Remove image background in seconds and export transparent PNG or apply your own custom background color.
          </p>
        </div>

        {sourceDataUrl && (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              leftIcon={<Upload className="h-3.5 w-3.5" />}
            >
              Change Photo
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleReset}
              leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              className="text-ink-muted hover:text-red-400"
            >
              Clear
            </Button>
          </div>
        )}
      </div>

      {/* Empty Upload State */}
      {!sourceDataUrl ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "cursor-pointer rounded-2xl border-2 border-dashed p-8 sm:p-14 text-center transition-all bg-surface/60",
            isDragging
              ? "border-emerald-500 bg-emerald-500/10 scale-[1.01]"
              : "border-line hover:border-emerald-500/50 hover:bg-surface"
          )}
        >
          <div className="mx-auto h-14 w-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center text-emerald-400 mb-4">
            <Scissors className="h-6 w-6" />
          </div>
          <h2 className="text-base sm:text-lg font-semibold text-ink">
            Drop an image here or click to upload
          </h2>
          <p className="text-xs sm:text-sm text-ink-muted mt-1 max-w-md mx-auto">
            Supports PNG, JPG, and WebP. Processed strictly in RAM — nothing is saved or stored.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Button
              type="button"
              variant="primary"
              leftIcon={<Upload className="h-4 w-4" />}
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
            >
              Upload Image
            </Button>
          </div>
        </div>
      ) : (
        /* Studio Workspace: Preview Left + Custom Background Controls Right */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-start">
          {/* Preview Canvas Column */}
          <div className="lg:col-span-7 space-y-4">
            <Card className="overflow-hidden">
              <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-2 bg-canvas/50">
                <div className="flex items-center gap-2 min-w-0">
                  <ImageIcon className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span className="text-xs font-medium text-ink truncate">
                    {sourceFileName}
                  </span>
                  {cutout && (
                    <span className="text-[11px] font-mono text-ink-muted shrink-0">
                      {cutout.width}×{cutout.height}
                    </span>
                  )}
                </div>

                {cutout && !isProcessing && (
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

              {/* Checkerboard + Live Background Preview */}
              <div className="p-4 sm:p-6 bg-canvas/60 flex items-center justify-center min-h-[300px] sm:min-h-[420px]">
                {isProcessing ? (
                  <div className="flex flex-col items-center justify-center gap-3 text-center py-10">
                    <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                      <Loader2 className="h-6 w-6 animate-spin" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-ink">Removing background...</p>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Running {modelName === "birefnet-general" ? "BiRefNet HD" : "ISNet Fast"} in memory
                      </p>
                    </div>
                  </div>
                ) : (
                  <div
                    className={cn(
                      "relative rounded-xl overflow-hidden border border-line shadow-sm max-w-full flex items-center justify-center transition-all",
                      (bgMode === "transparent" || showOriginal) && "bg-checkerboard"
                    )}
                    style={{
                      ...previewBgStyle,
                      padding: showOriginal ? 0 : `${paddingPct * 1.4}px`,
                    }}
                  >
                    <img
                      src={showOriginal ? sourceDataUrl : cutout?.transparent_data_url || sourceDataUrl}
                      alt="Background remover preview"
                      className="max-h-[440px] max-w-full object-contain select-none"
                    />
                  </div>
                )}
              </div>

              {/* Export Footer */}
              <div className="p-4 border-t border-line bg-surface flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <Button
                  variant="primary"
                  disabled={!cutout || isProcessing}
                  onClick={() => handleDownload("png")}
                  leftIcon={<Download className="h-4 w-4" />}
                  className="flex-1 h-11"
                >
                  Download PNG {bgMode === "transparent" ? "(Transparent)" : ""}
                </Button>
                <div className="grid grid-cols-2 sm:flex items-center gap-2">
                  <Button
                    variant="secondary"
                    disabled={!cutout || isProcessing}
                    onClick={() => handleDownload("jpeg")}
                    leftIcon={<Download className="h-3.5 w-3.5" />}
                    className="h-11"
                  >
                    JPG
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!cutout || isProcessing}
                    onClick={handleCopyImage}
                    leftIcon={
                      copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )
                    }
                    className="h-11"
                  >
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
              </div>
            </Card>
          </div>

          {/* Right Controls Column */}
          <div className="lg:col-span-5 space-y-4">
            {/* Custom Background Color Card */}
            <Card>
              <CardContent className="p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Palette className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-sm font-semibold text-ink">Background Style</h3>
                  </div>
                  <span className="text-[11px] text-ink-muted">Instant preview</span>
                </div>

                {/* Mode Switcher */}
                <div className="grid grid-cols-3 gap-1 bg-canvas border border-line p-1 rounded-xl">
                  {(
                    [
                      { id: "transparent", label: "Transparent" },
                      { id: "solid", label: "Solid Color" },
                      { id: "gradient", label: "Gradient" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setBgMode(m.id)}
                      className={cn(
                        "h-9 rounded-lg text-xs font-medium transition-all",
                        bgMode === m.id
                          ? "bg-emerald-500 text-zinc-950 font-semibold shadow-sm"
                          : "text-ink-secondary hover:text-ink"
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {/* Solid Color Controls */}
                {bgMode === "solid" && (
                  <div className="space-y-3.5">
                    {/* Custom Color Picker + Hex Input */}
                    <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-canvas border border-line">
                      <label className="relative h-9 w-11 rounded-lg overflow-hidden border border-line-strong cursor-pointer shrink-0">
                        <input
                          type="color"
                          value={solidColor}
                          onChange={(e) => handleSelectSolid(e.target.value)}
                          className="absolute -inset-2 w-16 h-14 cursor-pointer border-0 bg-transparent"
                          aria-label="Pick custom background color"
                        />
                      </label>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] text-ink-muted leading-none mb-1">
                          Custom Color (Hex)
                        </p>
                        <input
                          type="text"
                          value={hexInput}
                          onChange={(e) => handleHexChange(e.target.value)}
                          maxLength={7}
                          placeholder="#ffffff"
                          className="w-full bg-transparent text-sm font-mono text-ink focus:outline-none uppercase"
                        />
                      </div>
                    </div>

                    {/* Swatch Grid */}
                    <div>
                      <p className="text-[11px] font-medium text-ink-muted mb-2">
                        Quick Colors
                      </p>
                      <div className="grid grid-cols-6 gap-2">
                        {SOLID_PRESETS.map((p) => {
                          const active = solidColor.toLowerCase() === p.hex.toLowerCase();
                          return (
                            <button
                              key={p.hex}
                              type="button"
                              onClick={() => handleSelectSolid(p.hex)}
                              title={p.name}
                              className={cn(
                                "h-9 rounded-lg border transition-transform active:scale-95",
                                active
                                  ? "border-emerald-400 ring-2 ring-emerald-500/40 scale-105"
                                  : "border-line hover:scale-105"
                              )}
                              style={{ backgroundColor: p.hex }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Gradient Controls */}
                {bgMode === "gradient" && (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="flex items-center gap-2 p-2 rounded-xl bg-canvas border border-line">
                        <input
                          type="color"
                          value={gradColor1}
                          onChange={(e) => setGradColor1(e.target.value)}
                          className="h-8 w-8 rounded cursor-pointer bg-transparent border-0"
                        />
                        <span className="text-xs font-mono text-ink uppercase">{gradColor1}</span>
                      </div>
                      <div className="flex items-center gap-2 p-2 rounded-xl bg-canvas border border-line">
                        <input
                          type="color"
                          value={gradColor2}
                          onChange={(e) => setGradColor2(e.target.value)}
                          className="h-8 w-8 rounded cursor-pointer bg-transparent border-0"
                        />
                        <span className="text-xs font-mono text-ink uppercase">{gradColor2}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(["diagonal", "vertical", "radial"] as const).map((dir) => (
                        <button
                          key={dir}
                          type="button"
                          onClick={() => setGradDir(dir)}
                          className={cn(
                            "h-8 rounded-lg text-xs capitalize border transition-colors",
                            gradDir === dir
                              ? "bg-elevated text-ink border-emerald-500/50 font-medium"
                              : "bg-canvas text-ink-muted border-line hover:text-ink"
                          )}
                        >
                          {dir}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {GRADIENT_PRESETS.map((g) => (
                        <button
                          key={g.name}
                          type="button"
                          onClick={() => {
                            setGradColor1(g.c1);
                            setGradColor2(g.c2);
                          }}
                          className="h-10 rounded-lg border border-line hover:border-emerald-400 transition-all text-[10px] font-medium text-white shadow-inner px-2 truncate"
                          style={{
                            backgroundImage: `linear-gradient(135deg, ${g.c1}, ${g.c2})`,
                          }}
                        >
                          {g.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {bgMode === "transparent" && (
                  <p className="text-xs text-ink-muted bg-canvas border border-line rounded-xl p-3">
                    Exporting as <strong className="text-ink">PNG</strong> keeps a true transparent alpha channel for logos, thumbnails, and stickers.
                  </p>
                )}

                {/* Frame Padding Slider */}
                <div className="pt-3 border-t border-line space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ink-secondary font-medium">Canvas Padding</span>
                    <span className="font-mono text-ink-muted">{paddingPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={25}
                    step={1}
                    value={paddingPct}
                    onChange={(e) => setPaddingPct(Number(e.target.value))}
                    className="w-full accent-emerald-500 cursor-pointer"
                  />
                </div>
              </CardContent>
            </Card>

            {/* AI Cutout Settings Card */}
            <Card>
              <CardContent className="p-4 sm:p-5 space-y-3.5">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-semibold text-ink">AI Cutout Engine</h3>
                </div>

                <div className="grid grid-cols-2 gap-1.5 bg-canvas border border-line p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setModelName("birefnet-general");
                      if (sourceDataUrl) void runRemoval(sourceDataUrl, { model: "birefnet-general" });
                    }}
                    disabled={isProcessing}
                    className={cn(
                      "h-9 rounded-lg text-xs font-medium transition-all",
                      modelName === "birefnet-general"
                        ? "bg-elevated text-ink shadow-sm"
                        : "text-ink-muted hover:text-ink"
                    )}
                  >
                    BiRefNet HD
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModelName("isnet-general-use");
                      if (sourceDataUrl) void runRemoval(sourceDataUrl, { model: "isnet-general-use" });
                    }}
                    disabled={isProcessing}
                    className={cn(
                      "h-9 rounded-lg text-xs font-medium transition-all",
                      modelName === "isnet-general-use"
                        ? "bg-elevated text-ink shadow-sm"
                        : "text-ink-muted hover:text-ink"
                    )}
                  >
                    ISNet Fast
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCrop}
                      disabled={isProcessing}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setAutoCrop(next);
                        if (sourceDataUrl) void runRemoval(sourceDataUrl, { crop: next });
                      }}
                      className="rounded border-line bg-canvas text-emerald-500 focus:ring-emerald-500/40"
                    />
                    <span>Auto-crop tight around subject</span>
                  </label>

                  <Button
                    variant="ghost"
                    size="xs"
                    disabled={isProcessing}
                    onClick={() => sourceDataUrl && void runRemoval(sourceDataUrl)}
                    leftIcon={<RefreshCw className={cn("h-3 w-3", isProcessing && "animate-spin")} />}
                  >
                    Re-run
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
