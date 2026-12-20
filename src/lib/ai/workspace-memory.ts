import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_AI_LANGUAGES } from "@/lib/ai/gemini";
import type { ReportMode } from "@/lib/ai/workflow-blocks";
import type { Database } from "@/types/database";

export interface WorkspaceOpsMemory {
  user_id: string;
  company_name: string | null;
  industry: string | null;
  default_languages: string[];
  manager_whatsapp: string | null;
  default_report_mode: ReportMode;
  updated_at?: string;
}

export interface ExistingIpqcProductSummary {
  id: string;
  name: string;
  part_no: string | null;
  client_name: string | null;
  material_grade: string | null;
  std_weight_g: string | null;
}

export interface WorkspaceMemoryContext {
  memory: WorkspaceOpsMemory | null;
  existingProducts: ExistingIpqcProductSummary[];
  memoryAvailable: boolean;
}

export interface WorkspaceMemoryPatch {
  company_name?: string | null;
  industry?: string | null;
  default_languages?: string[];
  manager_whatsapp?: string | null;
  default_report_mode?: ReportMode;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UntypedSupabase = SupabaseClient<any>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeReportMode(value: unknown): ReportMode {
  if (value === "buyer" || value === "dual" || value === "internal") {
    return value;
  }
  return "internal";
}

function normalizeLanguages(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_AI_LANGUAGES];
  const cleaned = value
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim());
  return cleaned.length > 0 ? Array.from(new Set(cleaned)) : [...DEFAULT_AI_LANGUAGES];
}

function cleanOptionalString(value: unknown, maxLen = 160): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

/**
 * Loads `public.workspace_ops_memory` and existing `public.ipqc_products`
 * for an authenticated user. Gracefully returns empty context for guests
 * or when the concurrent DB migration hasn't been applied yet.
 */
export async function loadWorkspaceMemory(
  supabase: SupabaseClient<Database> | null,
  userId: string | null,
): Promise<WorkspaceMemoryContext> {
  if (!supabase || !userId) {
    return {
      memory: null,
      existingProducts: [],
      memoryAvailable: false,
    };
  }

  const client = supabase as unknown as UntypedSupabase;
  let memory: WorkspaceOpsMemory | null = null;
  let memoryAvailable = false;
  let existingProducts: ExistingIpqcProductSummary[] = [];

  try {
    const { data, error } = await client
      .from("workspace_ops_memory")
      .select(
        "user_id, company_name, industry, default_languages, manager_whatsapp, default_report_mode, updated_at",
      )
      .eq("user_id", userId)
      .maybeSingle();

    if (!error) {
      memoryAvailable = true;
      if (isRecord(data)) {
        memory = {
          user_id: userId,
          company_name: cleanOptionalString(data.company_name, 160),
          industry: cleanOptionalString(data.industry, 120),
          default_languages: normalizeLanguages(data.default_languages),
          manager_whatsapp: cleanOptionalString(data.manager_whatsapp, 32),
          default_report_mode: normalizeReportMode(data.default_report_mode),
          updated_at:
            typeof data.updated_at === "string" ? data.updated_at : undefined,
        };
      }
    }
  } catch {
    // Graceful fallback if table isn't migrated yet
  }

  try {
    const { data: productRows, error: prodError } = await client
      .from("ipqc_products")
      .select("id, name, part_no, client_name, specs_json")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(20);

    if (!prodError && Array.isArray(productRows)) {
      existingProducts = productRows
        .filter(isRecord)
        .map((row) => {
          const specs = isRecord(row.specs_json) ? row.specs_json : {};
          return {
            id: typeof row.id === "string" ? row.id : "",
            name: typeof row.name === "string" ? row.name : "Part",
            part_no: typeof row.part_no === "string" ? row.part_no : null,
            client_name:
              typeof row.client_name === "string" ? row.client_name : null,
            material_grade:
              typeof specs.material_grade === "string"
                ? specs.material_grade
                : null,
            std_weight_g:
              typeof specs.std_weight_g === "string"
                ? specs.std_weight_g
                : null,
          };
        })
        .filter((p) => p.id.length > 0);
    }
  } catch {
    // Graceful fallback if ipqc_products isn't migrated yet
  }

  return {
    memory,
    existingProducts,
    memoryAvailable,
  };
}

