import { getQrLimit, isPaidPlan } from "@/lib/billing/constants";
import { getScheduleStatus, normalizeInspectionSchedule } from "@/lib/inspection-schedule";
import { generateShortCode, getQrFolder } from "@/lib/qr-utils";
import { getSiteBaseUrl } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/admin";
import type {
  EquipmentStatus,
  InspectionStatus,
  Json,
  PlanTier,
} from "@/types/database";
import { isUuid, type InspectionLogRow, type QrCodeRow } from "@/types/qr";

export class WorkspaceServiceError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode = 400, code = "bad_request") {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface ListAssetsFilters {
  folder?: string | null;
  status?: string | null;
  type?: string | null;
  search?: string | null;
  limit?: number;
  offset?: number;
}

export interface CreateAssetStepInput {
  title: string;
  instruction?: string;
  is_critical?: boolean;
}

export interface CreateAssetChecklistInput {
  label: string;
  required?: boolean;
}

export interface CreateAssetInput {
  title: string;
  description?: string | null;
  category?: string;
  folder?: string | null;
  inspection_schedule?: string;
  manager_whatsapp?: string | null;
  checklist?: CreateAssetChecklistInput[];
  steps?: CreateAssetStepInput[];
}

export interface QueryInspectionsFilters {
  qrId?: string | null;
  status?: string | null;
  isDuplicatePhoto?: boolean | null;
  since?: string | null;
  includeSignature?: boolean;
  limit?: number;
  offset?: number;
}

function getRequiredAdmin() {
  const admin = createAdminClient();
  if (!admin) {
    throw new WorkspaceServiceError(
      "Server database admin client is not configured.",
      503,
      "service_unavailable",
    );
  }
  return admin;
}

function clampInt(val: number | undefined, min: number, max: number, fallback: number): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(val)));
}

function serializeAsset(qr: QrCodeRow) {
  const baseUrl = getSiteBaseUrl();
  const schedule = getScheduleStatus(qr);
  return {
    id: qr.id,
    short_code: qr.short_code,
    title: qr.title,
    description: qr.description,
    category: qr.category,
    type: qr.type,
    folder: getQrFolder(qr),
    current_status: qr.current_status,
    scan_count: qr.scan_count,
    last_scanned_at: qr.last_scanned_at,
    last_scanned_by: qr.last_scanned_by,
    last_inspected_at: qr.last_inspected_at,
    schedule,
    scan_url: `${baseUrl}/q/${qr.short_code}`,
    studio_url: `${baseUrl}/studio/${qr.short_code}`,
    created_at: qr.created_at,
    updated_at: qr.updated_at,
  };
}

function sanitizeStepResults(
  stepResults: Json,
  includeSignature: boolean,
): { step_results: Json; has_signature: boolean } {
  if (
    typeof stepResults === "object" &&
    stepResults !== null &&
    !Array.isArray(stepResults)
  ) {
    const record = stepResults as Record<string, Json | undefined>;
    const sig = record._signature_data_url;
    const hasSignature = typeof sig === "string" && sig.length > 0;
    if (includeSignature) {
      return { step_results: stepResults, has_signature: hasSignature };
    }
    const rest = { ...record };
    delete rest._signature_data_url;
    return { step_results: rest as Json, has_signature: hasSignature };
  }
  return { step_results: stepResults, has_signature: false };
}

