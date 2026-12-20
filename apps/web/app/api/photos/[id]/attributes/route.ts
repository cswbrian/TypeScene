import { isFontTypeSlug } from "@/app/collect/boxes";
import { updatePhotoAttributes } from "@/lib/attributes";
import { requireAdmin } from "@/lib/auth";
import { isAllowedOrigin } from "@/lib/auth-core";
import { getAppEnv } from "@/lib/env";

const PHOTO_ID = /^[0-9a-f]{16}$/;

type AttributesBody = {
  fonts: { id: number; font_type: string }[];
  category_slugs: string[];
};

function parseAttributesBody(value: unknown): AttributesBody | null {
  if (!value || typeof value !== "object") return null;
  const body = value as { fonts?: unknown; category_slugs?: unknown };
  if (!Array.isArray(body.fonts) || !Array.isArray(body.category_slugs)) return null;
  if (!body.category_slugs.every(slug => typeof slug === "string")) return null;
  const fonts: AttributesBody["fonts"] = [];
  for (const item of body.fonts) {
    if (!item || typeof item !== "object") return null;
    const font = item as { id?: unknown; font_type?: unknown };
    if (typeof font.id !== "number" || !Number.isInteger(font.id) || typeof font.font_type !== "string") {
      return null;
    }
    fonts.push({ id: font.id, font_type: font.font_type });
  }
  return { fonts, category_slugs: body.category_slugs };
}

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const env = getAppEnv();
  if (!isAllowedOrigin(request, env.APP_ORIGIN)) return new Response(null, { status: 403 });

  const { id } = await ctx.params;
  if (!PHOTO_ID.test(id)) return new Response("找不到這張相片。", { status: 404 });

  const auth = await requireAdmin(request);
  if ("response" in auth) return auth.response;

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.startsWith("application/json")) return new Response(null, { status: 415 });

  const body = parseAttributesBody(await request.json().catch(() => null));
  if (!body) return new Response(null, { status: 400 });
  if (body.fonts.some(font => !isFontTypeSlug(font.font_type))) {
    return new Response("未知字體。", { status: 400 });
  }

  try {
    return await updatePhotoAttributes(id, body, env, auth.user.id);
  } catch (error) {
    console.error("Photo attribute update failed", error);
    return new Response(null, { status: 500 });
  }
}
