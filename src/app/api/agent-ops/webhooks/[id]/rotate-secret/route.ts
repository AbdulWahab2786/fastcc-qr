import { NextResponse } from "next/server";
import {
  generateWebhookSecret,
  sealWebhookSecret,
} from "@/lib/agent-ops/crypto";
import { requirePaidDashboardAgentOpsSession } from "@/lib/agent-ops/dashboard-auth";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePaidDashboardAgentOpsSession();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!id) {
    return NextResponse.json(
      { error: "Missing webhook endpoint id." },
      { status: 400 },
    );
  }

  const plaintextSecret = generateWebhookSecret();
  const sealedSecret = sealWebhookSecret(plaintextSecret);
  const secretLast4 = plaintextSecret.slice(-4);

  const { data: updated, error } = await auth.session.admin
    .from("webhook_endpoints")
    .update({
      signing_secret: sealedSecret,
      secret_last4: secretLast4,
    })
    .eq("id", id)
    .eq("owner_id", auth.session.userId)
    .select("id, secret_last4")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Failed to rotate webhook secret." },
      { status: 500 },
    );
  }

  if (!updated) {
    return NextResponse.json(
      { error: "Webhook endpoint not found." },
      { status: 404 },
    );
  }

  return NextResponse.json({
    id: updated.id,
    secret_last4: updated.secret_last4,
    signingSecret: plaintextSecret,
  });
}
