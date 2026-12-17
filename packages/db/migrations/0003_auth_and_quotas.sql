-- Migration 0003: Generic SSO accounts, D1 sessions, AI daily quotas, photo EXIF metadata, and scalability indexes

PRAGMA foreign_keys = ON;

-- 1. Account moderation flag on existing users table
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
  CHECK (status IN ('active', 'suspended'));

-- 2. Generic SSO account links (Google for MVP; ready for Apple/GitHub later)
CREATE TABLE oauth_accounts (
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, provider_user_id)
);

CREATE INDEX oauth_accounts_user_id_idx ON oauth_accounts(user_id);

-- 3. Server-side sessions (cookie token stored SHA-256 hashed)
CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE INDEX sessions_user_id_idx ON sessions(user_id);
CREATE INDEX sessions_expires_at_idx ON sessions(expires_at);

-- 4. Per-user daily AI quota counter (day = 'YYYY-MM-DD' UTC)
CREATE TABLE ai_usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  PRIMARY KEY (user_id, day)
);

-- 5. Flexible photo/EXIF metadata (allowlisted JSON: camera make/model, lens, focal length, aperture, exposure, ISO)
ALTER TABLE photos ADD COLUMN metadata_json TEXT;

-- 6. Scalability indexes for D1 row-read efficiency
CREATE INDEX glyph_occurrences_label_idx ON glyph_occurrences(label);
CREATE INDEX photos_contributor_created_idx ON photos(contributor_id, created_at);
CREATE INDEX photos_status_created_idx ON photos(status, created_at DESC);
