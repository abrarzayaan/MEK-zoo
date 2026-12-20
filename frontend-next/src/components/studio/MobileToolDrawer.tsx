"use client";

import React, { useEffect } from "react";
import {
  QrCode,
  TerminalSquare,
  Download,
  Scissors,
  Maximize2,
  X,
  FileSpreadsheet,
  ArrowUpRight,
  Check,
  Sparkles,
} from "lucide-react";
import { useStudioStore, StudioState } from "@/lib/store";
import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";

export type NavToolId = StudioState["activeTab"];

export interface NavToolItem {
  id: NavToolId;
  label: string;
  subtitle: string;
  icon: React.ElementType;
  accentBg: string;
  accentText: string;
  accentBorder: string;
}

export const NAV_TOOLS: NavToolItem[] = [
  {
    id: "studio",
    label: "Krixel",
    subtitle: "Encode & style codes",
    icon: QrCode,
    accentBg: "bg-emerald-500/15",
    accentText: "text-emerald-400",
    accentBorder: "border-emerald-500/30",
  },
  {
    id: "ascii",
    label: "Glyphza",
    subtitle: "Turn pixels into text",
    icon: TerminalSquare,
    accentBg: "bg-sky-500/15",
    accentText: "text-sky-400",
    accentBorder: "border-sky-500/30",
  },
  {
    id: "bg",
    label: "Poofzu",
    subtitle: "Vanish the backdrop",
    icon: Scissors,
    accentBg: "bg-violet-500/15",
    accentText: "text-violet-400",
    accentBorder: "border-violet-500/30",
  },
  {
    id: "resize",
    label: "Sqizmo",
    subtitle: "Stretch, shrink & fit",
    icon: Maximize2,
    accentBg: "bg-amber-500/15",
    accentText: "text-amber-400",
    accentBorder: "border-amber-500/30",
  },
  {
    id: "video",
    label: "Yoinkr",
    subtitle: "Grab media fast",
    icon: Download,
    accentBg: "bg-rose-500/15",
    accentText: "text-rose-400",
    accentBorder: "border-rose-500/30",
  },
];

interface MobileToolDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenBulkModal: () => void;
}

export function MobileToolDrawer({
  isOpen,
  onClose,
  onOpenBulkModal,
}: MobileToolDrawerProps) {
  const { activeTab, setActiveTab } = useStudioStore();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSelectTool = (id: NavToolId) => {
    setActiveTab(id);
    onClose();
  };

  const handleBulkClick = () => {
    onClose();
    onOpenBulkModal();
  };

  return (
    <div
      className="md:hidden fixed inset-0 z-50 flex flex-col justify-start"
      role="dialog"
      aria-modal="true"
      aria-label="Tool launcher menu"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close tool launcher"
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-sm animate-backdrop-in"
      />

      {/* Top App-Launcher Sheet */}
      <div className="relative z-10 mx-2.5 mt-2.5 rounded-3xl bg-surface/95 backdrop-blur-xl border border-line-strong shadow-modal overflow-hidden animate-drawer-in">
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-line/80">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 flex items-center justify-center">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink leading-tight">
                {BRAND.name} Tools
              </p>
              <p className="text-[11px] text-ink-muted leading-tight">
                Switch workspace instantly
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="h-8 w-8 rounded-xl bg-elevated border border-line text-ink-secondary hover:text-ink flex items-center justify-center active:scale-95 transition-all"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tool Cards List */}
        <div className="p-3 space-y-2 max-h-[calc(100dvh-11rem)] overflow-y-auto">
          {NAV_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const isActive = activeTab === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => handleSelectTool(tool.id)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "w-full flex items-center gap-3 p-2.5 rounded-2xl border text-left transition-all active:scale-[0.98]",
                  isActive
                    ? "bg-elevated border-emerald-500/40 shadow-sm"
                    : "bg-canvas/70 border-line/80 hover:bg-elevated/70 hover:border-line-strong"
                )}
              >
                <div
                  className={cn(
                    "h-10 w-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors",
                    tool.accentBg,
                    tool.accentText,
                    tool.accentBorder
                  )}
                >
                  <Icon className="h-5 w-5" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-ink truncate">
                      {tool.label}
                    </span>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-emerald-400 bg-emerald-500/15 px-1.5 py-0.5 rounded-md">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted truncate mt-0.5">
                    {tool.subtitle}
                  </p>
                </div>

                {!isActive && (
                  <ArrowUpRight className="h-4 w-4 text-ink-subtle shrink-0 mr-1" />
                )}
              </button>
            );
          })}
        </div>

        {/* Footer Quick Utility */}
        <div className="px-3 pb-3 pt-1">
          <button
            type="button"
            onClick={handleBulkClick}
            className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-canvas border border-dashed border-line-strong text-left hover:border-emerald-500/40 transition-all active:scale-[0.98]"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <FileSpreadsheet className="h-4 w-4 text-ink-muted shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-medium text-ink leading-tight">
                  Bulk QR CSV
                </p>
                <p className="text-[11px] text-ink-muted truncate">
                  Batch generate Krixel codes from CSV
                </p>
              </div>
            </div>
            <span className="text-[11px] font-medium text-emerald-400 shrink-0">
              Open
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
