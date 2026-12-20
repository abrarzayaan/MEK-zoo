"use client";

import React from "react";
import { Wrench, QrCode, FileSpreadsheet, TerminalSquare, Download } from "lucide-react";
import { useStudioStore } from "@/lib/store";
import { BRAND } from "@/lib/brand";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

interface HeaderProps {
  onOpenBulkModal: () => void;
}

export function Header({ onOpenBulkModal }: HeaderProps) {
  const { activeTab, setActiveTab } = useStudioStore();

  const navItems: {
    id: "studio" | "ascii" | "video";
    label: string;
    mobileLabel: string;
    icon: React.ElementType;
  }[] = [
    { id: "studio", label: "QR Studio", mobileLabel: "QR", icon: QrCode },
    { id: "ascii", label: "ASCII Art", mobileLabel: "ASCII", icon: TerminalSquare },
    { id: "video", label: "Video DL", mobileLabel: "Video", icon: Download },
  ];

  return (
    <header className="sticky top-0 z-40 w-full bg-surface/95 backdrop-blur-md border-b border-line">
      <div className="max-w-6xl mx-auto px-3 sm:px-6">
        <div className="h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveTab("studio")}
            className="flex items-center gap-2 sm:gap-2.5 text-left group focus:outline-none shrink-0"
          >
            <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl bg-emerald-500 text-zinc-950 flex items-center justify-center shadow-sm group-hover:bg-emerald-400 transition-colors">
              <Wrench className="h-4 w-4 sm:h-5 sm:w-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-sm sm:text-base text-ink tracking-tight">
                  {BRAND.name}
                </span>
                <span className="hidden sm:inline-block text-[10px] font-medium text-ink-muted bg-elevated px-1.5 py-0.5 rounded-md">
                  {BRAND.badge}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted leading-none hidden sm:block">
                {BRAND.tagline}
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
                    "flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap",
                    isActive
                      ? "bg-elevated text-ink shadow-sm"
                      : "text-ink-secondary hover:text-ink"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Button
              variant="outline"
              size="xs"
              onClick={onOpenBulkModal}
              leftIcon={<FileSpreadsheet className="h-3.5 w-3.5 text-ink-muted" />}
              className="sm:h-8 sm:px-3"
            >
              <span className="hidden sm:inline">Bulk QR CSV</span>
              <span className="sm:hidden">Bulk QR</span>
            </Button>
          </div>
        </div>

        {/* Mobile Full-Width 3-Tab Segmented Bar */}
        <nav className="md:hidden pb-2.5">
          <div className="grid grid-cols-3 gap-1 bg-canvas p-1 rounded-xl border border-line">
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
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </header>
  );
}
