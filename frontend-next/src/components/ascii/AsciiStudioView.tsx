"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Upload,
  Copy,
  Check,
  Download,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Sparkles,
  Sliders,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
  FileText,
  Scissors,
  Loader2,
  Monitor,
  Tablet,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { AsciiExportPreset, AsciiGenerateResponse } from "@/lib/types";
import { copyToClipboard, cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";

const BASE_ASCII_CHARS = ["@", "#", "%", "?", "*", "+", ";", ":", ",", "."];

interface CompressedImageInfo {
  dataUrl: string;
  fileName: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Compresses any uploaded image (even 15MB+ photos) directly in the browser
 * to the optimal working size (~1200px max edge, crisp JPEG) strictly in memory.
 */
async function compressImageInBrowser(
  file: File,
  maxEdge: number = 1200,
  quality: number = 0.86
): Promise<CompressedImageInfo> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read image file"));
      el.src = objectUrl;
    });

    let targetW = img.naturalWidth;
    let targetH = img.naturalHeight;

    if (Math.max(targetW, targetH) > maxEdge) {
      const scale = maxEdge / Math.max(targetW, targetH);
      targetW = Math.max(1, Math.round(targetW * scale));
      targetH = Math.max(1, Math.round(targetH * scale));
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    const compressedBytes = Math.round((dataUrl.length * 3) / 4);

    return {
      dataUrl,
      fileName: file.name,
      originalBytes: file.size,
      compressedBytes,
      width: targetW,
      height: targetH,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function AsciiStudioView() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);

  // Source image & optional on-demand studio cutouts (OFF by default for instant ASCII!)
  const [sourceImg, setSourceImg] = useState<CompressedImageInfo | null>(null);
  const [whiteBgDataUrl, setWhiteBgDataUrl] = useState<string | null>(null);
  const [darkBgDataUrl, setDarkBgDataUrl] = useState<string | null>(null);
  const [useCleanBg, setUseCleanBg] = useState(false);
  const [bgVariant, setBgVariant] = useState<"white" | "dark">("white");
  const [autoCrop, setAutoCrop] = useState(true);
  const [isRemovingBg, setIsRemovingBg] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Controls (invert=false by default: crisp White ASCII characters on Black canvas!)
  const [customName, setCustomName] = useState("");
  const [width, setWidth] = useState(130);
  const [contrast, setContrast] = useState(1.25);
  const [sharpness, setSharpness] = useState(1.4);
  const [colorMode, setColorMode] = useState(false);
  const [invert, setInvert] = useState(false);
  const [fontSize, setFontSize] = useState(6);

  const computeFitFontSize = (cols: number) => {
    const boxW = previewBoxRef.current?.clientWidth || (typeof window !== "undefined" ? Math.min(window.innerWidth - 48, 720) : 720);
    // Monospace character width is ~0.605 * fontSize
    const ideal = (boxW - 28) / Math.max(1, cols * 0.61);
    return Math.max(2.5, Math.min(9, Math.floor(ideal * 2) / 2));
  };

  // Output state
  const [result, setResult] = useState<AsciiGenerateResponse | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [exportingPreset, setExportingPreset] = useState<AsciiExportPreset | null>(null);
  const [copied, setCopied] = useState(false);

  // The image fed into the ASCII engine (switches instantly between White BG and Dark BG)
  const activeCutoutUrl = bgVariant === "dark" ? darkBgDataUrl : whiteBgDataUrl;
  const activeImageData = useCleanBg
    ? activeCutoutUrl
    : sourceImg?.dataUrl || null;

  const runCleanBgPipeline = async (compressedDataUrl: string, cropFlag: boolean = autoCrop) => {
    setIsRemovingBg(true);
    try {
      const res = await api.removeAsciiBackground(compressedDataUrl, {
        model_name: "birefnet-general",
        auto_crop: cropFlag,
      });
      setWhiteBgDataUrl(res.white_bg_data_url || res.cutout_data_url);
      setDarkBgDataUrl(res.dark_bg_data_url || res.cutout_data_url);
      toast.success(`HD Cutout ready (${(res.processing_ms / 1000).toFixed(1)}s)`, {
        description: "BiRefNet HD applied. Switch White/Dark BG instantly.",
      });
    } catch (err: any) {
      toast.error(err?.message || "Background removal failed — using original photo");
      setUseCleanBg(false);
    } finally {
      setIsRemovingBg(false);
    }
  };

  const processFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file (JPG, PNG, WebP, etc.)");
      return;
    }

    try {
      const compressed = await compressImageInBrowser(file, 1000, 0.85);
      setSourceImg(compressed);
      setWhiteBgDataUrl(null);
      setDarkBgDataUrl(null);
      setUseCleanBg(false);
      setResult(null);
      toast.success("Image ready — generating instant ASCII", {
        description: `${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)}`,
      });
    } catch (err: any) {
      toast.error(err?.message || "Failed to process image");
    }
  };

  const handleToggleCleanBg = async () => {
    if (!sourceImg) {
      setUseCleanBg(!useCleanBg);
      return;
    }

    if (useCleanBg) {
      setUseCleanBg(false);
      return;
    }

    setUseCleanBg(true);
    if (!whiteBgDataUrl || !darkBgDataUrl) {
      await runCleanBgPipeline(sourceImg.dataUrl);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const clearImage = () => {
    setSourceImg(null);
    setWhiteBgDataUrl(null);
    setDarkBgDataUrl(null);
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Auto-generate ASCII whenever the white-BG image (or original) or controls change
  useEffect(() => {
    if (!activeImageData) return;

    let cancelled = false;
    setIsGenerating(true);

    const timer = setTimeout(async () => {
      try {
        const res = await api.generateAscii({
          image_data: activeImageData,
          custom_name: customName.toLowerCase(),
          width,
          contrast,
          sharpness,
          invert,
          color_mode: colorMode,
          bg_fill: "white",
        });
        if (!cancelled) {
          setResult(res);
          setFontSize(computeFitFontSize(res.cols));
        }
      } catch (err: any) {
        if (!cancelled) {
          toast.error(err?.message || "ASCII generation failed");
        }
      } finally {
        if (!cancelled) setIsGenerating(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeImageData, customName, width, contrast, sharpness, invert, colorMode]);

  const handleCopyText = async () => {
    if (!result?.ascii_text) return;
    const ok = await copyToClipboard(result.ascii_text);
    if (ok) {
      setCopied(true);
      toast.success("ASCII art copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadTxt = () => {
    if (!result?.ascii_text) return;
    const blob = new Blob([result.ascii_text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const base = sourceImg?.fileName.replace(/\.[^.]+$/, "") || "ascii-art";
    link.download = `${base}-ascii.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Downloaded .txt file");
  };

  const handleDownloadPng = async (preset: AsciiExportPreset = "original") => {
    if (!activeImageData) return;
    setExportingPreset(preset);
    try {
      const blob = await api.exportAsciiPng({
        image_data: activeImageData,
        custom_name: customName.toLowerCase(),
        width,
        contrast,
        sharpness,
        invert,
        color_mode: colorMode,
        bg_fill: "white",
        preset,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const base = sourceImg?.fileName.replace(/\.[^.]+$/, "") || "ascii-art";
      const suffixMap: Record<AsciiExportPreset, string> = {
        original: "hd",
        desktop: "desktop-2k-2560x1440",
        tablet: "tablet-2k-2048x2732",
        mobile: "mobile-2k-1440x3120",
      };
      const labelMap: Record<AsciiExportPreset, string> = {
        original: "Original HD PNG",
        desktop: "Desktop 2K Wallpaper (2560×1440)",
        tablet: "Tablet 2K Wallpaper (2048×2732)",
        mobile: "Mobile 2K Wallpaper (1440×3120)",
      };
      link.download = `${base}-ascii-${suffixMap[preset]}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${labelMap[preset]}`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to export PNG");
    } finally {
      setExportingPreset(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold text-ink tracking-tight">ASCII Image Studio</h1>
            <Badge variant="success">
              <ShieldCheck className="h-3 w-3" />
              In-Memory Only • No DB
            </Badge>
          </div>
          <p className="text-xs text-ink-muted mt-1">
            Upload any photo for instant ASCII art with an optional hidden lowercase name signature and AI White/Dark background filter.
          </p>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Controls (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Upload + Auto White BG Pipeline Card */}
          <Card>
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <Label className="mb-0">Source Image</Label>
                {sourceImg && (
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={clearImage}
                    leftIcon={<Trash2 className="h-3 w-3" />}
                    className="hover:text-red-400"
                  >
                    Remove
                  </Button>
                )}
              </div>

              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept="image/*"
                className="hidden"
                id="ascii-image-upload"
              />

              {sourceImg ? (
                <div className="space-y-3">
                  {/* Shows the active processed photo (White BG / Dark BG / Original) being fed into ASCII */}
                  <div className="relative rounded-xl overflow-hidden border border-line bg-canvas p-2.5 flex items-center gap-3">
                    <div
                      className={cn(
                        "relative h-16 w-16 rounded-lg border border-line overflow-hidden shrink-0 flex items-center justify-center",
                        useCleanBg && bgVariant === "dark" ? "bg-[#0D0E11]" : "bg-white"
                      )}
                    >
                      <img
                        src={useCleanBg && activeCutoutUrl ? activeCutoutUrl : sourceImg.dataUrl}
                        alt="Processed preview"
                        className={cn(
                          "h-full w-full object-cover",
                          isRemovingBg && "opacity-40"
                        )}
                      />
                      {isRemovingBg && (
                        <Loader2 className="h-5 w-5 animate-spin text-emerald-500 absolute" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-ink truncate" title={sourceImg.fileName}>
                        {sourceImg.fileName}
                      </p>
                      <p className="text-[11px] text-ink-muted font-mono mt-0.5">
                        {formatBytes(sourceImg.originalBytes)} →{" "}
                        <span className="text-emerald-400 font-semibold">
                          {formatBytes(sourceImg.compressedBytes)}
                        </span>
                      </p>
                      <p className="text-[10px] text-ink-subtle mt-0.5">
                        {isRemovingBg
                          ? "Removing background..."
                          : useCleanBg && activeCutoutUrl
                          ? bgVariant === "white"
                            ? "White Background Applied ✓"
                            : "Dark Background Applied ✓"
                          : "Original Photo"}
                      </p>
                    </div>
                  </div>

                  {/* Clean Background Toggle + White BG / Dark BG Switch */}
                  <div className="p-3 rounded-xl bg-canvas border border-line space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-ink">
                        <Scissors className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span>AI Background Replace</span>
                      </div>
                      <Button
                        variant={useCleanBg ? "primary" : "outline"}
                        size="xs"
                        loading={isRemovingBg}
                        onClick={handleToggleCleanBg}
                      >
                        {isRemovingBg ? "Processing..." : useCleanBg ? "ON" : "Remove BG"}
                      </Button>
                    </div>

                    {useCleanBg && (
                      <div className="space-y-2.5 pt-1 border-t border-line">
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setBgVariant("white")}
                            className={cn(
                              "py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-all flex items-center justify-center gap-1.5",
                              bgVariant === "white"
                                ? "bg-emerald-500 text-zinc-950 font-semibold border-emerald-400"
                                : "bg-surface text-ink-secondary border-line hover:text-ink"
                            )}
                          >
                            <span className="h-2.5 w-2.5 rounded-full bg-white border border-black/20" />
                            <span>White BG</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setBgVariant("dark")}
                            className={cn(
                              "py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-all flex items-center justify-center gap-1.5",
                              bgVariant === "dark"
                                ? "bg-emerald-500 text-zinc-950 font-semibold border-emerald-400"
                                : "bg-surface text-ink-secondary border-line hover:text-ink"
                            )}
                          >
                            <span className="h-2.5 w-2.5 rounded-full bg-zinc-950 border border-white/30" />
                            <span>Dark BG</span>
                          </button>
                        </div>

                        <label className="flex items-center justify-between gap-2 cursor-pointer text-[11px] text-ink-secondary">
                          <span>Auto-crop subject (BiRefNet HD)</span>
                          <input
                            type="checkbox"
                            checked={autoCrop}
                            onChange={(e) => {
                              const nextVal = e.target.checked;
                              setAutoCrop(nextVal);
                              if (sourceImg) {
                                runCleanBgPipeline(sourceImg.dataUrl, nextVal);
                              }
                            }}
                            className="h-3.5 w-3.5 rounded border-line accent-emerald-500"
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  <label
                    htmlFor="ascii-image-upload"
                    className="block w-full text-center py-2 px-3 rounded-xl border border-line bg-canvas hover:bg-elevated text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer transition-colors"
                  >
                    Replace Image
                  </label>
                </div>
              ) : (
                <label
                  htmlFor="ascii-image-upload"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={cn(
                    "flex flex-col items-center justify-center p-7 rounded-2xl border-2 border-dashed cursor-pointer transition-all text-center",
                    isDragging
                      ? "border-emerald-400 bg-emerald-500/10"
                      : "border-line hover:border-line-strong bg-canvas hover:bg-elevated"
                  )}
                >
                  <div className="h-11 w-11 rounded-xl bg-elevated border border-line flex items-center justify-center mb-3 text-emerald-400">
                    <Upload className="h-5 w-5" />
                  </div>
                  <span className="text-xs font-semibold text-ink">
                    Click or drop any image here
                  </span>
                  <span className="text-[11px] text-ink-muted mt-1">
                    Instant ASCII conversion • Optional AI BG filter
                  </span>
                </label>
              )}
            </CardContent>
          </Card>

          {/* Custom Name Signature & Base Charset Card */}
          <Card>
            <CardContent className="p-5 space-y-4">
              <div>
                <Label htmlFor="ascii-custom-name">
                  Hidden Name Signature (auto-lowercase)
                </Label>
                <Input
                  id="ascii-custom-name"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value.toLowerCase())}
                  placeholder="Enter your name (optional)"
                  maxLength={40}
                  className="font-mono lowercase"
                />
                <p className="text-[11px] text-ink-muted mt-1.5">
                  Embedded <strong className="text-ink-secondary">once</strong> in exact lowercase sequence (spaces replaced with{" "}
                  <code className="text-ink-secondary">_</code>) inside the main subject. The rest of the art uses only{" "}
                  <code className="text-ink-secondary">ASCII_CHARS</code>.
                </p>
              </div>

              {result?.signature && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px]">
                  <span className="text-ink-secondary">Signature Embedded (1×)</span>
                  <code className="font-mono text-emerald-300 font-semibold">
                    {result.signature}
                  </code>
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-ink-muted">Base ASCII Palette</span>
                  <span className="font-mono text-ink-subtle">
                    {BASE_ASCII_CHARS.length} chars
                  </span>
                </div>
                <div className="flex flex-wrap gap-1 p-2.5 rounded-xl bg-canvas border border-line font-mono text-xs">
                  {(result?.charset || BASE_ASCII_CHARS).map((ch, idx) => (
                    <span
                      key={`${ch}-${idx}`}
                      className="h-6 min-w-[24px] px-1.5 rounded-md flex items-center justify-center border text-[11px] bg-surface text-ink-secondary border-line"
                    >
                      {ch}
                    </span>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Quality & Fine-Tuning Controls */}
          <Card>
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                <Sliders className="h-3.5 w-3.5 text-emerald-400" />
                <span>Clarity & Rendering</span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink-secondary">Detail Resolution (Width)</span>
                  <span className="font-mono text-ink font-medium">{width} chars</span>
                </div>
                <input
                  type="range"
                  min={60}
                  max={220}
                  step={5}
                  value={width}
                  onChange={(e) => setWidth(Number(e.target.value))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink-secondary">Contrast</span>
                  <span className="font-mono text-ink font-medium">{contrast.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={0.8}
                  max={2.0}
                  step={0.05}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink-secondary">Edge Sharpness</span>
                  <span className="font-mono text-ink font-medium">{sharpness.toFixed(2)}×</span>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={2.6}
                  step={0.1}
                  value={sharpness}
                  onChange={(e) => setSharpness(Number(e.target.value))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setColorMode(false)}
                  className={cn(
                    "py-2 px-3 rounded-xl border text-xs font-medium transition-all",
                    !colorMode
                      ? "bg-emerald-500 text-zinc-950 font-semibold border-emerald-400"
                      : "bg-canvas text-ink-secondary border-line hover:text-ink"
                  )}
                >
                  Monochrome
                </button>
                <button
                  type="button"
                  onClick={() => setColorMode(true)}
                  className={cn(
                    "py-2 px-3 rounded-xl border text-xs font-medium transition-all",
                    colorMode
                      ? "bg-emerald-500 text-zinc-950 font-semibold border-emerald-400"
                      : "bg-canvas text-ink-secondary border-line hover:text-ink"
                  )}
                >
                  Full Color
                </button>
              </div>

              <label className="flex items-center justify-between gap-2 pt-1 cursor-pointer text-xs text-ink-secondary">
                <span>Invert brightness (Light Canvas)</span>
                <input
                  type="checkbox"
                  checked={invert}
                  onChange={(e) => setInvert(e.target.checked)}
                  className="h-4 w-4 rounded border-line accent-emerald-500"
                />
              </label>
            </CardContent>
          </Card>
        </div>

        {/* Right Live Output Canvas (8 cols) */}
        <div className="lg:col-span-8 min-w-0">
          <Card className="overflow-hidden">
            {/* Output Toolbar */}
            <div className="px-3 sm:px-4 py-3 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-surface">
              <div className="flex items-center justify-between sm:justify-start gap-2.5">
                <span className="text-xs font-semibold text-ink">ASCII Preview</span>
                {(isRemovingBg || isGenerating) && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400">
                    <RefreshCw className="h-3 w-3 animate-spin" />
                    {isRemovingBg ? "Removing BG..." : "Rendering..."}
                  </span>
                )}
                {result && !isGenerating && !isRemovingBg && (
                  <span className="text-[11px] font-mono text-ink-muted">
                    {result.cols}×{result.rows} • {result.processing_ms}ms
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <div className="inline-flex items-center gap-0.5 bg-canvas border border-line rounded-lg px-1 py-0.5">
                  <button
                    type="button"
                    onClick={() => setFontSize((s) => Math.max(2.5, Math.round((s - 0.5) * 2) / 2))}
                    className="p-1 text-ink-muted hover:text-ink"
                    title="Zoom out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-[11px] font-mono text-ink-secondary px-1 min-w-[34px] text-center">
                    {fontSize}px
                  </span>
                  <button
                    type="button"
                    onClick={() => setFontSize((s) => Math.min(14, Math.round((s + 0.5) * 2) / 2))}
                    className="p-1 text-ink-muted hover:text-ink"
                    title="Zoom in"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  {result && (
                    <button
                      type="button"
                      onClick={() => setFontSize(computeFitFontSize(result.cols))}
                      className="px-1.5 py-0.5 ml-0.5 rounded bg-surface hover:bg-elevated text-[10px] font-medium text-ink-secondary hover:text-ink border-l border-line"
                      title="Fit to screen width"
                    >
                      Fit
                    </button>
                  )}
                </div>

                <Button
                  variant="outline"
                  size="xs"
                  disabled={!result}
                  onClick={handleCopyText}
                  leftIcon={
                    copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )
                  }
                  className="sm:h-8 sm:px-3"
                >
                  {copied ? "Copied" : "Copy"}
                </Button>

                <Button
                  variant="outline"
                  size="xs"
                  disabled={!result}
                  onClick={handleDownloadTxt}
                  leftIcon={<FileText className="h-3.5 w-3.5" />}
                  className="sm:h-8 sm:px-3"
                >
                  .TXT
                </Button>

                <Button
                  variant="primary"
                  size="xs"
                  disabled={!activeImageData || exportingPreset !== null}
                  loading={exportingPreset === "original"}
                  onClick={() => handleDownloadPng("original")}
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                  className="sm:h-8 sm:px-3"
                >
                  HD PNG
                </Button>
              </div>
            </div>

            {/* 2K Framed Wallpaper Export Strip */}
            <div className="px-3 sm:px-4 py-2.5 border-b border-line bg-canvas/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-ink-secondary">
                  2K Framed Wallpapers
                </span>
                <span className="hidden md:inline text-[11px] text-ink-muted">
                  (Auto-centered subject • Seamless background)
                </span>
              </div>

              <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-2">
                <Button
                  variant="outline"
                  size="xs"
                  disabled={!activeImageData || exportingPreset !== null}
                  loading={exportingPreset === "desktop"}
                  onClick={() => handleDownloadPng("desktop")}
                  leftIcon={<Monitor className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                  className="px-2 sm:px-2.5"
                >
                  <span className="truncate">Desktop</span>
                  <span className="hidden sm:inline text-[10px] font-mono text-ink-muted ml-0.5">
                    2560×1440
                  </span>
                </Button>

                <Button
                  variant="outline"
                  size="xs"
                  disabled={!activeImageData || exportingPreset !== null}
                  loading={exportingPreset === "tablet"}
                  onClick={() => handleDownloadPng("tablet")}
                  leftIcon={<Tablet className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                  className="px-2 sm:px-2.5"
                >
                  <span className="truncate">Tablet</span>
                  <span className="hidden sm:inline text-[10px] font-mono text-ink-muted ml-0.5">
                    2048×2732
                  </span>
                </Button>

                <Button
                  variant="outline"
                  size="xs"
                  disabled={!activeImageData || exportingPreset !== null}
                  loading={exportingPreset === "mobile"}
                  onClick={() => handleDownloadPng("mobile")}
                  leftIcon={<Smartphone className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                  className="px-2 sm:px-2.5"
                >
                  <span className="truncate">Mobile</span>
                  <span className="hidden sm:inline text-[10px] font-mono text-ink-muted ml-0.5">
                    1440×3120
                  </span>
                </Button>
              </div>
            </div>

            {/* Viewport — scrollable safely on mobile without left-edge flex clipping */}
            <div
              ref={previewBoxRef}
              className={cn(
                "min-h-[300px] sm:min-h-[520px] max-h-[68vh] sm:max-h-[75vh] overflow-auto p-3 sm:p-5 transition-colors",
                invert ? "bg-[#F8F9FB] text-[#18181B]" : "bg-[#0D0E11] text-[#E6EAF0]"
              )}
            >
              {!sourceImg ? (
                <div className="min-h-[260px] sm:min-h-[460px] flex items-center justify-center">
                  <div className="text-center max-w-sm space-y-3 py-8">
                    <div className="h-12 w-12 sm:h-14 sm:w-14 rounded-2xl bg-surface border border-line text-emerald-400 flex items-center justify-center mx-auto">
                      <Sparkles className="h-5 w-5 sm:h-6 sm:w-6" />
                    </div>
                    <h3 className={cn("text-sm font-semibold", invert ? "text-zinc-900" : "text-ink")}>
                      Upload a photo to create clean ASCII art
                    </h3>
                    <p className={cn("text-xs leading-relaxed", invert ? "text-zinc-500" : "text-ink-muted")}>
                      Your photo converts into crisp ASCII art instantly in RAM — nothing is saved to any database, and you can apply the AI White/Dark BG filter whenever you like.
                    </p>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      leftIcon={<ImageIcon className="h-4 w-4" />}
                    >
                      Choose Photo
                    </Button>
                  </div>
                </div>
              ) : isRemovingBg ? (
                <div className="min-h-[260px] sm:min-h-[460px] flex flex-col items-center justify-center gap-2.5 text-xs text-center">
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-500" />
                  <span className={invert ? "text-zinc-700 font-medium" : "text-ink font-medium"}>
                    Removing background with BiRefNet AI...
                  </span>
                </div>
              ) : result ? (
                <div className="min-w-fit mx-auto flex justify-center">
                  <pre
                    className="font-mono whitespace-pre select-all tracking-normal"
                    style={{
                      fontSize: `${fontSize}px`,
                      lineHeight: `${Math.max(3, Number((fontSize * 1.08).toFixed(2)))}px`,
                    }}
                  >
                    {colorMode && result.colored_rows
                      ? result.colored_rows.map((row, rIdx) => (
                          <div key={rIdx}>
                            {row.map(([text, hex], sIdx) => (
                              <span
                                key={sIdx}
                                style={hex === "transparent" ? undefined : { color: hex }}
                              >
                                {text}
                              </span>
                            ))}
                          </div>
                        ))
                      : result.ascii_text}
                  </pre>
                </div>
              ) : (
                <div className="min-h-[260px] sm:min-h-[460px] flex flex-col items-center justify-center gap-2 text-xs">
                  <RefreshCw className="h-5 w-5 animate-spin text-emerald-500" />
                  <span className={invert ? "text-zinc-600" : "text-ink-muted"}>
                    Converting image to crisp ASCII...
                  </span>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
