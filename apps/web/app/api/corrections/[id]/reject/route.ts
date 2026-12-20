import { requireActiveUser } from "@/lib/auth";
import { isAllowedOrigin } from "@/lib/auth-core";
import { rejectCorrection } from "@/lib/corrections";
import { getAppEnv } from "@/lib/env";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const env = getAppEnv();
  if (!isAllowedOrigin(request, env.APP_ORIGIN)) return new Response(null, { status: 403 });
  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 404 });
  const body = await request.json().catch(() => ({})) as { reason?: string };
  const result = await rejectCorrection(env.DB, id, auth.user, body.reason);
  if (result.status !== 200) return new Response(null, { status: result.status });
  return Response.json({ id, status: "rejected" });
}
