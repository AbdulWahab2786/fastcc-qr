import { NextResponse } from "next/server";
import { requirePaidDashboardAgentOpsSession } from "@/lib/agent-ops/dashboard-auth";
import { sendTestWebhookEvent } from "@/lib/agent-ops/webhook-dispatcher";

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

  try {
    const trace = await sendTestWebhookEvent(auth.session.userId, id);
    return NextResponse.json({ trace }, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to send test webhook.";
    const status = message.includes("not found") ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
