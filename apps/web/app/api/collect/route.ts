import { getCurrentUser, requireActiveUser } from "@/lib/auth";
import { isAdminRole, isAllowedOrigin } from "@/lib/auth-core";
import { getAppEnv, parsePositiveInt } from "@/lib/env";
import { publish } from "@/lib/publish";
import {
  countRecentUploads,
  DEFAULT_AI_DAILY_LIMIT,
  DEFAULT_UPLOAD_DAILY_LIMIT,
  getAiUsageToday,
} from "@/lib/quota";

export async function GET(request: Request) {
  const env = getAppEnv();
  const user = await getCurrentUser(request);
  const headers = { "Cache-Control": "no-store" };

  if (!user) {
    return Response.json(
      { user: null, authConfigured: Boolean(env.GOOGLE_CLIENT_ID?.trim()) },
      { headers },
    );
  }

  if (user.status !== "active") {
    return Response.json(
      { user: { id: user.id, display_name: user.display_name, role: user.role, status: user.status } },
      { status: 403, headers },
    );
  }

  const aiUsed = isAdminRole(user.role) ? 0 : await getAiUsageToday(env.DB, user.id);

  return Response.json(
    {
      user: { id: user.id, display_name: user.display_name, role: user.role, status: user.status },
      ai: {
        enabled: env.AI_ENABLED !== "false" && Boolean(env.OPENROUTER_API_KEY?.trim()),
        unlimited: isAdminRole(user.role),
        limit: parsePositiveInt(env.AI_DAILY_LIMIT, DEFAULT_AI_DAILY_LIMIT),
        used: aiUsed,
      },
    },
    { headers },
  );
}

export async function POST(request: Request) {
  const env = getAppEnv();
  if (!isAllowedOrigin(request, env.APP_ORIGIN)) {
    return new Response(null, { status: 403 });
  }

  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;

  const size = Number(request.headers.get("content-length"));
  if (size && size > 24 * 1024 * 1024) return new Response(null, { status: 413 });
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) {
    return new Response(null, { status: 415 });
  }

  if (!isAdminRole(auth.user.role)) {
    const uploadLimit = parsePositiveInt(env.UPLOAD_DAILY_LIMIT, DEFAULT_UPLOAD_DAILY_LIMIT);
    const recent = await countRecentUploads(env.DB, auth.user.id);
    if (recent >= uploadLimit) {
      return Response.json({ error: "upload_quota_exceeded", limit: uploadLimit }, { status: 429 });
    }
  }

  const data = await request.formData().catch(() => null);
  if (!data) return new Response(null, { status: 400 });

  try {
    return await publish(data, env, auth.user.id, {
      requireModeration: env.REQUIRE_MODERATION === "true",
      asDraft: isAdminRole(auth.user.role) && data.get("draft") === "1",
    });
  } catch (error) {
    console.error("Photo publication failed", error);
    return new Response(null, { status: 500 });
  }
}
