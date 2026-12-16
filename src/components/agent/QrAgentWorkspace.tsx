"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Folder,
  LayoutGrid,
  ListChecks,
  Loader2,
  Lock,
  Printer,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { BulkPrintModal } from "@/components/BulkPrintModal";
import { AgentDraftReviewer } from "@/components/agent/AgentDraftReviewer";
import { FastccAgentMark } from "@/components/agent/FastccAgentMark";
import {
  GeminiChatBar,
  type ImportedSopAttachment,
} from "@/components/agent/GeminiChatBar";
import { applyRevisionToDrafts } from "@/lib/ai/qr-agent-expander";
import {
  canUseA4BulkPrint,
  getAiAgentMaxBatchQrs,
  getAiSopLimit,
  getQrLimit,
  isPaidPlan,
  PLAN_SPECS,
} from "@/lib/billing/constants";
import type { PlanTier } from "@/types/database";
import type { QrCodeRow } from "@/types/qr";
import type {
  AgentChatMessage,
  AgentClarifyingQuestion,
  AgentDraftQr,
  AgentDraftReviewStatus,
  AgentRequirementsSummary,
  QrAgentApiResponse,
} from "@/types/qr-agent";

interface QrAgentWorkspaceProps {
  userId: string;
  userEmail: string;
  plan: PlanTier;
  existingQrCount: number;
  aiSopsUsed: number;
  initialPrompt?: string;
}

interface StoredAgentSession {
  messages: AgentChatMessage[];
  requirementsSummary: AgentRequirementsSummary | null;
  drafts: AgentDraftQr[];
  activeDraftId: string | null;
}

const STARTER_PROMPTS = [
  {
    label: "Oil Refinery Multi-Machine Unit",
    prompt:
      "Set up QRs for our refinery unit: 2 steam boilers, 4 centrifugal pumps, 2 heat exchangers, 3 storage tanks, and 4 relief valves in Hindi and English.",
  },
  {
    label: "Hotel Kitchen & Chillers",
    prompt:
      "We have 3 hotel kitchen floors with walk-in chillers, prep tables, and exhaust hoods. Need FSSAI daily SOP QRs.",
  },
  {
    label: "Warehouse Forklifts & Fire Safety",
    prompt:
      "Need QRs for 12 warehouse forklifts (daily check) and 20 fire extinguishers (monthly audit) across Warehouse A and B.",
  },
] as const;

