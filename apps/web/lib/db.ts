import { env } from "cloudflare:workers";
import { buildMediaUrl } from "./media";

export type PhotoRow = {
  id: string;
  contributor_id?: string | null;
  country: string | null;
  city: string | null;
  city_key?: string | null;
  lat?: number | null;
  lng?: number | null;
  description: string | null;
  date_photographed: string | null;
  extracted_text_raw: string | null;
  width: number | null;
  height: number | null;
  metadata_json?: string | null;
  contributor_name?: string | null;
  contributor_handle?: string | null;
  calligrapher?: string | null;
  r2_original_key: string;
  r2_thumb_key: string;
  status: string;
  category_slug: string | null;
  category_name: string | null;
  category_name_en?: string | null;
  licence_slug: string | null;
};

export type OccurrenceRow = {
  id: number;
  photo_id: string;
  label: string;
  ocr_raw_char: string;
  r2_crop_key: string;
  focus_rank: string | null;
  cluster_label: string | null;
  font_type_slug?: string | null;
  font_type_name?: string | null;
  font_type_name_en?: string | null;
  calligrapher?: string | null;
  bbox_x: number;
  bbox_y: number;
  bbox_w: number;
  bbox_h: number;
};

export type GlyphSpecimen = {
  occurrence_id: number;
  photo_id: string;
  label?: string;
  contributor_id?: string | null;
  r2_crop_key: string;
  crop_w?: number | null;
  crop_h?: number | null;
  focus_rank: string | null;
  font_type_slug?: string | null;
  font_type_name?: string | null;
  font_type_name_en?: string | null;
  calligrapher?: string | null;
  city: string | null;
  city_key?: string | null;
  country: string | null;
  contributor_name?: string | null;
  contributor_handle?: string | null;
};

function mediaUrl(key: string): string {
  if (process.env.NODE_ENV === "development") {
    return buildMediaUrl(key);
  }
  const e = env as { MEDIA_BASE_URL?: string };
  return buildMediaUrl(key, e.MEDIA_BASE_URL);
}

export function thumbUrl(photo: Pick<PhotoRow, "r2_thumb_key">): string {
  return mediaUrl(photo.r2_thumb_key);
}

export function originalUrl(photo: Pick<PhotoRow, "r2_original_key">): string {
  return mediaUrl(photo.r2_original_key);
}

export function cropUrl(occ: Pick<OccurrenceRow, "r2_crop_key">): string {
  return mediaUrl(occ.r2_crop_key);
}

export async function getPhoto(id: string): Promise<PhotoRow | null> {
  const row = await env.DB.prepare(
    `
    SELECT p.id, p.contributor_id, p.country, p.city, p.city_key, p.lat, p.lng, p.description, p.date_photographed,
           p.calligrapher, p.extracted_text_raw, p.width, p.height, p.metadata_json,
           p.r2_original_key, p.r2_thumb_key, p.status,
           u.display_name AS contributor_name, u.handle AS contributor_handle,
           c.slug AS category_slug, c.name_zh AS category_name, c.name_en AS category_name_en, l.slug AS licence_slug
    FROM photos p
    LEFT JOIN users u ON u.id = p.contributor_id
    LEFT JOIN categories c ON c.id = p.category_id
    JOIN licences l ON l.id = p.licence_id
    WHERE p.id = ? AND p.status = 'published'
    `,
  )
    .bind(id)
    .first<PhotoRow>();
  return row ?? null;
}

export async function listOccurrences(photoId: string): Promise<OccurrenceRow[]> {
  const res = await env.DB.prepare(
    `
    SELECT o.id, o.photo_id, o.label, o.ocr_raw_char, o.r2_crop_key, o.focus_rank, o.cluster_label,
           o.font_type_slug, ft.name_zh AS font_type_name, ft.name_en AS font_type_name_en, p.calligrapher,
           o.bbox_x, o.bbox_y, o.bbox_w, o.bbox_h
    FROM glyph_occurrences o
    JOIN photos p ON p.id = o.photo_id
    LEFT JOIN font_types ft ON ft.slug = o.font_type_slug
    WHERE o.photo_id = ?
    ORDER BY CASE o.focus_rank WHEN 'primary' THEN 0 WHEN 'secondary' THEN 1 ELSE 2 END, o.id
    `,
  )
    .bind(photoId)
    .all<OccurrenceRow>();
  return res.results ?? [];
}

