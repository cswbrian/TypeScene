-- TypeScene D1 schema — aligned with packages/schema/FIELD_MAP.md
-- Import publishes photos + glyph_occurrences only where include=true.

PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'contributor'
    CHECK (role IN ('founder', 'admin', 'contributor', 'viewer')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_zh TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE licences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  url TEXT
);

CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  contributor_id TEXT REFERENCES users(id),
  category_id INTEGER REFERENCES categories(id),
  licence_id INTEGER NOT NULL REFERENCES licences(id),
  country TEXT,
  city TEXT,
  lat REAL,
  lng REAL,
  date_photographed TEXT,
  description TEXT,
  extracted_text_raw TEXT,
  width INTEGER,
  height INTEGER,
  r2_original_key TEXT NOT NULL,
  r2_thumb_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'pending', 'published', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT
);

CREATE INDEX photos_status_idx ON photos(status);
CREATE INDEX photos_category_idx ON photos(category_id);
CREATE INDEX photos_country_city_idx ON photos(country, city);

CREATE TABLE glyphs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  character TEXT NOT NULL UNIQUE,
  search_alias TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX glyphs_character_idx ON glyphs(character);

CREATE TABLE glyph_occurrences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  glyph_id INTEGER NOT NULL REFERENCES glyphs(id),
  ocr_raw_char TEXT NOT NULL,
  label TEXT NOT NULL,
  bbox_x REAL NOT NULL,
  bbox_y REAL NOT NULL,
  bbox_w REAL NOT NULL,
  bbox_h REAL NOT NULL,
  ocr_confidence REAL,
  r2_crop_key TEXT NOT NULL,
  recognition_status TEXT NOT NULL DEFAULT 'raw'
    CHECK (recognition_status IN ('raw', 'flagged', 'corrected', 'approved')),
  focus_rank TEXT
    CHECK (focus_rank IS NULL OR focus_rank IN ('primary', 'secondary', 'noise')),
  cluster_id INTEGER,
  cluster_label TEXT,
  box_source TEXT
    CHECK (box_source IS NULL OR box_source IN ('ocr', 'vision')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX glyph_occurrences_photo_idx ON glyph_occurrences(photo_id);
CREATE INDEX glyph_occurrences_glyph_idx ON glyph_occurrences(glyph_id);

-- Seed: founder + categories + licences
INSERT INTO users (id, email, display_name, role) VALUES
  ('founder', NULL, 'Founder', 'founder');

INSERT INTO categories (slug, name_en, name_zh, sort_order) VALUES
  ('shop-signs', 'Shop signs and storefronts', '招牌店面', 1),
  ('street-signs', 'Street signs and public signage', '街道路牌', 2),
  ('posters-ads', 'Posters and advertisements', '海報廣告', 3),
  ('packaging-labels', 'Packaging and labels', '包裝標籤', 4),
  ('hand-painted', 'Hand-painted lettering', '手繪字', 5),
  ('handwriting', 'Handwriting', '手寫', 6),
  ('historical', 'Historical objects and documents', '歷史文獻', 7),
  ('other', 'Other / uncategorised', '其他／未分類', 8);

INSERT INTO licences (slug, name, url) VALUES
  ('cc-by-4.0', '創用 CC 姓名標示 4.0', 'https://creativecommons.org/licenses/by/4.0/'),
  ('cc-by-nc-4.0', '創用 CC 姓名標示—非商業性 4.0', 'https://creativecommons.org/licenses/by-nc/4.0/'),
  ('all-rights-reserved', '保留所有權利', NULL);
