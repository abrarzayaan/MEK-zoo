"use client";

import React, { useState } from "react";
import {
  FileText,
  Palette,
  SlidersHorizontal,
  ArrowRight,
  ArrowLeft,
  Grid,
  Paintbrush,
  Image as ImageIcon,
  Frame,
} from "lucide-react";
import { Header } from "@/components/studio/Header";
import { BrandKitBar } from "@/components/studio/BrandKitBar";
import { ContentSection } from "@/components/studio/ContentSection";
import { PatternSelector } from "@/components/studio/PatternSelector";
import { EyeSelector } from "@/components/studio/EyeSelector";
import { ColorEngine } from "@/components/studio/ColorEngine";
import { LogoUploader } from "@/components/studio/LogoUploader";
import { CtaFrameCustom } from "@/components/studio/CtaFrameCustom";
import { SecuritySection } from "@/components/studio/SecuritySection";
import { LivePreviewCard } from "@/components/preview/LivePreviewCard";
import { ManagerView } from "@/components/manager/ManagerView";
import { AsciiStudioView } from "@/components/ascii/AsciiStudioView";
import { VideoDownloaderView } from "@/components/video/VideoDownloaderView";
import { BulkGeneratorModal } from "@/components/modals/BulkGeneratorModal";
import { NewFolderModal } from "@/components/modals/NewFolderModal";
import { SaveBrandKitModal } from "@/components/modals/SaveBrandKitModal";
import { Card, CardContent } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useStudioStore } from "@/lib/store";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

type StudioStep = "content" | "design" | "settings";
type DesignSubTab = "pattern" | "colors" | "logo" | "frame";

const STUDIO_STEPS: { id: StudioStep; num: string; label: string; icon: React.ElementType }[] = [
  { id: "content", num: "1", label: "Content", icon: FileText },
  { id: "design", num: "2", label: "Design", icon: Palette },
  { id: "settings", num: "3", label: "Settings", icon: SlidersHorizontal },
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
  const [designTab, setDesignTab] = useState<DesignSubTab>("pattern");

  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [isNewFolderOpen, setIsNewFolderOpen] = useState(false);
  const [isSaveKitOpen, setIsSaveKitOpen] = useState(false);

  const { data: qrs = [] } = useQuery({
    queryKey: ["qrs"],
    queryFn: () => api.getAllQrs(),
  });

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <Header
        onOpenBulkModal={() => setIsBulkOpen(true)}
        onOpenNewFolderModal={() => setIsNewFolderOpen(true)}
        qrCount={qrs.length}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-8">
        {activeTab === "studio" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
            {/* Left Column: Clean 3-Step Guided Builder */}
            <div className="lg:col-span-7 space-y-4 sm:space-y-5">
              {/* Stepper Bar */}
              <div className="bg-surface border border-line rounded-2xl p-1 sm:p-1.5 shadow-card grid grid-cols-3 gap-1 sm:gap-1.5">
                {STUDIO_STEPS.map((s) => {
                  const isActive = step === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStep(s.id)}
                      className={cn(
                        "flex items-center justify-center gap-1.5 sm:gap-2 py-2 sm:py-2.5 px-2 sm:px-3 rounded-xl text-[11px] sm:text-xs font-medium transition-all",
                        isActive
                          ? "bg-emerald-500 text-zinc-950 font-semibold shadow-sm"
                          : "text-ink-secondary hover:text-ink hover:bg-canvas"
                      )}
                    >
                      <span
                        className={cn(
                          "h-4 w-4 sm:h-5 sm:w-5 rounded-full text-[10px] sm:text-[11px] font-semibold flex items-center justify-center shrink-0",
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
                          Choose what happens when someone scans your QR code.
                        </p>
                      </div>

                      <ContentSection />

                      <div className="pt-4 border-t border-line flex justify-end">
                        <Button
                          variant="primary"
                          onClick={() => setStep("design")}
                          rightIcon={<ArrowRight className="h-4 w-4" />}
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
                                "px-2 sm:px-3 text-[11px] sm:text-xs",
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

                      <div className="pt-4 border-t border-line flex flex-wrap items-center justify-between gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setStep("content")}
                          leftIcon={<ArrowLeft className="h-4 w-4" />}
                        >
                          Back
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => setStep("settings")}
                          rightIcon={<ArrowRight className="h-4 w-4" />}
                        >
                          Next: Settings
                        </Button>
                      </div>
                    </div>
                  )}

                  {step === "settings" && (
                    <div className="space-y-6">
                      <div>
                        <h2 className="text-base font-semibold text-ink">
                          Folder & Access Settings
                        </h2>
                        <p className="text-xs text-ink-muted mt-0.5">
                          Organize into a campaign folder or add optional PIN, scan limit, or expiry.
                        </p>
                      </div>

                      <SecuritySection
                        onOpenNewFolderModal={() => setIsNewFolderOpen(true)}
                      />

                      <div className="pt-4 border-t border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setStep("design")}
                          leftIcon={<ArrowLeft className="h-4 w-4" />}
                          className="self-start"
                        >
                          Back to Design
                        </Button>
                        <span className="text-xs text-ink-muted">
                          Ready? Click <strong className="text-ink">Save QR Code</strong>{" "}
                          <span className="hidden lg:inline">on the right.</span>
                          <span className="lg:hidden">below.</span>
                        </span>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right Column: Sticky Live Preview */}
            <div className="lg:col-span-5">
              <LivePreviewCard />
            </div>
          </div>
        ) : activeTab === "ascii" ? (
          <AsciiStudioView />
        ) : activeTab === "video" ? (
          <VideoDownloaderView />
        ) : (
          <ManagerView
            onOpenBulkModal={() => setIsBulkOpen(true)}
            onOpenNewFolderModal={() => setIsNewFolderOpen(true)}
          />
        )}
      </main>

      <BulkGeneratorModal isOpen={isBulkOpen} onClose={() => setIsBulkOpen(false)} />
      <NewFolderModal isOpen={isNewFolderOpen} onClose={() => setIsNewFolderOpen(false)} />
      <SaveBrandKitModal isOpen={isSaveKitOpen} onClose={() => setIsSaveKitOpen(false)} />
    </div>
  );
}
