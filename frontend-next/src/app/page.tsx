"use client";

import React, { useState } from "react";
import {
  FileText,
  Palette,
  ArrowRight,
  ArrowLeft,
  Grid,
  Paintbrush,
  Image as ImageIcon,
  Frame,
  Eye,
} from "lucide-react";
import { Header } from "@/components/studio/Header";
import { MobileBottomNav } from "@/components/studio/MobileBottomNav";
import { BrandKitBar } from "@/components/studio/BrandKitBar";
import { ContentSection } from "@/components/studio/ContentSection";
import { PatternSelector } from "@/components/studio/PatternSelector";
import { EyeSelector } from "@/components/studio/EyeSelector";
import { ColorEngine } from "@/components/studio/ColorEngine";
import { LogoUploader } from "@/components/studio/LogoUploader";
import { CtaFrameCustom } from "@/components/studio/CtaFrameCustom";
import { LivePreviewCard } from "@/components/preview/LivePreviewCard";
import { AsciiStudioView } from "@/components/ascii/AsciiStudioView";
import { BgRemoverView } from "@/components/bg/BgRemoverView";
import { ImageResizerView } from "@/components/image/ImageResizerView";
import { VideoDownloaderView } from "@/components/video/VideoDownloaderView";
import { BulkGeneratorModal } from "@/components/modals/BulkGeneratorModal";
import { SaveBrandKitModal } from "@/components/modals/SaveBrandKitModal";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useStudioStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type StudioStep = "content" | "design";
type MobilePane = "content" | "design" | "preview";
type DesignSubTab = "pattern" | "colors" | "logo" | "frame";

const STUDIO_STEPS: { id: StudioStep; num: string; label: string; icon: React.ElementType }[] = [
  { id: "content", num: "1", label: "Content", icon: FileText },
  { id: "design", num: "2", label: "Design & Export", icon: Palette },
];

const MOBILE_PANES: { id: MobilePane; label: string; icon: React.ElementType }[] = [
  { id: "content", label: "Content", icon: FileText },
  { id: "design", label: "Design", icon: Palette },
  { id: "preview", label: "Preview", icon: Eye },
];

const DESIGN_TABS: { id: DesignSubTab; label: string; icon: React.ElementType }[] = [
  { id: "pattern", label: "Shapes", icon: Grid },
  { id: "colors", label: "Colors", icon: Paintbrush },
  { id: "logo", label: "Logo", icon: ImageIcon },
  { id: "frame", label: "Frame", icon: Frame },
];

