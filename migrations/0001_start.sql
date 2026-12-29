CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;

CREATE TABLE teams (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  group_name TEXT NOT NULL,
  -- JSON list of player names, spelled in full.
  squad TEXT NOT NULL DEFAULT '[]'
) STRICT;

CREATE TABLE matches (
  id INTEGER PRIMARY KEY,
  stage TEXT NOT NULL CHECK (stage IN ('group', 'super-8', 'semi-final', 'final')),
  -- A letter in the group stage, 1 or 2 later, empty for the final.
  group_name TEXT NOT NULL,
  team_a INTEGER NOT NULL REFERENCES teams (id),
  team_b INTEGER NOT NULL REFERENCES teams (id),
  overs INTEGER NOT NULL DEFAULT 20,
  starts_at TEXT,
  -- Stream links for the innings of each side.
  stream_a TEXT,
  stream_b TEXT,
  -- Which person is scoring: a source's id, or 0 for the admin. Null means nobody has taken over,
  -- so automatic readings may come in.
  controller INTEGER,
  -- Number of the last change. Two writers cannot both use the next one.
  version INTEGER NOT NULL DEFAULT 0,
  -- Last time a source saw that the score is still the same.
  checked_at TEXT,
  -- Worked out from the changes on every write, so reading a page stays cheap.
  summary TEXT NOT NULL,
  view TEXT NOT NULL,
  CHECK (team_a <> team_b)
) STRICT;

-- Everything that ever happened to a match. Rows are only added, never edited.
CREATE TABLE changes (
  match_id INTEGER NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  change TEXT NOT NULL,
  -- Null for the admin.
  source_id INTEGER REFERENCES sources (id) ON DELETE SET NULL,
  made_by TEXT NOT NULL,
  made_at TEXT NOT NULL,
  -- Sent by the client, so a repeated request is not counted twice.
  request_id TEXT,
  PRIMARY KEY (match_id, number),
  UNIQUE (match_id, request_id)
) STRICT;

-- Anything that may send scores: a scorer's phone, or a stream reader.
CREATE TABLE sources (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('scorer', 'reader')),
  name TEXT NOT NULL,
  -- Only a hash is kept. The link itself is shown once.
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('requested', 'active', 'off')),
  created_at TEXT NOT NULL
) STRICT;
