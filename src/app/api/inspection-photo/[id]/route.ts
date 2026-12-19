import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { PRIVATE_BUCKET, proofKey } from "@/lib/inspection-photo";
import { isUuid } from "@/types/qr";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const unavailable = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const db = await createClient();
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user || !isUuid(id)) return unavailable();

  const log = await db.from("inspection_logs").select("qr_code_id,photo_url")
    .eq("id", id).maybeSingle();
  if (log.error || log.data?.photo_url !== "/api/inspection-photo/" + id) return unavailable();
  const qr = await db.from("qr_codes").select("id,user_id")
    .eq("id", log.data.qr_code_id).eq("user_id", user.id).maybeSingle();
  if (qr.error || qr.data?.user_id !== user.id) return unavailable();

  const admin = createAdminClient();
  if (!admin) return unavailable();
  const proof = await admin.storage.from(PRIVATE_BUCKET).download(proofKey(user.id, qr.data.id, id));
  if (proof.error || !proof.data || !["image/jpeg", "image/png", "image/webp"].includes(proof.data.type)) {
    return unavailable();
  }
  return new Response(proof.data, { headers: {
    "Content-Type": proof.data.type,
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
  } });
}