export async function listPhotoCategories(photoId: string): Promise<{ slug: string; name_zh: string; name_en: string }[]> {
  const res = await env.DB.prepare(
    `
    SELECT c.slug, c.name_zh, c.name_en
    FROM photo_categories pc
    JOIN categories c ON c.id = pc.category_id
    WHERE pc.photo_id = ?
    ORDER BY c.sort_order
    `,
  )
    .bind(photoId)
    .all<{ slug: string; name_zh: string; name_en: string }>();
  return res.results ?? [];
}

export async function listGlyphSpecimens(
  character: string,
  options: { afterId?: number | null; limit?: number } = {},
): Promise<{ items: GlyphSpecimen[]; nextAfterId: number | null }> {
  const limit = Math.min(Math.max(options.limit ?? 48, 1), 100);
  const afterId = options.afterId ?? null;
  const res = await env.DB.prepare(
    `
    SELECT o.id AS occurrence_id, o.photo_id, o.label, p.contributor_id, o.r2_crop_key, o.focus_rank,
           o.bbox_w AS crop_w, o.bbox_h AS crop_h,
           o.font_type_slug, ft.name_zh AS font_type_name, ft.name_en AS font_type_name_en, p.calligrapher,
           p.city, p.city_key, p.country, u.display_name AS contributor_name, u.handle AS contributor_handle
    FROM glyph_occurrences o
    JOIN photos p ON p.id = o.photo_id
    LEFT JOIN users u ON u.id = p.contributor_id
    LEFT JOIN font_types ft ON ft.slug = o.font_type_slug
    WHERE o.label = ? AND p.status = 'published' AND (? IS NULL OR o.id < ?)
    ORDER BY o.id DESC
    LIMIT ?
    `,
  )
    .bind(character, afterId, afterId, limit + 1)
    .all<GlyphSpecimen>();
  const rows = res.results ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return {
    items,
    nextAfterId: hasMore && items.length > 0 ? items[items.length - 1].occurrence_id : null,
  };
}

export type WallSort = "recent" | "popular";

export type WallGlyph = {
  label: string;
  specimen_count: number;
  occurrence_id: number;
  photo_id: string;
  r2_crop_key: string;
  last_added_at: string;
  crop_w: number | null;
  crop_h: number | null;
};

export async function getGlyphStat(character: string): Promise<WallGlyph | null> {
  const row = await env.DB.prepare(
    `
    SELECT gs.label, gs.specimen_count, gs.cover_occurrence_id AS occurrence_id,
           gs.cover_photo_id AS photo_id, gs.cover_crop_key AS r2_crop_key, gs.last_added_at,
           o.bbox_w AS crop_w, o.bbox_h AS crop_h
    FROM glyph_stats gs
    LEFT JOIN glyph_occurrences o ON o.id = gs.cover_occurrence_id
    WHERE gs.label = ?
    `,
  )
    .bind(character)
    .first<WallGlyph>();
  return row ?? null;
}

export async function getWallTotals(): Promise<{ glyphCount: number; specimenCount: number }> {
  const row = await env.DB.prepare(
    "SELECT COUNT(*) AS glyph_count, COALESCE(SUM(specimen_count), 0) AS specimen_count FROM glyph_stats",
  ).first<{ glyph_count: number; specimen_count: number }>();
  return {
    glyphCount: Number(row?.glyph_count ?? 0),
    specimenCount: Number(row?.specimen_count ?? 0),
  };
}

