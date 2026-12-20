import { requireActiveUser } from "@/lib/auth";
import { isAllowedOrigin } from "@/lib/auth-core";
import { approveCorrection } from "@/lib/corrections";
import { getAppEnv } from "@/lib/env";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const env = getAppEnv();
  if (!isAllowedOrigin(request, env.APP_ORIGIN)) return new Response(null, { status: 403 });
  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 404 });
  if (!request.headers.get("content-type")?.startsWith("multipart/form-data;")) return new Response(null, { status: 415 });
  const data = await request.formData().catch(() => null);
  if (!data) return new Response(null, { status: 400 });
  try {
    return await approveCorrection(id, data, env, auth.user);
  } catch (error) {
    console.error("Correction approve failed", error);
    return new Response(null, { status: 500 });
  }
}
