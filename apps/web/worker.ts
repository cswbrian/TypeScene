import vinextHandler from "vinext/server/fetch-handler";
import {
  cacheHitResponse,
  hasSessionCookie,
  isCacheablePublicMethod,
  isCacheablePublicPath,
  publicCacheRequest,
} from "./lib/cache";

const PUBLIC_HTML_CACHE_CONTROL = "public, max-age=60, s-maxage=300, stale-while-revalidate=86400";

export default {
  async fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response> {
    if (!isCacheablePublicMethod(request.method)) {
      return vinextHandler.fetch(request, env, ctx);
    }

    const url = new URL(request.url);
    const isLocalHost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    const accept = request.headers.get("accept") ?? "";
    const isRsc = url.searchParams.has("_rsc") || accept.includes("text/x-component");
    if (isLocalHost || isRsc || !isCacheablePublicPath(url.pathname) || hasSessionCookie(request.headers.get("cookie"))) {
      return vinextHandler.fetch(request, env, ctx);
    }

    const cache = typeof caches !== "undefined" ? (caches as unknown as { default?: Cache }).default : undefined;
    const versionId = (env as { CF_VERSION_METADATA?: { id?: string } }).CF_VERSION_METADATA?.id;
    const cacheKey = publicCacheRequest(url.toString(), versionId);
    if (cache) {
      const hit = await cache.match(cacheKey);
      if (hit) return cacheHitResponse(hit, request.method);
    }

    // HEAD has no body to store, so render GET and reuse that saved page.
    const renderRequest = request.method === "HEAD" ? new Request(request, { method: "GET" }) : request;
    const response = await vinextHandler.fetch(renderRequest, env, ctx);
    const contentType = response.headers.get("content-type") ?? "";
    if (
      cache &&
      response.status === 200 &&
      !response.headers.has("set-cookie") &&
      (contentType.includes("text/html") || contentType.includes("application/json"))
    ) {
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", PUBLIC_HTML_CACHE_CONTROL);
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