export async function listWallPage(options: {
  sort?: WallSort;
  cursor?: string | null;
  limit?: number;
} = {}): Promise<{ items: WallGlyph[]; nextCursor: string | null }> {
  const sort: WallSort = options.sort === "recent" ? "recent" : "popular";
  const limit = Math.min(Math.max(options.limit ?? 60, 1), 100);
  const cursor = options.cursor?.trim() || null;

  let rows: WallGlyph[] = [];
  if (sort === "popular") {
    let cursorCount: number | null = null;
    let cursorLabel: string | null = null;
    if (cursor) {
      const sep = cursor.indexOf(":");
      if (sep > 0) {
        const parsed = Number(cursor.slice(0, sep));
        const label = cursor.slice(sep + 1);
        if (Number.isSafeInteger(parsed) && parsed >= 0 && label) {
          cursorCount = parsed;
          cursorLabel = label;
        }
      }
    }
    const res = await env.DB.prepare(
      `
      SELECT gs.label, gs.specimen_count, gs.cover_occurrence_id AS occurrence_id,
             gs.cover_photo_id AS photo_id, gs.cover_crop_key AS r2_crop_key, gs.last_added_at,
             o.bbox_w AS crop_w, o.bbox_h AS crop_h
      FROM glyph_stats gs
      LEFT JOIN glyph_occurrences o ON o.id = gs.cover_occurrence_id
      WHERE (? IS NULL OR gs.specimen_count < ? OR (gs.specimen_count = ? AND gs.label > ?))
      ORDER BY gs.specimen_count DESC, gs.label ASC
      LIMIT ?
      `,
    )
      .bind(cursorCount, cursorCount, cursorCount, cursorLabel, limit + 1)
      .all<WallGlyph>();
    rows = res.results ?? [];
  } else {
    let cursorDate: string | null = null;
    let cursorLabel: string | null = null;
    if (cursor) {
      const sep = cursor.indexOf("|");
      if (sep > 0) {
        const date = cursor.slice(0, sep);
        const label = cursor.slice(sep + 1);
        if (date && label) {
          cursorDate = date;
          cursorLabel = label;
        }
      }
    }
    const res = await env.DB.prepare(
      `
      SELECT gs.label, gs.specimen_count, gs.cover_occurrence_id AS occurrence_id,
             gs.cover_photo_id AS photo_id, gs.cover_crop_key AS r2_crop_key, gs.last_added_at,
             o.bbox_w AS crop_w, o.bbox_h AS crop_h
      FROM glyph_stats gs
      LEFT JOIN glyph_occurrences o ON o.id = gs.cover_occurrence_id
      WHERE (? IS NULL OR gs.last_added_at < ? OR (gs.last_added_at = ? AND gs.label > ?))
      ORDER BY gs.last_added_at DESC, gs.label ASC
      LIMIT ?
      `,
    )
      .bind(cursorDate, cursorDate, cursorDate, cursorLabel, limit + 1)
      .all<WallGlyph>();
    rows = res.results ?? [];
  }

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  const nextCursor = hasMore && last
    ? (sort === "popular" ? `${last.specimen_count}:${last.label}` : `${last.last_added_at}|${last.label}`)
    : null;
  return { items, nextCursor };
}

export async function findGlyphStatsByLabels(labels: string[]): Promise<WallGlyph[]> {
  const unique = [...new Set(labels.filter(Boolean))].slice(0, 20);
  if (unique.length === 0) return [];
  const placeholders = unique.map(() => "?").join(", ");
  const res = await env.DB.prepare(
    `
    SELECT gs.label, gs.specimen_count, gs.cover_occurrence_id AS occurrence_id,
           gs.cover_photo_id AS photo_id, gs.cover_crop_key AS r2_crop_key, gs.last_added_at,
           o.bbox_w AS crop_w, o.bbox_h AS crop_h
    FROM glyph_stats gs
    LEFT JOIN glyph_occurrences o ON o.id = gs.cover_occurrence_id
    WHERE gs.label IN (${placeholders})
    `,
  )
    .bind(...unique)
    .all<WallGlyph>();
  const byLabel = new Map((res.results ?? []).map(r => [r.label, r]));
  return unique.map(l => byLabel.get(l)).filter((r): r is WallGlyph => Boolean(r));
}

export async function listCategories(): Promise<{ slug: string; name_zh: string; name_en: string; group_kind: string }[]> {
  const res = await env.DB.prepare(
    `SELECT slug, name_zh, name_en, group_kind FROM categories ORDER BY sort_order`,
  ).all<{ slug: string; name_zh: string; name_en: string; group_kind: string }>();
  return res.results ?? [];
}

export type FontTypeOption = {
  slug: string;
  name_zh: string;
  name_en: string;
};

export async function listFontTypes(): Promise<FontTypeOption[]> {
  const res = await env.DB.prepare(
    `SELECT slug, name_zh, name_en FROM font_types ORDER BY sort_order`,
  ).all<FontTypeOption>();
  return res.results ?? [];
}

export async function listCalligrapherNames(): Promise<string[]> {
  const res = await env.DB.prepare(
    `
    SELECT DISTINCT calligrapher
    FROM photos
    WHERE status = 'published' AND calligrapher IS NOT NULL AND calligrapher != ''
    ORDER BY calligrapher
    `,
  ).all<{ calligrapher: string }>();
  return (res.results ?? []).map(r => r.calligrapher);
}

