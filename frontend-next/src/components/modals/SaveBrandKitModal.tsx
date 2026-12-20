"use client";

import React, { useState } from "react";
import { BookmarkPlus } from "lucide-react";
import { toast } from "sonner";
import { useStudioStore } from "@/lib/store";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Input";

interface SaveBrandKitModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SaveBrandKitModal({ isOpen, onClose }: SaveBrandKitModalProps) {
  const store = useStudioStore();
  const [name, setName] = useState("");

  const handleSave = () => {
    if (!name.trim()) return;
    store.saveLocalBrandKit(name.trim());
    toast.success(`Preset "${name.trim()}" saved in your browser`);
    setName("");
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Save Style Preset"
      description="Saved locally in your browser (zero server database)"
      icon={<BookmarkPlus className="h-4 w-4" />}
      maxWidth="md"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!name.trim()}
            onClick={handleSave}
            leftIcon={<BookmarkPlus className="h-4 w-4" />}
          >
            Save Preset
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <Label>Preset Name</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Dark Emerald, Clean Black"
            autoComplete="off"
          />
        </div>

        <div className="p-3 rounded-xl bg-canvas border border-line flex items-center gap-3">
          <div
            className="h-9 w-9 rounded-xl border border-line shrink-0"
            style={{
              background:
                store.gradient_type === "solid"
                  ? store.fg_color
                  : `linear-gradient(135deg, ${store.fg_color}, ${store.fg_color_2})`,
            }}
          />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-ink capitalize">
              {store.dot_style} dots • {store.eye_frame} eyes
            </div>
            <div className="text-[11px] text-ink-muted font-mono">
              {store.fg_color} on {store.bg_color}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
