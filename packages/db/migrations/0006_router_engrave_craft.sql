-- 鑼機字: Hong Kong router-engraved acrylic plaque lettering
INSERT INTO categories (slug, name_en, name_zh, group_kind, sort_order) VALUES
  ('router-engrave', 'Router-engraved plaques', '鑼機字', 'craft', 11)
ON CONFLICT(slug) DO UPDATE SET
  name_en = excluded.name_en,
  name_zh = excluded.name_zh,
  group_kind = excluded.group_kind,
  sort_order = excluded.sort_order;