export type FontStat = FontTypeOption & {
  specimen_count: number;
};

export async function listFontStats(): Promise<FontStat[]> {
  const res = await env.DB.prepare(
    `
    SELECT ft.slug, ft.name_zh, ft.name_en, COALESCE(fs.specimen_count, 0) AS specimen_count
    FROM font_types ft
    LEFT JOIN font_stats fs ON fs.font_type_slug = ft.slug
    ORDER BY ft.sort_order
    `,
  ).all<FontStat>();
  return res.results ?? [];
}

export async function getFontStatBySlug(slug: string): Promise<FontStat | null> {
  const row = await env.DB.prepare(
    `
    SELECT ft.slug, ft.name_zh, ft.name_en, COALESCE(fs.specimen_count, 0) AS specimen_count
    FROM font_types ft
    LEFT JOIN font_stats fs ON fs.font_type_slug = ft.slug
    WHERE ft.slug = ?
    `,
  )
    .bind(slug)
    .first<FontStat>();
  return row ?? null;
}

export async function listSpecimensByFont(
  fontSlug: string,
  options: { afterId?: number | null; limit?: number } = {},
): Promise<{ items: GlyphSpecimen[]; nextAfterId: number | null }> {
  const limit = Math.min(Math.max(options.limit ?? 48, 1), 100);
  const afterId = options.afterId ?? null;
  const res = await env.DB.prepare(
    `
    SELECT o.id AS occurrence_id, o.photo_id, o.label, p.contributor_id, o.r2_crop_key, o.focus_rank,
           o.bbox_w AS crop_w, o.bbox_h AS crop_h,
           o.font_type_slug, ft.name_zh AS font_type_name, ft.name_en AS font_type_name_en, p.calligrapher,
           p.city, p.city_key, p.country, u.display_name AS contributor_name, u.handle AS contributor_handle
    FROM glyph_occurrences o
    JOIN photos p ON p.id = o.photo_id
    LEFT JOIN users u ON u.id = p.contributor_id
    LEFT JOIN font_types ft ON ft.slug = o.font_type_slug
    WHERE o.font_type_slug = ? AND p.status = 'published' AND (? IS NULL OR o.id < ?)
    ORDER BY o.id DESC
    LIMIT ?
    `,
  )
    .bind(fontSlug, afterId, afterId, limit + 1)
    .all<GlyphSpecimen>();
  const rows = res.results ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return {
    items,
    nextAfterId: hasMore && items.length > 0 ? items[items.length - 1].occurrence_id : null,
  };
}

export async function getCalligrapherStat(name: string): Promise<{ name: string; specimen_count: number } | null> {
  const row = await env.DB.prepare(
    `
    SELECT p.calligrapher AS name, COUNT(*) AS specimen_count
    FROM glyph_occurrences o
    JOIN photos p ON p.id = o.photo_id
    WHERE p.calligrapher = ? AND p.status = 'published'
    GROUP BY p.calligrapher
    `,
  )
    .bind(name)
    .first<{ name: string; specimen_count: number }>();
  return row ?? null;
}

export async function listSpecimensByCalligrapher(
  name: string,
  options: { afterId?: number | null; limit?: number } = {},
): Promise<{ items: GlyphSpecimen[]; nextAfterId: number | null }> {
  const limit = Math.min(Math.max(options.limit ?? 48, 1), 100);
  const afterId = options.afterId ?? null;
  const res = await env.DB.prepare(
    `
    SELECT o.id AS occurrence_id, o.photo_id, o.label, p.contributor_id, o.r2_crop_key, o.focus_rank,
           o.bbox_w AS crop_w, o.bbox_h AS crop_h,
           o.font_type_slug, ft.name_zh AS font_type_name, ft.name_en AS font_type_name_en, p.calligrapher,
           p.city, p.city_key, p.country, u.display_name AS contributor_name, u.handle AS contributor_handle
    FROM glyph_occurrences o
    JOIN photos p ON p.id = o.photo_id
    LEFT JOIN users u ON u.id = p.contributor_id
    LEFT JOIN font_types ft ON ft.slug = o.font_type_slug
    WHERE p.calligrapher = ? AND p.status = 'published' AND (? IS NULL OR o.id < ?)
    ORDER BY o.id DESC
    LIMIT ?
    `,
  )
    .bind(name, afterId, afterId, limit + 1)
    .all<GlyphSpecimen>();
  const rows = res.results ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return {
    items,
    nextAfterId: hasMore && items.length > 0 ? items[items.length - 1].occurrence_id : null,
  };
}

