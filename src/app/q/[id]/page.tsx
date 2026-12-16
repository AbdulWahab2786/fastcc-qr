import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";

export const metadata: Metadata = {
  title: "Worker Inspection — FastCC QR",
  robots: { index: false, follow: false },
};
import {
  WorkerScanClient,
  type WorkerPinLockState,
} from "@/components/WorkerScanClient";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import {
  getVerifiedStaffGrant,
  WORKER_SESSION_COOKIE_NAME,
} from "@/lib/worker-session";
import { isUuid, type QrCodeRow, type SopStepRow } from "@/types/qr";

interface WorkerQrPageProps {
  params: Promise<{ id: string }>;
}

function normalizeRouteId(rawId: string): string {
  try {
    return decodeURIComponent(rawId).trim();
  } catch {
    return rawId.trim();
  }
}

async function loadWorkerQrData(rawId: string): Promise<{
  record: QrCodeRow | null;
  steps: SopStepRow[];
  pinLock: WorkerPinLockState;
}> {
  const defaultPinLock: WorkerPinLockState = {
    required: false,
    unlocked: true,
    staffName: null,
  };
  const cleanId = normalizeRouteId(rawId);
  if (!cleanId || !hasSupabaseEnv()) {
    return { record: null, steps: [], pinLock: defaultPinLock };
  }

  try {
    const supabase = await createClient();
    const query = supabase.from("qr_codes").select("*");
    const { data: qrRow, error: qrError } = isUuid(cleanId)
      ? await query.eq("id", cleanId).maybeSingle()
      : await query.eq("short_code", cleanId).maybeSingle();

    if (qrError || !qrRow) {
      return { record: null, steps: [], pinLock: defaultPinLock };
    }

    try {
      await supabase.rpc("increment_qr_scan", {
        p_short_code: qrRow.short_code,
      });
    } catch {
      // Never block frontline worker view if scan tracking RPC fails.
    }

    let pinLock: WorkerPinLockState = defaultPinLock;
    if (qrRow.user_id) {
      let requirePin = false;
      let pinVersion = 1;
      const admin = createAdminClient();

      if (admin) {
        const { data: ws } = await admin
          .from("workspace_settings")
          .select("require_staff_pin, pin_version")
          .eq("owner_id", qrRow.user_id)
          .maybeSingle();
        requirePin = ws?.require_staff_pin ?? false;
        pinVersion = ws?.pin_version ?? 1;
      } else {
        const { data: reqRows } = await supabase.rpc("get_qr_pin_requirement", {
          p_owner_id: qrRow.user_id,
        });
        const first = Array.isArray(reqRows) ? reqRows[0] : null;
        requirePin = first?.require_staff_pin ?? false;
        pinVersion = first?.pin_version ?? 1;
      }

      if (requirePin) {
        const cookieStore = await cookies();
        const rawCookie = cookieStore.get(WORKER_SESSION_COOKIE_NAME)?.value;
        const grant = getVerifiedStaffGrant(
          rawCookie,
          qrRow.user_id,
          pinVersion,
        );

        let verifiedName: string | null = null;
        if (grant && admin) {
          const { data: staffRow } = await admin
            .from("staff_pins")
            .select("staff_name, is_active")
            .eq("id", grant.staffId)
            .eq("owner_id", qrRow.user_id)
            .maybeSingle();
          if (staffRow?.is_active) {
            verifiedName = staffRow.staff_name;
          }
        } else if (grant) {
          verifiedName = grant.staffName;
        }

        pinLock = {
          required: true,
          unlocked: Boolean(verifiedName),
          staffName: verifiedName,
        };

        if (verifiedName && admin) {
          try {
            await admin
              .from("qr_codes")
              .update({ last_scanned_by: verifiedName })
              .eq("id", qrRow.id);
          } catch {
            // Never block worker scan if last_scanned_by column is not yet present.
          }
        }
      }
    }

    if (pinLock.required && !pinLock.unlocked) {
      const redactedRecord: QrCodeRow = {
        ...qrRow,
        description: null,
        config_json: {},
        last_scanned_by: null,
      };
      return {
        record: redactedRecord,
        steps: [],
        pinLock,
      };
    }

    const stepsClient =
      pinLock.required && pinLock.unlocked
        ? (createAdminClient() ?? supabase)
        : supabase;

    const { data: stepRows, error: stepsError } = await stepsClient
      .from("sop_steps")
      .select("*")
      .eq("qr_code_id", qrRow.id)
      .order("step_order", { ascending: true });

    return {
      record: qrRow,
      steps: !stepsError && stepRows ? stepRows : [],
      pinLock,
    };
  } catch {
    return { record: null, steps: [], pinLock: defaultPinLock };
  }
}

async function WorkerQrContent({ params }: WorkerQrPageProps) {
  await connection();
  const { id } = await params;
  const cleanId = normalizeRouteId(id);
  const supabaseConfigured = hasSupabaseEnv();
  const { record, steps, pinLock } = await loadWorkerQrData(cleanId);

  return (
    <WorkerScanClient
      routeId={cleanId}
      initialRecord={record}
      initialSteps={steps}
      supabaseConfigured={supabaseConfigured}
      initialPinLock={pinLock}
    />
  );
}

export default function WorkerQrPage({ params }: WorkerQrPageProps) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-lg px-4 py-8">
          <div className="h-96 animate-pulse rounded-xl border border-border bg-surface" />
        </div>
      }
    >
      <WorkerQrContent params={params} />
    </Suspense>
  );
}