function createMessageId(): string {
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function QrAgentWorkspace({
  userId,
  userEmail,
  plan,
  existingQrCount,
  aiSopsUsed: initialAiSopsUsed,
  initialPrompt = "",
}: QrAgentWorkspaceProps) {
  const storageKey = `fastcc_qr_agent_session_v1:${userId}`;
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [requirementsSummary, setRequirementsSummary] =
    useState<AgentRequirementsSummary | null>(null);
  const [drafts, setDrafts] = useState<AgentDraftQr[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [reviewViewMode, setReviewViewMode] = useState<"step" | "list">("step");
  const [statusFilter, setStatusFilter] = useState<
    "all" | AgentDraftReviewStatus
  >("all");

  const [inputValue, setInputValue] = useState("");
  const [sopAttachment, setSopAttachment] =
    useState<ImportedSopAttachment | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [isRevising, setIsRevising] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState<string | null>(null);
  const [aiSopsUsed, setAiSopsUsed] = useState(initialAiSopsUsed);
  const [publishedQrs, setPublishedQrs] = useState<QrCodeRow[] | null>(null);
  const [isBulkPrintOpen, setIsBulkPrintOpen] = useState(false);

  // Per-question clarification selections keyed by `${messageId}:${questionId}`
  const [questionSelections, setQuestionSelections] = useState<
    Record<string, string[]>
  >({});
  const [questionCustomText, setQuestionCustomText] = useState<
    Record<string, string>
  >({});

  const chatEndRef = useRef<HTMLDivElement>(null);
  const autoStartedPromptRef = useRef(false);
  const hydratedRef = useRef(false);

  const isPaid = isPaidPlan(plan);
  const showWatermark = !isPaid;
  const allowA4Print = canUseA4BulkPrint(plan);
  const qrLimit = getQrLimit(plan);
  const aiSopLimit = getAiSopLimit(plan);
  const maxBatchQrs = getAiAgentMaxBatchQrs(plan);
  const remainingQrSlots =
    qrLimit === null ? null : Math.max(0, qrLimit - existingQrCount);

  const chatAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
    };
  }, []);

  const sendAgentMessages = useCallback(
    async (
      nextMessages: AgentChatMessage[],
      action: "chat" | "generate_now" = "chat",
    ) => {
      chatAbortRef.current?.abort();
      const controller = new AbortController();
      chatAbortRef.current = controller;

      setIsThinking(true);
      setErrorBanner(null);
      setUpgradePrompt(null);

      try {
        const res = await fetch("/api/ai/qr-agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            action,
            messages: nextMessages.map((m) => ({
              role: m.role,
              content: m.content,
            })),
          }),
        });

        const data = (await res.json().catch(() => null)) as
          | (QrAgentApiResponse & { error?: string; upgradeRequired?: boolean })
          | { error?: string; upgradeRequired?: boolean }
          | null;

        if (!res.ok || !data || !("status" in data)) {
          const msg =
            data && "error" in data && data.error
              ? data.error
              : "AI QR Agent could not process your request.";
          if (res.status === 402 || (data && "upgradeRequired" in data && data.upgradeRequired)) {
            setUpgradePrompt(msg);
          } else {
            setErrorBanner(msg);
          }
          return;
        }

        if (data.status === "clarifying") {
          setRequirementsSummary(data.requirementsSummary);
          const assistantMsg: AgentChatMessage = {
            id: createMessageId(),
            role: "assistant",
            content: data.message,
            questions: data.questions,
            answered: false,
            timestamp: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, assistantMsg]);
          return;
        }

        if (data.status === "draft_ready") {
          setRequirementsSummary(data.requirementsSummary);
          setAiSopsUsed(data.quotaInfo.aiSopsUsed);
          setDrafts(data.drafts);
          setActiveDraftId(data.drafts[0]?.draftId ?? null);
          setReviewViewMode("step");
          setStatusFilter("all");
          setPublishedQrs(null);

          const assistantMsg: AgentChatMessage = {
            id: createMessageId(),
            role: "assistant",
            content: `${data.message} (${data.drafts.length} QR${data.drafts.length === 1 ? "" : "s"} ready for your SOP review.)`,
            timestamp: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, assistantMsg]);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setErrorBanner(
          "Network error while contacting the AI QR Agent. Please try again.",
        );
      } finally {
        if (chatAbortRef.current === controller) {
          setIsThinking(false);
        }
      }
    },
    [],
  );

  // Hydrate saved session from localStorage once on mount (async callback avoids hydration mismatch & cascading effect setState)
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as StoredAgentSession;
          if (
            Array.isArray(parsed.messages) &&
            parsed.messages.length > 0 &&
            !initialPrompt.trim()
          ) {
            setMessages(parsed.messages);
            setRequirementsSummary(parsed.requirementsSummary ?? null);
            setDrafts(Array.isArray(parsed.drafts) ? parsed.drafts : []);
            setActiveDraftId(
              parsed.activeDraftId ?? parsed.drafts?.[0]?.draftId ?? null,
            );
            return;
          }
        }
      } catch {
        // Ignore invalid localStorage state
      }

      if (initialPrompt.trim() && !autoStartedPromptRef.current) {
        autoStartedPromptRef.current = true;
        let importedContext = "";
        try {
          const pendingRaw = window.sessionStorage.getItem(
            "fastcc_pending_imported_sop_v1",
          );
          if (pendingRaw) {
            const parsedSop = JSON.parse(pendingRaw) as ImportedSopAttachment;
            if (parsedSop?.fileName && parsedSop?.extractedText) {
              importedContext = `\n\n[IMPORTED PREVIOUS SOP (${parsedSop.fileName})]:\n${parsedSop.extractedText}`;
            }
            window.sessionStorage.removeItem("fastcc_pending_imported_sop_v1");
          }
        } catch {
          // Ignore storage errors
        }
        const clean = `${initialPrompt.trim()}${importedContext}`;
        const firstMsg: AgentChatMessage = {
          id: createMessageId(),
          role: "user",
          content: clean,
          timestamp: new Date().toISOString(),
        };
        setMessages([firstMsg]);
        void sendAgentMessages([firstMsg], "chat");
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [storageKey, initialPrompt, sendAgentMessages]);

  // Persist session to localStorage
  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      if (messages.length === 0 && drafts.length === 0) {
        window.localStorage.removeItem(storageKey);
        return;
      }
      const payload: StoredAgentSession = {
        messages,
        requirementsSummary,
        drafts,
        activeDraftId,
      };
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [storageKey, messages, requirementsSummary, drafts, activeDraftId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isThinking]);

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const d of drafts) {
      if (d.reviewStatus === "approved") approved += 1;
      else if (d.reviewStatus === "rejected") rejected += 1;
      else pending += 1;
    }
    return { pending, approved, rejected, total: drafts.length };
  }, [drafts]);

  const filteredDrafts = useMemo(() => {
    if (statusFilter === "all") return drafts;
    return drafts.filter((d) => d.reviewStatus === statusFilter);
  }, [drafts, statusFilter]);

  const activeDraft = useMemo(() => {
    return (
      filteredDrafts.find((d) => d.draftId === activeDraftId) ??
      filteredDrafts[0] ??
      null
    );
  }, [filteredDrafts, activeDraftId]);

  const sameArchetypeCount = useMemo(() => {
    if (!activeDraft) return 0;
    return drafts.filter((d) => d.archetypeId === activeDraft.archetypeId)
      .length;
  }, [drafts, activeDraft]);

  function handleResetSession() {
    setMessages([]);
    setRequirementsSummary(null);
    setDrafts([]);
    setActiveDraftId(null);
    setPublishedQrs(null);
    setErrorBanner(null);
    setUpgradePrompt(null);
    setQuestionSelections({});
    setQuestionCustomText({});
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  }

  function handleSendUserText(text: string, action: "chat" | "generate_now" = "chat") {
    const cleanText = text.trim();
    const attached = sopAttachment;
    if ((!cleanText && !attached) || isThinking) return;

    const combinedContent = attached
      ? `${cleanText || `Tailor and generate QRs from my imported previous SOP (${attached.fileName}).`}\n\n[IMPORTED PREVIOUS SOP (${attached.fileName})]:\n${attached.extractedText}`
      : cleanText;

    const userMsg: AgentChatMessage = {
      id: createMessageId(),
      role: "user",
      content: combinedContent,
      timestamp: new Date().toISOString(),
    };
    const nextMessages = [
      ...messages.map((m) => (m.questions ? { ...m, answered: true } : m)),
      userMsg,
    ];
    setMessages(nextMessages);
    setInputValue("");
    setSopAttachment(null);
    void sendAgentMessages(nextMessages, action);
  }

  function handleFormSubmit(e?: FormEvent) {
    e?.preventDefault();
    handleSendUserText(inputValue, "chat");
  }

  function toggleClarifyOption(
    msgId: string,
    q: AgentClarifyingQuestion,
    option: string,
  ) {
    const key = `${msgId}:${q.id}`;
    setQuestionSelections((prev) => {
      const current = prev[key] ?? [];
      if (q.selectionType === "single") {
        return { ...prev, [key]: [option] };
      }
      const exists = current.includes(option);
      return {
        ...prev,
        [key]: exists
          ? current.filter((item) => item !== option)
          : [...current, option],
      };
    });
  }

  function handleSubmitClarifications(msg: AgentChatMessage) {
    if (!msg.questions || isThinking) return;
    const lines: string[] = [];

    for (const q of msg.questions) {
      const key = `${msg.id}:${q.id}`;
      const picked = questionSelections[key] ?? [];
      const custom = (questionCustomText[key] ?? "").trim();
      const combined = [...picked, ...(custom ? [custom] : [])];
      if (combined.length > 0) {
        lines.push(`- ${q.question} -> ${combined.join(", ")}`);
      }
    }

    if (lines.length === 0) {
      setErrorBanner("Select at least one option or type a reply before submitting.");
      return;
    }

    handleSendUserText(lines.join("\n"), "chat");
  }

  function handleApproveAndNext(draftId: string) {
    const updated = drafts.map((d) =>
      d.draftId === draftId
        ? { ...d, reviewStatus: "approved" as const }
        : d,
    );
    setDrafts(updated);

    const currentIndex = updated.findIndex((d) => d.draftId === draftId);
    const nextPendingAfter = updated
      .slice(currentIndex + 1)
      .find((d) => d.reviewStatus === "pending");
    const firstPending = updated.find((d) => d.reviewStatus === "pending");
    const sequentialNext = updated[currentIndex + 1];

    const targetNext = nextPendingAfter ?? firstPending ?? sequentialNext;
    if (targetNext) {
      setActiveDraftId(targetNext.draftId);
    }
  }

  function handleRejectDraft(draftId: string) {
    const updated = drafts.map((d) =>
      d.draftId === draftId
        ? { ...d, reviewStatus: "rejected" as const }
        : d,
    );
    setDrafts(updated);
    const currentIndex = updated.findIndex((d) => d.draftId === draftId);
    const nextItem =
      updated.slice(currentIndex + 1).find((d) => d.reviewStatus === "pending") ??
      updated[currentIndex + 1];
    if (nextItem) {
      setActiveDraftId(nextItem.draftId);
    }
  }

  function handleApproveRemainingInGroup(archetypeId: string) {
    setDrafts((prev) =>
      prev.map((d) =>
        d.archetypeId === archetypeId && d.reviewStatus === "pending"
          ? { ...d, reviewStatus: "approved" }
          : d,
      ),
    );
  }

  function handleApproveAllPending() {
    setDrafts((prev) =>
      prev.map((d) =>
        d.reviewStatus === "pending" ? { ...d, reviewStatus: "approved" } : d,
      ),
    );
  }

  async function handleRequestAiRevision(params: {
    draft: AgentDraftQr;
    feedback: string;
    applyToGroup: boolean;
  }) {
    setIsRevising(true);
    setErrorBanner(null);

    try {
      const groupSize = drafts.filter(
        (d) => d.archetypeId === params.draft.archetypeId,
      ).length;

      const res = await fetch("/api/ai/qr-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "revise",
          draft: params.draft,
          feedback: params.feedback,
          applyToGroup: params.applyToGroup,
          groupSize,
        }),
      });

      const data = (await res.json().catch(() => null)) as
        | (QrAgentApiResponse & { error?: string })
        | { error?: string }
        | null;

      if (!res.ok || !data || !("status" in data) || data.status !== "revised") {
        setErrorBanner(
          data && "error" in data && data.error
            ? data.error
            : "Could not apply AI revision.",
        );
        return;
      }

      setDrafts((prev) =>
        applyRevisionToDrafts(
          prev,
          data.targetDraftId,
          data.applyToGroup,
          data.updatedFields,
          data.revisionSummary,
        ),
      );

      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId(),
          role: "assistant",
          content: `QR ${params.draft.index}${data.applyToGroup ? ` (+ ${groupSize - 1} matching QRs)` : ""}: ${data.message}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch {
      setErrorBanner("Network error while revising QR draft.");
    } finally {
      setIsRevising(false);
    }
  }

  async function handlePublishApproved() {
    const approved = drafts.filter((d) => d.reviewStatus === "approved");
    if (approved.length === 0 || isCommitting) return;

    setIsCommitting(true);
    setErrorBanner(null);
    setUpgradePrompt(null);

    try {
      const res = await fetch("/api/ai/qr-agent/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ drafts: approved }),
      });

      const data = (await res.json().catch(() => null)) as {
        created?: QrCodeRow[];
        count?: number;
        error?: string;
        upgradeRequired?: boolean;
      } | null;

      if (!res.ok || !data?.created) {
        const msg = data?.error || "Failed to publish approved QRs.";
        if (res.status === 402 || data?.upgradeRequired) {
          setUpgradePrompt(msg);
        } else {
          setErrorBanner(msg);
        }
        return;
      }

      setPublishedQrs(data.created);
    } catch {
      setErrorBanner("Network error while publishing QRs.");
    } finally {
      setIsCommitting(false);
    }
  }

  const activeFilteredIdx = activeDraft
    ? filteredDrafts.findIndex((d) => d.draftId === activeDraft.draftId)
    : -1;

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Top Workspace Header */}
      <div className="mb-5 flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-canvas-muted px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-ink">
              <FastccAgentMark className="h-3.5 w-3.5 text-action-green" />
              Operations Copilot
            </span>
            <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-ink">
              {PLAN_SPECS[plan].name} Plan
            </span>
            <span className="font-mono text-xs text-ink-muted">
              {remainingQrSlots === null
                ? `Up to ${maxBatchQrs} QRs / batch`
                : `${remainingQrSlots}/${qrLimit} QR slots left`}
              {" · "}
              {aiSopLimit === null
                ? "Unlimited AI runs"
                : `${aiSopsUsed}/${aiSopLimit} AI runs`}
            </span>
            {userEmail ? (
              <span className="hidden font-mono text-xs text-ink-muted md:inline">
                · {userEmail}
              </span>
            ) : null}
          </div>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-ink">
            Clarify Requirements, Review SOPs &amp; Approve QRs
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {messages.length > 0 || drafts.length > 0 ? (
            <button
              type="button"
              onClick={handleResetSession}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>New Session</span>
            </button>
          ) : null}
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-canvas-muted"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Dashboard</span>
          </Link>
        </div>
      </div>

      {errorBanner ? (
        <div
          role="alert"
          className="mb-4 flex items-center gap-2 rounded-lg border border-alert-red/30 bg-alert-red/5 px-4 py-3 text-xs text-alert-red"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="flex-1">{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {upgradePrompt ? (
        <div
          role="alert"
          className="mb-4 flex flex-col gap-3 rounded-lg border border-alert-red/30 bg-alert-red/5 px-4 py-3 text-xs text-ink sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 shrink-0 text-alert-red" />
            <span>
              {upgradePrompt} (Your drafted QRs are safely saved in this browser
              while you upgrade.)
            </span>
          </div>
          <Link
            href="/pricing"
            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95"
          >
            Upgrade Plan
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      ) : null}

      {/* Two-Pane Studio */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[420px_1fr] lg:items-start">
        {/* LEFT PANE: Conversational Requirements & Clarifications */}
        <section className="flex h-[680px] flex-col rounded-xl border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <FastccAgentMark className="h-4 w-4 text-action-green" />
              <h2 className="text-sm font-semibold text-ink">
                1. Copilot Conversation
              </h2>
            </div>
            {messages.length > 0 && drafts.length === 0 ? (
              <button
                type="button"
                disabled={isThinking}
                onClick={() =>
                  void sendAgentMessages(messages, "generate_now")
                }
                className="inline-flex items-center gap-1 rounded-md border border-utility-blue/30 bg-utility-blue/10 px-2.5 py-1 text-[11px] font-semibold text-utility-blue transition-colors hover:bg-utility-blue/15 disabled:opacity-50"
              >
                Draft SOPs Now
              </button>
            ) : null}
          </div>

          {/* Captured Requirements Summary Strip */}
          {requirementsSummary &&
          (requirementsSummary.assetGroups.length > 0 ||
            requirementsSummary.schedule ||
            requirementsSummary.languages.length > 0) ? (
            <div className="flex flex-wrap gap-1.5 border-b border-border bg-canvas px-4 py-2 text-[11px]">
              {requirementsSummary.totalEstimatedQrs ? (
                <span className="rounded bg-ink px-1.5 py-0.5 font-mono font-semibold text-surface">
                  ~{requirementsSummary.totalEstimatedQrs} QRs
                </span>
              ) : null}
              {requirementsSummary.assetGroups.map((g) => (
                <span
                  key={g}
                  className="rounded border border-border bg-surface px-1.5 py-0.5 text-ink"
                >
                  {g}
                </span>
              ))}
              {requirementsSummary.schedule ? (
                <span className="rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-ink-muted">
                  {requirementsSummary.schedule}
                </span>
              ) : null}
              {requirementsSummary.languages.map((lang) => (
                <span
                  key={lang}
                  className="rounded border border-action-green/30 bg-action-green/10 px-1.5 py-0.5 text-action-green"
                >
                  {lang}
                </span>
              ))}
            </div>
          ) : null}

          {/* Messages Scroll Area */}
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-canvas p-3.5 text-xs leading-relaxed text-ink-muted">
                  Describe what you want to create—assets, count, sites, or
                  languages. I will ask clarifying questions first so every SOP
                  matches your exact floor workflow.
                </div>
                <div className="space-y-2">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Starter Queries
                  </p>
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => handleSendUserText(item.prompt, "chat")}
                      className="block w-full rounded-xl border border-border bg-canvas-muted/60 p-3 text-left transition-colors hover:border-utility-blue/40 hover:bg-canvas-muted"
                    >
                      <span className="block text-xs font-semibold text-ink">
                        {item.label}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-ink-muted">
                        {item.prompt}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.role === "user"
                        ? "bg-ink text-surface"
                        : "border border-border bg-canvas text-ink"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>

                  {/* Interactive Clarifying Questions */}
                  {msg.role === "assistant" &&
                  msg.questions &&
                  msg.questions.length > 0 &&
                  !msg.answered ? (
                    <div className="mt-2.5 w-full space-y-3 rounded-xl border border-utility-blue/30 bg-utility-blue/5 p-3">
                      {msg.questions.map((q) => {
                        const key = `${msg.id}:${q.id}`;
                        const selected = questionSelections[key] ?? [];
                        return (
                          <div key={q.id} className="space-y-1.5">
                            <p className="text-xs font-semibold text-ink">
                              {q.question}
                            </p>
                            {q.hint ? (
                              <p className="text-[11px] text-ink-muted">
                                {q.hint}
                              </p>
                            ) : null}
                            {q.options.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {q.options.map((opt) => {
                                  const isPicked = selected.includes(opt);
                                  return (
                                    <button
                                      key={opt}
                                      type="button"
                                      onClick={() =>
                                        toggleClarifyOption(msg.id, q, opt)
                                      }
                                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                                        isPicked
                                          ? "border-utility-blue bg-utility-blue text-white"
                                          : "border-border bg-surface text-ink hover:bg-canvas-muted"
                                      }`}
                                    >
                                      {opt}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : null}
                            {q.allowCustomInput ? (
                              <input
                                type="text"
                                value={questionCustomText[key] ?? ""}
                                onChange={(e) =>
                                  setQuestionCustomText((prev) => ({
                                    ...prev,
                                    [key]: e.target.value,
                                  }))
                                }
                                placeholder="Or type exact answer..."
                                className="w-full rounded-md border border-border bg-surface px-2.5 py-1 text-[11px] text-ink focus:border-utility-blue focus:outline-none"
                              />
                            ) : null}
                          </div>
                        );
                      })}
                      <button
                        type="button"
                        disabled={isThinking}
                        onClick={() => handleSubmitClarifications(msg)}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-utility-blue px-3 py-2 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>Submit Answers</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              ))
            )}

            {isThinking ? (
              <div className="flex items-center gap-2 rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-xs text-ink-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-utility-blue" />
                <span>Agent is analyzing requirements &amp; drafting SOPs...</span>
              </div>
            ) : null}
            <div ref={chatEndRef} />
          </div>

          {/* Bottom Chat Composer (Gemini Style) */}
          <div className="border-t border-border p-3">
            <GeminiChatBar
              value={inputValue}
              onChange={setInputValue}
              onSubmit={handleFormSubmit}
              isBusy={isThinking}
              attachment={sopAttachment}
              onAttachmentChange={setSopAttachment}
              onError={(msg) => setErrorBanner(msg)}
              rows={2}
              placeholder="Type, dictate, or + import a previous SOP..."
              submitLabel="Send message"
            />
          </div>
        </section>

        {/* RIGHT PANE: SOP Review & Per-QR Approval Studio */}
        <section className="space-y-4">
          {publishedQrs ? (
            <div className="rounded-xl border border-action-green/30 bg-surface p-6">
              <div className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-action-green/10 px-2.5 py-1 font-mono text-xs font-semibold text-action-green">
                    <CheckCircle2 className="h-4 w-4" />
                    Published {publishedQrs.length} QR{" "}
                    {publishedQrs.length === 1 ? "Code" : "Codes"}
                  </span>
                  <h2 className="mt-2 text-lg font-semibold text-ink">
                    Your Approved QRs &amp; SOPs Are Live
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {allowA4Print ? (
                    <button
                      type="button"
                      onClick={() => setIsBulkPrintOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-action-green px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95"
                    >
                      <Printer className="h-4 w-4" />
                      <span>Print A4 Stickers (PDF)</span>
                    </button>
                  ) : (
                    <Link
                      href="/pricing"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-utility-blue/30 bg-utility-blue/10 px-3.5 py-2 text-xs font-semibold text-utility-blue"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>Upgrade for A4 Bulk Print</span>
                    </Link>
                  )}
                  <Link
                    href="/dashboard"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-ink px-3.5 py-2 text-xs font-semibold text-surface hover:opacity-90"
                  >
                    <span>Open Dashboard</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {publishedQrs.map((qr) => (
                  <div
                    key={qr.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-canvas px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">
                        {qr.title}
                      </p>
                      <p className="font-mono text-[11px] text-ink-muted">
                        /q/{qr.short_code}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        href={`/q/${qr.short_code}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-[11px] font-medium text-ink hover:bg-canvas-muted"
                      >
                        Scan
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                      <Link
                        href={`/studio/${qr.short_code}`}
                        className="inline-flex items-center gap-1 rounded border border-border bg-surface px-2 py-1 text-[11px] font-medium text-utility-blue hover:bg-canvas-muted"
                      >
                        Studio
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : drafts.length === 0 ? (
            <div className="flex min-h-[540px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface p-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-canvas-muted text-action-green">
                <ListChecks className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-ink">
                2. SOP Review &amp; Per-QR Approval Queue
              </h2>
              <p className="mt-2 max-w-md text-xs leading-relaxed text-ink-muted">
                Once the agent clarifies your requirements, every QR (
                <strong className="text-ink">QR 1, QR 2, …</strong>) will appear
                here with its full SOP steps, checklist, and label preview so you
                can approve or request changes before publishing.
              </p>
              <div className="mt-6 grid w-full max-w-lg grid-cols-1 gap-3 text-left sm:grid-cols-3">
                <div className="rounded-lg border border-border bg-canvas p-3">
                  <span className="font-mono text-[10px] font-semibold uppercase text-utility-blue">
                    Step 01
                  </span>
                  <p className="mt-1 text-xs font-semibold text-ink">
                    Clarify Doubts
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Counts, folders, schedules &amp; languages
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-canvas p-3">
                  <span className="font-mono text-[10px] font-semibold uppercase text-action-green">
                    Step 02
                  </span>
                  <p className="mt-1 text-xs font-semibold text-ink">
                    Approve QR 1, 2…
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Inspect SOPs &amp; request AI edits
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-canvas p-3">
                  <span className="font-mono text-[10px] font-semibold uppercase text-ink">
                    Step 03
                  </span>
                  <p className="mt-1 text-xs font-semibold text-ink">
                    Publish &amp; Print
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Save approved QRs &amp; download A4 PDF
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Queue Toolbar */}
              <div className="rounded-xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-ink">
                      SOP Review Queue
                    </span>
                    <span className="rounded border border-action-green/30 bg-action-green/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-action-green">
                      {counts.approved} Approved
                    </span>
                    <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-700">
                      {counts.pending} Pending
                    </span>
                    {counts.rejected > 0 ? (
                      <span className="rounded border border-alert-red/30 bg-alert-red/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-alert-red">
                        {counts.rejected} Rejected
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border border-border bg-canvas p-0.5">
                      <button
                        type="button"
                        onClick={() => setReviewViewMode("step")}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                          reviewViewMode === "step"
                            ? "bg-surface text-ink shadow-xs"
                            : "text-ink-muted"
                        }`}
                      >
                        Step-by-Step
                      </button>
                      <button
                        type="button"
                        onClick={() => setReviewViewMode("list")}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                          reviewViewMode === "list"
                            ? "bg-surface text-ink shadow-xs"
                            : "text-ink-muted"
                        }`}
                      >
                        <LayoutGrid className="h-3 w-3" />
                        Batch List
                      </button>
                    </div>

                    {counts.pending > 0 ? (
                      <button
                        type="button"
                        onClick={handleApproveAllPending}
                        className="inline-flex items-center gap-1 rounded-lg border border-action-green/30 bg-action-green/10 px-2.5 py-1.5 text-xs font-semibold text-action-green hover:bg-action-green/15"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        <span>Approve All Remaining ({counts.pending})</span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Progress bar */}
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-canvas-muted">
                  <div
                    className="h-full bg-action-green transition-all"
                    style={{
                      width: `${
                        counts.total > 0
                          ? Math.round((counts.approved / counts.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>

                {/* Filter & Stepper Controls */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["all", "pending", "approved", "rejected"] as const).map(
                      (statusKey) => (
                        <button
                          key={statusKey}
                          type="button"
                          onClick={() => setStatusFilter(statusKey)}
                          className={`rounded-md px-2 py-1 font-mono text-[11px] capitalize ${
                            statusFilter === statusKey
                              ? "bg-ink text-surface"
                              : "border border-border bg-canvas text-ink-muted hover:text-ink"
                          }`}
                        >
                          {statusKey}
                        </button>
                      ),
                    )}
                  </div>

                  {reviewViewMode === "step" && filteredDrafts.length > 0 ? (
                    <div className="flex items-center gap-1.5">
                      {activeDraft &&
                      sameArchetypeCount > 1 &&
                      drafts.some(
                        (d) =>
                          d.archetypeId === activeDraft.archetypeId &&
                          d.reviewStatus === "pending",
                      ) ? (
                        <button
                          type="button"
                          onClick={() =>
                            handleApproveRemainingInGroup(
                              activeDraft.archetypeId,
                            )
                          }
                          className="mr-2 rounded-md border border-border bg-canvas px-2 py-1 text-[11px] font-medium text-ink hover:bg-canvas-muted"
                        >
                          Approve Group ({sameArchetypeCount})
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={activeFilteredIdx <= 0}
                        onClick={() => {
                          const prev = filteredDrafts[activeFilteredIdx - 1];
                          if (prev) setActiveDraftId(prev.draftId);
                        }}
                        className="rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink hover:bg-canvas-muted disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <span className="font-mono text-xs text-ink-muted">
                        {activeFilteredIdx + 1} / {filteredDrafts.length}
                      </span>
                      <button
                        type="button"
                        disabled={
                          activeFilteredIdx === -1 ||
                          activeFilteredIdx >= filteredDrafts.length - 1
                        }
                        onClick={() => {
                          const next = filteredDrafts[activeFilteredIdx + 1];
                          if (next) setActiveDraftId(next.draftId);
                        }}
                        className="rounded-md border border-border bg-canvas px-2.5 py-1 text-xs font-medium text-ink hover:bg-canvas-muted disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Active Draft or Batch Table */}
              {reviewViewMode === "step" ? (
                activeDraft ? (
                  <AgentDraftReviewer
                    key={activeDraft.draftId}
                    draft={activeDraft}
                    totalCount={drafts.length}
                    sameArchetypeCount={sameArchetypeCount}
                    showWatermark={showWatermark}
                    isRevising={isRevising}
                    onApproveAndNext={handleApproveAndNext}
                    onReject={handleRejectDraft}
                    onRequestAiRevision={handleRequestAiRevision}
                    onUpdateManual={(updated) => {
                      setDrafts((prev) =>
                        prev.map((d) =>
                          d.draftId === updated.draftId ? updated : d,
                        ),
                      );
                    }}
                  />
                ) : (
                  <div className="rounded-xl border border-border bg-surface p-8 text-center text-xs text-ink-muted">
                    No QR drafts match the selected filter.
                  </div>
                )
              ) : (
                <div className="max-h-[500px] divide-y divide-border overflow-y-auto rounded-xl border border-border bg-surface">
                  {filteredDrafts.map((d) => (
                    <div
                      key={d.draftId}
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-canvas"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveDraftId(d.draftId);
                          setReviewViewMode("step");
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-ink-muted">
                            QR {d.index}
                          </span>
                          <span className="truncate text-sm font-semibold text-ink">
                            {d.title}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                          {d.folder ? (
                            <span className="inline-flex items-center gap-1">
                              <Folder className="h-3 w-3" />
                              {d.folder}
                            </span>
                          ) : null}
                          <span>{d.steps.length} SOP steps</span>
                          <span className="font-mono">
                            {d.inspectionSchedule}
                          </span>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-2">
                        {d.reviewStatus === "approved" ? (
                          <span className="inline-flex items-center gap-1 rounded bg-action-green/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-action-green">
                            <CheckCircle2 className="h-3 w-3" />
                            Approved
                          </span>
                        ) : d.reviewStatus === "rejected" ? (
                          <span className="inline-flex items-center gap-1 rounded bg-alert-red/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-alert-red">
                            <XCircle className="h-3 w-3" />
                            Rejected
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleApproveAndNext(d.draftId)}
                            className="rounded-md border border-action-green/40 bg-action-green/10 px-2.5 py-1 text-[11px] font-semibold text-action-green hover:bg-action-green/15"
                          >
                            Approve
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Sticky Publish Footer */}
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center">
                <div className="text-xs text-ink-muted">
                  <strong className="text-ink">{counts.approved}</strong> QR
                  {counts.approved === 1 ? "" : "s"} approved for publishing
                  {counts.pending > 0
                    ? ` · ${counts.pending} still pending review`
                    : ""}
                  . Only approved QRs will be created.
                </div>
                <button
                  type="button"
                  disabled={counts.approved === 0 || isCommitting}
                  onClick={() => void handlePublishApproved()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-action-green px-5 py-2.5 text-xs font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  {isCommitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  <span>
                    Publish Approved QRs ({counts.approved})
                  </span>
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {publishedQrs ? (
        <BulkPrintModal
          isOpen={isBulkPrintOpen}
          onClose={() => setIsBulkPrintOpen(false)}
          selectedQrs={publishedQrs}
          plan={plan}
        />
      ) : null}
    </main>
  );
}