export async function listWorkspaceAssets(
  ownerId: string,
  filters: ListAssetsFilters = {},
) {
  const admin = getRequiredAdmin();
  const limit = clampInt(filters.limit, 1, 100, 50);
  const offset = clampInt(filters.offset, 0, 10_000, 0);

  let query = admin
    .from("qr_codes")
    .select("*", { count: "exact" })
    .eq("user_id", ownerId)
    .order("created_at", { ascending: false });

  if (filters.status) {
    const s = filters.status.trim().toLowerCase();
    if (s !== "ok" && s !== "maintenance" && s !== "faulty") {
      throw new WorkspaceServiceError(
        "Invalid status filter. Must be 'ok', 'maintenance', or 'faulty'.",
        400,
        "invalid_filter",
      );
    }
    query = query.eq("current_status", s as EquipmentStatus);
  }

  if (filters.type) {
    query = query.eq("type", filters.type.trim());
  }

  if (filters.search) {
    const q = filters.search.trim().replace(/[%_,()]/g, "");
    if (q) {
      query = query.or(`title.ilike.%${q}%,short_code.ilike.%${q}%`);
    }
  }

  const { data, error, count } = await query;
  if (error) {
    throw new WorkspaceServiceError(error.message, 500, "db_error");
  }

  let rows = (data ?? []) as QrCodeRow[];
  if (filters.folder) {
    const targetFolder = filters.folder.trim().toLowerCase();
    rows = rows.filter((qr) => getQrFolder(qr).toLowerCase() === targetFolder);
  }

  const total = filters.folder ? rows.length : (count ?? rows.length);
  const paged = rows.slice(offset, offset + limit);

  return {
    assets: paged.map(serializeAsset),
    pagination: {
      limit,
      offset,
      total,
      has_more: offset + paged.length < total,
    },
  };
}

export function validateCreateAssetInputs(raw: unknown): CreateAssetInput[] {
  let items: unknown[];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (
    typeof raw === "object" &&
    raw !== null &&
    "assets" in raw &&
    Array.isArray((raw as { assets?: unknown }).assets)
  ) {
    items = (raw as { assets: unknown[] }).assets;
  } else if (typeof raw === "object" && raw !== null) {
    items = [raw];
  } else {
    throw new WorkspaceServiceError(
      "Request body must be an asset object or { assets: [...] }.",
      400,
      "invalid_body",
    );
  }

  if (items.length === 0 || items.length > 50) {
    throw new WorkspaceServiceError(
      "Provide between 1 and 50 assets per request.",
      400,
      "invalid_batch_size",
    );
  }

  return items.map((item, idx) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      throw new WorkspaceServiceError(
        `Asset at index ${idx} must be an object.`,
        400,
        "invalid_asset",
      );
    }
    const obj = item as Record<string, unknown>;
    const title = typeof obj.title === "string" ? obj.title.trim() : "";
    if (!title || title.length > 200) {
      throw new WorkspaceServiceError(
        `Asset at index ${idx} requires a title (1-200 chars).`,
        400,
        "invalid_title",
      );
    }

    const description =
      typeof obj.description === "string" && obj.description.trim()
        ? obj.description.trim().slice(0, 1000)
        : null;
    const category =
      typeof obj.category === "string" && obj.category.trim()
        ? obj.category.trim().slice(0, 60)
        : "sop";
    const folder =
      typeof obj.folder === "string" && obj.folder.trim()
        ? obj.folder.trim().slice(0, 80)
        : null;
    const schedule = normalizeInspectionSchedule(obj.inspection_schedule);
    const managerWhatsapp =
      typeof obj.manager_whatsapp === "string" && obj.manager_whatsapp.trim()
        ? obj.manager_whatsapp.trim().slice(0, 32)
        : null;

    let steps: CreateAssetStepInput[] = [];
    if (obj.steps !== undefined) {
      if (!Array.isArray(obj.steps) || obj.steps.length > 30) {
        throw new WorkspaceServiceError(
          `Asset "${title}" steps must be an array of at most 30 items.`,
          400,
          "invalid_steps",
        );
      }
      steps = obj.steps.map((s, sIdx) => {
        if (typeof s !== "object" || s === null) {
          throw new WorkspaceServiceError(
            `Step ${sIdx + 1} on "${title}" must be an object.`,
            400,
            "invalid_step",
          );
        }
        const sObj = s as Record<string, unknown>;
        const stepTitle =
          typeof sObj.title === "string" ? sObj.title.trim() : "";
        if (!stepTitle || stepTitle.length > 200) {
          throw new WorkspaceServiceError(
            `Step ${sIdx + 1} on "${title}" requires a title (1-200 chars).`,
            400,
            "invalid_step_title",
          );
        }
        return {
          title: stepTitle,
          instruction:
            typeof sObj.instruction === "string"
              ? sObj.instruction.trim().slice(0, 1000)
              : "",
          is_critical: Boolean(sObj.is_critical),
        };
      });
    }

    let checklist: CreateAssetChecklistInput[] = [];
    if (obj.checklist !== undefined) {
      if (!Array.isArray(obj.checklist) || obj.checklist.length > 30) {
        throw new WorkspaceServiceError(
          `Asset "${title}" checklist must be an array of at most 30 items.`,
          400,
          "invalid_checklist",
        );
      }
      checklist = obj.checklist
        .filter((c): c is Record<string, unknown> => typeof c === "object" && c !== null)
        .map((c) => ({
          label: typeof c.label === "string" ? c.label.trim().slice(0, 200) : "",
          required: Boolean(c.required),
        }))
        .filter((c) => c.label.length > 0);
    }

    return {
      title,
      description,
      category,
      folder,
      inspection_schedule: schedule,
      manager_whatsapp: managerWhatsapp,
      checklist,
      steps,
    };
  });
}

