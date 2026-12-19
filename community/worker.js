/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// VoltYonder Community server: a Cloudflare Worker with a D1 database (free plan).
// Public ride posts with a picture, likes, comments, reporting (3 reports hide a post or comment
// until the admin looks), and a small admin page at /admin.
//
// No accounts: each rider's device keeps a random secret; the server only stores its SHA-256 ("author"),
// which proves who posted (to delete your own posts) without storing anything that identifies a person.
// IP addresses are only kept as a salted hash, for rate limits.
//
// Settings (wrangler.toml [vars] / secrets): ALLOWED_ORIGINS, ADMIN_TOKEN (secret), TURNSTILE_SECRET (secret, optional),
// LS_STORE_ID (optional: only accept Plus license keys from this Lemon Squeezy store).
// The community is free for everyone: posting, liking and commenting never need Plus.

const MAX_IMG = 1_500_000;          // bytes, after the app has shrunk it
const HIDE_AT = 3;                  // reports that hide a post or comment until reviewed
const LIMITS = { postsPerDay: 5, postsPerIpDay: 10, commentsPerHour: 30, commentsPerIpHour: 60 };

const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...extra } });
const bad = (msg, status = 400) => json({ error: msg }, status);
const now = () => Date.now();
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 16);
async function sha(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);

function cors(req, env) {
  const origin = req.headers.get('origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || 'https://voltyonder.com').split(',').map(s => s.trim());
  return allowed.includes(origin) ? {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization',
    'access-control-max-age': '86400',
    vary: 'origin',
  } : {};
}

async function body(req) { try { return await req.json(); } catch { return {}; } }
async function whoami(b) {
  const secret = String(b.secret || '');
  if (!/^[a-f0-9]{32,64}$/.test(secret)) return null;
  return sha('vy-author:' + secret);
}
const ipHash = async (req, env) => (await sha('vy-ip:' + (env.IP_SALT || 'voltyonder') + ':' + (req.headers.get('cf-connecting-ip') || ''))).slice(0, 24);

async function turnstileOk(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true; // not set up: rate limits and reports still apply
  if (!token) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  return !!(await r.json()).success;
}

function decodeImage(b64) {
  const s = String(b64 || '').replace(/^data:image\/jpeg;base64,/, '');
  if (!s || s.length > MAX_IMG * 1.4) return null;
  let bin;
  try { bin = atob(s); } catch { return null; }
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  // Only JPEGs (the app re-draws every picture, which also drops any location data in it).
  if (bytes.length > MAX_IMG || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return null;
  return bytes;
}

const postOut = (p, me) => ({
  id: p.id, name: p.name, emoji: p.emoji, color: p.color, caption: p.caption, miles: p.miles, secs: p.secs,
  vehicle: p.vehicle, created: p.created, likes: p.likes, comments: p.comments, mine: !!me && p.author === me,
  liked: !!p.liked, img: `/api/img/${p.id}`,
});

async function report(env, kind, target, author, reason) {
  const table = kind === 'post' ? 'posts' : 'comments';
  const row = await env.DB.prepare(`SELECT id FROM ${table} WHERE id = ?`).bind(target).first();
  if (!row) return bad('Not found', 404);
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO reports (kind, target, author, reason, created) VALUES (?, ?, ?, ?, ?)')
    .bind(kind, target, author, clean(reason, 200), now()).run();
  if (ins.meta.changes) {
    await env.DB.prepare(`UPDATE ${table} SET reports = reports + 1, hidden = CASE WHEN reports + 1 >= ? THEN 1 ELSE hidden END WHERE id = ?`).bind(HIDE_AT, target).run();
  }
  return json({ ok: true });
}

// ----- the weekly leaderboard
const DAY = 864e5;
function weekStart(t) { const d = new Date(t); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.getTime(); }
const weekKey = t => new Date(weekStart(t)).toISOString().slice(0, 10);
// The community goal grows with the community: last week's total plus a quarter, rounded to a nice number.
function niceGoal(last) {
  const x = Math.max(100, last * 1.25), p = 10 ** Math.floor(Math.log10(x));
  return [1, 2, 2.5, 5, 10].map(k => k * p).find(v => v >= x);
}
async function boardOut(env, me) {
  const t = now(), week = weekKey(t), last = weekKey(t - 7 * DAY);
  const row = r => ({ id: r.rid, name: r.hidden ? 'Rider' : r.name, emoji: r.hidden ? '🛴' : r.emoji, color: r.hidden ? '' : r.color,
    miles: Math.round(r.miles * 100) / 100, streak: r.streak, game: Math.round(r.game * 100) / 100, plus: !!r.plus, mine: !!me && r.author === me });
  const [top, game, sums, prev] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM board WHERE week = ? AND miles >= 0.05 ORDER BY miles DESC, updated LIMIT 25').bind(week),
    env.DB.prepare('SELECT * FROM board WHERE week = ? AND game > 0 ORDER BY game DESC, updated LIMIT 10').bind(week),
    env.DB.prepare('SELECT COUNT(*) AS n, SUM(miles >= 0.05) AS riders, COALESCE(SUM(miles), 0) AS total FROM board WHERE week = ?').bind(week),
    env.DB.prepare('SELECT COALESCE(SUM(miles), 0) AS total FROM board WHERE week = ?').bind(last),
  ]);
  const out = { week, ends: weekStart(t) + 7 * DAY, goal: niceGoal(prev.results[0].total), total: Math.round(sums.results[0].total * 10) / 10,
    riders: sums.results[0].riders || 0, joined: sums.results[0].n || 0, top: top.results.map(row), game: game.results.map(row), you: null };
  if (me) {
    const mine = await env.DB.prepare('SELECT miles, game FROM board WHERE author = ? AND week = ?').bind(me, week).first();
    if (mine) {
      const [a, b] = await env.DB.batch([
        env.DB.prepare('SELECT COUNT(*) AS n FROM board WHERE week = ? AND miles > ?').bind(week, mine.miles),
        env.DB.prepare('SELECT COUNT(*) AS n FROM board WHERE week = ? AND game > ?').bind(week, mine.game),
      ]);
      out.you = { rank: mine.miles >= 0.05 ? a.results[0].n + 1 : null, miles: mine.miles, gameRank: mine.game > 0 ? b.results[0].n + 1 : null, game: mine.game };
    }
  }
  return out;
}

