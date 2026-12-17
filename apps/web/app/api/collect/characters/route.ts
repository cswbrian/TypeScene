import { requireActiveUser } from "@/lib/auth";
import { isAdminRole, isAllowedOrigin } from "@/lib/auth-core";
import { getAppEnv, parsePositiveInt } from "@/lib/env";
import { consumeAiQuota, DEFAULT_AI_DAILY_LIMIT } from "@/lib/quota";
import {
  detectCharacters,
  isJpegBytes,
  MAX_VISION_IMAGE_BYTES,
  readBoundedBody,
} from "@/lib/vision";

export async function POST(request: Request) {
  const env = getAppEnv();
  if (env.AI_ENABLED === "false") {
    return Response.json({ error: "ai_disabled" }, { status: 503 });
  }
  if (!isAllowedOrigin(request, env.APP_ORIGIN)) {
    return new Response(null, { status: 403 });
  }

  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;

  if (request.headers.get("content-type") !== "image/jpeg") {
    return Response.json({ error: "expected_jpeg" }, { status: 400 });
  }

  const apiKey = env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    return Response.json({ error: "ai_unconfigured" }, { status: 503 });
  }

  const jpeg = await readBoundedBody(request, MAX_VISION_IMAGE_BYTES);
  if (!jpeg) {
    return Response.json({ error: "image_too_large" }, { status: 413 });
  }
  if (!isJpegBytes(jpeg)) {
    return Response.json({ error: "invalid_jpeg" }, { status: 400 });
  }

  if (!isAdminRole(auth.user.role)) {
    const dailyLimit = parsePositiveInt(env.AI_DAILY_LIMIT, DEFAULT_AI_DAILY_LIMIT);
    const allowed = await consumeAiQuota(env.DB, auth.user.id, dailyLimit);
    if (!allowed) {
      return Response.json({ error: "quota_exceeded", limit: dailyLimit }, { status: 429 });
    }
  }

  try {
    const result = await detectCharacters({
      jpeg,
      apiKey,
      model: env.OPENROUTER_MODEL,
      fallbackModel: env.OPENROUTER_FALLBACK_MODEL,
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Vision character detection failed", err);
    return Response.json({ error: "vision_failed" }, { status: 502 });
  }
}
