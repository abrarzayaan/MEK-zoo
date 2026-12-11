"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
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
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { AsciiBgFill, AsciiGenerateResponse } from "@/lib/types";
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

    ctx.fillStyle = "#111215";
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

  // Source image & cached AI cutout (strictly in RAM)
  const [sourceImg, setSourceImg] = useState<CompressedImageInfo | null>(null);
  const [cutoutDataUrl, setCutoutDataUrl] = useState<string | null>(null);
  const [removeBgEnabled, setRemoveBgEnabled] = useState(false);
  const [isRemovingBg, setIsRemovingBg] = useState(false);
  const [bgFill, setBgFill] = useState<AsciiBgFill>("transparent");
  const [isDragging, setIsDragging] = useState(false);

  // Controls
  const [customName, setCustomName] = useState("");
  const [width, setWidth] = useState(130);
  const [contrast, setContrast] = useState(1.25);
  const [sharpness, setSharpness] = useState(1.4);
  const [colorMode, setColorMode] = useState(false);
  const [invert, setInvert] = useState(false);
  const [fontSize, setFontSize] = useState(7);

  // Output state
  const [result, setResult] = useState<AsciiGenerateResponse | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [copied, setCopied] = useState(false);

  const extractedLowercaseChars = useMemo(() => {
    const seen = new Set<string>();
    const chars: string[] = [];
    for (const ch of customName.toLowerCase()) {
      if (ch.trim() && !seen.has(ch)) {
        seen.add(ch);
        chars.push(ch);
      }
    }
    return chars;
  }, [customName]);

  const activeImageData = removeBgEnabled && cutoutDataUrl ? cutoutDataUrl : sourceImg?.dataUrl || null;
  const effectiveBgFill: AsciiBgFill = removeBgEnabled && cutoutDataUrl ? bgFill : "original";

  const processFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file (JPG, PNG, WebP, etc.)");
      return;
    }

    try {
      const compressed = await compressImageInBrowser(file, 1200, 0.86);
      setSourceImg(compressed);
      setCutoutDataUrl(null);
      setRemoveBgEnabled(false);
      toast.success("Image compressed in memory", {
        description: `${formatBytes(compressed.originalBytes)} → ${formatBytes(compressed.compressedBytes)}`,
      });
    } catch (err: any) {
      toast.error(err?.message || "Failed to process image");
    }
  };

  const handleToggleRemoveBg = async () => {
    if (!sourceImg) return;

    // If turning OFF, simply switch back to original image instantly
    if (removeBgEnabled) {
      setRemoveBgEnabled(false);
      return;
    }

    // If we already computed the cutout for this image in RAM, reuse instantly!
    if (cutoutDataUrl) {
      setRemoveBgEnabled(true);
      return;
    }

    // Otherwise run rembg AI once in RAM
    setIsRemovingBg(true);
    try {
      const res = await api.removeAsciiBackground(sourceImg.dataUrl);
      setCutoutDataUrl(res.cutout_data_url);
      setRemoveBgEnabled(true);
      setBgFill("transparent");
      toast.success(`Background removed in ${(res.processing_ms / 1000).toFixed(1)}s`, {
        description: "Cached in memory — switch White/Black/Clean Space instantly.",
      });
    } catch (err: any) {
      toast.error(err?.message || "AI background removal failed");
    } finally {
      setIsRemovingBg(false);
    }
  };

  const handleSelectBgFill = (mode: AsciiBgFill) => {
    setBgFill(mode);
    // Helpful smart canvas alignment: White BG looks crispest with Light Canvas (invert=true),
    // Black BG looks crispest with Dark Canvas (invert=false).
    if (mode === "white") setInvert(true);
    if (mode === "black") setInvert(false);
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
    setCutoutDataUrl(null);
    setRemoveBgEnabled(false);
    setResult(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Auto-generate ASCII with debounce whenever active image or settings change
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
          bg_fill: effectiveBgFill,
        });
        if (!cancelled) {
          setResult(res);
          if (width >= 180 && fontSize > 6) setFontSize(5);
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
  }, [activeImageData, customName, width, contrast, sharpness, invert, colorMode, effectiveBgFill]);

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

  const handleDownloadPng = async () => {
    if (!activeImageData) return;
    setIsExportingPng(true);
    try {
      const blob = await api.exportAsciiPng({
        image_data: activeImageData,
        custom_name: customName.toLowerCase(),
        width,
        contrast,
        sharpness,
        invert,
        color_mode: colorMode,
        bg_fill: effectiveBgFill,
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const base = sourceImg?.fileName.replace(/\.[^.]+$/, "") || "ascii-art";
      link.download = `${base}-ascii-hd.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Downloaded HD ASCII PNG");
    } catch (err: any) {
      toast.error(err?.message || "Failed to export PNG");
    } finally {
      setIsExportingPng(false);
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
            Upload any photo size — auto-compressed in memory with optional AI background removal & custom lowercase name characters.
          </p>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Controls (4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Upload + AI Background Removal Card */}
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
                  <div className="relative rounded-xl overflow-hidden border border-line bg-canvas p-2 flex items-center gap-3">
                    <img
                      src={removeBgEnabled && cutoutDataUrl ? cutoutDataUrl : sourceImg.dataUrl}
                      alt="Uploaded preview"
                      className={cn(
                        "h-16 w-16 object-cover rounded-lg border border-line shrink-0",
                        removeBgEnabled && bgFill === "white" && "bg-white",
                        removeBgEnabled && bgFill === "black" && "bg-[#111215]",
                        removeBgEnabled && bgFill === "transparent" && "bg-preview-grid"
                      )}
                    />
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
                        {removeBgEnabled ? "AI Cutout Active (RAM)" : `${sourceImg.width}×${sourceImg.height}px buffer`}
                      </p>
                    </div>
                  </div>

                  {/* AI Background Removal Toggle */}
                  <div className="p-3 rounded-xl bg-canvas border border-line space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Scissors className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                        <span className="text-xs font-medium text-ink truncate">
                          AI Background Remover
                        </span>
                      </div>
                      <Button
                        variant={removeBgEnabled ? "primary" : "outline"}
                        size="xs"
                        loading={isRemovingBg}
                        onClick={handleToggleRemoveBg}
                      >
                        {isRemovingBg
                          ? "Removing..."
                          : removeBgEnabled
                          ? "ON"
                          : "Remove BG"}
                      </Button>
                    </div>

                    {isRemovingBg && (
                      <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
                        <Loader2 className="h-3 w-3 animate-spin text-emerald-400" />
                        Isolating subject with local AI (first run downloads model once)...
                      </p>
                    )}

                    {removeBgEnabled && cutoutDataUrl && (
                      <div className="space-y-1.5 pt-1 border-t border-line">
                        <span className="text-[10px] text-ink-muted uppercase tracking-wider font-medium">
                          Background Style
                        </span>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { id: "transparent", label: "Clean Space" },
                              { id: "white", label: "White BG" },
                              { id: "black", label: "Black BG" },
                            ] as { id: AsciiBgFill; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleSelectBgFill(opt.id)}
                              className={cn(
                                "py-1.5 px-2 rounded-lg border text-[11px] font-medium transition-all",
                                bgFill === opt.id
                                  ? "bg-emerald-500 text-zinc-950 font-semibold border-emerald-400"
                                  : "bg-surface text-ink-secondary border-line hover:text-ink"
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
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
                    JPG, PNG, WebP • Any file size (auto-compressed)
                  </span>
                </label>
              )}
            </CardContent>
          </Card>

          {/* Custom Name & Charset Card */}
          <Card>
            <CardContent className="p-5 space-y-4">
              <div>
                <Label htmlFor="ascii-custom-name">
                  Custom Name Characters (auto-lowercase)
                </Label>
                <Input
                  id="ascii-custom-name"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value.toLowerCase())}
                  placeholder="e.g. abrar, smartqr..."
                  maxLength={40}
                  className="font-mono lowercase"
                />
                <p className="text-[11px] text-ink-muted mt-1.5">
                  Each unique lowercase letter is merged into{" "}
                  <code className="text-ink-secondary">ASCII_CHARS</code> and density-sorted for maximum clarity.
                </p>
              </div>

              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-ink-muted">Active Character Palette</span>
                  <span className="font-mono text-ink-subtle">
                    {result?.charset?.length || BASE_ASCII_CHARS.length + extractedLowercaseChars.length} chars
                  </span>
                </div>
                <div className="flex flex-wrap gap-1 p-2.5 rounded-xl bg-canvas border border-line font-mono text-xs">
                  {(result?.charset || [...BASE_ASCII_CHARS, ...extractedLowercaseChars]).map(
                    (ch, idx) => {
                      const isFromName = extractedLowercaseChars.includes(ch);
                      return (
                        <span
                          key={`${ch}-${idx}`}
                          className={cn(
                            "h-6 min-w-[24px] px-1.5 rounded-md flex items-center justify-center border text-[11px]",
                            isFromName
                              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35 font-semibold"
                              : "bg-surface text-ink-secondary border-line"
                          )}
                          title={isFromName ? "Added from your name" : "Base ASCII_CHARS"}
                        >
                          {ch}
                        </span>
                      );
                    }
                  )}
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
        <div className="lg:col-span-8">
          <Card className="overflow-hidden">
            {/* Output Toolbar */}
            <div className="px-4 py-3 border-b border-line flex flex-wrap items-center justify-between gap-3 bg-surface">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-semibold text-ink">ASCII Preview</span>
                {isGenerating && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400">
                    <RefreshCw className="h-3 w-3 animate-spin" />
                    Rendering...
                  </span>
                )}
                {result && !isGenerating && (
                  <span className="text-[11px] font-mono text-ink-muted">
                    {result.cols}×{result.rows} • {result.processing_ms}ms
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1 bg-canvas border border-line rounded-lg px-1.5 py-0.5">
                  <button
                    type="button"
                    onClick={() => setFontSize((s) => Math.max(3, s - 1))}
                    className="p-1 text-ink-muted hover:text-ink"
                    title="Zoom out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-[11px] font-mono text-ink-secondary px-1">
                    {fontSize}px
                  </span>
                  <button
                    type="button"
                    onClick={() => setFontSize((s) => Math.min(14, s + 1))}
                    className="p-1 text-ink-muted hover:text-ink"
                    title="Zoom in"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  disabled={!result}
                  onClick={handleCopyText}
                  leftIcon={
                    copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )
                  }
                >
                  {copied ? "Copied" : "Copy"}
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  disabled={!result}
                  onClick={handleDownloadTxt}
                  leftIcon={<FileText className="h-3.5 w-3.5" />}
                >
                  .TXT
                </Button>

                <Button
                  variant="primary"
                  size="sm"
                  disabled={!activeImageData}
                  loading={isExportingPng}
                  onClick={handleDownloadPng}
                  leftIcon={<Download className="h-3.5 w-3.5" />}
                >
                  HD PNG
                </Button>
              </div>
            </div>

            {/* Viewport */}
            <div
              className={cn(
                "min-h-[520px] max-h-[75vh] overflow-auto p-5 flex items-center justify-center transition-colors",
                invert ? "bg-[#F8F9FB] text-[#18181B]" : "bg-[#0D0E11] text-[#E6EAF0]"
              )}
            >
              {!sourceImg ? (
                <div className="text-center max-w-sm space-y-3 py-16">
                  <div className="h-14 w-14 rounded-2xl bg-surface border border-line text-emerald-400 flex items-center justify-center mx-auto">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <h3 className="text-sm font-semibold text-ink">
                    Upload an image to generate ASCII art
                  </h3>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Your photo is compressed locally in your browser and converted purely in RAM — nothing is ever saved to any database.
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
              ) : result ? (
                <pre
                  className="font-mono whitespace-pre select-all tracking-normal"
                  style={{
                    fontSize: `${fontSize}px`,
                    lineHeight: `${Math.max(4, Math.round(fontSize * 1.08))}px`,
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
              ) : (
                <div className="flex flex-col items-center gap-2 text-ink-muted text-xs py-16">
                  <RefreshCw className="h-5 w-5 animate-spin text-emerald-400" />
                  <span>Converting image to high-detail ASCII...</span>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
