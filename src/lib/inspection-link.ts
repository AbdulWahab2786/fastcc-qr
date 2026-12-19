/** Never forward pre-cutover URLs or storage tokens. */
export function inspectionLink(log: { id: string; photo_url: string | null }) {
  const path = "/api/inspection-photo/" + log.id;
  return log.photo_url === path && /^[0-9a-f-]{36}$/i.test(log.id) ? path : null;
}
