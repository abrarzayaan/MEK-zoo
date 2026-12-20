"use client";

import React from "react";
import { QrCode, TerminalSquare, Download, Scissors, Maximize2 } from "lucide-react";
import { useStudioStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const NAV_ITEMS: {
  id: "studio" | "ascii" | "bg" | "resize" | "video";
  label: string;
  icon: React.ElementType;
}[] = [
  { id: "studio", label: "Krixel", icon: QrCode },
  { id: "ascii", label: "Glyphza", icon: TerminalSquare },
  { id: "bg", label: "Poofzu", icon: Scissors },
  { id: "resize", label: "Sqizmo", icon: Maximize2 },
  { id: "video", label: "Yoinkr", icon: Download },
];

export function MobileBottomNav() {
  const { activeTab, setActiveTab } = useStudioStore();

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-lg border-t border-line pb-safe"
    >
      <div className="grid grid-cols-5 gap-0.5 px-1.5 pt-1.5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex flex-col items-center justify-center gap-1 min-h-[50px] rounded-xl px-2 py-1.5 text-[11px] font-medium transition-all active:scale-95",
                isActive
                  ? "text-emerald-400 bg-emerald-500/10"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              <Icon className={cn("h-5 w-5 shrink-0", isActive && "stroke-[2.25]")} />
              <span className="truncate leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