export async function createWorkspaceAssets(
  ownerId: string,
  plan: PlanTier,
  inputs: CreateAssetInput[],
) {
  const admin = getRequiredAdmin();
  const qrLimit = getQrLimit(plan);

  if (qrLimit !== null) {
    const { count, error: countErr } = await admin
      .from("qr_codes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", ownerId);

    if (countErr) {
      throw new WorkspaceServiceError(countErr.message, 500, "db_error");
    }

    if ((count ?? 0) + inputs.length > qrLimit) {
      throw new WorkspaceServiceError(
        `Plan QR limit (${qrLimit}) exceeded.`,
        403,
        "plan_limit_exceeded",
      );
    }
  }

  const usedCodes = new Set<string>();
  const showWatermark = !isPaidPlan(plan);
  const inputByShortCode = new Map<string, CreateAssetInput>();

  const qrPayloads = inputs.map((item) => {
    let shortCode = generateShortCode(8);
    while (usedCodes.has(shortCode)) {
      shortCode = generateShortCode(8);
    }
    usedCodes.add(shortCode);
    inputByShortCode.set(shortCode, item);

    const configObj: Record<string, Json> = {};
    if (item.folder) configObj.folder = item.folder;
    if (item.inspection_schedule && item.inspection_schedule !== "none") {
      configObj.inspection_schedule = item.inspection_schedule;
    }
    if (item.manager_whatsapp) {
      configObj.manager_whatsapp = item.manager_whatsapp;
    }
    if (item.checklist && item.checklist.length > 0) {
      configObj.checklist = item.checklist as unknown as Json;
    }

    return {
      short_code: shortCode,
      user_id: ownerId,
      title: item.title,
      description: item.description ?? null,
      category: item.category ?? "sop",
      type: item.steps && item.steps.length > 0 ? "sop" : "standard",
      config_json: configObj as Json,
      show_watermark: showWatermark,
    };
  });

  const { data: insertedQrs, error: insertError } = await admin
    .from("qr_codes")
    .insert(qrPayloads)
    .select();

  if (insertError || !insertedQrs) {
    throw new WorkspaceServiceError(
      insertError?.message ?? "Failed to create QR assets.",
      500,
      "db_error",
    );
  }

  const stepPayloads: {
    qr_code_id: string;
    step_order: number;
    title: string;
    instruction: string;
    is_critical: boolean;
  }[] = [];

  for (const qr of insertedQrs) {
    const src = inputByShortCode.get(qr.short_code);
    if (!src?.steps || src.steps.length === 0) continue;
    src.steps.forEach((step, idx) => {
      stepPayloads.push({
        qr_code_id: qr.id,
        step_order: idx + 1,
        title: step.title,
        instruction: step.instruction ?? "",
        is_critical: Boolean(step.is_critical),
      });
    });
  }

  if (stepPayloads.length > 0) {
    const { error: stepsError } = await admin
      .from("sop_steps")
      .insert(stepPayloads);
    if (stepsError) {
      throw new WorkspaceServiceError(
        `Assets created, but failed to insert SOP steps: ${stepsError.message}`,
        500,
        "db_error",
      );
    }
  }

  return insertedQrs.map(serializeAsset);
}

