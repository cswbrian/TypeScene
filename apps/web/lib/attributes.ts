import type { env } from "cloudflare:workers";
import { isFontTypeSlug } from "@/app/collect/boxes";
import { purgePublicPaths } from "@/lib/cache";
import { getAppEnv } from "@/lib/env";
import { buildStatsSyncStatements } from "@/lib/stats";

type Archive = Pick<typeof env, "DB">;

export async function updatePhotoAttributes(
  photoId: string,
  input: { fonts: { id: number; font_type: string }[]; category_slugs: string[] },
  { DB }: Archive,
) {
  const photo = await DB.prepare("SELECT id, category_id, status FROM photos WHERE id = ?")
    .bind(photoId)
    .first<{ id: string; category_id: number | null; status: string }>();
  if (!photo || photo.status === "rejected") {
    return new Response("找不到這張相片。", { status: 404 });
  }

  const [occRes, catRes] = await Promise.all([
    DB.prepare("SELECT id, font_type_slug, label FROM glyph_occurrences WHERE photo_id = ?")
      .bind(photoId)
      .all<{ id: number; font_type_slug: string | null; label: string }>(),
    DB.prepare(
      `SELECT c.id, c.slug, c.sort_order
       FROM photo_categories pc
       JOIN categories c ON c.id = pc.category_id
       WHERE pc.photo_id = ?`,
    )
      .bind(photoId)
      .all<{ id: number; slug: string; sort_order: number }>(),
  ]);

  const occurrences = new Map((occRes.results ?? []).map(row => [row.id, row]));
  const existing = catRes.results ?? [];
  const fontUpdates: { id: number; font_type: string; previous: string | null; label: string }[] = [];
  const seen = new Set<number>();
  for (const font of input.fonts) {
    if (!isFontTypeSlug(font.font_type)) return new Response("未知字體。", { status: 400 });
    const occurrence = occurrences.get(font.id);
    if (!occurrence || seen.has(font.id)) continue;
    seen.add(font.id);
    fontUpdates.push({
      id: font.id,
      font_type: font.font_type,
      previous: occurrence.font_type_slug,
      label: occurrence.label,
    });
  }

  const requested = [...new Set(input.category_slugs.map(slug => slug.trim()).filter(Boolean))];
  const resolved: { id: number; slug: string; sort_order: number }[] = [];
  if (requested.length) {
    const rows = await DB.prepare(
      `SELECT id, slug, sort_order FROM categories WHERE slug IN (${requested.map(() => "?").join(", ")})`,
    )
      .bind(...requested)
      .all<{ id: number; slug: string; sort_order: number }>();
    const bySlug = new Map((rows.results ?? []).map(row => [row.slug, row]));
    for (const slug of requested) {
      const row = bySlug.get(slug);
      if (!row) return new Response("未知分類。", { status: 400 });
      resolved.push(row);
    }
  }

  const existingIds = new Set(existing.map(cat => cat.id));
  const inserted = resolved.filter(cat => !existingIds.has(cat.id));
  const merged = [...existing, ...inserted].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);

  const statements = [
    ...fontUpdates.map(font =>
      DB.prepare(
        `UPDATE glyph_occurrences
         SET font_type_slug = ?
         WHERE id = ? AND photo_id = ? AND (font_type_slug IS NULL OR font_type_slug = '')`,
      ).bind(font.font_type, font.id, photoId),
    ),
    ...inserted.map(cat =>
      DB.prepare("INSERT OR IGNORE INTO photo_categories (photo_id, category_id) VALUES (?, ?)").bind(photoId, cat.id),
    ),
    ...(photo.category_id == null && merged.length
      ? [DB.prepare("UPDATE photos SET category_id = ? WHERE id = ? AND category_id IS NULL").bind(merged[0].id, photoId)]
      : []),
    ...buildStatsSyncStatements(DB, {
      fontSlugs: fontUpdates.flatMap(font => [font.previous, font.font_type]),
      categoryIds: [photo.category_id, ...existing.map(cat => cat.id), ...inserted.map(cat => cat.id)],
    }),
  ];

  const results = statements.length ? await DB.batch(statements) : [];
  const fontsUpdated = results
    .slice(0, fontUpdates.length)
    .reduce((sum, result) => sum + (result.meta?.changes ?? 0), 0);

  const fontSlugs = [
    ...new Set(fontUpdates.flatMap(font => [font.previous, font.font_type]).filter((slug): slug is string => !!slug)),
  ];
  const categorySlugs = [...new Set([...existing.map(cat => cat.slug), ...resolved.map(cat => cat.slug)])];
  const glyphPaths = [...new Set(fontUpdates.map(font => font.label))].map(
    label => `/glyphs/${encodeURIComponent(label)}`,
  );
  await purgePublicPaths(getAppEnv().APP_ORIGIN, [
    `/photos/${photoId}`,
    ...glyphPaths,
    "/fonts",
    ...fontSlugs.map(slug => `/fonts/${slug}`),
    "/categories",
    ...categorySlugs.map(slug => `/categories/${slug}`),
    "/",
  ]);

  return Response.json({ id: photoId, fonts_updated: fontsUpdated, categories: merged.map(cat => cat.slug) });
}
