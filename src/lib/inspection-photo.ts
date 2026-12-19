import { createHash } from "node:crypto";
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = NonNullable<ReturnType<typeof createAdminClient>>;
export const PRIVATE_BUCKET = "inspection-proofs-v2";
const SEGMENT = /^[a-zA-Z0-9_-]+$/;

export async function acceptedPhoto(file: File) {
  if (!file.size || file.size > 4 * 1024 * 1024) return null;
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? "image/jpeg"
    : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? "image/png"
    : bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP"
    ? "image/webp" : null;
  if (!mime || file.type !== mime) return null;
  return { mime, bytes, hash: createHash("sha256").update(bytes).digest("hex") };
}

export function proofKey(owner: string | null, qr: string, id: string) {
  if (![owner ?? "guest", qr, id].every((x) => SEGMENT.test(x))) throw new Error("Invalid key");
  return [owner ?? "guest", qr, id].join("/");
}

export async function removeStoragePrefix(
  admin: Admin, bucket: string, prefix: string, depth = 0,
): Promise<void> {
  if (!depth && !SEGMENT.test(prefix)) throw new Error("Invalid prefix");
  if (depth > 5) throw new Error("Unexpected path depth");
  const store = admin.storage.from(bucket);
  let previous = "";
  // Deletion changes offsets. Always drain page zero and verify it becomes empty.
  for (;;) {
    const { data, error } = await store.list(prefix, { limit: 100, offset: 0 });
    if (error || !data) throw new Error("Cannot verify photo inventory");
    if (!data.length) return;
    const page = JSON.stringify(data.map((x) => x.name));
    if (previous === page) throw new Error("Removal not confirmed");
    previous = page;
    const files: string[] = [];
    for (const row of data) {
      if (!/^[a-zA-Z0-9_.-]+$/.test(row.name) || /^\.{1,2}$/.test(row.name)) {
        throw new Error("Unexpected object name");
      }
      const path = prefix + "/" + row.name;
      if (row.id === null) await removeStoragePrefix(admin, bucket, path, depth + 1);
      else files.push(path);
    }
    if (files.length && (await store.remove(files)).error) throw new Error("Photo removal failed");
  }
}