export async function queryWorkspaceInspections(
  ownerId: string,
  filters: QueryInspectionsFilters = {},
) {
  const admin = getRequiredAdmin();
  const limit = clampInt(filters.limit, 1, 100, 50);
  const offset = clampInt(filters.offset, 0, 10_000, 0);

  let targetQrId: string | null = null;
  if (filters.qrId) {
    const trimmed = filters.qrId.trim();
    const lookupCol = isUuid(trimmed) ? "id" : "short_code";
    const { data: ownedQr } = await admin
      .from("qr_codes")
      .select("id")
      .eq("user_id", ownerId)
      .eq(lookupCol, trimmed)
      .maybeSingle();

    if (!ownedQr) {
      throw new WorkspaceServiceError(
        "QR asset not found in this workspace.",
        404,
        "asset_not_found",
      );
    }
    targetQrId = ownedQr.id;
  }

  if (filters.since) {
    const parsedSince = Date.parse(filters.since);
    if (!Number.isFinite(parsedSince)) {
      throw new WorkspaceServiceError(
        "Invalid 'since' timestamp. Expected ISO-8601 format.",
        400,
        "invalid_since",
      );
    }
  }

  const { data: ownerQrs, error: qrsErr } = await admin
    .from("qr_codes")
    .select("id, short_code, title, category, config_json")
    .eq("user_id", ownerId);

  if (qrsErr) {
    throw new WorkspaceServiceError(qrsErr.message, 500, "db_error");
  }

  const qrMap = new Map(
    (ownerQrs ?? []).map((q) => [q.id, q]),
  );
  const ownedQrIds = targetQrId ? [targetQrId] : Array.from(qrMap.keys());

  if (ownedQrIds.length === 0) {
    return {
      inspections: [],
      pagination: { limit, offset, total: 0, has_more: false },
    };
  }

  let query = admin
    .from("inspection_logs")
    .select("*", { count: "exact" })
    .in("qr_code_id", ownedQrIds)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (filters.status) {
    const s = filters.status.trim().toLowerCase();
    if (s === "ok" || s === "maintenance" || s === "faulty") {
      query = query.eq("equipment_status", s as EquipmentStatus);
    } else if (s === "pass" || s === "fail" || s === "issue") {
      query = query.eq("status", s as InspectionStatus);
    } else {
      throw new WorkspaceServiceError(
        "Invalid status filter. Use 'faulty', 'maintenance', 'ok', 'pass', 'fail', or 'issue'.",
        400,
        "invalid_filter",
      );
    }
  }

  if (typeof filters.isDuplicatePhoto === "boolean") {
    query = query.eq("is_duplicate_photo", filters.isDuplicatePhoto);
  }

  if (filters.since) {
    query = query.gte("created_at", new Date(filters.since).toISOString());
  }

  const { data: logs, error: logsErr, count } = await query;
  if (logsErr) {
    throw new WorkspaceServiceError(logsErr.message, 500, "db_error");
  }

  const baseUrl = getSiteBaseUrl();
  const rows = (logs ?? []) as InspectionLogRow[];
  const total = count ?? rows.length;

  return {
    inspections: rows.map((log) => {
      const qr = qrMap.get(log.qr_code_id);
      const sanitized = sanitizeStepResults(
        log.step_results,
        Boolean(filters.includeSignature),
      );
      return {
        id: log.id,
        qr_code_id: log.qr_code_id,
        short_code: qr?.short_code ?? null,
        asset_title: qr?.title ?? null,
        folder: qr ? getQrFolder(qr) : "Unassigned",
        inspector_name: log.inspector_name,
        verified_staff_id: log.verified_staff_id,
        status: log.status,
        equipment_status: log.equipment_status,
        notes: log.notes,
        photo_url: log.photo_url,
        photo_hash: log.photo_hash,
        is_duplicate_photo: log.is_duplicate_photo,
        has_signature: sanitized.has_signature,
        step_results: sanitized.step_results,
        created_at: log.created_at,
        asset_url: qr ? `${baseUrl}/q/${qr.short_code}` : null,
      };
    }),
    pagination: {
      limit,
      offset,
      total,
      has_more: offset + rows.length < total,
    },
  };
}

