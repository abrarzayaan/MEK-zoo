"use client";

import React from "react";
import { QrCode, LayoutGrid, PlusCircle, FileSpreadsheet, TerminalSquare, Download } from "lucide-react";
import { useStudioStore } from "@/lib/store";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

interface HeaderProps {
  onOpenBulkModal: () => void;
  onOpenNewFolderModal?: () => void;
  qrCount?: number;
}

export function Header({ onOpenBulkModal, qrCount }: HeaderProps) {
  const { activeTab, setActiveTab } = useStudioStore();

  const navItems: {
    id: "studio" | "manager" | "ascii" | "video";
    label: string;
    mobileLabel: string;
    icon: React.ElementType;
    count?: number;
  }[] = [
    { id: "studio", label: "Create QR", mobileLabel: "Create", icon: PlusCircle },
    {
      id: "manager",
      label: "My QR Codes",
      mobileLabel: "My QRs",
      icon: LayoutGrid,
      count: qrCount,
    },
    { id: "ascii", label: "ASCII Art", mobileLabel: "ASCII", icon: TerminalSquare },
    { id: "video", label: "Video DL", mobileLabel: "Video", icon: Download },
  ];

  return (
    <header className="sticky top-0 z-40 w-full bg-surface/95 backdrop-blur-md border-b border-line">
      <div className="max-w-6xl mx-auto px-3 sm:px-6">
        {/* Top Row: Brand + Desktop Nav + Right Actions */}
        <div className="h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveTab("studio")}
            className="flex items-center gap-2 sm:gap-2.5 text-left group focus:outline-none shrink-0"
          >
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-emerald-500 text-zinc-950 flex items-center justify-center shadow-sm group-hover:bg-emerald-400 transition-colors">
              <QrCode className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-sm sm:text-base text-ink tracking-tight">
                  SmartQR
                </span>
                <span className="hidden sm:inline-block text-[10px] font-medium text-ink-muted bg-elevated px-1.5 py-0.5 rounded-md">
                  Studio
                </span>
              </div>
              <p className="text-[11px] text-ink-muted leading-none hidden sm:block">
                Dynamic QR Workspace
              </p>
            </div>
          </button>

          {/* Desktop Center Navigation Switcher */}
          <nav className="hidden md:flex items-center bg-canvas p-1 rounded-xl border border-line">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={cn(
                    "flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap",
                    isActive
                      ? "bg-elevated text-ink shadow-sm"
                      : "text-ink-secondary hover:text-ink"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {typeof item.count === "number" && (
                    <span
                      className={cn(
                        "ml-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-mono",
                        isActive ? "bg-canvas text-ink" : "bg-surface text-ink-muted"
                      )}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button
              variant="outline"
              size="xs"
              onClick={onOpenBulkModal}
              leftIcon={<FileSpreadsheet className="h-3.5 w-3.5 text-ink-muted" />}
              className="sm:h-8 sm:px-3"
            >
              <span className="hidden xs:inline sm:inline">Bulk CSV</span>
              <span className="xs:hidden sm:hidden">Bulk</span>
            </Button>
            {activeTab === "manager" && (
              <Button
                variant="primary"
                size="xs"
                onClick={() => setActiveTab("studio")}
                leftIcon={<PlusCircle className="h-3.5 w-3.5" />}
                className="sm:h-8 sm:px-3"
              >
                New QR
              </Button>
            )}
          </div>
        </div>

        {/* Mobile Full-Width Segmented Tab Bar (< md) */}
        <nav className="md:hidden pb-2.5">
          <div className="grid grid-cols-4 gap-1 bg-canvas p-1 rounded-xl border border-line">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-medium transition-all",
                    isActive
                      ? "bg-elevated text-ink shadow-sm"
                      : "text-ink-secondary hover:text-ink"
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{item.mobileLabel}</span>
                  {typeof item.count === "number" && (
                    <span
                      className={cn(
                        "px-1 py-0.2 rounded text-[10px] font-mono shrink-0",
                        isActive ? "bg-canvas text-ink" : "bg-surface text-ink-muted"
                      )}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </header>
  );
}
