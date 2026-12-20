-- Optional photo-level 書法家 name. Exact trimmed string is the browse key.
ALTER TABLE photos ADD COLUMN calligrapher TEXT;
CREATE INDEX IF NOT EXISTS photos_calligrapher_idx ON photos(calligrapher, id);
