import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isPaidPlanTier, PLAN_SPECS } from "@/lib/billing/constants";
import { checkBillingVerifyRateLimit } from "@/lib/billing/rate-limit";
import { buildRazorpayAuthHeader, getRazorpayEnv } from "@/lib/billing/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

function failure(status: number, error: string) {
  return Response.json({ error }, { status });
}

async function verify(request: Request, recovery: boolean) {
  const env = getRazorpayEnv();
  if (!hasSupabaseEnv() || !env) return failure(503, "Verification temporarily unavailable.");
  const client = await createClient();
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return failure(401, "Sign in with the account that made the purchase.");

  const body = await request.json().catch(() => null);
  const paymentId = body?.razorpay_payment_id;
  if (typeof paymentId !== "string" || !/^pay_[A-Za-z0-9]{1,64}$/.test(paymentId)) {
    return failure(400, "Enter the payment ID from your Razorpay receipt.");
  }

  if (!recovery) {
    const { razorpay_order_id: orderId, razorpay_signature: signature, plan } = body;
    if (typeof orderId !== "string" || !/^order_[A-Za-z0-9]{1,64}$/.test(orderId)
        || typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature)
        || !isPaidPlanTier(plan)) return failure(400, "Invalid checkout details.");
    const expected = crypto.createHmac("sha256", env.keySecret)
      .update(orderId + "|" + paymentId).digest();
    if (!crypto.timingSafeEqual(expected, Buffer.from(signature, "hex"))) {
      return failure(400, "Could not confirm checkout signature.");
    }
  }

  const admin = createAdminClient();
  if (!admin) return failure(503, "Verification temporarily unavailable.");

  // Rate limit payment lookup & recovery per purchasing account (10 req / 60s).
  let rateAllowed = true;
  let retryAfterSec = 60;
  try {
    const { data: rlRows, error: rlError } = await (
      admin as unknown as SupabaseClient
    ).rpc("check_billing_verify_rate_limit", {
      p_user_id: user.id,
      p_limit: 10,
      p_window_seconds: 60,
    });
    const rl = Array.isArray(rlRows) ? rlRows[0] : rlRows;
    if (!rlError && rl && typeof rl.allowed === "boolean") {
      rateAllowed = rl.allowed;
      if (!rateAllowed && typeof rl.reset_at === "string") {
        retryAfterSec = Math.max(
          1,
          Math.ceil((Date.parse(rl.reset_at) - Date.now()) / 1000),
        );
      }
    } else {
      const fallback = checkBillingVerifyRateLimit(user.id);
      rateAllowed = fallback.allowed;
      retryAfterSec = fallback.retryAfterSec || 60;
    }
  } catch {
    const fallback = checkBillingVerifyRateLimit(user.id);
    rateAllowed = fallback.allowed;
    retryAfterSec = fallback.retryAfterSec || 60;
  }
  if (!rateAllowed) {
    return Response.json(
      { error: "Too many verification attempts. Please wait a minute and retry." },
      { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
    );
  }

  const lookup = async (path: string) => {
    const response = await fetch("https://api.razorpay.com/v1/" + path, {
      headers: { Authorization: buildRazorpayAuthHeader(env) },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error("Lookup unavailable");
    return response.json();
  };

  const mismatch = () => failure(409, "Payment could not be matched. Check your account and receipt or contact support.");
  try {
    // Recovery accepts only a locator. All evidence comes from authenticated provider reads.
    const payment = await lookup("payments/" + paymentId);
    const orderId = payment.order_id;
    if (payment.id !== paymentId || typeof orderId !== "string" || !/^order_[A-Za-z0-9]{1,64}$/.test(orderId)
        || (!recovery && orderId !== body.razorpay_order_id)) return mismatch();
    const order = await lookup("orders/" + orderId);
    const plan = order.notes?.plan;
    if (order.id !== orderId || order.notes?.app !== "fastcc-qr" || order.notes?.user_id !== user.id
        || !isPaidPlanTier(plan) || (!recovery && plan !== body.plan)
        || order.amount !== PLAN_SPECS[plan].amountPaise || payment.amount !== order.amount
        || order.currency !== "INR" || payment.currency !== "INR"
        || !Number.isSafeInteger(payment.created_at) || payment.created_at <= 0) return mismatch();
    if (order.status !== "paid" || order.amount_paid !== order.amount || order.amount_due !== 0
        || payment.status !== "captured" || payment.captured !== true || payment.amount_refunded !== 0) {
      return failure(409, "A full, unrefunded capture is not confirmed. Check payment status with support.");
    }

    const { data, error: rpcError } = await (admin as unknown as SupabaseClient)
      .rpc("grant_captured_pass", {
        p_user: user.id, p_payment: paymentId, p_order: orderId, p_plan: plan,
        p_amount: payment.amount, p_currency: payment.currency, p_created: payment.created_at,
      });
    if (rpcError || !data) throw new Error("Grant not confirmed");
    if (data.status === "expired") return failure(409, "This payment already funded a pass that has expired.");
    if (!["active", "applied"].includes(data.status) || !data.expiresAt) {
      return failure(409, "Payment confirmed. Contact support with your payment ID for reconciliation.");
    }
    return Response.json({ success: true, plan, planExpiresAt: data.expiresAt, status: data.status });
  } catch {
    return failure(503, "Verification pending. Retry with the same payment ID.");
  }
}

export function POST(request: Request) {
  return verify(request, false);
}

export function PUT(request: Request) {
  return verify(request, true);
}
