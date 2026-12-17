const PUBLIC_PREFIXES = ["/glyphs/", "/photos/", "/cities", "/categories", "/fonts", "/contributors/", "/api/wall"];

export function isCacheablePublicPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

export function hasSessionCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return (
    cookieHeader.includes("__Host-session=") ||
    cookieHeader.includes("session=") ||
    cookieHeader.includes("ts_signed_in=")
  );
}

export async function purgePublicPaths(origin: string | undefined, paths: string[]): Promise<void> {
  if (!origin || typeof caches === "undefined") return;
  const cache = (caches as unknown as { default?: Cache }).default;
  if (!cache) return;
  const base = origin.replace(/\/+$/, "");
  await Promise.all(
    paths.map((p) => cache.delete(new Request(`${base}${p.startsWith("/") ? p : `/${p}`}`)).catch(() => false)),
  );
}
