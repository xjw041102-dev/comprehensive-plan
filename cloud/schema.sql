CREATE TABLE IF NOT EXISTS plan_snapshot (
  id INTEGER PRIMARY KEY CHECK(id=1),
  revision INTEGER NOT NULL,
  body BLOB NOT NULL,
  updated TEXT NOT NULL
);

-- At most one personal connection and one proposal. Rotation forgets both.
CREATE TABLE IF NOT EXISTS plan_assistant (
  id INTEGER PRIMARY KEY CHECK(id=1),
  token_hash TEXT NOT NULL,
  scope TEXT NOT NULL CHECK(scope IN ('read','draft')),
  expires INTEGER NOT NULL,
  pending_id TEXT,
  pending TEXT,
  pending_until INTEGER,
  receipt TEXT
);

CREATE TABLE IF NOT EXISTS plan_vault (
  id INTEGER PRIMARY KEY CHECK(id=1),
  fingerprint TEXT NOT NULL
);
