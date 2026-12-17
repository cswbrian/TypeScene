import { env } from "cloudflare:workers";

export type AppEnv = typeof env & {
  APP_ORIGIN?: string;
  MEDIA_BASE_URL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_MODEL?: string;
  OPENROUTER_FALLBACK_MODEL?: string;
  AI_ENABLED?: string;
  AI_DAILY_LIMIT?: string;
  UPLOAD_DAILY_LIMIT?: string;
  REQUIRE_MODERATION?: string;
  CF_VERSION_METADATA?: { id: string };
};

export function getAppEnv(): AppEnv {
  return env as AppEnv;
}

export function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}