export type CityStat = {
  city_key: string;
  city_name: string;
  country: string | null;
  photo_count: number;
};

export async function listCityStats(): Promise<CityStat[]> {
  const res = await env.DB.prepare(
    "SELECT city_key, city_name, country, photo_count FROM city_stats ORDER BY photo_count DESC, city_key ASC",
  ).all<CityStat>();
  return res.results ?? [];
}

export async function getCityStat(cityKey: string): Promise<CityStat | null> {
  const row = await env.DB.prepare(
    "SELECT city_key, city_name, country, photo_count FROM city_stats WHERE city_key = ?",
  )
    .bind(cityKey)
    .first<CityStat>();
  return row ?? null;
}

export type CategoryStat = {
  id: number;
  slug: string;
  name_zh: string;
  name_en: string;
  group_kind: string;
  photo_count: number;
};

export async function listCategoryStats(): Promise<CategoryStat[]> {
  const res = await env.DB.prepare(
    `
    SELECT c.id, c.slug, c.name_zh, c.name_en, c.group_kind, COALESCE(cs.photo_count, 0) AS photo_count
    FROM categories c
    LEFT JOIN category_stats cs ON cs.category_id = c.id
    ORDER BY c.sort_order
    `,
  ).all<CategoryStat>();
  return res.results ?? [];
}

export async function getCategoryStatBySlug(slug: string): Promise<CategoryStat | null> {
  const row = await env.DB.prepare(
    `
    SELECT c.id, c.slug, c.name_zh, c.name_en, c.group_kind, COALESCE(cs.photo_count, 0) AS photo_count
    FROM categories c
    LEFT JOIN category_stats cs ON cs.category_id = c.id
    WHERE c.slug = ?
    `,
  )
    .bind(slug)
    .first<CategoryStat>();
  return row ?? null;
}

export type ContributorStat = {
  id: string;
  handle: string;
  display_name: string;
  photo_count: number;
};

export async function getContributorStatByHandle(handle: string): Promise<ContributorStat | null> {
  const row = await env.DB.prepare(
    `
    SELECT u.id, u.handle, u.display_name, COALESCE(cs.photo_count, 0) AS photo_count
    FROM users u
    LEFT JOIN contributor_stats cs ON cs.contributor_id = u.id
    WHERE u.handle = ? AND u.status = 'active'
    `,
  )
    .bind(handle)
    .first<ContributorStat>();
  return row ?? null;
}

export type PhotoSummary = {
  id: string;
  city: string | null;
  city_key: string | null;
  country: string | null;
  date_photographed: string | null;
  r2_thumb_key: string;
  width: number | null;
  height: number | null;
  published_at: string;
  contributor_name: string | null;
  contributor_handle: string | null;
  category_slug: string | null;
  category_name: string | null;
  category_name_en: string | null;
};

