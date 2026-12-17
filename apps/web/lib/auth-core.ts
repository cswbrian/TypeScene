export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
export const OAUTH_COOKIE_MAX_AGE_SECONDS = 10 * 60;

export const OAUTH_STATE_COOKIE = "oauth_state";
export const OAUTH_VERIFIER_COOKIE = "oauth_verifier";
export const SIGNED_IN_HINT_COOKIE = "ts_signed_in";

export function slugifyHandleBase(displayName: string): string {
  const ascii = displayName
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24)
    .replace(/-+$/g, "");
  return ascii || "user";
}

export type GoogleProfile = {
  sub: string;
  email: string;
  name: string;
};

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlDecode(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function randomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64UrlEncode(new Uint8Array(digest));
}

export function sessionCookieName(url: URL): string {
  // __Host- cookies require Secure, which browsers reject on http://localhost.
  return url.protocol === "https:" ? "__Host-session" : "session";
}

export function parseCookies(header: string | null): Record<string, string> {
  if (!header) return {};
  const cookies: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const raw = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(raw);
    } catch {
      cookies[key] = raw;
    }
  }
  return cookies;
}

export function serializeCookie(
  name: string,
  value: string,
  options: { maxAge: number; path?: string; secure: boolean; httpOnly?: boolean; sameSite?: "Lax" | "Strict" },
): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${options.path ?? "/"}`, `Max-Age=${options.maxAge}`];
  if (options.httpOnly ?? true) parts.push("HttpOnly");
  parts.push(`SameSite=${options.sameSite ?? "Lax"}`);
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

export function resolveAppOrigin(request: Request, configuredOrigin?: string | null): string {
  const trimmed = configuredOrigin?.trim();
  if (trimmed) {
    try {
      return new URL(trimmed).origin;
    } catch {
      // Fall back to request origin if APP_ORIGIN is malformed.
    }
  }
  return new URL(request.url).origin;
}

export function isAllowedOrigin(request: Request, configuredOrigin?: string | null): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  if (origin === resolveAppOrigin(request, configuredOrigin)) return true;
  // The production APP_ORIGIN binding is not the vite host. Same-origin localhost is not CSRF.
  try {
    const url = new URL(request.url);
    return (url.hostname === "localhost" || url.hostname === "127.0.0.1") && origin === url.origin;
  } catch {
    return false;
  }
}

export function buildGoogleAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("code_challenge", params.codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

/**
 * Validate claims of an ID token received directly from Google's TLS token endpoint.
 * See OpenID Connect Core §3.1.3.7.
 */
export function parseGoogleIdToken(
  idToken: string,
  expectedClientId: string,
  nowSec = Math.floor(Date.now() / 1000),
): GoogleProfile {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Malformed ID token");
  const payload = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1]))) as Record<string, unknown>;
  if (payload.iss !== "https://accounts.google.com" && payload.iss !== "accounts.google.com") {
    throw new Error("Invalid token issuer");
  }
  if (payload.aud !== expectedClientId) {
    throw new Error("Invalid token audience");
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    throw new Error("Expired ID token");
  }
  if (payload.email_verified !== true) {
    throw new Error("Unverified Google email");
  }
  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!sub || !email) throw new Error("Missing subject or email");
  const rawName = typeof payload.name === "string" ? payload.name.trim() : "";
  const name = (rawName || email.split("@")[0] || "Contributor").slice(0, 80);
  return { sub, email, name };
}

export function isAdminRole(role: string | null | undefined): boolean {
  return role === "founder" || role === "admin";
}
