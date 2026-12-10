"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ArrowUp, FileText, Loader2, Plus, X } from "lucide-react";
import { VoiceMicButton } from "@/components/agent/VoiceMicButton";

export interface ImportedSopAttachment {
  fileName: string;
  extractedText: string;
}

interface GeminiChatBarProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (e?: FormEvent) => void;
  placeholder?: string;
  rows?: number;
  disabled?: boolean;
  isBusy?: boolean;
  attachment: ImportedSopAttachment | null;
  onAttachmentChange: (next: ImportedSopAttachment | null) => void;
  onError?: (message: string) => void;
  submitLabel?: string;
  requireAuthNote?: string;
}

export function GeminiChatBar({
  value,
  onChange,
  onSubmit,
  placeholder = "Describe your facility, machines, or paste requirements...",
  rows = 2,
  disabled = false,
  isBusy = false,
  attachment,
  onAttachmentChange,
  onError,
  submitLabel = "Send message",
}: GeminiChatBarProps) {
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);
  const [isImportingSop, setIsImportingSop] = useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isPlusMenuOpen) return;
    function handleOutsideClick(event: MouseEvent) {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setIsPlusMenuOpen(false);
      }
    }
    window.addEventListener("mousedown", handleOutsideClick);
    return () => window.removeEventListener("mousedown", handleOutsideClick);
  }, [isPlusMenuOpen]);

  async function handleFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    setIsPlusMenuOpen(false);
    if (!file) return;

    // Fast client-side read for plain text / CSV / Markdown SOPs (works even before sign-in)
    const lower = file.name.toLowerCase();
    const isPlainText =
      file.type.startsWith("text/") ||
      file.type === "application/json" ||
      [".txt", ".md", ".csv", ".json", ".tsv"].some((ext) =>
        lower.endsWith(ext),
      );

    if (isPlainText) {
      try {
        const text = (await file.text()).trim();
        if (!text) {
          onError?.("Uploaded SOP file is empty.");
          return;
        }
        onAttachmentChange({
          fileName: file.name,
          extractedText: text.slice(0, 12000),
        });
      } catch {
        onError?.("Could not read the selected SOP file.");
      }
      return;
    }

    // PDF or image scan -> extract via server endpoint
    setIsImportingSop(true);
    try {
      const form = new FormData();
      form.append("file", file);

      const res = await fetch("/api/ai/extract-sop", {
        method: "POST",
        body: form,
      });
      const data = (await res.json().catch(() => null)) as {
        fileName?: string;
        extractedText?: string;
        error?: string;
      } | null;

      if (!res.ok || !data?.extractedText) {
        onError?.(
          data?.error ||
            (res.status === 401
              ? "Sign in to import PDF or image SOP scans (TXT/CSV works anytime)."
              : "Could not extract SOP from file."),
        );
        return;
      }

      onAttachmentChange({
        fileName: data.fileName || file.name,
        extractedText: data.extractedText,
      });
    } catch {
      onError?.("Network error while importing previous SOP.");
    } finally {
      setIsImportingSop(false);
    }
  }

  const canSend =
    !disabled &&
    !isBusy &&
    !isImportingSop &&
    (value.trim().length > 0 || attachment !== null);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (canSend) onSubmit(e);
      }}
      className="rounded-2xl border border-border bg-surface shadow-sm transition-all focus-within:border-utility-blue/60 focus-within:ring-2 focus-within:ring-utility-blue/10"
    >
      {/* Hidden File Picker for Previous SOP */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.md,.csv,.json,.tsv,.pdf,image/*"
        onChange={(e) => void handleFileSelected(e)}
        className="hidden"
      />

      {/* Attached Previous SOP Chip */}
      {attachment || isImportingSop ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 px-3.5 pt-2.5 pb-2">
          {isImportingSop ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-utility-blue/30 bg-utility-blue/10 px-2.5 py-1 text-xs font-medium text-utility-blue">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Extracting SOP steps...
            </span>
          ) : attachment ? (
            <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-action-green/30 bg-action-green/10 px-2.5 py-1 text-xs font-medium text-ink">
              <FileText className="h-3.5 w-3.5 shrink-0 text-action-green" />
              <span className="truncate">{attachment.fileName}</span>
              <span className="rounded bg-surface px-1 py-0.5 font-mono text-[10px] text-ink-muted">
                Previous SOP
              </span>
              <button
                type="button"
                onClick={() => onAttachmentChange(null)}
                aria-label="Remove attached SOP"
                className="ml-0.5 rounded-full p-0.5 text-ink-muted hover:bg-surface hover:text-ink"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Borderless Textarea */}
      <textarea
        rows={rows}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (canSend) onSubmit();
          }
        }}
        placeholder={placeholder}
        className="w-full resize-none bg-transparent px-4 pt-3 pb-1 text-sm text-ink placeholder:text-ink-muted/80 focus:outline-none disabled:opacity-60"
      />

      {/* Bottom Action Bar INSIDE the Chat Box (Gemini Style) */}
      <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5 pt-1">
        {/* Left: + Import Your Previous SOP */}
        <div ref={menuContainerRef} className="relative">
          <button
            type="button"
            disabled={disabled || isImportingSop}
            onClick={() => setIsPlusMenuOpen((v) => !v)}
            aria-label="Add SOP or attachment"
            title="Import Your Previous SOP"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-canvas text-ink transition-colors hover:bg-canvas-muted disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
          </button>

          {isPlusMenuOpen ? (
            <div
              role="menu"
              className="absolute bottom-10 left-0 z-30 w-64 rounded-xl border border-border bg-surface p-1.5 shadow-xl"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-canvas-muted"
              >
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-action-green/30 bg-action-green/10 text-action-green">
                  <FileText className="h-3.5 w-3.5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-ink">
                    Import Your Previous SOP
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">
                    Upload PDF, photo scan, TXT, or CSV to tailor &amp; scale
                    into QRs
                  </p>
                </div>
              </button>
            </div>
          ) : null}
        </div>

        {/* Right: Wispr-Flow Voice Mic + Circular Send Button INSIDE the bar */}
        <div className="flex items-center gap-1.5">
          <VoiceMicButton
            disabled={disabled || isBusy}
            onRecordingStateChange={setIsRecordingVoice}
            onTranscript={(text) => {
              onChange(value.trim() ? `${value.trim()} ${text}` : text);
            }}
            onError={onError}
          />

          {!isRecordingVoice ? (
            <button
              type="submit"
              disabled={!canSend}
              aria-label={submitLabel}
              title={submitLabel}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-all ${
                canSend
                  ? "bg-ink text-surface hover:opacity-90"
                  : "bg-canvas-muted text-ink-muted opacity-60"
              }`}
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowUp className="h-4 w-4" />
              )}
            </button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