/**
 * Upserts `public.workspace_ops_memory` for an authenticated user.
 * No-ops gracefully for guests or when the table isn't migrated yet.
 */
export async function upsertWorkspaceMemory(
  supabase: SupabaseClient<Database> | null,
  userId: string | null,
  patch: WorkspaceMemoryPatch,
  existing?: WorkspaceOpsMemory | null,
): Promise<{ ok: boolean; skipped?: boolean; memory?: WorkspaceOpsMemory }> {
  if (!supabase || !userId) {
    return { ok: false, skipped: true };
  }

  const nextCompany =
    cleanOptionalString(patch.company_name, 160) ??
    existing?.company_name ??
    null;
  const nextIndustry =
    cleanOptionalString(patch.industry, 120) ?? existing?.industry ?? null;
  const nextWhatsapp =
    cleanOptionalString(patch.manager_whatsapp, 32) ??
    existing?.manager_whatsapp ??
    null;
  const nextLangs =
    patch.default_languages && patch.default_languages.length > 0
      ? normalizeLanguages(patch.default_languages)
      : existing?.default_languages ?? [...DEFAULT_AI_LANGUAGES];
  const nextReportMode =
    patch.default_report_mode ?? existing?.default_report_mode ?? "internal";

  const record: WorkspaceOpsMemory = {
    user_id: userId,
    company_name: nextCompany,
    industry: nextIndustry,
    default_languages: nextLangs,
    manager_whatsapp: nextWhatsapp,
    default_report_mode: nextReportMode,
    updated_at: new Date().toISOString(),
  };

  try {
    const client = supabase as unknown as UntypedSupabase;
    const { error } = await client.from("workspace_ops_memory").upsert(
      {
        user_id: record.user_id,
        company_name: record.company_name,
        industry: record.industry,
        default_languages: record.default_languages,
        manager_whatsapp: record.manager_whatsapp,
        default_report_mode: record.default_report_mode,
        updated_at: record.updated_at,
      },
      { onConflict: "user_id" },
    );

    if (error) {
      return { ok: false, skipped: true };
    }

    return { ok: true, memory: record };
  } catch {
    return { ok: false, skipped: true };
  }
}

/**
 * Formats Workspace Ops Memory into a concise prompt block for Gemini Stage 1 & 2.
 */
export function formatWorkspaceMemoryForPrompt(
  ctx: WorkspaceMemoryContext,
): string {
  if (!ctx.memory && ctx.existingProducts.length === 0) {
    return "Workspace Ops Memory: None yet (guest or first-time workspace).";
  }

  const lines: string[] = ["Workspace Ops Memory:"];
  if (ctx.memory) {
    if (ctx.memory.company_name) {
      lines.push(`- Company: ${ctx.memory.company_name}`);
    }
    if (ctx.memory.industry) {
      lines.push(`- Industry: ${ctx.memory.industry}`);
    }
    lines.push(
      `- Default Languages: ${ctx.memory.default_languages.join(", ")}`,
    );
    if (ctx.memory.manager_whatsapp) {
      lines.push(`- Manager WhatsApp: ${ctx.memory.manager_whatsapp}`);
    }
    lines.push(`- Default Report Mode: ${ctx.memory.default_report_mode}`);
  }

  if (ctx.existingProducts.length > 0) {
    lines.push(
      `- Existing IPQC Products (${ctx.existingProducts.length}): ${ctx.existingProducts
        .slice(0, 10)
        .map(
          (p) =>
            `${p.name}${p.part_no ? ` (${p.part_no})` : ""}${p.std_weight_g ? ` [${p.std_weight_g}g]` : ""}`,
        )
        .join("; ")}`,
    );
  }

  return lines.join("\n");
}
