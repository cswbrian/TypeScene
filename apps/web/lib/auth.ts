import {
  isAdminRole,
  parseCookies,
  randomToken,
  sessionCookieName,
  sha256Hex,
  slugifyHandleBase,
  type GoogleProfile,
} from "./auth-core";
import { getAppEnv } from "./env";

export type AuthUser = {
  id: string;
  email: string | null;
  display_name: string;
  handle: string | null;
  role: string;
  status: string;
};

export async function getCurrentUser(request: Request): Promise<AuthUser | null> {
  const url = new URL(request.url);
  const cookies = parseCookies(request.headers.get("cookie"));
  const rawToken = cookies[sessionCookieName(url)];
  const env = getAppEnv();

  if (!rawToken) {
    // Allow zero-setup local testing on localhost when Google OAuth isn't configured in .dev.vars.
    if (
      process.env.NODE_ENV === "development" &&
      !env.GOOGLE_CLIENT_ID?.trim() &&
      (url.hostname === "localhost" || url.hostname === "127.0.0.1")
    ) {
      return { id: "founder", email: null, display_name: "Local Dev", handle: "founder", role: "founder", status: "active" };
    }
    return null;
  }

  const hash = await sha256Hex(rawToken);
  const { DB } = env;
  const row = await DB.prepare(
    `
    SELECT u.id, u.email, u.display_name, u.handle, u.role, u.status
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.id_hash = ? AND s.expires_at > datetime('now')
    `,
  )
    .bind(hash)
    .first<AuthUser>();
  return row ?? null;
}

export async function requireActiveUser(
  request: Request,
): Promise<{ user: AuthUser } | { response: Response }> {
  const user = await getCurrentUser(request);
  if (!user) {
    return { response: Response.json({ error: "unauthorized" }, { status: 401 }) };
  }
  if (user.status !== "active") {
    return { response: Response.json({ error: "suspended" }, { status: 403 }) };
  }
  return { user };
}

export async function requireAdmin(
  request: Request,
): Promise<{ user: AuthUser } | { response: Response }> {
  const result = await requireActiveUser(request);
  if ("response" in result) return result;
  if (!isAdminRole(result.user.role)) {
    return { response: Response.json({ error: "forbidden" }, { status: 403 }) };
  }
  return result;
}

export async function upsertOAuthUser(
  provider: string,
  profile: GoogleProfile,
): Promise<{ id: string; status: string }> {
  const { DB } = getAppEnv();

  const existingLink = await DB.prepare(
    `
    SELECT u.id, u.status
    FROM oauth_accounts oa
    JOIN users u ON u.id = oa.user_id
    WHERE oa.provider = ? AND oa.provider_user_id = ?
    `,
  )
    .bind(provider, profile.sub)
    .first<{ id: string; status: string }>();

  if (existingLink) {
    return existingLink;
  }

  // Auto-link verified email to an existing account so adding future SSO providers stays seamless.
  const existingEmail = await DB.prepare(
    "SELECT id, status FROM users WHERE email = ?",
  )
    .bind(profile.email)
    .first<{ id: string; status: string }>();

  if (existingEmail) {
    await DB.prepare(
      "INSERT INTO oauth_accounts (provider, provider_user_id, user_id) VALUES (?, ?, ?)",
    )
      .bind(provider, profile.sub, existingEmail.id)
      .run();
    return existingEmail;
  }

  const userId = crypto.randomUUID();
  const baseHandle = slugifyHandleBase(profile.name);
  let handle = baseHandle;
  for (let attempt = 2; attempt <= 20; attempt++) {
    const taken = await DB.prepare("SELECT 1 FROM users WHERE handle = ?").bind(handle).first();
    if (!taken) break;
    handle = attempt < 20 ? `${baseHandle}-${attempt}` : `${baseHandle}-${userId.slice(0, 6)}`;
  }

  await DB.batch([
    DB.prepare(
      "INSERT INTO users (id, email, display_name, handle, role, status) VALUES (?, ?, ?, ?, 'contributor', 'active')",
    ).bind(userId, profile.email, profile.name, handle),
    DB.prepare(
      "INSERT INTO oauth_accounts (provider, provider_user_id, user_id) VALUES (?, ?, ?)",
    ).bind(provider, profile.sub, userId),
  ]);
  return { id: userId, status: "active" };
}

export async function createSession(userId: string): Promise<string> {
  const { DB } = getAppEnv();
  const rawToken = randomToken(32);
  const hash = await sha256Hex(rawToken);
  await DB.batch([
    // Piggyback expired-session cleanup on login so no cron job is needed.
    DB.prepare("DELETE FROM sessions WHERE user_id = ? AND expires_at <= datetime('now')").bind(userId),
    DB.prepare("INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+30 days'))")
      .bind(hash, userId),
  ]);
  return rawToken;
}

export async function deleteSession(rawToken: string): Promise<void> {
  const { DB } = getAppEnv();
  const hash = await sha256Hex(rawToken);
  await DB.prepare("DELETE FROM sessions WHERE id_hash = ?").bind(hash).run();
}
