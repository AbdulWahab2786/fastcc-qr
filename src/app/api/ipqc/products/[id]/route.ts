import { NextResponse } from "next/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import { isUuid, type IpqcProductUpdate } from "@/types/qr";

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
        "IPQC product library table is not created in Supabase yet. Run supabase/migrations/011_product_library_and_ai_memory.sql.",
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanOptionalText(value: unknown, maxLen = 160): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function cleanMasterSampleUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().slice(0, 1000);
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (
    /^\/api\/qr\/[a-zA-Z0-9_-]+\/master-sample(?:\?v=[a-zA-Z0-9_-]+)?$/.test(
      trimmed,
    )
  ) {
    return trimmed;
  }
  return null;
}

function sanitizeSpecsJson(raw: unknown): Json {
  if (!isPlainObject(raw)) return {};
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      out[k] = typeof v === "string" ? v.slice(0, 300) : v;
    } else if (v === null) {
      out[k] = null;
    }
  }
  return out;
}

function sanitizeDimensionsJson(raw: unknown): Json {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isPlainObject)
    .slice(0, 50)
    .map((row) => ({
      drawing_ref:
        typeof row.drawing_ref === "string"
          ? row.drawing_ref.trim().slice(0, 120)
          : "",
      nominal_tol_mm:
        typeof row.nominal_tol_mm === "string"
          ? row.nominal_tol_mm.trim().slice(0, 80)
          : "",
      instrument_gauge_id:
        typeof row.instrument_gauge_id === "string"
          ? row.instrument_gauge_id.trim().slice(0, 120)
          : "",
    }));
}

function sanitizeFitmentJson(raw: unknown): Json {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isPlainObject)
    .slice(0, 50)
    .map((row) => ({
      check_fixture_id:
        typeof row.check_fixture_id === "string"
          ? row.check_fixture_id.trim().slice(0, 120)
          : "",
      acceptance_criteria:
        typeof row.acceptance_criteria === "string"
          ? row.acceptance_criteria.trim().slice(0, 240)
          : "",
    }));
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { supabase, user, error } = await getAuthenticatedUser();
  if (!supabase || !user) {
    return NextResponse.json({ error }, { status: 401 });
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid product ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!isPlainObject(body)) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const updates: IpqcProductUpdate = {};
  if ("name" in body) {
    const name =
      typeof body.name === "string" ? body.name.trim().slice(0, 160) : "";
    if (!name) {
      return NextResponse.json(
        { error: "Product name cannot be empty." },
        { status: 400 },
      );
    }
    updates.name = name;
  }
  if ("part_no" in body) {
    updates.part_no = cleanOptionalText(body.part_no, 120);
  }
  if ("client_name" in body) {
    updates.client_name = cleanOptionalText(body.client_name, 160);
  }
  if ("specs_json" in body) {
    updates.specs_json = sanitizeSpecsJson(body.specs_json);
  }
  if ("dimensions_json" in body) {
    updates.dimensions_json = sanitizeDimensionsJson(body.dimensions_json);
  }
  if ("fitment_json" in body) {
    updates.fitment_json = sanitizeFitmentJson(body.fitment_json);
  }
  if ("master_sample_photo_url" in body) {
    updates.master_sample_photo_url = cleanMasterSampleUrl(
      body.master_sample_photo_url,
    );
  }
  if ("master_sample_ref" in body) {
    updates.master_sample_ref = cleanOptionalText(body.master_sample_ref, 120);
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  updates.updated_at = new Date().toISOString();

  const { data: updated, error: updateError } = await supabase
    .from("ipqc_products")
    .update(updates)
    .eq("id", id)
    .eq("user_id", user.id)
    .select("*")
    .maybeSingle();

  if (updateError) {
    if (isMissingMigrationError(updateError)) {
      return migrationPendingResponse();
    }
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  if (!updated) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  return NextResponse.json({ product: updated });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { supabase, user, error } = await getAuthenticatedUser();
  if (!supabase || !user) {
    return NextResponse.json({ error }, { status: 401 });
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Invalid product ID." }, { status: 400 });
  }

  const { data: deleted, error: deleteError } = await supabase
    .from("ipqc_products")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (deleteError) {
    if (isMissingMigrationError(deleteError)) {
      return migrationPendingResponse();
    }
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  if (!deleted) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id: deleted.id });
}
