"use client";

import React, { useEffect } from "react";
import { BookmarkPlus, X } from "lucide-react";
import { useStudioStore } from "@/lib/store";
import { DotStyle, EyeBall, EyeFrame, GradientType } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { Label } from "@/components/ui/Input";
import { cn } from "@/lib/utils";

interface BrandKitBarProps {
  onOpenSaveKitModal: () => void;
}

interface PresetItem {
  id: string;
  name: string;
  fg: string;
  fg2: string;
  bg: string;
  grad: GradientType;
  dot: DotStyle;
  eyeFrame: EyeFrame;
  eyeBall: EyeBall;
}

const PRESETS: PresetItem[] = [
  {
    id: "classic-ink",
    name: "Classic Ink",
    fg: "#111827",
    fg2: "#374151",
    bg: "#ffffff",
    grad: "solid",
    dot: "rounded",
    eyeFrame: "rounded",
    eyeBall: "circle",
  },
  {
    id: "ocean-blue",
    name: "Ocean Blue",
    fg: "#1d4ed8",
    fg2: "#0284c7",
    bg: "#ffffff",
    grad: "horizontal",
    dot: "liquid",
    eyeFrame: "circle",
    eyeBall: "circle",
  },
  {
    id: "forest-green",
    name: "Forest",
    fg: "#047857",
    fg2: "#059669",
    bg: "#ffffff",
    grad: "horizontal",
    dot: "gem",
    eyeFrame: "rounded",
    eyeBall: "square",
  },
  {
    id: "warm-coral",
    name: "Warm Coral",
    fg: "#c2410c",
    fg2: "#e11d48",
    bg: "#ffffff",
    grad: "horizontal",
    dot: "rounded",
    eyeFrame: "leaf",
    eyeBall: "leaf",
  },
  {
    id: "royal-indigo",
    name: "Indigo",
    fg: "#4338ca",
    fg2: "#6366f1",
    bg: "#ffffff",
    grad: "radial",
    dot: "circle",
    eyeFrame: "rounded",
    eyeBall: "circle",
  },
];

export function BrandKitBar({ onOpenSaveKitModal }: BrandKitBarProps) {
  const {
    applyPreset,
    applyBrandKit,
    customBrandKits,
    hydrateBrandKits,
    deleteLocalBrandKit,
    fg_color,
    fg_color_2,
    gradient_type,
  } = useStudioStore();

  useEffect(() => {
    hydrateBrandKits();
  }, [hydrateBrandKits]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <Label className="mb-0">Quick Style Presets</Label>
        <Button
          variant="outline"
          size="xs"
          onClick={onOpenSaveKitModal}
          leftIcon={<BookmarkPlus className="h-3.5 w-3.5 text-ink-muted" />}
        >
          Save Preset
        </Button>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {PRESETS.map((p) => {
          const isActive = fg_color === p.fg && fg_color_2 === p.fg2 && gradient_type === p.grad;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p)}
              className={cn(
                "shrink-0 inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-medium transition-all",
                isActive
                  ? "bg-emerald-500 text-zinc-950 font-semibold border-emerald-400 shadow-sm"
                  : "bg-canvas text-ink-secondary border-line hover:border-line-strong hover:bg-elevated hover:text-ink"
              )}
            >
              <span
                className="h-3 w-3 rounded-full shrink-0 ring-1 ring-black/10"
                style={{
                  background:
                    p.grad === "solid"
                      ? p.fg
                      : `linear-gradient(135deg, ${p.fg}, ${p.fg2})`,
                }}
              />
              <span>{p.name}</span>
            </button>
          );
        })}

        {customBrandKits.map((kit) => (
          <div
            key={kit.id}
            className="shrink-0 inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-xs font-medium"
          >
            <button
              type="button"
              onClick={() => applyBrandKit(kit)}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
            >
              <span
                className="h-3 w-3 rounded-full shrink-0 ring-1 ring-black/10"
                style={{
                  background:
                    kit.gradient_type === "solid"
                      ? kit.fg_color
                      : `linear-gradient(135deg, ${kit.fg_color}, ${kit.fg_color_2 || kit.fg_color})`,
                }}
              />
              <span>{kit.name}</span>
            </button>
            <button
              type="button"
              onClick={() => deleteLocalBrandKit(kit.id)}
              className="p-0.5 rounded-full hover:bg-emerald-500/25 text-emerald-300/70 hover:text-white"
              title="Remove saved preset"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
