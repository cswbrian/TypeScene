import {
  buildGoogleAuthUrl,
  OAUTH_COOKIE_MAX_AGE_SECONDS,
  OAUTH_STATE_COOKIE,
  OAUTH_VERIFIER_COOKIE,
  pkceChallenge,
  randomToken,
  resolveAppOrigin,
  serializeCookie,
} from "@/lib/auth-core";
import { getAppEnv } from "@/lib/env";

export async function GET(request: Request) {
  const env = getAppEnv();
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    return Response.json({ error: "Google OAuth is not configured" }, { status: 503 });
  }

  const origin = resolveAppOrigin(request, env.APP_ORIGIN);
  const secure = origin.startsWith("https://");
  const callbackPath = "/api/auth/google/callback";
  const redirectUri = `${origin}${callbackPath}`;

  const state = randomToken(24);
  const verifier = randomToken(32);
  const codeChallenge = await pkceChallenge(verifier);

  const authUrl = buildGoogleAuthUrl({ clientId, redirectUri, state, codeChallenge });
  const headers = new Headers({
    Location: authUrl,
    "Cache-Control": "no-store",
  });
  headers.append("Set-Cookie", serializeCookie(OAUTH_STATE_COOKIE, state, {
    maxAge: OAUTH_COOKIE_MAX_AGE_SECONDS,
    path: callbackPath,
    secure,
  }));
  headers.append("Set-Cookie", serializeCookie(OAUTH_VERIFIER_COOKIE, verifier, {
    maxAge: OAUTH_COOKIE_MAX_AGE_SECONDS,
    path: callbackPath,
    secure,
  }));

  return new Response(null, { status: 302, headers });
}
