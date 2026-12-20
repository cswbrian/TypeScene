import { requireActiveUser } from "@/lib/auth";
import { isAllowedOrigin } from "@/lib/auth-core";
import { createCorrection } from "@/lib/corrections";
import { getAppEnv } from "@/lib/env";

const PHOTO_ID = /^[0-9a-f]{16}$/;

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const env = getAppEnv();
  if (!isAllowedOrigin(request, env.APP_ORIGIN)) return new Response(null, { status: 403 });
  const { id } = await ctx.params;
  if (!PHOTO_ID.test(id)) return new Response(null, { status: 404 });
  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => null);
  const result = await createCorrection(env.DB, id, auth.user.id, body);
  if (result.status !== 201) return Response.json({ error: "cannot_suggest" }, { status: result.status });
  return Response.json({ id: result.id, photo_id: id, status: "pending" }, { status: 201 });
}
