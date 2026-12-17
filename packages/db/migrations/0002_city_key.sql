ALTER TABLE photos ADD COLUMN city_key TEXT;
CREATE INDEX photos_city_key_idx ON photos(city_key);
