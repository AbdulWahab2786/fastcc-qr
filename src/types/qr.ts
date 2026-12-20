import type {
  Database,
  EquipmentStatus,
  InspectionStatus,
  IpqcDisposition,
  PlanTier,
} from "./database";

export type QrCodeRow = Database["public"]["Tables"]["qr_codes"]["Row"];
export type QrCodeInsert = Database["public"]["Tables"]["qr_codes"]["Insert"];
export type QrCodeUpdate = Database["public"]["Tables"]["qr_codes"]["Update"];

export type SopStepRow = Database["public"]["Tables"]["sop_steps"]["Row"];
export type SopStepInsert = Database["public"]["Tables"]["sop_steps"]["Insert"];
export type SopStepUpdate = Database["public"]["Tables"]["sop_steps"]["Update"];

export type InspectionLogRow =
  Database["public"]["Tables"]["inspection_logs"]["Row"];
export type InspectionLogInsert =
  Database["public"]["Tables"]["inspection_logs"]["Insert"];

export type WorkspaceSettingsRow =
  Database["public"]["Tables"]["workspace_settings"]["Row"];
export type StaffPinRow = Database["public"]["Tables"]["staff_pins"]["Row"];

export type UserPlanRow = Database["public"]["Tables"]["user_plans"]["Row"];
export type UserPlanInsert =
  Database["public"]["Tables"]["user_plans"]["Insert"];
export type UserPlanUpdate =
  Database["public"]["Tables"]["user_plans"]["Update"];

export type WorkspaceApiKeyRow =
  Database["public"]["Tables"]["workspace_api_keys"]["Row"];
export type WebhookEndpointRow =
  Database["public"]["Tables"]["webhook_endpoints"]["Row"];
export type WebhookDeliveryRow =
  Database["public"]["Tables"]["webhook_deliveries"]["Row"];

export type IpqcProductRow =
  Database["public"]["Tables"]["ipqc_products"]["Row"];
export type IpqcProductInsert =
  Database["public"]["Tables"]["ipqc_products"]["Insert"];
export type IpqcProductUpdate =
  Database["public"]["Tables"]["ipqc_products"]["Update"];

export type WorkspaceOpsMemoryRow =
  Database["public"]["Tables"]["workspace_ops_memory"]["Row"];
export type WorkspaceOpsMemoryInsert =
  Database["public"]["Tables"]["workspace_ops_memory"]["Insert"];
export type WorkspaceOpsMemoryUpdate =
  Database["public"]["Tables"]["workspace_ops_memory"]["Update"];

export interface QrConfigIpqcMeta {
  machine_mode?: boolean;
  active_product_id?: string | null;
}

export interface QrConfigJsonMeta {
  folder?: string;
  inspection_schedule?: string;
  custom_interval_hours?: number;
  production_paused?: boolean;
  qc_mode?: string;
  ipqc?: QrConfigIpqcMeta;
  [key: string]: unknown;
}

export type { PlanTier };

export interface StepResult {
  step_id: string;
  passed: boolean;
  note?: string;
}

export interface QrCodeWithSteps extends QrCodeRow {
  sop_steps: SopStepRow[];
}

export type { EquipmentStatus, InspectionStatus, IpqcDisposition };

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Returns true when a route identifier is formatted as a UUID rather than a short_code. */
export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}
