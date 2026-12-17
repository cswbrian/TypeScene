import { deleteSession } from "@/lib/auth";
import {
  isAllowedOrigin,
  parseCookies,
  resolveAppOrigin,
  serializeCookie,
  sessionCookieName,
  SIGNED_IN_HINT_COOKIE,
} from "@/lib/auth-core";
import { getAppEnv } from "@/lib/env";

export async function POST(request: Request) {
  const env = getAppEnv();
  if (!isAllowedOrigin(request, env.APP_ORIGIN)) {
    return new Response(null, { status: 403 });
  }

  const origin = resolveAppOrigin(request, env.APP_ORIGIN);
  const secure = origin.startsWith("https://");
  const cookieName = sessionCookieName(new URL(origin));
  const rawToken = parseCookies(request.headers.get("cookie"))[cookieName];

  if (rawToken) {
    await deleteSession(rawToken).catch(() => undefined);
  }

  const headers = new Headers({
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  headers.append("Set-Cookie", serializeCookie(cookieName, "", { maxAge: 0, path: "/", secure }));
  headers.append("Set-Cookie", serializeCookie(SIGNED_IN_HINT_COOKIE, "", { maxAge: 0, path: "/", secure, httpOnly: false }));
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
}
