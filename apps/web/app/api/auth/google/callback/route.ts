import { createSession, upsertOAuthUser } from "@/lib/auth";
import {
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
  parseCookies,
  parseGoogleIdToken,
  resolveAppOrigin,
  serializeCookie,
  SESSION_MAX_AGE_SECONDS,
  sessionCookieName,
  SIGNED_IN_HINT_COOKIE,
} from "@/lib/auth-core";
import { getAppEnv } from "@/lib/env";

function clearOAuthCookies(headers: Headers, secure: boolean) {
  const callbackPath = "/api/auth/google/callback";
  headers.append("Set-Cookie", serializeCookie(OAUTH_STATE_COOKIE, "", { maxAge: 0, path: callbackPath, secure }));
  headers.append("Set-Cookie", serializeCookie(OAUTH_VERIFIER_COOKIE, "", { maxAge: 0, path: callbackPath, secure }));
}

function redirectWithError(origin: string, code: string, secure: boolean) {
  const headers = new Headers({
    Location: `${origin}/collect?auth_error=${encodeURIComponent(code)}`,
    "Cache-Control": "no-store",
  });
  clearOAuthCookies(headers, secure);
  return new Response(null, { status: 302, headers });
}

export async function GET(request: Request) {
  const env = getAppEnv();
  const origin = resolveAppOrigin(request, env.APP_ORIGIN);
  const secure = origin.startsWith("https://");
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return redirectWithError(origin, "not_configured", secure);
  }

  const url = new URL(request.url);
  if (url.searchParams.get("error")) {
    return redirectWithError(origin, "cancelled", secure);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookies = parseCookies(request.headers.get("cookie"));
  const expectedState = cookies[OAUTH_STATE_COOKIE];
  const verifier = cookies[OAUTH_VERIFIER_COOKIE];

  if (!code || !state || !expectedState || state !== expectedState || !verifier) {
    return redirectWithError(origin, "invalid_state", secure);
  }

  const redirectUri = `${origin}/api/auth/google/callback`;
  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(15_000),
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
        code_verifier: verifier,
      }),
    });
    if (!tokenRes.ok) {
      return redirectWithError(origin, "token_exchange_failed", secure);
    }

    const tokenJson = (await tokenRes.json()) as { id_token?: string };
    if (!tokenJson.id_token) {
      return redirectWithError(origin, "missing_id_token", secure);
    }

    const profile = parseGoogleIdToken(tokenJson.id_token, clientId);
    const user = await upsertOAuthUser("google", profile);
    if (user.status !== "active") {
      return redirectWithError(origin, "suspended", secure);
    }

    const rawSession = await createSession(user.id);
    const headers = new Headers({
      Location: `${origin}/collect`,
      "Cache-Control": "no-store",
    });
    clearOAuthCookies(headers, secure);
    headers.append("Set-Cookie", serializeCookie(sessionCookieName(new URL(origin)), rawSession, {
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: "/",
      secure,
    }));
    headers.append("Set-Cookie", serializeCookie(SIGNED_IN_HINT_COOKIE, "1", {
      maxAge: SESSION_MAX_AGE_SECONDS,
      path: "/",
      secure,
      httpOnly: false,
    }));
    return new Response(null, { status: 302, headers });
  } catch (err) {
    console.error("Google OAuth callback failed", err);
    return redirectWithError(origin, "oauth_failed", secure);
  }
}
