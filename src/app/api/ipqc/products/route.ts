import { NextResponse } from "next/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";
import type { IpqcProductInsert } from "@/types/qr";

const MAX_BULK_PRODUCTS = 50;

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

function parseProductInsert(
  raw: unknown,
  userId: string,
): { row?: IpqcProductInsert; error?: string } {
  if (!isPlainObject(raw)) {
    return { error: "Each product must be a JSON object." };
  }
  const name =
    typeof raw.name === "string" ? raw.name.trim().slice(0, 160) : "";
  if (!name) {
    return { error: "Product name is required." };
  }

  return {
    row: {
      user_id: userId,
      name,
      part_no: cleanOptionalText(raw.part_no, 120),
      client_name: cleanOptionalText(raw.client_name, 160),
      specs_json: sanitizeSpecsJson(raw.specs_json),
      dimensions_json: sanitizeDimensionsJson(raw.dimensions_json),
      fitment_json: sanitizeFitmentJson(raw.fitment_json),
      master_sample_photo_url: cleanMasterSampleUrl(raw.master_sample_photo_url),
      master_sample_ref: cleanOptionalText(raw.master_sample_ref, 120),
    },
  };
}

export async function GET(request: Request) {
  const { supabase, user, error } = await getAuthenticatedUser();
  if (!supabase || !user) {
    return NextResponse.json({ error }, { status: 401 });
  }

  const { data, error: queryError } = await supabase
    .from("ipqc_products")
    .select("*")
    .eq("user_id", user.id)
    .order("name", { ascending: true })
    .order("created_at", { ascending: false });

  if (queryError) {
    if (isMissingMigrationError(queryError)) {
      return migrationPendingResponse();
    }
    return NextResponse.json({ error: queryError.message }, { status: 500 });
  }

  const search = new URL(request.url).searchParams.get("search")?.trim().toLowerCase() ?? "";
  const products = (data ?? []).filter((item) => {
    if (!search) return true;
    return (
      item.name.toLowerCase().includes(search) ||
      (item.part_no?.toLowerCase().includes(search) ?? false) ||
      (item.client_name?.toLowerCase().includes(search) ?? false)
    );
  });

  return NextResponse.json({ products });
}

export async function POST(request: Request) {
  const { supabase, user, error } = await getAuthenticatedUser();
  if (!supabase || !user) {
    return NextResponse.json({ error }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const isBulk =
    Array.isArray(body) ||
    (isPlainObject(body) && Array.isArray(body.products));
  const rawItems: unknown[] = Array.isArray(body)
    ? body
    : isPlainObject(body) && Array.isArray(body.products)
      ? body.products
      : [body];

  if (rawItems.length === 0) {
    return NextResponse.json(
      { error: "At least one product is required." },
      { status: 400 },
    );
  }
  if (rawItems.length > MAX_BULK_PRODUCTS) {
    return NextResponse.json(
      { error: `Maximum ${MAX_BULK_PRODUCTS} products per request.` },
      { status: 400 },
    );
  }

  const rows: IpqcProductInsert[] = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const parsed = parseProductInsert(rawItems[i], user.id);
    if (!parsed.row) {
      return NextResponse.json(
        { error: `Item ${i + 1}: ${parsed.error ?? "Invalid product."}` },
        { status: 400 },
      );
    }
    rows.push(parsed.row);
  }

  const { data: inserted, error: insertError } = await supabase
    .from("ipqc_products")
    .insert(rows)
    .select("*");

  if (insertError) {
    if (isMissingMigrationError(insertError)) {
      return migrationPendingResponse();
    }
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  const list = inserted ?? [];
  return NextResponse.json(
    isBulk ? { products: list } : { product: list[0] ?? null, products: list },
    { status: 201 },
  );
}
