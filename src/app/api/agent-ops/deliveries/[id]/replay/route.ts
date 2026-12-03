import { NextResponse } from "next/server";
import { requirePaidDashboardAgentOpsSession } from "@/lib/agent-ops/dashboard-auth";
import { replayWebhookDelivery } from "@/lib/agent-ops/webhook-dispatcher";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePaidDashboardAgentOpsSession();
  if (!auth.ok) return auth.response;

  const { id } = await params;
  if (!id) {
    return NextResponse.json(
      { error: "Missing delivery id." },
      { status: 400 },
    );
  }

  try {
    const delivery = await replayWebhookDelivery(auth.session.userId, id);
    if (!delivery) {
      return NextResponse.json(
        { error: "Webhook delivery not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({ delivery }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to replay delivery.",
      },
      { status: 500 },
    );
  }
}
