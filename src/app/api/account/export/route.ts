import { inspectionLink } from "@/lib/inspection-link";
import { NextResponse } from "next/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

// Request another page even after short reads. Hosted row limits can vary.
async function collectRows<T>(
  page: (start: number, end: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + 199);
    if (error || !data) return null;
    if (!data.length) return rows;
    rows.push(...data);
  }
}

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

  const { data: planRow, error: planError } = await supabase
    .from("user_plans")
    .select(
      "plan, ai_sops_used, razorpay_order_id, razorpay_payment_id, plan_expires_at, updated_at",
    )
    .eq("user_id", user.id)
    .maybeSingle();

  const incomplete = () =>
    NextResponse.json({ error: "Incomplete export." }, { status: 503 });
  if (planError) return incomplete();
  const qrRows = await collectRows((start, end) =>
    supabase.from("qr_codes").select("*").eq("user_id", user.id)
      .order("created_at", { ascending: false }).order("id").range(start, end),
  );
  if (!qrRows) return incomplete();

  const sopSteps: unknown[] = [];
  const inspectionLogs: unknown[] = [];
  // Bound the PostgREST filter length and keep each batch scoped to owned IDs.
  for (let i = 0; i < qrRows.length; i += 40) {
    const ids = qrRows.slice(i, i + 40).map(qr => qr.id);
    const [steps, logs] = await Promise.all([
      collectRows((start, end) =>
        supabase.from("sop_steps").select("*").in("qr_code_id", ids)
          .order("step_order").order("id").range(start, end),
      ),
      collectRows((start, end) =>
        supabase.from("inspection_logs").select("*").in("qr_code_id", ids)
          .order("created_at", { ascending: false }).order("id").range(start, end),
      ),
    ]);
    if (!steps || !logs) return incomplete();
    for (const step of steps) sopSteps.push(step);
    for (const log of logs) {
      inspectionLogs.push({ ...log, photo_hash: null, photo_url: inspectionLink(log) });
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