// ----- Range Run's Daily Run scores
const dayKey = t => new Date(t).toISOString().slice(0, 10);
const RIDE_IDS = ['kick', 'skate', 'ebike', 'moped', 'hover', 'rocket', 'golden'];
async function dailyOut(env, me) {
  const day = dayKey(now());
  const hiddenNames = 'COALESCE((SELECT MAX(b.hidden) FROM board b WHERE b.author = d.author), 0)';
  const [top, n] = await env.DB.batch([
    env.DB.prepare(`SELECT d.*, ${hiddenNames} AS hid FROM daily d WHERE day = ? ORDER BY score DESC, updated LIMIT 20`).bind(day),
    env.DB.prepare('SELECT COUNT(*) AS n FROM daily WHERE day = ?').bind(day),
  ]);
  const out = { day, players: n.results[0].n || 0, ends: Date.parse(day) + DAY, top: top.results.map(r => ({ id: r.rid, name: r.hid ? 'Rider' : r.name, emoji: r.hid ? '🛴' : r.emoji,
    color: r.hid ? '' : r.color, score: Math.round(r.score * 100) / 100, ride: r.ride, mine: !!me && r.author === me })), you: null };
  if (me) {
    const mine = await env.DB.prepare('SELECT score FROM daily WHERE author = ? AND day = ?').bind(me, day).first();
    if (mine) out.you = { score: mine.score, rank: (await env.DB.prepare('SELECT COUNT(*) AS n FROM daily WHERE day = ? AND score > ?').bind(day, mine.score).first()).n + 1 };
  }
  return out;
}

// ----- VoltYonder Plus license keys (Lemon Squeezy's public license check; no secret key needed)
async function licenseValid(env, key) {
  key = String(key || '').trim();
  if (!/^[A-Za-z0-9-]{8,80}$/.test(key)) return false;
  const h = await sha('vy-license:' + key);
  const cached = await env.DB.prepare('SELECT valid, checked FROM licenses WHERE key = ?').bind(h).first();
  if (cached && now() - cached.checked < 12 * 3600e3) return !!cached.valid;
  let valid = false;
  try {
    const r = await fetch('https://api.lemonsqueezy.com/v1/licenses/validate', {
      method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      body: 'license_key=' + encodeURIComponent(key),
    });
    const j = await r.json();
    valid = !!j.valid && j.license_key?.status === 'active' && (!env.LS_STORE_ID || String(j.meta?.store_id) === String(env.LS_STORE_ID));
  } catch { return !!cached?.valid; } // the check is down: keep the last answer
  await env.DB.prepare('INSERT INTO licenses (key, valid, checked) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET valid = excluded.valid, checked = excluded.checked')
    .bind(h, valid ? 1 : 0, now()).run();
  return valid;
}

