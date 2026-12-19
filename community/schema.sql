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

-- Feedback and bug reports from the app (read on the admin page).
CREATE TABLE IF NOT EXISTS feedback (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  contact TEXT NOT NULL DEFAULT '',
  tech TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  ip TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS feedback_open ON feedback (done, created DESC);

-- Plus license keys already checked with the payment company (stored hashed), so we don't ask every time.
CREATE TABLE IF NOT EXISTS licenses (
  key TEXT PRIMARY KEY,
  valid INTEGER NOT NULL,
  checked INTEGER NOT NULL
);

-- Weekly leaderboard (riders choose to join): nickname, avatar and this week's miles, streak and best
-- Range Run score. "week" is the Monday the week starts on (UTC). "rid" is a public id for reports.
CREATE TABLE IF NOT EXISTS board (
  author TEXT NOT NULL,
  week TEXT NOT NULL,
  rid TEXT NOT NULL,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  miles REAL NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  game REAL NOT NULL DEFAULT 0,
  plus INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL,
  reports INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  ip TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (author, week)
);
CREATE INDEX IF NOT EXISTS board_miles ON board (week, miles DESC);
CREATE INDEX IF NOT EXISTS board_game ON board (week, game DESC);
CREATE INDEX IF NOT EXISTS board_rid ON board (rid);

-- Range Run's Daily Run: the same road for everyone each day (UTC). Only riders on the leaderboard post.
CREATE TABLE IF NOT EXISTS daily (
  author TEXT NOT NULL,
  day TEXT NOT NULL,
  rid TEXT NOT NULL,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '',
  score REAL NOT NULL DEFAULT 0,
  ride TEXT NOT NULL DEFAULT '',
  updated INTEGER NOT NULL,
  ip TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (author, day)
);
CREATE INDEX IF NOT EXISTS daily_top ON daily (day, score DESC);
