import { requireActiveUser } from "@/lib/auth";
import { isAdminRole, isAllowedOrigin } from "@/lib/auth-core";
import { getAppEnv } from "@/lib/env";
import { deleteGlyph } from "@/lib/publish";

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const env = getAppEnv();
  if (!isAllowedOrigin(request, env.APP_ORIGIN)) return new Response(null, { status: 403 });

  const { id: raw } = await ctx.params;
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id < 1) return new Response("找不到這個字例。", { status: 404 });

  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;

  try {
    return await deleteGlyph(id, env, auth.user.id, isAdminRole(auth.user.role));
  } catch (error) {
    console.error("Glyph delete failed", error);
    return new Response(null, { status: 500 });
  }
}