async function counts(env) {
  const total = await env.DB.prepare("SELECT value FROM stats WHERE key = 'visitors'").first();
  const online = await env.DB.prepare('SELECT COUNT(*) AS n FROM visitors WHERE last > ?').bind(now() - 5 * 60000).first();
  return { riders: total?.value || 0, online: online?.n || 0 };
}

async function api(req, env, url) {
  const path = url.pathname, method = req.method;
  let m;

  // ----- visitor count: each device says hello when the app opens (and every few minutes while open)
  if (path === '/api/hello' && method === 'POST') {
    const b = await body(req), id = String(b.id || '');
    if (!/^[a-f0-9]{32}$/.test(id)) return bad('Bad id');
    const t = now(), key = (await sha('vy-visitor:' + id)).slice(0, 32);
    const ins = await env.DB.prepare('INSERT OR IGNORE INTO visitors (id, first, last) VALUES (?, ?, ?)').bind(key, t, t).run();
    if (ins.meta.changes) await env.DB.prepare("UPDATE stats SET value = value + 1 WHERE key = 'visitors'").run();
    else await env.DB.prepare('UPDATE visitors SET last = ? WHERE id = ? AND last < ?').bind(t, key, t - 60000).run();
    return json(await counts(env));
  }
  if (path === '/api/count' && method === 'GET') return json(await counts(env), 200, { 'cache-control': 'public, max-age=10' });

  // ----- Plus license check (the app asks when someone enters their key)
  if (path === '/api/license' && method === 'POST') {
    const b = await body(req);
    return json({ valid: await licenseValid(env, b.key) });
  }

  // ----- feedback and bug reports
  if (path === '/api/feedback' && method === 'POST') {
    const b = await body(req), text = clean(b.text, 2000);
    if (!text) return bad('Write something first.');
    const iph = await ipHash(req, env);
    const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM feedback WHERE ip = ? AND created > ?').bind(iph, now() - 36e5).first();
    if (recent.n >= 5) return bad('Thanks! That’s plenty for now: try again in an hour.', 429);
    await env.DB.prepare('INSERT INTO feedback (id, kind, text, contact, tech, created, ip) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(newId(), ['bug', 'idea', 'other'].includes(b.kind) ? b.kind : 'other', text, clean(b.contact, 120), clean(b.tech, 3000), now(), iph).run();
    return json({ ok: true });
  }

  // ----- the weekly leaderboard (riders join it from the app; it shows nickname, avatar and this week's numbers)
  if (path === '/api/board' && method === 'GET') {
    const me = /^[a-f0-9]{64}$/.test(url.searchParams.get('me') || '') ? url.searchParams.get('me') : '';
    return json(await boardOut(env, me), 200, { 'cache-control': 'no-store' });
  }
  if (path === '/api/board' && method === 'POST') {
    const b = await body(req), author = await whoami(b);
    if (!author) return bad('Missing device key');
    if (b.age13 !== true) return bad('You need to be 13 or older to join the leaderboard.');
    const t = now(), week = weekKey(t), iph = await ipHash(req, env);
    const old = await env.DB.prepare('SELECT miles, game, updated FROM board WHERE author = ? AND week = ?').bind(author, week).first();
    if (old && t - old.updated < 15000) return json(await boardOut(env, author)); // a few seconds apart: nothing new to save
    if (!old) {
      const fromIp = await env.DB.prepare('SELECT COUNT(*) AS n FROM board WHERE ip = ? AND week = ?').bind(iph, week).first();
      if (fromIp.n >= 30) return bad('Too many riders from this connection this week.', 429);
    }
    // Miles can only grow about as fast as someone could really ride (45 mph), and never past 700 a week.
    const hours = (t - (old ? old.updated : weekStart(t))) / 36e5;
    const cap = Math.min(700, (old ? old.miles : 0) + hours * 45 + 1);
    const miles = Math.max(old ? old.miles : 0, Math.min(cap, Number.isFinite(+b.miles) ? +b.miles : 0));
    const game = Math.max(old ? old.game : 0, Math.min(200, Number.isFinite(+b.game) ? +b.game : 0));
    const streak = Math.max(0, Math.min(3650, Math.round(+b.streak) || 0));
    const name = clean(b.name, 24) || 'Rider', emoji = clean(b.emoji, 8) || '🛴', color = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '';
    const rid = (await sha('vy-board:' + author)).slice(0, 16);
    await env.DB.prepare(`INSERT INTO board (author, week, rid, name, emoji, color, miles, streak, game, plus, updated, hidden, ip)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE((SELECT MAX(hidden) FROM board WHERE author = ?), 0), ?)
      ON CONFLICT (author, week) DO UPDATE SET name = excluded.name, emoji = excluded.emoji, color = excluded.color,
        miles = excluded.miles, streak = excluded.streak, game = excluded.game, plus = excluded.plus, updated = excluded.updated`)
      .bind(author, week, rid, name, emoji, color, miles, streak, game, b.plus ? 1 : 0, t, author, iph).run();
    return json(await boardOut(env, author));
  }
  if (path === '/api/daily' && method === 'GET') {
    const me = /^[a-f0-9]{64}$/.test(url.searchParams.get('me') || '') ? url.searchParams.get('me') : '';
    return json(await dailyOut(env, me), 200, { 'cache-control': 'no-store' });
  }
  if (path === '/api/daily' && method === 'POST') {
    const b = await body(req), author = await whoami(b);
    if (!author) return bad('Missing device key');
    if (b.age13 !== true) return bad('You need to be 13 or older to post scores.');
    const t = now(), day = dayKey(t), iph = await ipHash(req, env);
    const old = await env.DB.prepare('SELECT score, updated FROM daily WHERE author = ? AND day = ?').bind(author, day).first();
    if (old && t - old.updated < 5000) return json(await dailyOut(env, author));
    if (!old) {
      const fromIp = await env.DB.prepare('SELECT COUNT(*) AS n FROM daily WHERE ip = ? AND day = ?').bind(iph, day).first();
      if (fromIp.n >= 30) return bad('Too many players from this connection today.', 429);
    }
    const score = Math.max(old ? old.score : 0, Math.min(200, Number.isFinite(+b.score) ? +b.score : 0));
    const name = clean(b.name, 24) || 'Rider', emoji = clean(b.emoji, 8) || '🛴', color = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '';
    const rid = (await sha('vy-board:' + author)).slice(0, 16), ride = RIDE_IDS.includes(b.ride) ? b.ride : '';
    await env.DB.prepare(`INSERT INTO daily (author, day, rid, name, emoji, color, score, ride, updated, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (author, day) DO UPDATE SET name = excluded.name, emoji = excluded.emoji, color = excluded.color, score = excluded.score, ride = excluded.ride, updated = excluded.updated`)
      .bind(author, day, rid, name, emoji, color, score, ride, t, iph).run();
    return json(await dailyOut(env, author));
  }
  if (path === '/api/board' && method === 'DELETE') {
    const author = await whoami(await body(req));
    if (!author) return bad('Missing device key');
    await env.DB.batch([env.DB.prepare('DELETE FROM board WHERE author = ?').bind(author), env.DB.prepare('DELETE FROM daily WHERE author = ?').bind(author)]);
    return json({ ok: true });
  }

  // ----- the feed
  if (path === '/api/posts' && method === 'GET') {
    const before = Number(url.searchParams.get('before')) || now() + 1;
    const me = /^[a-f0-9]{64}$/.test(url.searchParams.get('me') || '') ? url.searchParams.get('me') : '';
    const top = url.searchParams.get('sort') === 'top', skip = Math.max(0, Math.min(400, Number(url.searchParams.get('skip')) || 0));
    const week = now() - 7 * 864e5;
    const cols = `SELECT p.id, p.author, p.name, p.emoji, p.color, p.caption, p.miles, p.secs, p.vehicle, p.created, p.likes, p.comments,
              EXISTS(SELECT 1 FROM likes l WHERE l.post = p.id AND l.author = ?) AS liked FROM posts p`;
    const { results } = top
      // Top this week: most liked (then most talked about) posts from the last 7 days.
      ? await env.DB.prepare(`${cols} WHERE p.hidden = 0 AND p.created > ? ORDER BY p.likes DESC, p.comments DESC, p.created DESC LIMIT 20 OFFSET ?`).bind(me, week, skip).all()
      : await env.DB.prepare(`${cols} WHERE p.hidden = 0 AND p.created < ? ORDER BY p.created DESC LIMIT 20`).bind(me, before).all();
    const out = { posts: results.map(p => postOut(p, me)) };
    if (!url.searchParams.get('before') && !skip) { // first page: how busy the community is
      const c = await env.DB.prepare('SELECT COUNT(*) AS total, SUM(created > ?) AS week FROM posts WHERE hidden = 0').bind(week).first();
      out.total = c.total || 0; out.week = c.week || 0;
    }
    return json(out, 200, { 'cache-control': 'no-store' });
  }
  if ((m = path.match(/^\/api\/img\/([a-z0-9]{16})$/)) && method === 'GET') {
    const p = await env.DB.prepare('SELECT img, hidden FROM posts WHERE id = ?').bind(m[1]).first();
    if (!p || p.hidden) return new Response('Not found', { status: 404 });
    return new Response(new Uint8Array(p.img), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400' } });
  }

  // ----- posting
  if (path === '/api/posts' && method === 'POST') {
    const b = await body(req), author = await whoami(b);
    if (!author) return bad('Missing device key');
    if (b.age13 !== true) return bad('You need to be 13 or older to post.');
    const ip = req.headers.get('cf-connecting-ip') || '';
    if (!(await turnstileOk(env, b.turnstile, ip))) return bad('The bot check didn’t pass. Please try again.', 403);
    const iph = await ipHash(req, env), day = now() - 864e5;
    const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM posts WHERE author = ? AND created > ?').bind(author, day).first();
    const fromIp = await env.DB.prepare('SELECT COUNT(*) AS n FROM posts WHERE ip = ? AND created > ?').bind(iph, day).first();
    if (mine.n >= LIMITS.postsPerDay || fromIp.n >= LIMITS.postsPerIpDay) return bad('That’s the most posts for today. Try again tomorrow.', 429);
    const img = decodeImage(b.img);
    if (!img) return bad('The picture couldn’t be used (JPEG up to 1.5 MB).');
    const name = clean(b.name, 24) || 'Rider', emoji = clean(b.emoji, 8) || '🛴', caption = clean(b.caption, 280);
    const color = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '';
    const miles = Number.isFinite(+b.miles) && b.miles !== null ? Math.max(0, Math.min(500, +b.miles)) : null;
    const secs = Number.isFinite(+b.secs) && b.secs !== null ? Math.max(0, Math.min(86400, Math.round(+b.secs))) : null;
    const id = newId();
    await env.DB.prepare(`INSERT INTO posts (id, author, name, emoji, color, caption, img, miles, secs, vehicle, created, ip)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, author, name, emoji, color, caption, img, miles, secs, clean(b.vehicle, 60), now(), iph).run();
    return json({ ok: true, id });
  }
  if ((m = path.match(/^\/api\/posts\/([a-z0-9]{16})$/)) && method === 'DELETE') {
    const author = await whoami(await body(req));
    const p = await env.DB.prepare('SELECT author FROM posts WHERE id = ?').bind(m[1]).first();
    if (!p) return bad('Not found', 404);
    if (!author || p.author !== author) return bad('Only the person who posted it can delete it.', 403);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(m[1]),
      env.DB.prepare('DELETE FROM likes WHERE post = ?').bind(m[1]),
      env.DB.prepare('DELETE FROM comments WHERE post = ?').bind(m[1]),
    ]);
    return json({ ok: true });
  }

  // ----- likes
  if ((m = path.match(/^\/api\/posts\/([a-z0-9]{16})\/like$/)) && method === 'POST') {
    const lb = await body(req), author = await whoami(lb);
    if (!author) return bad('Missing device key');
    const p = await env.DB.prepare('SELECT id FROM posts WHERE id = ? AND hidden = 0').bind(m[1]).first();
    if (!p) return bad('Not found', 404);
    const del = await env.DB.prepare('DELETE FROM likes WHERE post = ? AND author = ?').bind(m[1], author).run();
    let liked = false;
    if (!del.meta.changes) { await env.DB.prepare('INSERT INTO likes (post, author) VALUES (?, ?)').bind(m[1], author).run(); liked = true; }
    const row = await env.DB.prepare('UPDATE posts SET likes = (SELECT COUNT(*) FROM likes WHERE post = ?) WHERE id = ? RETURNING likes').bind(m[1], m[1]).first();
    return json({ liked, likes: row.likes });
  }

  // ----- comments
  if ((m = path.match(/^\/api\/posts\/([a-z0-9]{16})\/comments$/)) && method === 'GET') {
    const me = /^[a-f0-9]{64}$/.test(url.searchParams.get('me') || '') ? url.searchParams.get('me') : '';
    const { results } = await env.DB.prepare('SELECT id, author, name, emoji, text, created FROM comments WHERE post = ? AND hidden = 0 ORDER BY created LIMIT 200').bind(m[1]).all();
    return json({ comments: results.map(c => ({ id: c.id, name: c.name, emoji: c.emoji, text: c.text, created: c.created, mine: !!me && c.author === me })) });
  }
  if ((m = path.match(/^\/api\/posts\/([a-z0-9]{16})\/comments$/)) && method === 'POST') {
    const b = await body(req), author = await whoami(b);
    if (!author) return bad('Missing device key');
    if (b.age13 !== true) return bad('You need to be 13 or older to comment.');
    const text = clean(b.text, 300);
    if (!text) return bad('Write something first.');
    const p = await env.DB.prepare('SELECT id FROM posts WHERE id = ? AND hidden = 0').bind(m[1]).first();
    if (!p) return bad('Not found', 404);
    const iph = await ipHash(req, env), hour = now() - 36e5;
    const mine = await env.DB.prepare('SELECT COUNT(*) AS n FROM comments WHERE author = ? AND created > ?').bind(author, hour).first();
    const fromIp = await env.DB.prepare('SELECT COUNT(*) AS n FROM comments WHERE ip = ? AND created > ?').bind(iph, hour).first();
    if (mine.n >= LIMITS.commentsPerHour || fromIp.n >= LIMITS.commentsPerIpHour) return bad('Slow down a little: try again in a while.', 429);
    const id = newId();
    await env.DB.batch([
      env.DB.prepare('INSERT INTO comments (id, post, author, name, emoji, text, created, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, m[1], author, clean(b.name, 24) || 'Rider', clean(b.emoji, 8) || '🛴', text, now(), iph),
      env.DB.prepare('UPDATE posts SET comments = (SELECT COUNT(*) FROM comments WHERE post = ? AND hidden = 0) WHERE id = ?').bind(m[1], m[1]),
    ]);
    return json({ ok: true, id });
  }
  if ((m = path.match(/^\/api\/comments\/([a-z0-9]{16})$/)) && method === 'DELETE') {
    const author = await whoami(await body(req));
    const c = await env.DB.prepare('SELECT author, post FROM comments WHERE id = ?').bind(m[1]).first();
    if (!c) return bad('Not found', 404);
    if (!author || c.author !== author) return bad('Only the person who wrote it can delete it.', 403);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(m[1]),
      env.DB.prepare('UPDATE posts SET comments = (SELECT COUNT(*) FROM comments WHERE post = ? AND hidden = 0) WHERE id = ?').bind(c.post, c.post),
    ]);
    return json({ ok: true });
  }

  // ----- reports
  if (path === '/api/report' && method === 'POST') {
    const b = await body(req), author = await whoami(b);
    if (!author) return bad('Missing device key');
    if (!['post', 'comment', 'board'].includes(b.kind) || !/^[a-z0-9]{16}$/.test(b.id || '')) return bad('Bad report');
    if (b.kind === 'board') { // a rude nickname: 3 reports show it as "Rider" from then on
      const r = await env.DB.prepare('SELECT rid FROM board WHERE rid = ? LIMIT 1').bind(b.id).first();
      if (!r) return bad('Not found', 404);
      const ins = await env.DB.prepare('INSERT OR IGNORE INTO reports (kind, target, author, reason, created) VALUES (?, ?, ?, ?, ?)')
        .bind('board', b.id, author, clean(b.reason, 200), now()).run();
      if (ins.meta.changes) {
        const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE kind = 'board' AND target = ?").bind(b.id).first();
        await env.DB.prepare('UPDATE board SET reports = ?, hidden = CASE WHEN ? >= ? THEN 1 ELSE hidden END WHERE rid = ?').bind(n.n, n.n, HIDE_AT, b.id).run();
      }
      return json({ ok: true });
    }
    return report(env, b.kind, b.id, author, b.reason);
  }

  // ----- admin (Authorization: Bearer ADMIN_TOKEN)
  if (path.startsWith('/api/admin/')) {
    const auth = req.headers.get('authorization') || '';
    if (!env.ADMIN_TOKEN || auth !== `Bearer ${env.ADMIN_TOKEN}`) return bad('Not allowed', 401);
    if (path === '/api/admin/queue' && method === 'GET') {
      const posts = (await env.DB.prepare('SELECT id, name, emoji, caption, created, reports, hidden FROM posts WHERE reports > 0 OR hidden = 1 ORDER BY hidden DESC, reports DESC, created DESC LIMIT 100').all()).results;
      const recent = (await env.DB.prepare('SELECT id, name, emoji, caption, created, reports, hidden FROM posts ORDER BY created DESC LIMIT 50').all()).results;
      const comments = (await env.DB.prepare('SELECT id, post, name, emoji, text, created, reports, hidden FROM comments WHERE reports > 0 OR hidden = 1 ORDER BY hidden DESC, reports DESC, created DESC LIMIT 100').all()).results;
      const feedback = (await env.DB.prepare('SELECT id, kind, text, contact, tech, created, done FROM feedback ORDER BY done, created DESC LIMIT 100').all()).results;
      return json({ posts, recent, comments, feedback });
    }
    if (path === '/api/admin/img' && method === 'GET') { // see hidden pictures too
      const p = await env.DB.prepare('SELECT img FROM posts WHERE id = ?').bind(url.searchParams.get('id') || '').first();
      return p ? new Response(new Uint8Array(p.img), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' } }) : new Response('Not found', { status: 404 });
    }
    if (path === '/api/admin/action' && method === 'POST') {
      const b = await body(req), table = b.kind === 'comment' ? 'comments' : 'posts';
      if (!/^[a-z0-9]{16}$/.test(b.id || '')) return bad('Bad id');
      if (b.kind === 'feedback') {
        if (b.action === 'delete') await env.DB.prepare('DELETE FROM feedback WHERE id = ?').bind(b.id).run();
        else if (b.action === 'done') await env.DB.prepare('UPDATE feedback SET done = 1 WHERE id = ?').bind(b.id).run();
        else return bad('Bad action');
        return json({ ok: true });
      }
      if (b.action === 'delete') {
        if (table === 'posts') {
          await env.DB.batch([
            env.DB.prepare('DELETE FROM posts WHERE id = ?').bind(b.id),
            env.DB.prepare('DELETE FROM likes WHERE post = ?').bind(b.id),
            env.DB.prepare('DELETE FROM comments WHERE post = ?').bind(b.id),
          ]);
        } else {
          const c = await env.DB.prepare('SELECT post FROM comments WHERE id = ?').bind(b.id).first();
          await env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(b.id).run();
          if (c) await env.DB.prepare('UPDATE posts SET comments = (SELECT COUNT(*) FROM comments WHERE post = ? AND hidden = 0) WHERE id = ?').bind(c.post, c.post).run();
        }
      } else if (b.action === 'restore') {
        await env.DB.prepare(`UPDATE ${table} SET hidden = 0, reports = 0 WHERE id = ?`).bind(b.id).run();
        await env.DB.prepare('DELETE FROM reports WHERE kind = ? AND target = ?').bind(b.kind === 'comment' ? 'comment' : 'post', b.id).run();
      } else if (b.action === 'hide') {
        await env.DB.prepare(`UPDATE ${table} SET hidden = 1 WHERE id = ?`).bind(b.id).run();
      } else return bad('Bad action');
      return json({ ok: true });
    }
  }
  return bad('Not found', 404);
}

const ADMIN_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>VoltYonder Community admin</title><meta name="robots" content="noindex">
<style>body{font:15px/1.4 system-ui,sans-serif;margin:0 auto;max-width:900px;padding:16px;background:#0b0f1a;color:#e8ebf2}
h1{font-size:22px}h2{font-size:17px;margin-top:24px}.row{display:flex;gap:12px;align-items:center;padding:10px;border:1px solid #2a3145;border-radius:12px;margin:8px 0}
.row img{width:96px;height:120px;object-fit:cover;border-radius:8px;background:#222}.row div{flex:1}.row small{color:#9aa3b5}
button{min-height:34px;padding:0 12px;border-radius:8px;border:1px solid #3a4360;background:#1a2133;color:#fff;font-weight:600;margin-left:4px}
.del{background:#7f1d1d;border-color:#b91c1c}.hid{color:#f59e0b;font-weight:700}input{min-height:36px;padding:0 10px;border-radius:8px;border:1px solid #3a4360;background:#111827;color:#fff;width:320px}</style></head>
<body><h1>⚡ VoltYonder Community admin</h1><p>Posts and comments with 3 reports are hidden automatically until you restore or delete them.</p>
<p><input id="tok" type="password" placeholder="Admin token"> <button id="go">Open</button></p><div id="out"></div>
<script>
const $=s=>document.querySelector(s);let T=sessionStorage.getItem('vyAdmin')||'';$('#tok').value=T;
const call=(p,o={})=>fetch(p,{...o,headers:{authorization:'Bearer '+T,'content-type':'application/json'}});
async function img(id){const r=await call('/api/admin/img?id='+id);return r.ok?URL.createObjectURL(await r.blob()):''}
async function load(){T=$('#tok').value.trim();sessionStorage.setItem('vyAdmin',T);const r=await call('/api/admin/queue');if(!r.ok){$('#out').textContent='Wrong token.';return}
const d=await r.json(),esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),when=t=>new Date(t).toLocaleString();
const post=p=>'<div class="row" data-id="'+p.id+'"><img data-img="'+p.id+'"><div><b>'+esc(p.emoji+' '+p.name)+'</b> <small>'+when(p.created)+' · '+p.reports+' reports</small>'+(p.hidden?' <span class="hid">HIDDEN</span>':'')+'<br>'+esc(p.caption)+'</div><button data-a="restore" data-k="post">Restore</button><button data-a="hide" data-k="post">Hide</button><button class="del" data-a="delete" data-k="post">Delete</button></div>';
const fb=f=>'<div class="row" data-id="'+f.id+'"'+(f.done?' style="opacity:.5"':'')+'><div><b>'+({bug:'🐞 Bug',idea:'💡 Idea',other:'💬 Other'}[f.kind]||f.kind)+'</b> <small>'+when(f.created)+(f.contact?' · reply to: '+esc(f.contact):'')+'</small><br>'+esc(f.text).replace(/\\n/g,'<br>')+(f.tech?'<details><summary><small>Technical details</small></summary><pre style="white-space:pre-wrap;font-size:12px">'+esc(f.tech)+'</pre></details>':'')+'</div>'+(f.done?'':'<button data-a="done" data-k="feedback">Done</button>')+'<button class="del" data-a="delete" data-k="feedback">Delete</button></div>';
const com=c=>'<div class="row" data-id="'+c.id+'"><div><b>'+esc(c.emoji+' '+c.name)+'</b> <small>'+when(c.created)+' · '+c.reports+' reports</small>'+(c.hidden?' <span class="hid">HIDDEN</span>':'')+'<br>'+esc(c.text)+'</div><button data-a="restore" data-k="comment">Restore</button><button class="del" data-a="delete" data-k="comment">Delete</button></div>';
$('#out').innerHTML='<h2>Reported or hidden posts ('+d.posts.length+')</h2>'+(d.posts.map(post).join('')||'<p>None 🎉</p>')+'<h2>Reported or hidden comments ('+d.comments.length+')</h2>'+(d.comments.map(com).join('')||'<p>None 🎉</p>')+'<h2>Feedback inbox ('+d.feedback.filter(f=>!f.done).length+' new)</h2>'+(d.feedback.map(fb).join('')||'<p>None yet.</p>')+'<h2>Newest posts</h2>'+d.recent.map(post).join('');
for(const el of document.querySelectorAll('[data-img]'))img(el.dataset.img).then(u=>{if(u)el.src=u})}
$('#go').onclick=load;if(T)load();
document.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b)return;const id=b.closest('[data-id]').dataset.id;
if(b.dataset.a==='delete'&&!confirm('Delete for good?'))return;await call('/api/admin/action',{method:'POST',body:JSON.stringify({kind:b.dataset.k,id,action:b.dataset.a})});load()});
</script></body></html>`;

export default {
  async fetch(req, env) {
    const url = new URL(req.url), headers = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (url.pathname === '/admin') return new Response(ADMIN_PAGE, { headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex' } });
    if (url.pathname === '/') return json({ ok: true, service: 'VoltYonder Community' }, 200, headers);
    try {
      const res = await api(req, env, url);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    } catch (e) {
      return json({ error: 'Server error' }, 500, headers);
    }
  },
};
