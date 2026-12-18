const PUBLIC_PREFIXES = ["/glyphs/", "/photos/", "/cities", "/categories", "/fonts", "/contributors/", "/map", "/api/wall", "/api/map"];

export function isCacheablePublicPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

export function isCacheablePublicMethod(method: string): boolean {
  return method === "GET" || method === "HEAD";
}

export function cacheHitResponse(cached: Response, method: string): Response {
  if (method !== "HEAD") return cached;
  return new Response(null, { status: cached.status, statusText: cached.statusText, headers: cached.headers });
}

export function hasSessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return (
    cookieHeader.includes("__Host-session=") ||
    cookieHeader.includes("session=") ||
    cookieHeader.includes("ts_signed_in=")
  );
}

export function publicCacheRequest(url: string, versionId?: string): Request {
  if (!versionId) return new Request(url, { method: "GET" });
  const keyed = new URL(url);
  keyed.searchParams.set("__cv", versionId);
  return new Request(keyed.toString(), { method: "GET" });
}

export async function purgePublicPaths(
  origin: string | undefined,
  paths: string[],
  versionId?: string,
): Promise<void> {
  if (!origin || typeof caches === "undefined") return;
  const cache = (caches as unknown as { default?: Cache }).default;
  if (!cache) return;
  const base = origin.replace(/\/+$/, "");
  await Promise.all(
    paths.map((p) =>
      cache.delete(publicCacheRequest(`${base}${p.startsWith("/") ? p : `/${p}`}`, versionId)).catch(() => false),
    ),
  );
}
