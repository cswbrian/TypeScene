import { requireActiveUser } from "@/lib/auth";
import { getCorrection } from "@/lib/corrections";
import { getAppEnv } from "@/lib/env";
import { buildMediaUrl } from "@/lib/media";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireActiveUser(request);
  if ("response" in auth) return auth.response;
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 404 });
  const row = await getCorrection(getAppEnv().DB, id, auth.user);
  if (!row) return new Response(null, { status: 404 });
  return Response.json({
    id: row.id,
    photo_id: row.photo_id,
    status: row.status,
    note: row.note,
    review_note: row.review_note,
    payload: JSON.parse(row.payload_json),
    original_url: buildMediaUrl(row.r2_original_key),
    photo_status: row.photo_status,
    stale: row.photo_updated_at !== row.base_updated_at || row.photo_status !== "published",
  }, { headers: { "Cache-Control": "no-store" } });
}
