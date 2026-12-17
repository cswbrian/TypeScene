-- Migration 0004: Summary stats tables, contributor handles, and composite browse/pagination indexes

CREATE TABLE IF NOT EXISTS glyph_stats (
  label TEXT PRIMARY KEY,
  specimen_count INTEGER NOT NULL,
  cover_occurrence_id INTEGER NOT NULL,
  cover_photo_id TEXT NOT NULL,
  cover_crop_key TEXT NOT NULL,
  last_added_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS glyph_stats_popular_idx ON glyph_stats(specimen_count DESC, label);
CREATE INDEX IF NOT EXISTS glyph_stats_recent_idx ON glyph_stats(last_added_at DESC, label);

CREATE TABLE IF NOT EXISTS city_stats (
  city_key TEXT PRIMARY KEY,
  city_name TEXT NOT NULL,
  country TEXT,
  photo_count INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS city_stats_count_idx ON city_stats(photo_count DESC, city_key);

CREATE TABLE IF NOT EXISTS category_stats (
  category_id INTEGER PRIMARY KEY,
  photo_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS contributor_stats (
  contributor_id TEXT PRIMARY KEY,
  photo_count INTEGER NOT NULL
);

ALTER TABLE users ADD COLUMN handle TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_handle_idx ON users(handle);

UPDATE users
SET handle = CASE
  WHEN id = 'founder' THEN 'founder'
  ELSE 'user-' || LOWER(SUBSTR(REPLACE(id, '-', ''), 1, 8))
END
WHERE handle IS NULL;

-- Composite indexes for keyset pagination and taxonomy browse pages
CREATE INDEX IF NOT EXISTS glyph_occurrences_label_id_idx ON glyph_occurrences(label, id DESC);
CREATE INDEX IF NOT EXISTS photos_city_key_status_idx ON photos(city_key, status, published_at DESC, id);
CREATE INDEX IF NOT EXISTS photos_category_status_idx ON photos(category_id, status, published_at DESC, id);
CREATE INDEX IF NOT EXISTS photos_contributor_status_idx ON photos(contributor_id, status, published_at DESC, id);

-- Backfill summary tables from currently published photos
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
           ORDER BY CASE o.focus_rank WHEN 'primary' THEN 0 WHEN 'secondary' THEN 1 ELSE 2 END, o.id DESC
         ) AS rn
  FROM glyph_occurrences o
  JOIN photos p ON p.id = o.photo_id
  WHERE p.status = 'published'
)
WHERE rn = 1;

INSERT OR REPLACE INTO city_stats (city_key, city_name, country, photo_count)
SELECT city_key, MAX(COALESCE(city, city_key)), MAX(country), COUNT(*)
FROM photos
WHERE status = 'published' AND city_key IS NOT NULL AND city_key != ''
GROUP BY city_key;

INSERT OR REPLACE INTO category_stats (category_id, photo_count)
SELECT category_id, COUNT(*)
FROM photos
WHERE status = 'published' AND category_id IS NOT NULL
GROUP BY category_id;

INSERT OR REPLACE INTO contributor_stats (contributor_id, photo_count)
SELECT contributor_id, COUNT(*)
FROM photos
WHERE status = 'published' AND contributor_id IS NOT NULL
GROUP BY contributor_id;
