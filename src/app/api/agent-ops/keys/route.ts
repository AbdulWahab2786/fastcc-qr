import { NextResponse } from "next/server";
import { getMaxApiKeys } from "@/lib/billing/constants";
import { generateApiKey } from "@/lib/agent-ops/crypto";
import {
  agentOpsMigrationPendingResponse,
  isMissingAgentOpsMigrationError,
  requirePaidDashboardAgentOpsSession,
} from "@/lib/agent-ops/dashboard-auth";
import type { ApiKeyScope } from "@/types/database";

export async function GET() {
  const auth = await requirePaidDashboardAgentOpsSession();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.session.admin
    .from("workspace_api_keys")
    .select("id, name, key_prefix, scopes, last_used_at, revoked_at, created_at")
    .eq("owner_id", auth.session.userId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isMissingAgentOpsMigrationError(error)) {
      return agentOpsMigrationPendingResponse();
    }
    return NextResponse.json(
      { error: "Failed to load API keys." },
      { status: 500 },
    );
  }

  return NextResponse.json({ keys: data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requirePaidDashboardAgentOpsSession();
  if (!auth.ok) return auth.response;

  let body: { name?: unknown; scopes?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 80) {
    return NextResponse.json(
      { error: "Key name is required (1-80 characters)." },
      { status: 400 },
    );
  }

  const rawScopes = Array.isArray(body.scopes) ? body.scopes : ["read", "write"];
  const scopes: ApiKeyScope[] = Array.from(
    new Set(
      rawScopes.filter(
        (s): s is ApiKeyScope => s === "read" || s === "write",
      ),
    ),
  );
  if (scopes.length === 0) {
    return NextResponse.json(
      { error: "Select at least one valid scope ('read' or 'write')." },
      { status: 400 },
    );
  }

  const maxKeys = getMaxApiKeys(auth.session.plan);
  const { count, error: countErr } = await auth.session.admin
    .from("workspace_api_keys")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", auth.session.userId)
    .is("revoked_at", null);

  if (countErr) {
    if (isMissingAgentOpsMigrationError(countErr)) {
      return agentOpsMigrationPendingResponse();
    }
    return NextResponse.json(
      { error: "Failed to check API key quota." },
      { status: 500 },
    );
  }

  if ((count ?? 0) >= maxKeys) {
    return NextResponse.json(
      {
        error: `Active API key limit (${maxKeys}) reached for your plan. Revoke an unused key first.`,
      },
      { status: 403 },
    );
  }

  const generated = generateApiKey();
  const { data: inserted, error: insertErr } = await auth.session.admin
    .from("workspace_api_keys")
    .insert({
      owner_id: auth.session.userId,
      name,
      key_prefix: generated.keyPrefix,
      key_hash: generated.keyHash,
      scopes,
    })
    .select("id, name, key_prefix, scopes, last_used_at, revoked_at, created_at")
    .single();

  if (insertErr || !inserted) {
    if (isMissingAgentOpsMigrationError(insertErr)) {
      return agentOpsMigrationPendingResponse();
    }
    return NextResponse.json(
      { error: insertErr?.message ?? "Failed to mint API key." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    {
      key: inserted,
      plaintextKey: generated.plaintextKey,
    },
    { status: 201 },
  );
}

export async function DELETE(request: Request) {
  const auth = await requirePaidDashboardAgentOpsSession();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.trim() ?? "";
  if (!id) {
    return NextResponse.json({ error: "Missing key id." }, { status: 400 });
  }

  const { data: updated, error } = await auth.session.admin
    .from("workspace_api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("owner_id", auth.session.userId)
    .is("revoked_at", null)
    .select("id, revoked_at")
    .maybeSingle();

  if (error) {
    if (isMissingAgentOpsMigrationError(error)) {
      return agentOpsMigrationPendingResponse();
    }
    return NextResponse.json(
      { error: "Failed to revoke API key." },
      { status: 500 },
    );
  }

  if (!updated) {
    return NextResponse.json(
      { error: "API key not found or already revoked." },
      { status: 404 },
    );
  }

  return NextResponse.json({ ok: true, id: updated.id, revoked_at: updated.revoked_at });
}
