import assert from "node:assert/strict";
import test from "node:test";
import { hasSessionCookie, isCacheablePublicPath, publicCacheRequest } from "./cache.ts";

test("isCacheablePublicPath matches public gallery and browse routes only", () => {
  assert.equal(isCacheablePublicPath("/"), true);
  assert.equal(isCacheablePublicPath("/glyphs/%E9%80%A3"), true);
  assert.equal(isCacheablePublicPath("/photos/7240af7a4ae89d2d"), true);
  assert.equal(isCacheablePublicPath("/cities"), true);
  assert.equal(isCacheablePublicPath("/cities/hk"), true);
  assert.equal(isCacheablePublicPath("/categories/neon"), true);
  assert.equal(isCacheablePublicPath("/contributors/brian"), true);
  assert.equal(isCacheablePublicPath("/api/wall"), true);
  assert.equal(isCacheablePublicPath("/collect"), false);
  assert.equal(isCacheablePublicPath("/api/auth/me"), false);
  assert.equal(isCacheablePublicPath("/api/collect"), false);
});

test("publicCacheRequest keys HTML by worker version so deploys miss stale asset hashes", () => {
  assert.equal(publicCacheRequest("https://typescene.monsoonclub.co/").url, "https://typescene.monsoonclub.co/");
  assert.equal(
    publicCacheRequest("https://typescene.monsoonclub.co/?sort=popular", "abc").url,
    "https://typescene.monsoonclub.co/?sort=popular&__cv=abc",
  );
});

test("hasSessionCookie detects session or signed-in hint cookies", () => {
  assert.equal(hasSessionCookie(null), false);
  assert.equal(hasSessionCookie("foo=bar"), false);
  assert.equal(hasSessionCookie("ts_signed_in=1"), true);
  assert.equal(hasSessionCookie("__Host-session=abc"), true);
  assert.equal(hasSessionCookie("session=abc"), true);
});
