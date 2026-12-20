import type { EquipmentStatus, IpqcDisposition } from "@/types/database";
import type { InspectionLogRow } from "@/types/qr";

export type DashboardSection =
  | "overview"
  | "qrs"
  | "reports"
  | "team"
  | "settings";

export type SettingsTab = "account" | "catalog" | "integrations";

export type QrStatusFilter = "all" | EquipmentStatus | "overdue";

export type LogApprovalFilter =
  | "all"
  | "hold"
  | "rejected"
  | "accepted"
  | "pending_approval";

const VALID_SECTIONS: readonly DashboardSection[] = [
  "overview",
  "qrs",
  "reports",
  "team",
  "settings",
];

const VALID_SETTINGS_TABS: readonly SettingsTab[] = [
  "account",
  "catalog",
  "integrations",
];

export function parseDashboardSection(
  raw: string | undefined,
): DashboardSection {
  if (raw && (VALID_SECTIONS as readonly string[]).includes(raw)) {
    return raw as DashboardSection;
  }
  return "overview";
}

export function parseSettingsTab(raw: string | undefined): SettingsTab {
  if (raw && (VALID_SETTINGS_TABS as readonly string[]).includes(raw)) {
    return raw as SettingsTab;
  }
  return "account";
}

export const QR_TYPE_LABELS: Record<string, string> = {
  url: "Web Link",
  video_sop: "Video Guide",
  paper_form: "Scanned Form",
  sop: "Checklist",
  standard: "Info Page",
};

export function getQrTypeDisplayLabel(type: string, category: string): string {
  if (type === "standard" && category === "url") {
    return QR_TYPE_LABELS.url;
  }
  return QR_TYPE_LABELS[type] ?? "Checklist";
}

export const EQUIPMENT_STATUS_LABELS: Record<EquipmentStatus, string> = {
  ok: "OK",
  maintenance: "Needs Check",
  faulty: "Issue Reported",
};

export const APPROVAL_STATUS_LABELS: Record<IpqcDisposition, string> = {
  accepted: "Approved",
  hold: "On Hold",
  rejected: "Rejected",
};

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function isIpqcLog(log: InspectionLogRow): boolean {
  return Boolean(log.report_no || log.disposition || log.ipqc_payload);
}

export function getLogProductName(log: InspectionLogRow): string {
  const direct = log.product_name?.trim();
  if (direct) return direct;
  if (
    typeof log.ipqc_payload === "object" &&
    log.ipqc_payload !== null &&
    !Array.isArray(log.ipqc_payload)
  ) {
    const snap = (log.ipqc_payload as Record<string, unknown>)
      .product_snapshot;
    if (typeof snap === "object" && snap !== null && !Array.isArray(snap)) {
      const snapObj = snap as Record<string, unknown>;
      if (
        typeof snapObj.product_name === "string" &&
        snapObj.product_name.trim()
      ) {
        return snapObj.product_name.trim();
      }
      if (
        typeof snapObj.product_name_part_no === "string" &&
        snapObj.product_name_part_no.trim()
      ) {
        return snapObj.product_name_part_no.trim();
      }
    }
  }
  return "";
}

export function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export const SECTION_HEADER_META: Record<
  DashboardSection,
  { title: string; subtitle: string }
> = {
  overview: {
    title: "Overview",
    subtitle: "Follow your QR workflow and see what needs attention today.",
  },
  qrs: {
    title: "QR Codes & Checklists",
    subtitle: "Organize, edit, and print labels for your equipment and sites.",
  },
  reports: {
    title: "Inspections & Reports",
    subtitle:
      "Review worker submissions, approve checks, and download PDF or CSV reports.",
  },
  team: {
    title: "Team PINs",
    subtitle:
      "Give workers a simple 4-digit PIN so every check logs the right name.",
  },
  settings: {
    title: "Settings",
    subtitle:
      "Manage your plan, account data, product catalog, and developer tools.",
  },
};
