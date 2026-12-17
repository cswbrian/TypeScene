/**
 * Build a public media URL for an R2 object key.
 * Uses `baseUrl` (e.g. an R2 public custom domain) when configured,
 * otherwise falls back to the Worker's `/api/media/*` proxy route.
 */
export function buildMediaUrl(key: string, baseUrl?: string | null): string {
  const encoded = key.split("/").map(encodeURIComponent).join("/");
  const base = baseUrl?.trim().replace(/\/+$/, "");
  return base ? `${base}/${encoded}` : `/api/media/${encoded}`;
}
