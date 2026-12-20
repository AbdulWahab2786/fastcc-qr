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
import { inspectionAccess, workerRecord } from "@/lib/inspection-access";
import {
  WORKER_SESSION_COOKIE_NAME,
} from "@/lib/worker-session";
import {
  isIpqcConfig,
  type IpqcProductLibraryItem,
} from "@/lib/ipqc-schema";
import { getQrIpqcMeta } from "@/lib/qr-utils";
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
  productLibrary: IpqcProductLibraryItem[];
  pinLock: WorkerPinLockState;
  allowPhoto?: boolean;
}> {
  const defaultPinLock: WorkerPinLockState = {
    required: false,
    unlocked: true,
    staffName: null,
  };
  const cleanId = normalizeRouteId(rawId);
  if (!cleanId || !hasSupabaseEnv()) {
    return { record: null, steps: [], productLibrary: [], pinLock: defaultPinLock };
  }

  try {
    const supabase = createAdminClient();
    if (!supabase) throw new Error("Unavailable");
    const query = supabase.from("qr_codes").select("*");
    const { data: qrRow, error: qrError } = isUuid(cleanId)
      ? await query.eq("id", cleanId).maybeSingle()
      : await query.eq("short_code", cleanId).maybeSingle();

    if (qrError || !qrRow) {
      return { record: null, steps: [], productLibrary: [], pinLock: defaultPinLock };
    }

    const cookie = (await cookies()).get(WORKER_SESSION_COOKIE_NAME)?.value;
    const access = await inspectionAccess(supabase, qrRow.user_id, cookie);
    if (access.status === 503 || access.status === 409) throw new Error("Policy unavailable");
    if (access.status === 401) {
      return {
        record: workerRecord(qrRow, true),
        steps: [],
        productLibrary: [],
        pinLock: { required: true, unlocked: false, staffName: null },
      };
    }
    const pinLock = {
      required: Boolean(access.staff), unlocked: true,
      staffName: access.staff?.staff_name ?? null,
    };
    await supabase.rpc("increment_qr_scan", { p_short_code: qrRow.short_code });

    const { data: stepRows, error: stepsError } = await supabase
      .from("sop_steps")
      .select("*")
      .eq("qr_code_id", qrRow.id)
      .order("step_order", { ascending: true });

    if (stepsError) throw new Error("Steps unavailable");

    let productLibrary: IpqcProductLibraryItem[] = [];
    if (
      isIpqcConfig(qrRow.config_json) ||
      getQrIpqcMeta(qrRow).machine_mode === true
    ) {
      try {
        const { data: libRows, error: libError } = await supabase.rpc(
          "get_qr_product_library",
          { p_short_code: qrRow.short_code },
        );
        if (!libError && Array.isArray(libRows)) {
          productLibrary = libRows as IpqcProductLibraryItem[];
        }
      } catch {
        // Graceful fallback if migration 011 is not applied yet.
      }
    }

    return {
      record: workerRecord(qrRow, false),
      allowPhoto: Boolean(qrRow.user_id),
      steps: stepRows ?? [],
      productLibrary,
      pinLock,
    };
  } catch {
    return { record: null, steps: [], productLibrary: [], pinLock: defaultPinLock };
  }
}

async function WorkerQrContent({ params }: WorkerQrPageProps) {
  await connection();
  const { id } = await params;
  const cleanId = normalizeRouteId(id);
  const supabaseConfigured = hasSupabaseEnv();
  const { record, steps, productLibrary, pinLock, allowPhoto } =
    await loadWorkerQrData(cleanId);

  if (supabaseConfigured && !record && cleanId !== "demo") {
    return <main>Inspection unavailable. Check the QR or retry before starting work.</main>;
  }

  return (
    <WorkerScanClient
      key={cleanId + String(pinLock.unlocked)}
      allowPhoto={!record || allowPhoto === true}
      routeId={cleanId}
      initialRecord={record}
      initialSteps={steps}
      initialProductLibrary={productLibrary}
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
