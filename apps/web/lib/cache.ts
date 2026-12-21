import { stripLocalePrefix } from "./i18n.ts";

const PUBLIC_PREFIXES = ["/glyphs/", "/photos/", "/cities", "/categories", "/fonts", "/calligraphers", "/contributors", "/map", "/api/wall", "/api/map", "/api/collect/options", "/sitemap.xml"];
const TRACKING_QUERY_PARAMS = new Set(["fbclid", "gclid", "dclid", "msclkid", "mc_cid", "mc_eid"]);

function isTrackingQueryParam(key: string): boolean {
  const lower = key.toLowerCase();
  return TRACKING_QUERY_PARAMS.has(lower) || lower.startsWith("utm_");
}

export function isCacheablePublicPath(pathname: string): boolean {
  const path = stripLocalePrefix(pathname);
  if (path === "/") return true;
  return PUBLIC_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix));
}

export function localizedCachePaths(paths: string[]): string[] {
  const out: string[] = [];
  for (const raw of paths) {
    const path = raw.startsWith("/") ? raw : `/${raw}`;
    out.push(path);
    if (path !== "/en" && !path.startsWith("/en/")) out.push(path === "/" ? "/en" : `/en${path}`);
  }
  return out;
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
  const keyed = new URL(url);
  for (const key of [...keyed.searchParams.keys()]) {
    if (isTrackingQueryParam(key)) keyed.searchParams.delete(key);
  }
  if (versionId) keyed.searchParams.set("__cv", versionId);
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
    localizedCachePaths(paths).map((p) =>
      cache.delete(publicCacheRequest(`${base}${p}`, versionId)).catch(() => false),
    ),
  );
}