export async function listPhotosByFilter(
  filter: { cityKey?: string; categoryId?: number; contributorId?: string },
  options: { cursor?: string | null; limit?: number } = {},
): Promise<{ items: PhotoSummary[]; nextCursor: string | null }> {
  const limit = Math.min(Math.max(options.limit ?? 36, 1), 60);
  let whereClause = "";
  let whereVal: string | number = "";
  if (filter.cityKey) {
    whereClause = "p.city_key = ?";
    whereVal = filter.cityKey;
  } else if (filter.categoryId != null) {
    whereClause = "EXISTS (SELECT 1 FROM photo_categories pc WHERE pc.photo_id = p.id AND pc.category_id = ?)";
    whereVal = filter.categoryId;
  } else if (filter.contributorId) {
    whereClause = "p.contributor_id = ?";
    whereVal = filter.contributorId;
  } else {
    return { items: [], nextCursor: null };
  }

  let cursorDate: string | null = null;
  let cursorId: string | null = null;
  if (options.cursor) {
    const sep = options.cursor.indexOf("|");
    if (sep > 0) {
      cursorDate = options.cursor.slice(0, sep);
      cursorId = options.cursor.slice(sep + 1);
    }
  }

  const res = await env.DB.prepare(
    `
    SELECT p.id, p.city, p.city_key, p.country, p.date_photographed,
           p.r2_thumb_key, p.width, p.height, p.published_at,
           u.display_name AS contributor_name, u.handle AS contributor_handle,
           c.slug AS category_slug,
           COALESCE(
             (
               SELECT GROUP_CONCAT(name_zh, ' · ')
               FROM (
                 SELECT c2.name_zh
                 FROM photo_categories pc2
                 JOIN categories c2 ON c2.id = pc2.category_id
                 WHERE pc2.photo_id = p.id
                 ORDER BY c2.sort_order
               )
             ),
             c.name_zh
           ) AS category_name,
           COALESCE(
             (
               SELECT GROUP_CONCAT(name_en, ' · ')
               FROM (
                 SELECT c2.name_en
                 FROM photo_categories pc2
                 JOIN categories c2 ON c2.id = pc2.category_id
                 WHERE pc2.photo_id = p.id
                 ORDER BY c2.sort_order
               )
             ),
             c.name_en
           ) AS category_name_en
    FROM photos p
    LEFT JOIN users u ON u.id = p.contributor_id
    LEFT JOIN categories c ON c.id = p.category_id
    WHERE ${whereClause} AND p.status = 'published'
      AND (? IS NULL OR p.published_at < ? OR (p.published_at = ? AND p.id < ?))
    ORDER BY p.published_at DESC, p.id DESC
    LIMIT ?
    `,
  )
    .bind(whereVal, cursorDate, cursorDate, cursorDate, cursorId, limit + 1)
    .all<PhotoSummary>();

  const rows = res.results ?? [];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  const nextCursor = hasMore && last ? `${last.published_at}|${last.id}` : null;
  return { items, nextCursor };
}

export type MapPhotoRow = {
  id: string;
  lat: number;
  lng: number;
  r2_thumb_key: string;
  city: string | null;
  city_key: string | null;
};

export type MapClusterRow = {
  lat: number;
  lng: number;
  count: number;
};

export type MapCityRow = {
  city: string | null;
  city_key: string | null;
  count: number;
  center_lat: number;
  center_lng: number;
  min_lat: number;
  min_lng: number;
  max_lat: number;
  max_lng: number;
};

const MAX_MAP_CLUSTERS = 5000;

function mapClusterCellSize(zoom: number): number {
  if (zoom < 3) return 4;
  if (zoom < 5) return 2;
  if (zoom < 7) return 1;
  if (zoom < 9) return 0.5;
  return 0.25;
}

export async function listMapClusters(zoom = 8): Promise<MapClusterRow[]> {
  const cellSize = mapClusterCellSize(Math.max(0, Math.min(22, zoom)));
  const res = await env.DB.prepare(
    `
    SELECT AVG(lat) AS lat, AVG(lng) AS lng, COUNT(*) AS count
    FROM photos
    WHERE status = 'published' AND lat IS NOT NULL AND lng IS NOT NULL
    GROUP BY CAST((lat + 90.0) / ? AS INTEGER), CAST((lng + 180.0) / ? AS INTEGER)
    ORDER BY count DESC
    LIMIT ?
    `,
  ).bind(cellSize, cellSize, MAX_MAP_CLUSTERS).all<MapClusterRow>();
  return res.results ?? [];
}

export async function listMapCities(): Promise<MapCityRow[]> {
  const res = await env.DB.prepare(
    `
    SELECT MAX(city) AS city, MAX(city_key) AS city_key, COUNT(*) AS count,
           AVG(lat) AS center_lat, AVG(lng) AS center_lng,
           MIN(lat) AS min_lat, MIN(lng) AS min_lng,
           MAX(lat) AS max_lat, MAX(lng) AS max_lng
    FROM photos
    WHERE status = 'published' AND lat IS NOT NULL AND lng IS NOT NULL
      AND COALESCE(NULLIF(city_key, ''), NULLIF(city, '')) IS NOT NULL
    GROUP BY COALESCE(NULLIF(city_key, ''), city)
    ORDER BY count DESC
    `,
  ).all<MapCityRow>();
  return res.results ?? [];
}

