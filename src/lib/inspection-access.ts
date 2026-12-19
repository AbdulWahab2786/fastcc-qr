import type { createAdminClient } from "@/lib/supabase/admin";
import { extractIpqcConfig, isIpqcConfig } from "@/lib/ipqc-schema";
import { getVerifiedStaffGrant } from "@/lib/worker-session";
import type { QrCodeRow } from "@/types/qr";
import type { Json } from "@/types/database";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
type Access =
  | { status: 503 }
  | { status: 409 }
  | { status: 401 }
  | { status: 200; staff: { id: string; staff_name: string; pinVersion: number } | null };

export async function inspectionAccess(
  db: Admin, owner: string | null, cookie: string | undefined,
): Promise<Access> {
  if (owner === null) return { status: 200, staff: null };
  if (!owner) return { status: 503 };

  const { data: policy, error } = await db.from("workspace_settings")
    .select("require_staff_pin,pin_version,deletion_started_at").eq("owner_id", owner).maybeSingle();
  if (error || !policy || typeof policy.require_staff_pin !== "boolean" ||
      !Number.isSafeInteger(policy.pin_version) || policy.pin_version < 1) {
    return { status: 503 };
  }
  if (policy.deletion_started_at) return { status: 409 };
  if (!policy.require_staff_pin) return { status: 200, staff: null };

  const grant = getVerifiedStaffGrant(cookie, owner, policy.pin_version);
  if (!grant) return { status: 401 };
  const { data: staff, error: staffError } = await db.from("staff_pins")
    .select("id,owner_id,is_active,staff_name")
    .eq("id", grant.staffId).eq("owner_id", owner).maybeSingle();
  if (staffError) return { status: 503 };
  if (!staff || staff.id !== grant.staffId || staff.owner_id !== owner ||
      staff.is_active !== true || !staff.staff_name?.trim()) return { status: 401 };
  return { status: 200, staff: { ...staff, pinVersion: policy.pin_version } };
}

function workerConfig(config: Json): Json {
  if (!config || typeof config !== "object" || Array.isArray(config)) return {};
  const result: Record<string, Json | undefined> = {};
  for (const key of ["summary", "url", "fileUrl", "inspection_schedule"]) {
    if (typeof config[key] === "string") result[key] = config[key];
  }
  if (typeof config.production_paused === "boolean") {
    result.production_paused = config.production_paused;
  }
  for (const key of ["checklist", "fields"]) {
    const items = config[key];
    if (Array.isArray(items)) result[key] = items.map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) return {};
      const field: Record<string, Json | undefined> = {};
      for (const k of ["id", "type", "label", "required"]) {
        if (typeof item[k] === "string" || typeof item[k] === "boolean") field[k] = item[k];
      }
      const tr = item.translations;
      if (tr && typeof tr === "object" && !Array.isArray(tr)) {
        field.translations = Object.fromEntries(Object.entries(tr)
          .filter(([k, v]) => ["en", "hi", "te", "mr", "ta"].includes(k) && typeof v === "string"));
      }
      return field;
    });
  }
  if (isIpqcConfig(config)) {
    const ipqc = extractIpqcConfig(config);
    result.qc_mode = "ipqc";
    result.ipqc_specs = ipqc.ipqc_specs as unknown as Json;
    result.ipqc_dimensions = ipqc.ipqc_dimensions as unknown as Json;
    result.ipqc_fitments = ipqc.ipqc_fitments as unknown as Json;
    result.ipqc_visual_defects = ipqc.ipqc_visual_defects as unknown as Json;
  }
  return result;
}

// Keep the local preview shape but never serialize the underlying owner row.
export function workerRecord(q: QrCodeRow, locked: boolean): QrCodeRow {
  return {
    id: q.id, short_code: q.short_code, user_id: null, last_scanned_by: null,
    last_scanned_at: null, scan_count: 0, updated_at: "",
    title: locked ? "" : q.title, description: locked ? null : q.description,
    type: locked ? "sop" : q.type, category: locked ? "" : q.category,
    show_watermark: locked || q.show_watermark,
    config_json: locked ? {} : workerConfig(q.config_json),
    current_status: locked ? "ok" : q.current_status,
    last_inspected_at: locked ? null : q.last_inspected_at,
    created_at: locked ? "" : q.created_at,
  };
}
