import { NextResponse } from "next/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import { hashStaffPin } from "@/lib/worker-session";

const PIN_PATTERN = /^\d{4}$/;

function isMissingMigrationError(
  err: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!err) return false;
  return (
    err.code === "PGRST205" ||
    err.code === "42P01" ||
    (typeof err.message === "string" &&
      (err.message.includes("schema cache") ||
        err.message.includes("does not exist")))
  );
}

function migrationPendingResponse() {
  return NextResponse.json(
    {
      error:
        "Staff PIN tables are not created in Supabase yet. Run supabase/migrations/007_staff_pin_and_photo_hash.sql in your Supabase SQL Editor.",
      migrationPending: true,
    },
    { status: 503 },
  );
}

async function getAuthenticatedUser() {
  if (!hasSupabaseEnv()) {
    return { supabase: null, user: null, error: "Supabase is not configured." };
  }
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return { supabase: null, user: null, error: "Authentication required." };
  }
  return { supabase, user, error: null };
}

export async function GET() {
  const { supabase, user, error } = await getAuthenticatedUser();
  if (!supabase || !user) {
    return NextResponse.json({ error }, { status: 401 });
  }

  const [{ data: settings, error: settingsError }, { data: staff, error: staffError }] =
    await Promise.all([
      supabase
        .from("workspace_settings")
        .select("require_staff_pin, pin_version")
        .eq("owner_id", user.id)
        .maybeSingle(),
      supabase
        .from("staff_pins")
        .select("id, staff_name, is_active, created_at")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: true }),
    ]);

  if (
    isMissingMigrationError(settingsError) ||
    isMissingMigrationError(staffError)
  ) {
    return migrationPendingResponse();
  }

  if (staffError) {
    return NextResponse.json(
      { error: "Failed to load staff access settings." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    requireStaffPin: settings?.require_staff_pin ?? false,
    pinVersion: settings?.pin_version ?? 1,
    staff: staff ?? [],
  });
}

export async function POST(request: Request) {
  const { supabase, user, error } = await getAuthenticatedUser();
  if (!supabase || !user) {
    return NextResponse.json({ error }, { status: 401 });
  }

  let body: {
    action?: unknown;
    requireStaffPin?: unknown;
    staffName?: unknown;
    pin?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (body.action === "toggle_require_pin") {
    const nextRequire = Boolean(body.requireStaffPin);
    const { data, error: upsertError } = await supabase
      .from("workspace_settings")
      .upsert(
        {
          owner_id: user.id,
          require_staff_pin: nextRequire,
        },
        { onConflict: "owner_id" },
      )
      .select("require_staff_pin, pin_version")
      .single();

    if (upsertError) {
      if (isMissingMigrationError(upsertError)) {
        return migrationPendingResponse();
      }
      return NextResponse.json(
        { error: upsertError.message },
        { status: 500 },
      );
    }

    return NextResponse.json({
      requireStaffPin: data.require_staff_pin,
      pinVersion: data.pin_version,
    });
  }

  if (body.action === "revoke_all_sessions") {
    const { data: current } = await supabase
      .from("workspace_settings")
      .select("pin_version, require_staff_pin")
      .eq("owner_id", user.id)
      .maybeSingle();

    const nextVersion = (current?.pin_version ?? 1) + 1;
    const { data, error: upsertError } = await supabase
      .from("workspace_settings")
      .upsert(
        {
          owner_id: user.id,
          require_staff_pin: current?.require_staff_pin ?? false,
          pin_version: nextVersion,
        },
        { onConflict: "owner_id" },
      )
      .select("require_staff_pin, pin_version")
      .single();

    if (upsertError) {
      if (isMissingMigrationError(upsertError)) {
        return migrationPendingResponse();
      }
      return NextResponse.json(
        { error: upsertError.message },
        { status: 500 },
      );
    }

    return NextResponse.json({
      requireStaffPin: data.require_staff_pin,
      pinVersion: data.pin_version,
    });
  }

  // Default: add new staff member
  const staffName =
    typeof body.staffName === "string" ? body.staffName.trim() : "";
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";

  if (!staffName || staffName.length > 60) {
    return NextResponse.json(
      { error: "Staff name is required (max 60 chars)." },
      { status: 400 },
    );
  }
  if (!PIN_PATTERN.test(pin)) {
    return NextResponse.json(
      { error: "PIN must be exactly 4 digits." },
      { status: 400 },
    );
  }

  const pinHash = hashStaffPin(pin);
  const { data: inserted, error: insertError } = await supabase
    .from("staff_pins")
    .insert({
      owner_id: user.id,
      staff_name: staffName,
      pin_hash: pinHash,
      is_active: true,
    })
    .select("id, staff_name, is_active, created_at")
    .single();

  if (insertError) {
    if (isMissingMigrationError(insertError)) {
      return migrationPendingResponse();
    }
    return NextResponse.json(
      {
        error: insertError.message.includes("idx_staff_pins_owner_name")
          ? "A staff member with this name already exists."
          : insertError.message,
      },
      { status: 400 },
    );
  }

  return NextResponse.json({ staff: inserted });
}

export async function PATCH(request: Request) {
  const { supabase, user, error } = await getAuthenticatedUser();
  if (!supabase || !user) {
    return NextResponse.json({ error }, { status: 401 });
  }

  let body: {
    id?: unknown;
    isActive?: unknown;
    newPin?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  if (!id) {
    return NextResponse.json({ error: "Missing staff id." }, { status: 400 });
  }

  const updates: { is_active?: boolean; pin_hash?: string } = {};
  if (typeof body.isActive === "boolean") {
    updates.is_active = body.isActive;
  }
  if (typeof body.newPin === "string") {
    const trimmedPin = body.newPin.trim();
    if (!PIN_PATTERN.test(trimmedPin)) {
      return NextResponse.json(
        { error: "PIN must be exactly 4 digits." },
        { status: 400 },
      );
    }
    updates.pin_hash = hashStaffPin(trimmedPin);
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  const { data: updated, error: updateError } = await supabase
    .from("staff_pins")
    .update(updates)
    .eq("id", id)
    .eq("owner_id", user.id)
    .select("id, staff_name, is_active, created_at")
    .single();

  if (updateError) {
    if (isMissingMigrationError(updateError)) {
      return migrationPendingResponse();
    }
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  // Rotate pin_version whenever a staff PIN changes so old 30-day worker cookies are invalidated.
  if (updates.pin_hash) {
    const { data: currentSettings } = await supabase
      .from("workspace_settings")
      .select("pin_version, require_staff_pin")
      .eq("owner_id", user.id)
      .maybeSingle();

    const nextVersion = (currentSettings?.pin_version ?? 1) + 1;
    await supabase.from("workspace_settings").upsert(
      {
        owner_id: user.id,
        require_staff_pin: currentSettings?.require_staff_pin ?? false,
        pin_version: nextVersion,
      },
      { onConflict: "owner_id" },
    );
  }

  return NextResponse.json({ staff: updated });
}

export async function DELETE(request: Request) {
  const { supabase, user, error } = await getAuthenticatedUser();
  if (!supabase || !user) {
    return NextResponse.json({ error }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.trim() ?? "";
  if (!id) {
    return NextResponse.json({ error: "Missing staff id." }, { status: 400 });
  }

  const { error: deleteError } = await supabase
    .from("staff_pins")
    .delete()
    .eq("id", id)
    .eq("owner_id", user.id);

  if (deleteError) {
    if (isMissingMigrationError(deleteError)) {
      return migrationPendingResponse();
    }
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
