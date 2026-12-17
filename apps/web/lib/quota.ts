import type { AppEnv } from "./env";

export const DEFAULT_AI_DAILY_LIMIT = 30;
export const DEFAULT_UPLOAD_DAILY_LIMIT = 20;

type Database = AppEnv["DB"];

/**
 * Atomically increment a user's UTC daily AI usage counter if still below dailyLimit.
 * Returns true if the call is permitted, false if the user has exhausted today's quota.
 */
export async function consumeAiQuota(DB: Database, userId: string, dailyLimit: number): Promise<boolean> {
  const res = await DB.prepare(
    `
    INSERT INTO ai_usage (user_id, day, count)
    VALUES (?, date('now'), 1)
    ON CONFLICT(user_id, day) DO UPDATE
      SET count = count + 1
      WHERE ai_usage.count < ?
    `,
  )
    .bind(userId, dailyLimit)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function getAiUsageToday(DB: Database, userId: string): Promise<number> {
  const row = await DB.prepare(
    "SELECT count FROM ai_usage WHERE user_id = ? AND day = date('now')",
  )
    .bind(userId)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

export async function countRecentUploads(DB: Database, userId: string): Promise<number> {
  const row = await DB.prepare(
    "SELECT COUNT(*) AS count FROM photos WHERE contributor_id = ? AND created_at >= datetime('now', '-1 day')",
  )
    .bind(userId)
    .first<{ count: number }>();
  return row?.count ?? 0;
}
