import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

const INSPECTION_PHOTOS_BUCKET = "inspection-photos";

async function removeStoragePrefix(
  admin: NonNullable<ReturnType<typeof createAdminClient>>,
  bucket: string,
  prefix: string,
): Promise<void> {
  let offset = 0;
  const pageSize = 100;

  while (true) {
    const { data: items, error } = await admin.storage
      .from(bucket)
      .list(prefix, { limit: pageSize, offset });

    if (error || !items || items.length === 0) {
      break;
    }

    const pathsToRemove: string[] = [];
    for (const item of items) {
      if (!item.name) continue;
      const fullPath = `${prefix}/${item.name}`;
      // In Supabase Storage, folders have id === null
      if (item.id === null) {
        await removeStoragePrefix(admin, bucket, fullPath);
      } else {
        pathsToRemove.push(fullPath);
      }
    }

    if (pathsToRemove.length > 0) {
      await admin.storage.from(bucket).remove(pathsToRemove);
    }

    if (items.length < pageSize) {
      break;
    }
    offset += pageSize;
  }
}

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
    // 1. Fetch user's QR codes so we can remove their storage objects and rows.
    const { data: userQrs, error: qrFetchError } = await admin
      .from("qr_codes")
      .select("id, short_code")
      .eq("user_id", user.id);

    if (qrFetchError) {
      return NextResponse.json(
        { error: "Failed to load account QR codes for deletion." },
        { status: 500 },
      );
    }

    // 2. Remove all inspection photo objects under each short_code prefix.
    for (const qr of userQrs ?? []) {
      if (qr.short_code) {
        await removeStoragePrefix(
          admin,
          INSPECTION_PHOTOS_BUCKET,
          qr.short_code,
        );
      }
    }

    // 3. Explicitly delete qr_codes (cascades sop_steps & inspection_logs).
    // Do NOT rely on auth.admin.deleteUser because qr_codes.user_id is ON DELETE SET NULL.
    const { error: qrDeleteError } = await admin
      .from("qr_codes")
      .delete()
      .eq("user_id", user.id);
    if (qrDeleteError) {
      return NextResponse.json(
        { error: "Failed to delete QR codes." },
        { status: 500 },
      );
    }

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
      { error: "Unexpected error during account deletion." },
      { status: 500 },
    );
  }
}