export async function getWorkspaceHealthSummary(
  ownerId: string,
  windowDaysInput?: number,
) {
  const admin = getRequiredAdmin();
  const windowDays = clampInt(windowDaysInput, 1, 365, 30);
  const sinceIso = new Date(
    Date.now() - windowDays * 24 * 60 * 60 * 1000,
  ).toISOString();

  const { data: qrs, error: qrErr } = await admin
    .from("qr_codes")
    .select("*")
    .eq("user_id", ownerId);

  if (qrErr) {
    throw new WorkspaceServiceError(qrErr.message, 500, "db_error");
  }

  const assets = (qrs ?? []) as QrCodeRow[];
  const qrIds = assets.map((q) => q.id);

  const assetsByStatus = { ok: 0, maintenance: 0, faulty: 0 };
  let overdueAssets = 0;

  for (const qr of assets) {
    const eq = qr.current_status ?? "ok";
    assetsByStatus[eq] += 1;
    if (getScheduleStatus(qr).isOverdue) {
      overdueAssets += 1;
    }
  }

  let totalInspections = 0;
  let passedCount = 0;
  let faultyLogsCount = 0;
  let maintenanceLogsCount = 0;
  let duplicatePhotosCount = 0;
  let lastInspectionAt: string | null = null;

  if (qrIds.length > 0) {
    const { data: recentLogs, error: logsErr } = await admin
      .from("inspection_logs")
      .select("status, equipment_status, is_duplicate_photo, created_at")
      .in("qr_code_id", qrIds)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(2000);

    if (logsErr) {
      throw new WorkspaceServiceError(logsErr.message, 500, "db_error");
    }

    const logRows = recentLogs ?? [];
    totalInspections = logRows.length;
    lastInspectionAt = logRows[0]?.created_at ?? null;

    for (const row of logRows) {
      if (row.equipment_status === "ok" && row.status === "pass") {
        passedCount += 1;
      } else if (row.equipment_status === "faulty" || row.status === "fail") {
        faultyLogsCount += 1;
      } else {
        maintenanceLogsCount += 1;
      }
      if (row.is_duplicate_photo) {
        duplicatePhotosCount += 1;
      }
    }
  }

  let activeWebhooks = 0;
  let dlqCount = 0;
  try {
    const [{ count: epCount }, { count: deadCount }] = await Promise.all([
      admin
        .from("webhook_endpoints")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", ownerId)
        .eq("enabled", true),
      admin
        .from("webhook_deliveries")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", ownerId)
        .eq("status", "dead_letter"),
    ]);
    activeWebhooks = epCount ?? 0;
    dlqCount = deadCount ?? 0;
  } catch {
    // Graceful if migration 008 tables are not yet applied
  }

  const passRatePercent =
    totalInspections > 0
      ? Math.round((passedCount / totalInspections) * 1000) / 10
      : 100;

  return {
    window_days: windowDays,
    total_assets: assets.length,
    assets_by_status: assetsByStatus,
    overdue_assets: overdueAssets,
    open_faults: assetsByStatus.faulty,
    total_inspections: totalInspections,
    pass_rate_percent: passRatePercent,
    faulty_inspections: faultyLogsCount,
    maintenance_inspections: maintenanceLogsCount,
    flagged_duplicates: duplicatePhotosCount,
    active_webhooks: activeWebhooks,
    dlq_count: dlqCount,
    last_inspection_at: lastInspectionAt,
  };
}
