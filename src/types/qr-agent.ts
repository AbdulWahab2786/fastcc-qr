import type { InspectionSchedule } from "@/lib/inspection-schedule";
import type {
  QrDotStyle,
  QrLabelThemeId,
  QrThemeColorId,
} from "@/lib/qr-label-themes";
import type { StepTranslation, VideoSopChecklistItem } from "@/types/ai";
import type { PlanTier } from "@/types/database";

export type AgentClarificationSelectionType = "single" | "multi" | "text";

export interface AgentClarifyingQuestion {
  id: string;
  question: string;
  hint?: string;
  selectionType: AgentClarificationSelectionType;
  options: string[];
  allowCustomInput: boolean;
}

export interface AgentRequirementsSummary {
  assetGroups: string[];
  totalEstimatedQrs: number | null;
  folders: string[];
  schedule: InspectionSchedule | null;
  languages: string[];
  managerWhatsapp: string | null;
  labelTheme: QrLabelThemeId | null;
  missingNotes: string[];
}

export interface AgentSopStepDraft {
  stepNumber: number;
  title: string;
  instruction: string;
  isCritical: boolean;
  translationsJson: Record<string, StepTranslation>;
}

export interface AgentSopArchetype {
  archetypeId: string;
  name: string;
  category: string;
  description: string;
  inspectionSchedule: InspectionSchedule;
  labelTheme: QrLabelThemeId;
  themeColor: QrThemeColorId;
  dotStyle: QrDotStyle;
  steps: AgentSopStepDraft[];
  checklist: VideoSopChecklistItem[];
}

export interface AgentExpansionSpec {
  archetypeId: string;
  folder: string;
  managerWhatsapp: string;
  /** Explicit asset titles when items have unique names. */
  titles: string[];
  /** Optional numbered sequence generator (e.g., prefix "Van-", start 1, end 40, padWidth 2). */
  sequence: {
    prefix: string;
    start: number;
    end: number;
    padWidth: number;
    suffix: string;
  } | null;
}

export type AgentDraftReviewStatus =
  | "pending"
  | "approved"
  | "needs_changes"
  | "rejected";

export interface AgentDraftQr {
  draftId: string;
  index: number;
  archetypeId: string;
  archetypeName: string;
  title: string;
  description: string;
  category: string;
  folder: string;
  inspectionSchedule: InspectionSchedule;
  managerWhatsapp: string;
  labelTheme: QrLabelThemeId;
  themeColor: QrThemeColorId;
  dotStyle: QrDotStyle;
  steps: AgentSopStepDraft[];
  checklist: VideoSopChecklistItem[];
  reviewStatus: AgentDraftReviewStatus;
  managerFeedback?: string;
  lastUpdatedNote?: string;
}

export interface AgentChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  questions?: AgentClarifyingQuestion[];
  answered?: boolean;
  timestamp: string;
}

export interface AgentQuotaInfo {
  plan: PlanTier;
  qrLimit: number | null;
  existingQrCount: number;
  remainingQrSlots: number | null;
  maxBatchQrs: number;
  aiSopsUsed: number;
  aiSopLimit: number | null;
  truncatedFromCount?: number;
}

export type AiAgentProvider = "gemini" | "groq";

export interface QrAgentClarifyingResponse {
  status: "clarifying";
  providerUsed: AiAgentProvider;
  message: string;
  questions: AgentClarifyingQuestion[];
  requirementsSummary: AgentRequirementsSummary;
  quotaInfo: AgentQuotaInfo;
}

export interface QrAgentDraftReadyResponse {
  status: "draft_ready";
  providerUsed: AiAgentProvider;
  message: string;
  requirementsSummary: AgentRequirementsSummary;
  archetypes: AgentSopArchetype[];
  drafts: AgentDraftQr[];
  quotaInfo: AgentQuotaInfo;
}

export interface QrAgentRevisedResponse {
  status: "revised";
  providerUsed: AiAgentProvider;
  message: string;
  targetDraftId: string;
  applyToGroup: boolean;
  revisionSummary: string;
  updatedFields: {
    title?: string;
    description?: string;
    category?: string;
    folder?: string;
    inspectionSchedule?: InspectionSchedule;
    managerWhatsapp?: string;
    labelTheme?: QrLabelThemeId;
    themeColor?: QrThemeColorId;
    dotStyle?: QrDotStyle;
    steps?: AgentSopStepDraft[];
    checklist?: VideoSopChecklistItem[];
  };
}

export type QrAgentApiResponse =
  | QrAgentClarifyingResponse
  | QrAgentDraftReadyResponse
  | QrAgentRevisedResponse;

export interface CommitAgentDraftPayload {
  draftId: string;
  title: string;
  description: string;
  category: string;
  folder: string;
  inspectionSchedule: InspectionSchedule;
  managerWhatsapp: string;
  labelTheme: QrLabelThemeId;
  themeColor: QrThemeColorId;
  dotStyle: QrDotStyle;
  steps: AgentSopStepDraft[];
  checklist: VideoSopChecklistItem[];
}
