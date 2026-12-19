-- VoltYonder Community: public ride posts, likes, comments and reports (Cloudflare D1 / SQLite).
-- "author" is a SHA-256 of a random secret kept on the rider's device: it proves who posted without
-- any account, and the secret itself is never stored.
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  author TEXT NOT NULL,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  img BLOB NOT NULL,
  miles REAL,
  secs INTEGER,
  vehicle TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  comments INTEGER NOT NULL DEFAULT 0,
  reports INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  ip TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS posts_feed ON posts (hidden, created DESC);
CREATE INDEX IF NOT EXISTS posts_author ON posts (author, created);

CREATE TABLE IF NOT EXISTS likes (
  post TEXT NOT NULL,
  author TEXT NOT NULL,
  PRIMARY KEY (post, author)
);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  post TEXT NOT NULL,
  author TEXT NOT NULL,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL,
  text TEXT NOT NULL,
  created INTEGER NOT NULL,
  reports INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  ip TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS comments_post ON comments (post, hidden, created);
CREATE INDEX IF NOT EXISTS comments_author ON comments (author, created);

CREATE TABLE IF NOT EXISTS reports (
  kind TEXT NOT NULL,      -- 'post' or 'comment'
  target TEXT NOT NULL,
  author TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  PRIMARY KEY (kind, target, author)
);

-- Visitor count: one row per device (a random ID made on the device, nothing personal), plus a running
-- total so the count never has to scan the table.
CREATE TABLE IF NOT EXISTS visitors (
  id TEXT PRIMARY KEY,
  first INTEGER NOT NULL,
  last INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS visitors_last ON visitors (last);
CREATE TABLE IF NOT EXISTS stats (
  key TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);
INSERT OR IGNORE INTO stats (key, value) VALUES ('visitors', 0);
