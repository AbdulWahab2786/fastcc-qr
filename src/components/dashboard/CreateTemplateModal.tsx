"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Flame,
  Loader2,
  QrCode,
  Truck,
  Utensils,
  X,
  Zap,
} from "lucide-react";
import {
  INDUSTRY_TEMPLATES,
  type IndustryTemplate,
} from "@/lib/industry-templates";

interface CreateTemplateModalProps {
  isOpen: boolean;
  launchingTemplateId: string | null;
  onQuickLaunchTemplate: (template: IndustryTemplate) => void;
  onClose: () => void;
}

const TEMPLATE_ICONS: Record<string, typeof Utensils> = {
  "fssai-kitchen-cleaning": Utensils,
  "dg-set-daily-check": Zap,
  "fire-extinguisher-audit": Flame,
  "warehouse-forklift-check": Truck,
};

export function CreateTemplateModal({
  isOpen,
  launchingTemplateId,
  onQuickLaunchTemplate,
  onClose,
}: CreateTemplateModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !launchingTemplateId) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, launchingTemplateId, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-template-modal-title"
      onClick={() => {
        if (!launchingTemplateId) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-[1px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <h2
              id="create-template-modal-title"
              className="text-base font-semibold text-ink"
            >
              Start From an Industry Template
            </h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Pick a ready-made checklist to create a live QR code in one click.
            </p>
          </div>
          <button
            type="button"
            disabled={launchingTemplateId !== null}
            onClick={onClose}
            aria-label="Close templates modal"
            className="rounded-lg p-1.5 text-ink-muted hover:bg-canvas-muted hover:text-ink disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {INDUSTRY_TEMPLATES.map((template) => {
            const Icon = TEMPLATE_ICONS[template.id] ?? QrCode;
            const isLaunching = launchingTemplateId === template.id;
            return (
              <div
                key={template.id}
                className="flex flex-col justify-between rounded-xl border border-border bg-canvas p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface text-ink">
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="rounded border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                      {template.category}
                    </span>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-ink">
                    {template.title}
                  </h3>
                  <p className="mt-1 text-xs text-ink-muted">
                    {template.steps.length} steps · {template.checklist.length}{" "}
                    checks
                  </p>
                </div>

                <div className="mt-4 flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={launchingTemplateId !== null}
                    onClick={() => onQuickLaunchTemplate(template)}
                    className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-action-green px-3 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
                  >
                    {isLaunching ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Creating...
                      </>
                    ) : (
                      <>
                        Create Live QR
                        <ArrowRight className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                  <Link
                    href={`/?template=${template.id}`}
                    className="inline-flex min-h-8 w-full items-center justify-center rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink-muted transition-colors hover:bg-canvas-muted hover:text-ink"
                  >
                    Customize first
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
