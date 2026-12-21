import assert from "node:assert/strict";
import test from "node:test";
import { cacheHitResponse, hasSessionCookie, isCacheablePublicMethod, isCacheablePublicPath, localizedCachePaths, publicCacheRequest } from "./cache.ts";

test("isCacheablePublicPath matches public gallery and browse routes only", () => {
  assert.equal(isCacheablePublicPath("/"), true);
  assert.equal(isCacheablePublicPath("/glyphs/%E9%80%A3"), true);
  assert.equal(isCacheablePublicPath("/photos/7240af7a4ae89d2d"), true);
  assert.equal(isCacheablePublicPath("/cities"), true);
  assert.equal(isCacheablePublicPath("/cities/hk"), true);
  assert.equal(isCacheablePublicPath("/categories/neon"), true);
  assert.equal(isCacheablePublicPath("/contributors/brian"), true);
  assert.equal(isCacheablePublicPath("/calligraphers/%E7%8E%8B%E7%BE%B2%E4%B9%8B"), true);
  assert.equal(isCacheablePublicPath("/api/wall"), true);
  assert.equal(isCacheablePublicPath("/map"), true);
  assert.equal(isCacheablePublicPath("/api/map"), true);
  assert.equal(isCacheablePublicPath("/api/collect/options"), true);
  assert.equal(isCacheablePublicPath("/sitemap.xml"), true);
  assert.equal(isCacheablePublicPath("/en"), true);
  assert.equal(isCacheablePublicPath("/en/cities"), true);
  assert.equal(isCacheablePublicPath("/en/photos/7240af7a4ae89d2d"), true);
  assert.equal(isCacheablePublicPath("/collect"), false);
  assert.equal(isCacheablePublicPath("/en/collect"), false);
  assert.equal(isCacheablePublicPath("/api/auth/me"), false);
  assert.equal(isCacheablePublicPath("/api/collect"), false);
});

test("localizedCachePaths purges both Chinese and English public URLs", () => {
  assert.deepEqual(localizedCachePaths(["/", "/photos/abc"]), ["/", "/en", "/photos/abc", "/en/photos/abc"]);
});

test("publicCacheRequest keys HTML by worker version so deploys miss stale asset hashes", () => {
  assert.equal(publicCacheRequest("https://typescene.monsoonclub.co/").url, "https://typescene.monsoonclub.co/");
  assert.equal(
    publicCacheRequest("https://typescene.monsoonclub.co/?sort=popular", "abc").url,
    "https://typescene.monsoonclub.co/?sort=popular&__cv=abc",
  );
  assert.equal(
    publicCacheRequest("https://typescene.monsoonclub.co/?utm_source=newsletter&q=茶&fbclid=abc").url,
    "https://typescene.monsoonclub.co/?q=%E8%8C%B6",
  );
});

test("isCacheablePublicMethod allows GET and HEAD only", () => {
  assert.equal(isCacheablePublicMethod("GET"), true);
  assert.equal(isCacheablePublicMethod("HEAD"), true);
  assert.equal(isCacheablePublicMethod("POST"), false);
});

test("cacheHitResponse strips the body for HEAD checks", async () => {
  const cached = new Response("gallery", { status: 200, headers: { "Cache-Control": "public" } });
  const head = cacheHitResponse(cached, "HEAD");
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("Cache-Control"), "public");
  assert.equal(await head.text(), "");
  assert.equal(await cacheHitResponse(new Response("gallery"), "GET").text(), "gallery");
});

test("hasSessionCookie detects session or signed-in hint cookies", () => {
  assert.equal(hasSessionCookie(null), false);
  assert.equal(hasSessionCookie("foo=bar"), false);
  assert.equal(hasSessionCookie("ts_signed_in=1"), true);
  assert.equal(hasSessionCookie("__Host-session=abc"), true);
  assert.equal(hasSessionCookie("session=abc"), true);
});