export async function listMapPhotosInBounds(bounds: {
  west: number;
  south: number;
  east: number;
  north: number;
  limit?: number;
}): Promise<MapPhotoRow[]> {
  const limit = Math.min(Math.max(Math.floor(bounds.limit ?? 80), 1), 100);
  const longitudeClause = bounds.west <= bounds.east
    ? "lng BETWEEN ? AND ?"
    : "(lng >= ? OR lng <= ?)";
  const res = await env.DB.prepare(
    `
    SELECT id, lat, lng, r2_thumb_key, city, city_key
    FROM photos
    WHERE status = 'published' AND lat IS NOT NULL AND lng IS NOT NULL
      AND lat BETWEEN ? AND ? AND ${longitudeClause}
    ORDER BY published_at DESC, id DESC
    LIMIT ?
    `,
  ).bind(bounds.south, bounds.north, bounds.west, bounds.east, limit).all<MapPhotoRow>();
  return res.results ?? [];
}

// --- Browse index previews -------------------------------------------------

export type PreviewImage = { src: string; width: number | null; height: number | null };

type PreviewRow = { k: string; w: number | null; h: number | null };

const PREVIEW_SQL = {
  font: `SELECT o.r2_crop_key AS k, o.bbox_w AS w, o.bbox_h AS h
         FROM glyph_occurrences o JOIN photos p ON p.id = o.photo_id
         WHERE o.font_type_slug = ? AND p.status = 'published'
         ORDER BY o.id DESC LIMIT ?`,
  calligrapher: `SELECT o.r2_crop_key AS k, o.bbox_w AS w, o.bbox_h AS h
         FROM photos p JOIN glyph_occurrences o ON o.photo_id = p.id
         WHERE p.calligrapher = ? AND p.status = 'published'
         ORDER BY p.id DESC, o.id DESC LIMIT ?`,
  city: `SELECT r2_thumb_key AS k, width AS w, height AS h
         FROM photos WHERE city_key = ? AND status = 'published'
         ORDER BY published_at DESC, id LIMIT ?`,
  category: `SELECT p.r2_thumb_key AS k, p.width AS w, p.height AS h
         FROM photo_categories pc JOIN photos p ON p.id = pc.photo_id
         WHERE pc.category_id = ? AND p.status = 'published'
         ORDER BY p.published_at DESC, p.id LIMIT ?`,
  contributor: `SELECT r2_thumb_key AS k, width AS w, height AS h
         FROM photos WHERE contributor_id = ? AND status = 'published'
         ORDER BY published_at DESC, id LIMIT ?`,
} as const;

/**
 * A few recent images per group for index cards. One indexed LIMIT query per
 * group, sent as a single D1 batch, so cost tracks the number of cards rather
 * than the size of the archive.
 */
export async function listPreviews(
  kind: keyof typeof PREVIEW_SQL,
  keys: (string | number)[],
  perGroup = 4,
): Promise<Map<string | number, PreviewImage[]>> {
  const out = new Map<string | number, PreviewImage[]>();
  if (keys.length === 0) return out;
  const stmt = env.DB.prepare(PREVIEW_SQL[kind]);
  const results = await env.DB.batch<PreviewRow>(keys.map((key) => stmt.bind(key, perGroup)));
  const isCrop = kind === "font" || kind === "calligrapher";
  keys.forEach((key, i) => {
    out.set(
      key,
      (results[i]?.results ?? []).map((r) => ({
        src: isCrop ? cropUrl({ r2_crop_key: r.k }) : thumbUrl({ r2_thumb_key: r.k }),
        width: r.w ?? null,
        height: r.h ?? null,
      })),
    );
  });
  return out;
}

export type CalligrapherStat = { name: string; specimen_count: number };

export async function listCalligrapherStats(): Promise<CalligrapherStat[]> {
  const res = await env.DB.prepare(
    `
    SELECT p.calligrapher AS name, COUNT(*) AS specimen_count
    FROM photos p
    JOIN glyph_occurrences o ON o.photo_id = p.id
    WHERE p.status = 'published' AND p.calligrapher IS NOT NULL AND p.calligrapher != ''
    GROUP BY p.calligrapher
    ORDER BY specimen_count DESC, name ASC
    LIMIT 500
    `,
  ).all<CalligrapherStat>();
  return res.results ?? [];
}

export async function listContributorStats(): Promise<ContributorStat[]> {
  const res = await env.DB.prepare(
    `
    SELECT u.id, u.handle, u.display_name, cs.photo_count
    FROM contributor_stats cs
    JOIN users u ON u.id = cs.contributor_id
    WHERE u.status = 'active' AND u.handle IS NOT NULL AND cs.photo_count > 0
    ORDER BY cs.photo_count DESC, u.display_name ASC
    LIMIT 500
    `,
  ).all<ContributorStat>();
  return res.results ?? [];
}
