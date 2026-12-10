import type { PlanTier } from "@/types/database";

export type PaidPlanTier = Exclude<PlanTier, "free">;

export const GUEST_DEMO_QR_LIMIT = 2;
export const FREE_QR_LIMIT = 10;
export const FREE_AI_SOP_LIMIT = 1;
export const PRO_AI_SOP_LIMIT = 30;
export const PLAN_DURATION_DAYS = 30;

export interface PlanSpec {
  id: PlanTier;
  name: string;
  priceInr: number;
  amountPaise: number;
  qrLimit: number | null;
  aiSopLimit: number | null;
  aiAgentMaxBatchQrs: number;
  watermarkRemoval: boolean;
  customLogo: boolean;
  csvExport: boolean;
  a4BulkPrint: boolean;
  auditPdfMaxLogs: number | null;
  apiAccess: boolean;
  webhookAccess: boolean;
  mcpAccess: boolean;
  apiRateLimitPerMin: number;
  maxApiKeys: number;
  maxWebhookEndpoints: number;
}

export const PLAN_SPECS: Record<PlanTier, PlanSpec> = {
  free: {
    id: "free",
    name: "Free",
    priceInr: 0,
    amountPaise: 0,
    qrLimit: FREE_QR_LIMIT,
    aiSopLimit: FREE_AI_SOP_LIMIT,
    aiAgentMaxBatchQrs: 10,
    watermarkRemoval: false,
    customLogo: false,
    csvExport: false,
    a4BulkPrint: false,
    auditPdfMaxLogs: 5,
    apiAccess: false,
    webhookAccess: false,
    mcpAccess: false,
    apiRateLimitPerMin: 0,
    maxApiKeys: 0,
    maxWebhookEndpoints: 0,
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceInr: 999,
    amountPaise: 99900,
    qrLimit: null,
    aiSopLimit: PRO_AI_SOP_LIMIT,
    aiAgentMaxBatchQrs: 50,
    watermarkRemoval: true,
    customLogo: true,
    csvExport: true,
    a4BulkPrint: true,
    auditPdfMaxLogs: null,
    apiAccess: true,
    webhookAccess: true,
    mcpAccess: true,
    apiRateLimitPerMin: 60,
    maxApiKeys: 5,
    maxWebhookEndpoints: 5,
  },
  business: {
    id: "business",
    name: "Business",
    priceInr: 2999,
    amountPaise: 299900,
    qrLimit: null,
    aiSopLimit: null,
    aiAgentMaxBatchQrs: 200,
    watermarkRemoval: true,
    customLogo: true,
    csvExport: true,
    a4BulkPrint: true,
    auditPdfMaxLogs: null,
    apiAccess: true,
    webhookAccess: true,
    mcpAccess: true,
    apiRateLimitPerMin: 240,
    maxApiKeys: 20,
    maxWebhookEndpoints: 20,
  },
};

export function isPaidPlanTier(value: unknown): value is PaidPlanTier {
  return value === "pro" || value === "business";
}

/** Resolves the active plan tier, falling back to 'free' if expired or unknown. */
export function resolveEffectivePlan(
  plan: string | null | undefined,
  planExpiresAt: string | null | undefined,
): PlanTier {
  if (plan !== "pro" && plan !== "business") {
    return "free";
  }

  if (planExpiresAt) {
    const expiresMs = Date.parse(planExpiresAt);
    if (Number.isFinite(expiresMs) && expiresMs <= Date.now()) {
      return "free";
    }
  }

  return plan;
}

export function isPaidPlan(plan: PlanTier): boolean {
  return plan === "pro" || plan === "business";
}

export function getAiSopLimit(plan: PlanTier): number | null {
  return PLAN_SPECS[plan].aiSopLimit;
}

export function getAiAgentMaxBatchQrs(plan: PlanTier): number {
  return PLAN_SPECS[plan].aiAgentMaxBatchQrs;
}

export function getQrLimit(plan: PlanTier): number | null {
  return PLAN_SPECS[plan].qrLimit;
}

export function canUseA4BulkPrint(plan: PlanTier): boolean {
  return PLAN_SPECS[plan].a4BulkPrint;
}

export function canExportCsv(plan: PlanTier): boolean {
  return PLAN_SPECS[plan].csvExport;
}

export function getAuditPdfMaxLogs(plan: PlanTier): number | null {
  return PLAN_SPECS[plan].auditPdfMaxLogs;
}

export function canUseAgentOps(plan: PlanTier): boolean {
  return PLAN_SPECS[plan].apiAccess && PLAN_SPECS[plan].webhookAccess && PLAN_SPECS[plan].mcpAccess;
}

export function getApiRateLimitPerMin(plan: PlanTier): number {
  return PLAN_SPECS[plan].apiRateLimitPerMin;
}

export function getMaxApiKeys(plan: PlanTier): number {
  return PLAN_SPECS[plan].maxApiKeys;
}

export function getMaxWebhookEndpoints(plan: PlanTier): number {
  return PLAN_SPECS[plan].maxWebhookEndpoints;
}
