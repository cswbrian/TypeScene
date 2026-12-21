import vinextHandler from "vinext/server/fetch-handler";
import {
  cacheHitResponse,
  hasSessionCookie,
  isCacheablePublicMethod,
  isCacheablePublicPath,
  publicCacheRequest,
} from "./lib/cache";
import { localeFromPathname, stripLocalePrefix } from "./lib/i18n";

const PUBLIC_HTML_CACHE_CONTROL = "public, max-age=60, s-maxage=300, stale-while-revalidate=86400";
const SITEMAP_CACHE_CONTROL = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
const COLLECT_OPTIONS_CACHE_CONTROL = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";

function withLocaleRequest(request: Request): Request {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  const locale = localeFromPathname(url.pathname);
  headers.set("x-typescene-lang", locale);
  headers.set("x-typescene-path", url.pathname);
  headers.set("x-typescene-search", url.search);
  const bare = stripLocalePrefix(url.pathname);
  if (locale === "en" && bare !== "/api" && !bare.startsWith("/api/")) {
    url.pathname = bare;
    return new Request(new Request(url, request), { headers });
  }
  return new Request(request, { headers });
}

function isSessionIndependentPublicPath(pathname: string): boolean {
  const path = stripLocalePrefix(pathname);
  return path === "/api/collect/options" || path === "/sitemap.xml";
}

export default {
  async fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response> {
    const incoming = new URL(request.url);
    const localized = withLocaleRequest(request);
    if (!isCacheablePublicMethod(request.method)) {
      return vinextHandler.fetch(localized, env, ctx);
    }

    const isLocalHost = incoming.hostname === "localhost" || incoming.hostname === "127.0.0.1";
    const accept = request.headers.get("accept") ?? "";
    const isRsc = incoming.searchParams.has("_rsc") || accept.includes("text/x-component");
    if (
      isLocalHost ||
      isRsc ||
      !isCacheablePublicPath(incoming.pathname) ||
      (hasSessionCookie(request.headers.get("cookie")) && !isSessionIndependentPublicPath(incoming.pathname))
    ) {
      return vinextHandler.fetch(localized, env, ctx);
    }

    const cache = typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined;
    const versionId = (env as { CF_VERSION_METADATA?: { id?: string } }).CF_VERSION_METADATA?.id;
    const cacheKey = publicCacheRequest(incoming.toString(), versionId);
    if (cache) {
      const hit = await cache.match(cacheKey);
      if (hit) return cacheHitResponse(hit, request.method);
    }

    // HEAD has no body to store, so render GET and reuse that saved page.
    const renderRequest = request.method === "HEAD" ? new Request(localized, { method: "GET" }) : localized;
    const response = await vinextHandler.fetch(renderRequest, env, ctx);
    const contentType = response.headers.get("content-type") ?? "";
    if (
      cache &&
      response.status === 200 &&
      !response.headers.has("set-cookie") &&
      (contentType.includes("text/html") || contentType.includes("application/json"))
    ) {
      const headers = new Headers(response.headers);
      headers.set(
        "Cache-Control",
        stripLocalePrefix(incoming.pathname) === "/sitemap.xml"
          ? SITEMAP_CACHE_CONTROL
          : stripLocalePrefix(incoming.pathname) === "/api/collect/options"
            ? COLLECT_OPTIONS_CACHE_CONTROL
            : PUBLIC_HTML_CACHE_CONTROL,
      );
      const cacheable = new Response(response.clone().body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
      ctx.waitUntil(cache.put(cacheKey, cacheable));
      return cacheHitResponse(
        new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers,
        }),
        request.method,
      );
    }

    return cacheHitResponse(response, request.method);
  },
};
