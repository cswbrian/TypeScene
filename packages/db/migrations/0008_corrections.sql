-- Community edit suggestions, append-only audit log, and photo revision stamps.
-- SQLite cannot ADD COLUMN with a non-constant default, so backfill after ALTER.

ALTER TABLE photos ADD COLUMN updated_at TEXT;
UPDATE photos SET updated_at = COALESCE(published_at, created_at);

CREATE TABLE corrections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  photo_id TEXT NOT NULL REFERENCES photos(id),
  proposer_id TEXT NOT NULL REFERENCES users(id),
  payload_json TEXT NOT NULL,
  base_updated_at TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewer_id TEXT REFERENCES users(id),
  review_note TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT
);

CREATE UNIQUE INDEX corrections_one_pending_photo
  ON corrections(photo_id) WHERE status = 'pending';
CREATE INDEX corrections_proposer_created_idx ON corrections(proposer_id, created_at DESC);
CREATE INDEX corrections_status_created_idx ON corrections(status, created_at DESC);

CREATE TABLE audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL
    CHECK (action IN (
      'photo_publish', 'photo_edit', 'photo_delete', 'glyph_delete',
      'correction_approve', 'correction_reject'
    )),
  photo_id TEXT,
  occurrence_id INTEGER,
  correction_id INTEGER,
  before_json TEXT,
  after_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX audit_events_created_idx ON audit_events(created_at DESC);
CREATE INDEX audit_events_photo_created_idx ON audit_events(photo_id, created_at DESC);
CREATE INDEX audit_events_actor_created_idx ON audit_events(actor_id, created_at DESC);
