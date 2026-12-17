import { requireAdmin } from "@/lib/auth";
import { getAppEnv } from "@/lib/env";
import { buildMediaUrl } from "@/lib/media";
import { photoNeedsRescan } from "@/lib/rescan";

type PhotoRow = {
  id: string;
  width: number | null;
  height: number | null;
  r2_original_key: string;
};

type OccurrenceRow = {
  id: number;
  photo_id: string;
  label: string;
  bbox_x: number;
  bbox_y: number;
  bbox_w: number;
  bbox_h: number;
  font_type_slug: string | null;
};

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ("response" in auth) return auth.response;

  const env = getAppEnv();
  const all = new URL(request.url).searchParams.get("all") === "1";
  const { DB } = env;

  const [craftRes, photoRes, occRes, catRes] = await Promise.all([
    DB.prepare("SELECT slug FROM categories WHERE group_kind = 'craft'").all<{ slug: string }>(),
    DB.prepare(
      "SELECT id, width, height, r2_original_key FROM photos WHERE status = 'published' ORDER BY id",
    ).all<PhotoRow>(),
    DB.prepare(
      `SELECT o.id, o.photo_id, o.label, o.bbox_x, o.bbox_y, o.bbox_w, o.bbox_h, o.font_type_slug
       FROM glyph_occurrences o
       JOIN photos p ON p.id = o.photo_id
       WHERE p.status = 'published'
       ORDER BY o.id`,
    ).all<OccurrenceRow>(),
    DB.prepare(
      `SELECT pc.photo_id, c.slug
       FROM photo_categories pc
       JOIN categories c ON c.id = pc.category_id
       JOIN photos p ON p.id = pc.photo_id
       WHERE p.status = 'published'
       ORDER BY c.sort_order, c.id`,
    ).all<{ photo_id: string; slug: string }>(),
  ]);

  const craftSlugs = (craftRes.results ?? []).map(row => row.slug);
  const categories = new Map<string, string[]>();
  for (const row of catRes.results ?? []) {
    const slugs = categories.get(row.photo_id);
    if (slugs) slugs.push(row.slug);
    else categories.set(row.photo_id, [row.slug]);
  }
  const occurrences = new Map<string, OccurrenceRow[]>();
  for (const row of occRes.results ?? []) {
    const rows = occurrences.get(row.photo_id);
    if (rows) rows.push(row);
    else occurrences.set(row.photo_id, [row]);
  }

  const photos = [];
  for (const photo of photoRes.results ?? []) {
    const categorySlugs = categories.get(photo.id) ?? [];
    const occs = occurrences.get(photo.id) ?? [];
    if (
      !all &&
      !photoNeedsRescan({
        fonts: occs.map(row => row.font_type_slug),
        categories: categorySlugs,
        craftSlugs,
      })
    ) {
      continue;
    }
    photos.push({
      id: photo.id,
      width: photo.width,
      height: photo.height,
      original_url: buildMediaUrl(photo.r2_original_key, env.MEDIA_BASE_URL),
      category_slugs: categorySlugs,
      occurrences: occs.map(row => ({
        id: row.id,
        label: row.label,
        bbox: [row.bbox_x, row.bbox_y, row.bbox_w, row.bbox_h],
        font_type: row.font_type_slug,
      })),
    });
  }

  return Response.json({ photos }, { headers: { "Cache-Control": "no-store" } });
}