export default function Home() {
  const { activeTab } = useStudioStore();

  const [step, setStep] = useState<StudioStep>("content");
  const [mobilePane, setMobilePane] = useState<MobilePane>("content");
  const [designTab, setDesignTab] = useState<DesignSubTab>("pattern");
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [isSaveKitOpen, setIsSaveKitOpen] = useState(false);

  const handleSelectStep = (next: StudioStep) => {
    setStep(next);
    setMobilePane(next);
  };

  const handleSelectMobilePane = (pane: MobilePane) => {
    setMobilePane(pane);
    if (pane === "content" || pane === "design") {
      setStep(pane);
    }
  };

  return (
    <div className="min-h-dvh bg-canvas text-ink flex flex-col">
      <Header onOpenBulkModal={() => setIsBulkOpen(true)} />

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 md:px-8 pt-4 sm:pt-6 md:pt-8 pb-mobile-nav md:pb-8">
        {activeTab === "studio" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
            {/* Mobile & Tablet 3-Pane Segmented Switcher (replaces long scrolling) */}
            <div className="lg:hidden bg-surface border border-line rounded-2xl p-1 shadow-card grid grid-cols-3 gap-1 sticky top-[3.75rem] sm:top-[4.25rem] z-30 backdrop-blur-md">
              {MOBILE_PANES.map((p) => {
                const Icon = p.icon;
                const isActive = mobilePane === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectMobilePane(p.id)}
                    className={cn(
                      "flex items-center justify-center gap-1.5 min-h-[40px] py-2 px-2 rounded-xl text-xs font-medium transition-all active:scale-95",
                      isActive
                        ? "bg-emerald-500 text-zinc-950 font-semibold shadow-sm"
                        : "text-ink-secondary hover:text-ink hover:bg-canvas"
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{p.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Left Column: Clean 2-Step Guided Builder */}
            <div
              className={cn(
                "lg:col-span-7 space-y-4 sm:space-y-5",
                mobilePane === "preview" ? "hidden lg:block" : "block"
              )}
            >
              {/* Desktop Stepper Bar */}
              <div className="hidden lg:grid bg-surface border border-line rounded-2xl p-1.5 shadow-card grid-cols-2 gap-1.5">
                {STUDIO_STEPS.map((s) => {
                  const isActive = step === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectStep(s.id)}
                      className={cn(
                        "flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-medium transition-all",
                        isActive
                          ? "bg-emerald-500 text-zinc-950 font-semibold shadow-sm"
                          : "text-ink-secondary hover:text-ink hover:bg-canvas"
                      )}
                    >
                      <span
                        className={cn(
                          "h-5 w-5 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0",
                          isActive
                            ? "bg-zinc-950/20 text-zinc-950"
                            : "bg-elevated text-ink-secondary"
                        )}
                      >
                        {s.num}
                      </span>
                      <span className="truncate">{s.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Active Step Card */}
              <Card>
                <CardContent className="p-4 sm:p-6">
                  {step === "content" && (
                    <div className="space-y-6">
                      <div>
                        <h2 className="text-base font-semibold text-ink">
                          Enter QR Content
                        </h2>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Generate direct, permanent QR codes instantly — nothing is stored or tracked.
                        </p>
                      </div>

                      <ContentSection />

                      <div className="pt-4 border-t border-line flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
                        <Button
                          variant="outline"
                          onClick={() => handleSelectMobilePane("preview")}
                          leftIcon={<Eye className="h-4 w-4" />}
                          className="lg:hidden w-full sm:w-auto"
                        >
                          Quick Preview
                        </Button>
                        <Button
                          variant="primary"
                          onClick={() => handleSelectStep("design")}
                          rightIcon={<ArrowRight className="h-4 w-4" />}
                          className="w-full sm:w-auto sm:ml-auto"
                        >
                          Next: Customize Design
                        </Button>
                      </div>
                    </div>
                  )}

                  {step === "design" && (
                    <div className="space-y-6">
                      <div>
                        <h2 className="text-base font-semibold text-ink">
                          Customize Appearance
                        </h2>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Pick a quick preset or fine-tune shapes, colors, logo, and frame.
                        </p>
                      </div>

                      <BrandKitBar onOpenSaveKitModal={() => setIsSaveKitOpen(true)} />

                      {/* Clean Design Sub-Tabs */}
                      <div className="grid grid-cols-4 sm:flex sm:items-center gap-1.5 border-b border-line pb-3">
                        {DESIGN_TABS.map((t) => {
                          const Icon = t.icon;
                          const isActive = designTab === t.id;
                          return (
                            <Button
                              key={t.id}
                              variant={isActive ? "secondary" : "ghost"}
                              size="sm"
                              onClick={() => setDesignTab(t.id)}
                              leftIcon={<Icon className="h-3.5 w-3.5 shrink-0" />}
                              className={cn(
                                "px-2 sm:px-3 min-h-[38px] text-[11px] sm:text-xs",
                                isActive && "text-ink font-semibold"
                              )}
                            >
                              <span className="truncate">{t.label}</span>
                            </Button>
                          );
                        })}
                      </div>

                      {/* Focused Design Sub-Panel */}
                      <div className="pt-1">
                        {designTab === "pattern" && (
                          <div className="space-y-6">
                            <PatternSelector />
                            <div className="border-t border-line pt-5">
                              <EyeSelector />
                            </div>
                          </div>
                        )}
                        {designTab === "colors" && <ColorEngine />}
                        {designTab === "logo" && <LogoUploader />}
                        {designTab === "frame" && <CtaFrameCustom />}
                      </div>

                      <div className="pt-4 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleSelectStep("content")}
                          leftIcon={<ArrowLeft className="h-4 w-4" />}
                          className="w-full sm:w-auto"
                        >
                          Back to Content
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleSelectMobilePane("preview")}
                          rightIcon={<Eye className="h-4 w-4" />}
                          className="lg:hidden w-full sm:w-auto"
                        >
                          View Preview & Export
                        </Button>
                        <span className="hidden lg:inline text-xs text-ink-muted">
                          Ready? Click <strong className="text-ink">Download QR PNG</strong> on the right.
                        </span>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right Column: Live Preview & Instant Export */}
            <div
              className={cn(
                "lg:col-span-5",
                mobilePane === "preview" ? "block" : "hidden lg:block"
              )}
            >
              <LivePreviewCard />
              <div className="lg:hidden mt-4 flex justify-center">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleSelectMobilePane(step)}
                  leftIcon={<ArrowLeft className="h-4 w-4" />}
                >
                  Back to {step === "content" ? "Content" : "Design"}
                </Button>
              </div>
            </div>
          </div>
        ) : activeTab === "ascii" ? (
          <AsciiStudioView />
        ) : activeTab === "bg" ? (
          <BgRemoverView />
        ) : activeTab === "resize" ? (
          <ImageResizerView />
        ) : (
          <VideoDownloaderView />
        )}
      </main>

      <MobileBottomNav />
      <BulkGeneratorModal isOpen={isBulkOpen} onClose={() => setIsBulkOpen(false)} />
      <SaveBrandKitModal isOpen={isSaveKitOpen} onClose={() => setIsSaveKitOpen(false)} />
    </div>
  );
}
