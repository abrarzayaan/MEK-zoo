"use client";

import React, { useState } from "react";
import { Download, Copy, Check, FileDown, Printer } from "lucide-react";
import { toast } from "sonner";
import { useStudioStore } from "@/lib/store";
import { BRAND } from "@/lib/brand";
import { copyToClipboard } from "@/lib/utils";
import { Button } from "@/components/ui/Button";

interface ExportBarProps {
  previewBlob: Blob | null;
}

export function ExportBar({ previewBlob }: ExportBarProps) {
  const { getPayload } = useStudioStore();
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  const handleDownloadPng = async (size: number = 1200) => {
    setDownloading("png");
    try {
      const payload = getPayload();
      const res = await fetch(`/api/qr/preview?format=png&size=${size}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${BRAND.filePrefix}-qr-${Date.now()}-${size}px.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`Downloaded PNG (${size}px)`);
    } catch {
      toast.error("Failed to download PNG");
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadSvg = async () => {
    setDownloading("svg");
    try {
      const payload = getPayload();
      const res = await fetch("/api/qr/preview?format=svg", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${BRAND.filePrefix}-qr-vector-${Date.now()}.svg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Downloaded SVG vector");
    } catch {
      toast.error("Failed to download SVG");
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloading("pdf");
    try {
      const payload = getPayload();
      const res = await fetch("/api/qr/preview?format=pdf&size=2400", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${BRAND.filePrefix}-qr-print-300dpi-${Date.now()}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Downloaded 300 DPI Print PDF");
    } catch {
      toast.error("Failed to download PDF");
    } finally {
      setDownloading(null);
    }
  };

  const handleCopyImage = async () => {
    if (!previewBlob) {
      toast.error("Preview image unavailable");
      return;
    }
    try {
      if (typeof window !== "undefined" && navigator.clipboard && (window as any).ClipboardItem) {
        const item = new (window as any).ClipboardItem({ "image/png": previewBlob });
        await navigator.clipboard.write([item]);
        toast.success("QR image copied to clipboard");
      } else {
        toast.info("Image copy not supported in this browser");
      }
    } catch {
      toast.error("Clipboard permission denied");
    }
  };

  const handleCopyLink = async () => {
    const payload = getPayload();
    const success = await copyToClipboard(payload.target_url);
    if (success) {
      setCopiedLink(true);
      toast.success("Target payload copied");
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <div className="space-y-3">
      {/* Primary Download Button */}
      <Button
        variant="primary"
        size="lg"
        loading={downloading === "png"}
        onClick={() => handleDownloadPng(1200)}
        leftIcon={<Download className="h-4 w-4" />}
        className="w-full"
      >
        {downloading === "png" ? "Generating PNG..." : "Download QR PNG (HD)"}
      </Button>

      {/* Secondary Format Row */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        <Button
          variant="outline"
          size="sm"
          loading={downloading === "svg"}
          onClick={handleDownloadSvg}
          leftIcon={<FileDown className="h-3.5 w-3.5 text-ink-muted shrink-0" />}
          className="px-2 sm:px-3 text-[11px] sm:text-xs"
        >
          SVG
        </Button>

        <Button
          variant="outline"
          size="sm"
          loading={downloading === "pdf"}
          onClick={handleDownloadPdf}
          leftIcon={<Printer className="h-3.5 w-3.5 text-ink-muted shrink-0" />}
          className="px-2 sm:px-3 text-[11px] sm:text-xs"
        >
          PDF
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={() => handleDownloadPng(2400)}
          leftIcon={<Download className="h-3.5 w-3.5 text-ink-muted shrink-0" />}
          className="px-2 sm:px-3 text-[11px] sm:text-xs"
        >
          2400px
        </Button>
      </div>

      {/* Subtle Utility Row */}
      <div className="flex items-center justify-between pt-1">
        <Button
          variant="ghost"
          size="xs"
          onClick={handleCopyImage}
          leftIcon={<Copy className="h-3 w-3" />}
        >
          Copy Image
        </Button>

        <Button
          variant="ghost"
          size="xs"
          onClick={handleCopyLink}
          leftIcon={
            copiedLink ? (
              <Check className="h-3 w-3 text-emerald-400" />
            ) : (
              <Copy className="h-3 w-3" />
            )
          }
        >
          {copiedLink ? "Copied" : "Copy Payload"}
        </Button>
      </div>
    </div>
  );
}
