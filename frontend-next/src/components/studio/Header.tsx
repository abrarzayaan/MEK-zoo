"use client";

import React, { useState } from "react";
import { Wrench, FileSpreadsheet, ChevronDown, LayoutGrid } from "lucide-react";
import { useStudioStore } from "@/lib/store";
import { BRAND } from "@/lib/brand";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { MobileToolDrawer, NAV_TOOLS } from "./MobileToolDrawer";

interface HeaderProps {
  onOpenBulkModal: () => void;
}

export function Header({ onOpenBulkModal }: HeaderProps) {
  const { activeTab, setActiveTab } = useStudioStore();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const currentTool =
    NAV_TOOLS.find((item) => item.id === activeTab) ?? NAV_TOOLS[0];
  const CurrentToolIcon = currentTool.icon;

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-surface/95 backdrop-blur-md border-b border-line">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 md:px-8">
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

            {/* Tablet & Desktop Center Navigation Switcher */}
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center bg-canvas p-1 rounded-xl border border-line"
            >
              {NAV_TOOLS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-1.5 px-3 lg:px-4 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap",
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

            {/* Mobile App-Launcher Switcher Pill */}
            <button
              type="button"
              onClick={() => setIsDrawerOpen(true)}
              aria-expanded={isDrawerOpen}
              aria-haspopup="dialog"
              aria-label={`Switch tool, current tool ${currentTool.label}`}
              className="md:hidden flex items-center gap-2 pl-2 pr-2.5 h-9 rounded-xl bg-canvas border border-line-strong text-ink shadow-sm active:scale-95 transition-all"
            >
              <span
                className={cn(
                  "h-6 w-6 rounded-lg flex items-center justify-center shrink-0",
                  currentTool.accentBg,
                  currentTool.accentText
                )}
              >
                <CurrentToolIcon className="h-3.5 w-3.5" />
              </span>
              <span className="text-xs font-semibold tracking-tight">
                {currentTool.label}
              </span>
              <span className="h-4 w-px bg-line mx-0.5" aria-hidden="true" />
              <LayoutGrid className="h-3.5 w-3.5 text-ink-muted" />
              <ChevronDown
                className={cn(
                  "h-3.5 w-3.5 text-ink-muted transition-transform duration-200",
                  isDrawerOpen && "rotate-180 text-emerald-400"
                )}
              />
            </button>

            {/* Desktop Right Action */}
            <div className="hidden md:flex items-center gap-1.5 sm:gap-2 shrink-0">
              <Button
                variant="outline"
                size="xs"
                onClick={onOpenBulkModal}
                leftIcon={<FileSpreadsheet className="h-3.5 w-3.5 text-ink-muted" />}
                className="h-8 px-3"
              >
                <span>Bulk QR CSV</span>
              </Button>
            </div>
          </div>
        </div>
      </header>

      <MobileToolDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onOpenBulkModal={onOpenBulkModal}
      />
    </>
  );
}
