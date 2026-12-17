import assert from "node:assert/strict";
import { test } from "node:test";
import {
  base64UrlEncode,
  buildGoogleAuthUrl,
  isAdminRole,
  isAllowedOrigin,
  parseCookies,
  parseGoogleIdToken,
  pkceChallenge,
  resolveAppOrigin,
  serializeCookie,
  sessionCookieName,
  sha256Hex,
} from "./auth-core.ts";

function fakeJwt(payload: Record<string, unknown>): string {
  const header = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const body = base64UrlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  return `${header}.${body}.sig`;
}

test("PKCE challenge and SHA-256 hex produce RFC-compliant digests", async () => {
  const hash = await sha256Hex("hello");
  assert.equal(hash, "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");
  // RFC 7636 Appendix B test vector
  const challenge = await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk");
  assert.equal(challenge, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

test("cookie helpers handle __Host- prefix, parsing, and serialization", () => {
  assert.equal(sessionCookieName(new URL("https://typescene.monsoonclub.co/collect")), "__Host-session");
  assert.equal(sessionCookieName(new URL("http://localhost:5173/collect")), "session");
  assert.deepEqual(parseCookies("a=1; __Host-session=abc%20def; bad"), { a: "1", "__Host-session": "abc def" });
  const header = serializeCookie("__Host-session", "tok", { maxAge: 60, secure: true });
  assert.match(header, /^__Host-session=tok; Path=\/; Max-Age=60; HttpOnly; SameSite=Lax; Secure$/);
});

test("origin validation respects APP_ORIGIN allowlist and rejects cross-origin requests", () => {
  const req = new Request("https://typescene.monsoonclub.co/api/collect", {
    method: "POST",
    headers: { origin: "https://typescene.monsoonclub.co" },
  });
  assert.equal(resolveAppOrigin(req, "https://typescene.monsoonclub.co/"), "https://typescene.monsoonclub.co");
  assert.equal(isAllowedOrigin(req, "https://typescene.monsoonclub.co"), true);
  assert.equal(isAllowedOrigin(req, "https://other.example.com"), false);
  const evil = new Request("https://typescene.monsoonclub.co/api/collect", {
    method: "POST",
    headers: { origin: "https://evil.example" },
  });
  assert.equal(isAllowedOrigin(evil), false);
  const local = new Request("http://localhost:5173/api/photos/abc", {
    method: "PATCH",
    headers: { origin: "http://localhost:5173" },
  });
  assert.equal(isAllowedOrigin(local, "https://typescene.still-salad-f965.workers.dev"), true);
  assert.equal(isAllowedOrigin(new Request("http://localhost:5173/api/photos/abc", {
    method: "PATCH",
    headers: { origin: "https://evil.example" },
  }), "https://typescene.still-salad-f965.workers.dev"), false);
});

test("buildGoogleAuthUrl sets OIDC and PKCE S256 parameters", () => {
  const url = new URL(buildGoogleAuthUrl({
    clientId: "cid",
    redirectUri: "https://typescene.monsoonclub.co/api/auth/google/callback",
    state: "st",
    codeChallenge: "ch",
  }));
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.equal(url.searchParams.get("scope"), "openid email profile");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(url.searchParams.get("state"), "st");
});

test("parseGoogleIdToken accepts valid verified claims and rejects tampered or expired tokens", () => {
  const now = 1_700_000_000;
  const good = fakeJwt({
    iss: "https://accounts.google.com",
    aud: "client-1",
    exp: now + 300,
    sub: "google-123",
    email: "Alice@Example.com",
    email_verified: true,
    name: "Alice",
  });
  assert.deepEqual(parseGoogleIdToken(good, "client-1", now), {
    sub: "google-123",
    email: "alice@example.com",
    name: "Alice",
  });

  // Unverified email rejected
  assert.throws(() => parseGoogleIdToken(fakeJwt({
    iss: "https://accounts.google.com", aud: "client-1", exp: now + 300, sub: "1", email: "a@b.com", email_verified: false,
  }), "client-1", now), /Unverified/);

  // Wrong audience rejected
  assert.throws(() => parseGoogleIdToken(good, "wrong-client", now), /audience/);

  // Expired token rejected
  assert.throws(() => parseGoogleIdToken(good, "client-1", now + 301), /Expired/);
});

test("isAdminRole recognizes founder and admin only", () => {
  assert.equal(isAdminRole("founder"), true);
  assert.equal(isAdminRole("admin"), true);
  assert.equal(isAdminRole("contributor"), false);
  assert.equal(isAdminRole(null), false);
});
