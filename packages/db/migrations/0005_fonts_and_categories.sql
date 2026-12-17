-- Migration 0005: Chinese street font types, per-glyph font tagging, multi-select photo_categories, and cover quality tie-breaker

CREATE TABLE IF NOT EXISTS font_types (
  slug TEXT PRIMARY KEY,
  name_zh TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

INSERT OR REPLACE INTO font_types (slug, name_zh, name_en, sort_order) VALUES
  ('kaishu', '楷書', 'Regular / Signboard Kaishu', 1),
  ('beiwei', '北魏', 'Beiwei / Stele Script', 2),
  ('lishu', '隸書', 'Clerical Script', 3),
  ('xingcao', '行草', 'Running / Cursive Script', 4),
  ('zhuanshu', '篆書', 'Seal Script', 5),
  ('songming', '宋／明體', 'Song / Ming (Serif)', 6),
  ('heiti', '黑體', 'Hei / Gothic (Sans)', 7),
  ('yuanti', '圓體', 'Round / Monoline Tube', 8),
  ('meishuzi', '美術／裝飾字', 'Vernacular Display / Art', 9);

ALTER TABLE glyph_occurrences ADD COLUMN font_type_slug TEXT REFERENCES font_types(slug);
CREATE INDEX IF NOT EXISTS glyph_occurrences_font_id_idx ON glyph_occurrences(font_type_slug, id DESC);

CREATE TABLE IF NOT EXISTS font_stats (
  font_type_slug TEXT PRIMARY KEY,
  specimen_count INTEGER NOT NULL
);

-- Multi-select categories (Context + Craft)
ALTER TABLE categories ADD COLUMN group_kind TEXT NOT NULL DEFAULT 'context';

CREATE TABLE IF NOT EXISTS photo_categories (
  photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  PRIMARY KEY (photo_id, category_id)
);

CREATE INDEX IF NOT EXISTS photo_categories_cat_photo_idx ON photo_categories(category_id, photo_id);

INSERT INTO categories (slug, name_en, name_zh, group_kind, sort_order) VALUES
  ('shop-signs', 'Shop signs and storefronts', '招牌店面', 'context', 1),
  ('street-signs', 'Street and public signage', '街道標示', 'context', 2),
  ('architecture', 'Building names and lintels', '建築門額', 'context', 3),
  ('transit', 'Transit and vehicle lettering', '交通車身', 'context', 4),
  ('posters-print', 'Posters and printed matter', '海報印刷', 'context', 5),
  ('packaging-objects', 'Packaging and objects', '包裝器物', 'context', 6),
  ('neon', 'Neon glass tubes', '霓虹燈', 'craft', 7),
  ('lightbox-acrylic', 'Lightbox and acrylic signs', '燈箱膠牌', 'craft', 8),
  ('carved-3d', 'Carved and 3D lettering', '立體雕刻', 'craft', 9),
  ('hand-painted', 'Hand-painted and handwritten', '手寫手繪', 'craft', 10)
ON CONFLICT(slug) DO UPDATE SET
  name_en = excluded.name_en,
  name_zh = excluded.name_zh,
  group_kind = excluded.group_kind,
  sort_order = excluded.sort_order;

INSERT OR IGNORE INTO photo_categories (photo_id, category_id)
SELECT p.id, target.id
FROM photos p
JOIN categories old_cat ON old_cat.id = p.category_id
JOIN categories target ON target.slug = CASE old_cat.slug
  WHEN 'posters-ads' THEN 'posters-print'
  WHEN 'historical' THEN 'posters-print'
  WHEN 'packaging-labels' THEN 'packaging-objects'
  WHEN 'handwriting' THEN 'hand-painted'
  ELSE old_cat.slug
END
WHERE old_cat.slug != 'other';

UPDATE photos SET category_id = NULL
WHERE category_id IN (
  SELECT id FROM categories
  WHERE slug IN ('posters-ads', 'historical', 'packaging-labels', 'handwriting', 'other')
);

DELETE FROM category_stats;
DELETE FROM categories
WHERE slug IN ('posters-ads', 'historical', 'packaging-labels', 'handwriting', 'other');

INSERT INTO category_stats (category_id, photo_count)
SELECT pc.category_id, COUNT(*)
FROM photo_categories pc
JOIN photos p ON p.id = pc.photo_id
WHERE p.status = 'published'
GROUP BY pc.category_id;

-- Refresh glyph_stats cover selection to deprioritize < 64 px crops
INSERT OR REPLACE INTO glyph_stats (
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
  WHERE p.status = 'published'
)
WHERE rn = 1;
