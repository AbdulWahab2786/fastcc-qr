import { NextResponse } from "next/server";
import { PRIVATE_BUCKET, removeStoragePrefix } from "@/lib/inspection-photo";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/types/qr";

/**
 * Deletes an individual owner-scoped QR code after draining its unambiguous
 * private storage prefix (`inspection-proofs-v2/{user.id}/{qrId}`).
 * Legacy `inspection-photos` prefixes are intentionally left untouched pending
 * verified ownership inventory.
 */
export async function DELETE(
  _request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 },
    );
  }

  const { id } = await ctx.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid QR ID." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }

  const { data: qr, error: qrError } = await admin
    .from("qr_codes")
    .select("id, user_id")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (qrError) {
    return NextResponse.json({ error: "Unavailable" }, { status: 503 });
  }
  if (!qr || qr.user_id !== user.id) {
    return NextResponse.json({ error: "QR code not found." }, { status: 404 });
  }

  try {
    await removeStoragePrefix(admin, PRIVATE_BUCKET, `${user.id}/${qr.id}`, 1);

    const { data: deleted, error: deleteError } = await admin
      .from("qr_codes")
      .delete()
      .eq("id", qr.id)
      .eq("user_id", user.id)
      .select("id");

    if (deleteError || deleted?.length !== 1) {
      return NextResponse.json(
        { error: "Could not delete QR code. Retry safely." },
        { status: 500 },
      );
    }

    // Best-effort second drain for any concurrent upload completing right before delete.
    await removeStoragePrefix(admin, PRIVATE_BUCKET, `${user.id}/${qr.id}`, 1).catch(
      () => {},
    );

    return NextResponse.json({ ok: true, id: qr.id });
  } catch {
    return NextResponse.json(
      { error: "Could not confirm photo cleanup. QR was not deleted." },
      { status: 500 },
    );
  }
}
