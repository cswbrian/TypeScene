import type { env } from "cloudflare:workers";

type D1 = typeof env.DB;

export type StatsSyncTarget = {
  labels?: Iterable<string>;
  cityKeys?: Iterable<string | null | undefined>;
  categoryIds?: Iterable<number | null | undefined>;
  contributorIds?: Iterable<string | null | undefined>;
  fontSlugs?: Iterable<string | null | undefined>;
};

function uniqueStrings(values?: Iterable<string | null | undefined>): string[] {
  if (!values) return [];
  const set = new Set<string>();
  for (const v of values) {
    const trimmed = v?.trim();
    if (trimmed) set.add(trimmed);
  }
  return [...set];
}

function uniqueNumbers(values?: Iterable<number | null | undefined>): number[] {
  if (!values) return [];
  const set = new Set<number>();
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v)) set.add(v);
  }
  return [...set];
}

/**
 * Build idempotent D1 statements to recompute summary rows only for affected keys.
 * Run inside the same `DB.batch(...)` after the base photo/occurrence mutations.
 */
export function buildStatsSyncStatements(DB: D1, target: StatsSyncTarget) {
  const statements = [];

  for (const label of uniqueStrings(target.labels)) {
    statements.push(
      DB.prepare("DELETE FROM glyph_stats WHERE label = ?").bind(label),
      DB.prepare(`
        INSERT INTO glyph_stats (
          label, specimen_count, cover_occurrence_id, cover_photo_id, cover_crop_key, last_added_at
        )
        SELECT label, specimen_count, occurrence_id, photo_id, r2_crop_key, last_added_at
        FROM (
          SELECT o.label,
                 o.id AS occurrence_id,
                 o.photo_id,
                 o.r2_crop_key,
                 COUNT(*) OVER (PARTITION BY o.label) AS specimen_count,
                 MAX(COALESCE(p.published_at, p.created_at)) OVER (PARTITION BY o.label) AS last_added_at,
                 ROW_NUMBER() OVER (
                   PARTITION BY o.label
                   ORDER BY CASE WHEN o.bbox_w < 64 OR o.bbox_h < 64 THEN 1 ELSE 0 END,
                            CASE o.focus_rank WHEN 'primary' THEN 0 WHEN 'secondary' THEN 1 ELSE 2 END,
                            o.id DESC
                 ) AS rn
          FROM glyph_occurrences o
          JOIN photos p ON p.id = o.photo_id
          WHERE o.label = ? AND p.status = 'published'
        )
        WHERE rn = 1
      `).bind(label),
    );
  }

  for (const cityKey of uniqueStrings(target.cityKeys)) {
    statements.push(
      DB.prepare("DELETE FROM city_stats WHERE city_key = ?").bind(cityKey),
      DB.prepare(`
        INSERT INTO city_stats (city_key, city_name, country, photo_count)
        SELECT city_key, MAX(COALESCE(city, city_key)), MAX(country), COUNT(*)
        FROM photos
        WHERE city_key = ? AND status = 'published'
        GROUP BY city_key
      `).bind(cityKey),
    );
  }

  for (const categoryId of uniqueNumbers(target.categoryIds)) {
    statements.push(
      DB.prepare("DELETE FROM category_stats WHERE category_id = ?").bind(categoryId),
      DB.prepare(`
        INSERT INTO category_stats (category_id, photo_count)
        SELECT pc.category_id, COUNT(*)
        FROM photo_categories pc
        JOIN photos p ON p.id = pc.photo_id
        WHERE pc.category_id = ? AND p.status = 'published'
        GROUP BY pc.category_id
      `).bind(categoryId),
    );
  }

  for (const fontSlug of uniqueStrings(target.fontSlugs)) {
    statements.push(
      DB.prepare("DELETE FROM font_stats WHERE font_type_slug = ?").bind(fontSlug),
      DB.prepare(`
        INSERT INTO font_stats (font_type_slug, specimen_count)
        SELECT o.font_type_slug, COUNT(*)
        FROM glyph_occurrences o
        JOIN photos p ON p.id = o.photo_id
        WHERE o.font_type_slug = ? AND p.status = 'published'
        GROUP BY o.font_type_slug
      `).bind(fontSlug),
    );
  }

  for (const contributorId of uniqueStrings(target.contributorIds)) {
    statements.push(
      DB.prepare("DELETE FROM contributor_stats WHERE contributor_id = ?").bind(contributorId),
      DB.prepare(`
        INSERT INTO contributor_stats (contributor_id, photo_count)
        SELECT contributor_id, COUNT(*)
        FROM photos
        WHERE contributor_id = ? AND status = 'published'
        GROUP BY contributor_id
      `).bind(contributorId),
    );
  }

  return statements;
}
