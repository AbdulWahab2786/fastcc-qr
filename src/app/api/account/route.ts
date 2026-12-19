import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

import { PRIVATE_BUCKET, removeStoragePrefix } from "@/lib/inspection-photo";

export async function DELETE(request: Request) {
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

  let body: { confirmEmail?: unknown; confirmText?: unknown };
  try {
    body = (await request.json()) as {
      confirmEmail?: unknown;
      confirmText?: unknown;
    };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const confirmEmail =
    typeof body.confirmEmail === "string"
      ? body.confirmEmail.trim().toLowerCase()
      : "";
  const confirmText =
    typeof body.confirmText === "string" ? body.confirmText.trim() : "";

  const userEmail = (user.email ?? "").trim().toLowerCase();
  if (!userEmail || confirmEmail !== userEmail || confirmText !== "DELETE") {
    return NextResponse.json(
      {
        error:
          "Confirmation failed. Please enter your exact account email and type DELETE.",
      },
      { status: 400 },
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Account deletion requires server admin configuration." },
      { status: 503 },
    );
  }

  try {
    // 1. Fence workspace writes & revoke active staff sessions before draining storage.
    // On retry, deletion_started_at remains set so no concurrent upload/insert can slip in.
    const { data: currentWs, error: wsReadError } = await admin
      .from("workspace_settings")
      .select("pin_version, deletion_started_at")
      .eq("owner_id", user.id)
      .maybeSingle();
    if (wsReadError) throw new Error("Workspace policy lookup failed");
    if (currentWs) {
      const nextPinVersion =
        Number.isSafeInteger(currentWs.pin_version) && currentWs.pin_version >= 1
          ? currentWs.pin_version + 1
          : 2;
      const { error: fenceError } = await admin
        .from("workspace_settings")
        .update({
          deletion_started_at:
            currentWs.deletion_started_at ?? new Date().toISOString(),
          pin_version: nextPinVersion,
        })
        .eq("owner_id", user.id);
      if (fenceError) throw new Error("Workspace fence failed");
    }

    // 2. Drain storage before removing the QR index. A failed batch can safely retry.
    await removeStoragePrefix(admin, PRIVATE_BUCKET, user.id);
    for (;;) {
      const { data: qrs, error } = await admin.from("qr_codes")
        .select("id,short_code").eq("user_id", user.id).order("id").limit(50);
      if (error || !qrs) throw new Error("QR inventory failed");
      if (!qrs.length) break;
      for (const qr of qrs) {
        await removeStoragePrefix(admin, "inspection-photos", qr.short_code);
      }
      const deleted = await admin.from("qr_codes").delete().eq("user_id", user.id)
        .in("id", qrs.map((qr) => qr.id)).select("id");
      if (deleted.error || deleted.data?.length !== qrs.length) throw new Error("QR deletion incomplete");
    }
    // 3. Re-drain private bucket to catch any upload that started before fencing.
    await removeStoragePrefix(admin, PRIVATE_BUCKET, user.id);

    // 4. Delete all remaining user-owned workspace & billing records.
    const deletions = await Promise.all([
      admin.from("staff_pins").delete().eq("owner_id", user.id),
      admin.from("workspace_settings").delete().eq("owner_id", user.id),
      admin.from("user_plans").delete().eq("user_id", user.id),
      admin.from("webhook_deliveries").delete().eq("owner_id", user.id),
      admin.from("webhook_endpoints").delete().eq("owner_id", user.id),
      admin.from("workspace_api_keys").delete().eq("owner_id", user.id),
      admin
        .from("api_rate_limits")
        .delete()
        .like("bucket_key", `api:${user.id}:%`),
      admin
        .from("api_rate_limits")
        .delete()
        .like("bucket_key", `billing_verify:${user.id}:%`),
    ]);

    const failedDelete = deletions.find((res) => res.error);
    if (failedDelete?.error) {
      return NextResponse.json(
        { error: "Failed to delete associated workspace records." },
        { status: 500 },
      );
    }

    // 5. Delete the Supabase Auth user.
    const { error: deleteUserError } = await admin.auth.admin.deleteUser(
      user.id,
    );
    if (deleteUserError) {
      return NextResponse.json(
        { error: "Failed to delete auth account." },
        { status: 500 },
      );
    }

    // 6. Sign out and clear Supabase auth cookies.
    await supabase.auth.signOut().catch(() => {});
    const cookieStore = await cookies();
    const response = NextResponse.json({ ok: true });
    for (const cookie of cookieStore.getAll()) {
      if (cookie.name.startsWith("sb-")) {
        response.cookies.set(cookie.name, "", {
          maxAge: 0,
          path: "/",
        });
      }
    }

    return response;
  } catch {
    return NextResponse.json(
      { error: "Deletion incomplete. Retry with the same account or contact support." },
      { status: 500 },
    );
  }
}
