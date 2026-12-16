import { NextResponse } from "next/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: planRow } = await supabase
    .from("user_plans")
    .select(
      "plan, ai_sops_used, razorpay_order_id, razorpay_payment_id, plan_expires_at, updated_at",
    )
    .eq("user_id", user.id)
    .maybeSingle();

  const { data: qrRows, error: qrError } = await supabase
    .from("qr_codes")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (qrError) {
    return NextResponse.json(
      { error: "Failed to export QR codes." },
      { status: 500 },
    );
  }

  const qrIds = (qrRows ?? []).map((qr) => qr.id);

  let sopSteps: unknown[] = [];
  let inspectionLogs: unknown[] = [];

  if (qrIds.length > 0) {
    const [stepsRes, logsRes] = await Promise.all([
      supabase
        .from("sop_steps")
        .select("*")
        .in("qr_code_id", qrIds)
        .order("step_order", { ascending: true }),
      supabase
        .from("inspection_logs")
        .select("*")
        .in("qr_code_id", qrIds)
        .order("created_at", { ascending: false }),
    ]);

    if (!stepsRes.error && stepsRes.data) {
      sopSteps = stepsRes.data;
    }
    if (!logsRes.error && logsRes.data) {
      inspectionLogs = logsRes.data;
    }
  }

  const exportPayload = {
    exported_at: new Date().toISOString(),
    schema_version: "1.0",
    account: {
      id: user.id,
      email: user.email ?? null,
      created_at: user.created_at ?? null,
      last_sign_in_at: user.last_sign_in_at ?? null,
    },
    plan: planRow ?? null,
    qr_codes: qrRows ?? [],
    sop_steps: sopSteps,
    inspection_logs: inspectionLogs,
  };

  const filename = `fastcc-qr-export-${new Date().toISOString().slice(0, 10)}.json`;

  return new NextResponse(JSON.stringify(exportPayload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
