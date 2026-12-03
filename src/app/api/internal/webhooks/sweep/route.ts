import { NextResponse } from "next/server";
import { timingSafeEqualString } from "@/lib/agent-ops/crypto";
import { dispatchPendingWebhookDeliveries } from "@/lib/agent-ops/webhook-dispatcher";

function isAuthorizedCron(request: Request): boolean {
  const secret =
    process.env.CRON_SECRET?.trim() ||
    process.env.WEBHOOK_SWEEP_SECRET?.trim();
  if (!secret) return false;

  const authHeader = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const token = match?.[1]?.trim() ?? "";
  if (!token) return false;

  return timingSafeEqualString(secret, token);
}

async function handleSweep(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await dispatchPendingWebhookDeliveries({ limit: 50 });
  return NextResponse.json({
    ok: true,
    ...result,
    sweptAt: new Date().toISOString(),
  });
}

export async function GET(request: Request) {
  return handleSweep(request);
}

export async function POST(request: Request) {
  return handleSweep(request);
}
