/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// The weekly leaderboard and community goal. Riders choose to join; the board then shows their nickname,
// avatar, miles this week, riding streak and best Range Run score. Every week has a themed community
// goal that grows with the community; riders who helped when it's reached get the 🤝 Team player badge.
// Talks to the Community server (community/worker.js, /api/board).
(() => {
  'use strict';
  const V = window.VY, P = window.VY_PROFILE;
  if (!V || !V.community) return;
  const { $, esc } = V;
  const C = V.community, PK = P?.key || (k => k);
  const KEY = PK('voltyonder.board');
  const my = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(my)); } catch { /* storage full */ } };
  const one = x => x < 10 ? (Math.round(x * 10) / 10).toFixed(1) : Math.round(x).toLocaleString();

  // Weeks run Monday to Sunday (UTC), the same as the server.
  function utcWeek(t = Date.now()) {
    const d = new Date(t); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }
  const EVENTS = [
    ['❄️', 'Frost Miles', 'Bundle up and keep rolling.'],
    ['🔥', 'Streak Week', 'Ride a little every day.'],
    ['🌄', 'Sunrise Riders', 'Catch an early ride.'],
    ['🏔️', 'Hill Climbers', 'Find a hill and conquer it.'],
    ['🌙', 'Night Owls', 'Lights on for an evening ride.'],
    ['🧭', 'Explorer Week', 'Ride somewhere new.'],
    ['⚡', 'Full Charge Week', 'Charge up and go far.'],
    ['🌈', 'Ride Together', 'Every mile counts for everyone.'],
  ];
  const eventFor = week => EVENTS[Math.floor(Date.parse(week) / (7 * 864e5)) % EVENTS.length];
  const days = () => V.fun?.state?.days || {};
  const weekMiles = week => Object.keys(days()).filter(k => k >= week).reduce((s, k) => s + (days()[k].m || 0) / V.MI, 0);
  const streakNow = () => V.fun?.totals?.().streak || 0;
  const gameBest = week => V.game?.weekBest?.(week) || 0;
  const left = t => {
    const h = Math.max(0, (t - Date.now()) / 36e5);
    return h >= 48 ? `${Math.floor(h / 24)} days` : h >= 24 ? `1 day ${Math.floor(h - 24)} h` : `${Math.max(1, Math.floor(h))} h`;
  };
  async function meReady() {
    for (let i = 0; i < 40 && !C.me(); i++) await new Promise(r => setTimeout(r, 50));
    return C.me();
  }

  let data = null, tab = 'miles';
  async function load() {
    try { data = await C.call('GET', `/api/board?me=${await meReady()}`); } catch { data = null; }
    paintAll();
  }
  let busy = false;
  async function sync(force = false) {
    if (!my.joined || busy) return;
    const week = data?.week || utcWeek(), miles = weekMiles(week), streak = streakNow(), game = gameBest(week), s = my.sent || {};
    const same = s.week === week && Math.abs((s.miles || 0) - miles) < 0.05 && s.streak === streak && (s.game || 0) >= game;
    if (!force && (same && Date.now() - (s.t || 0) < 30 * 60e3 || Date.now() - (s.t || 0) < 20000)) return;
    const prof = P?.cur || {};
    busy = true;
    try {
      data = await C.call('POST', '/api/board', { name: prof.name || 'Rider', emoji: prof.emoji || '🛴', color: prof.color || '', miles, streak, game, plus: V.plusOn(), age13: true });
      my.sent = { week, miles, streak, game, t: Date.now() }; keep();
    } catch (e) { if (force) V.toast(e.message || 'Couldn’t reach the leaderboard. Check your connection.'); }
    busy = false;
    paintAll();
  }

  // ---------- the card on the main panel
  function goalBar(d) {
    const k = Math.min(1, d.total / d.goal);
    return `<div class="goalbar${k >= 1 ? ' done' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="${d.goal}" aria-valuenow="${Math.round(d.total)}" aria-label="Community goal">` +
      `<i style="width:${Math.max(2, k * 100)}%"></i><span>${k >= 1 ? '🎉 Goal reached! ' : ''}${one(d.total)} of ${d.goal.toLocaleString()} mi together</span></div>`;
  }
  function youLine(d) {
    const st = streakNow();
    const flame = st ? ` · <span class="flame">🔥 ${st}-day streak</span>` : '';
    if (!my.joined) return `<button type="button" class="joinbtn" data-act="board-join-open">🏆 Join the leaderboard</button>`;
    if (d.you?.rank) return `<p class="you">You’re <b>#${d.you.rank}</b> of ${d.riders} this week with <b>${one(d.you.miles)} mi</b>${flame}</p>`;
    return `<p class="you">Ride this week to get on the board${flame}</p>`;
  }
  function paintCard() {
    const box = $('#boardCard');
    if (!box) return;
    if (!data) { box.hidden = true; return; }
    const [e, name] = eventFor(data.week);
    box.hidden = false;
    box.innerHTML = `<div class="row"><h3>${e} ${esc(name)} <small>Ride ${data.goal.toLocaleString()} miles together · ends in ${left(data.ends)}</small></h3>` +
      `<button type="button" class="link" data-act="board">Leaderboard ›</button></div>` + goalBar(data) + youLine(data);
  }

  // ---------- the leaderboard screen
  const dlg = $('#boardDlg');
  dlg.addEventListener('click', e => {
    const r = dlg.getBoundingClientRect();
    if (e.target.closest('[data-close]') || (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom))) dlg.close();
  });
  const medal = i => ['🥇', '🥈', '🥉'][i] || `<b>${i + 1}</b>`;
  function rowHtml(r, i, val, sub) {
    const color = /^#[0-9a-f]{6}$/i.test(r.color || '') ? r.color : 'var(--accent)';
    return `<li class="${r.mine ? 'mine' : ''}" data-rid="${esc(r.id)}"><span class="rank">${medal(i)}</span>` +
      `<span class="cav" style="border-color:${color}">${esc(r.emoji)}</span>` +
      `<span class="who"><b>${esc(r.name)}${r.mine ? ' <small>(you)</small>' : ''}${r.plus ? ' <i class="plusmini" title="Plus">⚡</i>' : ''}</b>` +
      `<small>${sub ? sub(r) : r.streak ? `🔥 ${r.streak}-day streak` : 'Riding this week'}</small></span>` +
      `<span class="val">${val(r)}</span>` +
      (r.mine ? '' : '<button type="button" class="more" data-act="board-report" aria-label="Report this name">⋯</button>') + '</li>';
  }
  const RIDE_ICON = { kick: '🛴 Kick scooter', skate: '🛹 E-skateboard', ebike: '🚲 E-bike', moped: '🛵 Moped', hover: '🛸 Hoverboard', rocket: '🚀 Rocket scooter', golden: '⚡ Golden Volt' };
  let dailyData = null;
  async function loadDaily() {
    try { dailyData = await C.call('GET', `/api/daily?me=${await meReady()}`); } catch { dailyData = null; }
    if (dlg.open) paintDlg();
  }
  function paintDlg() {
    const body = $('#boardBody');
    if (!data) { body.innerHTML = '<p class="hint center">Couldn’t reach the leaderboard. Check your connection and try again.</p>'; return; }
    const [e, name, tip] = eventFor(data.week), reached = data.total >= data.goal;
    const tabs = `<div class="seg btabs" role="group" aria-label="Leaderboard"><button type="button" data-act="board-tab" data-tab="miles" aria-pressed="${tab === 'miles'}">🛴 Miles</button>` +
      `<button type="button" data-act="board-tab" data-tab="game" aria-pressed="${tab === 'game'}">🎮 Range Run</button><button type="button" data-act="board-tab" data-tab="daily" aria-pressed="${tab === 'daily'}">📅 Daily</button></div>`;
    let main;
    if (tab === 'daily') {
      const d = dailyData;
      main = '<p class="hint center">Today’s Daily Run is the same road for everyone. Best run counts; it starts fresh at midnight UTC' + (d ? ` (in ${left(d.ends)})` : '') + '.</p>' +
        (!d ? '<p class="hint center">Loading…</p>' : d.top.length
          ? `<ol class="board">${d.top.map((r, i) => rowHtml(r, i, x => `${one(x.score)} mi`, x => RIDE_ICON[x.ride] || 'Range Run')).join('')}</ol>` +
            (d.you && !d.top.some(r => r.mine) ? `<p class="you center">You’re <b>#${d.you.rank}</b> of ${d.players} with <b>${one(d.you.score)} mi</b></p>` : '')
          : '<p class="hint center">Nobody has played today’s Daily Run yet. Take the top spot!</p>') +
        '<button type="button" class="primary big" data-act="game">🎮 Play Range Run</button>';
    } else {
      const list = tab === 'game' ? data.game : data.top;
      const val = tab === 'game' ? r => `${one(r.game)} mi` : r => `${one(r.miles)} mi`;
      const youIn = list.some(r => r.mine), youRank = tab === 'game' ? data.you?.gameRank : data.you?.rank;
      main = (list.length ? `<ol class="board">${list.map((r, i) => rowHtml(r, i, val)).join('')}</ol>`
        : `<p class="hint center">${tab === 'game' ? 'No Range Run scores yet this week. Set the first one!' : 'No miles yet this week. Go for a ride and take the top spot!'}</p>`) +
        (my.joined && !youIn && youRank ? `<p class="you center">You’re <b>#${youRank}</b> with <b>${val(data.you)}</b></p>` : '') +
        (tab === 'game' ? '<button type="button" class="primary big" data-act="game">🎮 Play Range Run</button>' : '');
    }
    body.innerHTML =
      `<div class="event"><span class="eemoji">${e}</span><div><b>${esc(name)} week</b><small>${esc(tip)} Ride ${data.goal.toLocaleString()} miles together. ` +
      `When the goal is reached, everyone who rode a mile or more gets the 🤝 Team player badge.</small></div></div>` +
      goalBar(data) +
      `<p class="hint center">${data.riders} rider${data.riders === 1 ? '' : 's'} on the board · ${reached ? 'goal reached 🎉' : `${one(Math.max(0, data.goal - data.total))} mi to go`} · ends in ${left(data.ends)}</p>` +
      tabs + main +
      (my.joined
        ? '<p class="hint center">Your miles update while VoltYonder is open. <button type="button" class="link" data-act="board-leave">Leave the leaderboard</button></p>'
        : joinHtml());
  }
  function joinHtml() {
    const prof = P?.cur || {};
    return `<div class="joinbox"><h3>🏆 Join the leaderboard</h3>` +
      '<p class="hint">Everyone will see your nickname, avatar, miles this week, riding streak and best Range Run score. Nothing else, and never where you ride.</p>' +
      `<label>Nickname<input id="boardName" maxlength="24" value="${esc(prof.name || '')}" placeholder="Pick a nickname" autocomplete="nickname"></label>` +
      `<label class="check"><input id="boardAge" type="checkbox"${localStorage.getItem('voltyonder.age13') ? ' checked' : ''}> I’m 13 or older, and my nickname follows the <a href="rules.html" target="_blank">rules</a></label>` +
      '<button type="button" class="primary big" data-act="board-join">Join</button></div>';
  }
  function paintAll() { paintCard(); if (dlg.open) paintDlg(); checkTeam(); }
  function openBoard(t) {
    if (t) tab = t;
    if (tab === 'daily') loadDaily();
    $('#boardBody').innerHTML = '<p class="hint center">Loading…</p>';
    if (!dlg.open) dlg.showModal();
    (my.joined ? sync(true) : Promise.resolve()).then(load);
  }

  // ---------- the community goal badge
  function checkTeam() {
    if (!data || !my.joined || data.total < data.goal || weekMiles(data.week) < 1 || my.teamWeek === data.week) return;
    my.teamWeek = data.week; keep();
    const st = V.fun?.state;
    if (st) { st.n.team = (st.n.team || 0) + 1; V.fun.checkBadges?.(); }
    V.fun?.confetti?.();
    V.fun?.celebrate?.('🤝', 'The community reached this week’s goal!', 'Team goal');
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'board') openBoard();
    else if (a === 'board-tab') { tab = b.dataset.tab; if (tab === 'daily') loadDaily(); paintDlg(); }
    else if (a === 'board-join-open') { tab = 'miles'; openBoard(); setTimeout(() => $('#boardName')?.focus(), 400); }
    else if (a === 'board-join') {
      const name = $('#boardName').value.trim();
      if (!name) { V.toast('Pick a nickname first.'); $('#boardName').focus(); return; }
      if (!$('#boardAge').checked) { V.toast('Please confirm you’re 13 or older and your nickname follows the rules.'); return; }
      localStorage.setItem('voltyonder.age13', '1');
      if (P && name !== P.cur.name) P.update({ name });
      my.joined = true; my.sent = {}; keep();
      V.fun?.paintMe?.();
      sync(true).then(() => { V.toast('You’re on the leaderboard! 🏆'); V.fun?.confetti?.(); });
    } else if (a === 'board-leave') {
      if (!confirm('Leave the leaderboard? Your nickname and numbers are removed from it.')) return;
      C.call('DELETE', '/api/board', {}).then(() => { my.joined = false; my.sent = {}; keep(); V.toast('You left the leaderboard.'); load(); })
        .catch(err => V.toast(err.message || 'Couldn’t do that right now.'));
    } else if (a === 'board-report') {
      const rid = b.closest('[data-rid]')?.dataset.rid;
      if (!rid || !confirm('Report this nickname as rude or breaking the rules?')) return;
      C.call('POST', '/api/report', { kind: 'board', id: rid }).then(() => V.toast('Thanks. We’ll take a look.')).catch(err => V.toast(err.message || 'Couldn’t do that right now.'));
    }
  });

  // Keep it fresh: on start, every few minutes while riding, after rides and games, and every 5 minutes.
  setTimeout(() => { load().then(() => sync()); }, 2500);
  let lastFixSync = 0;
  V.on('fix', () => { if (my.joined && Date.now() - lastFixSync > 3 * 60e3) { lastFixSync = Date.now(); sync(); } });
  V.on('rideEnded', () => setTimeout(() => sync(true), 1500));
  V.on('gameOver', () => setTimeout(() => sync(true), 500));
  setInterval(() => { if (document.visibilityState === 'visible') (my.joined ? sync() : Promise.resolve()).then(load); }, 5 * 60e3);

  V.board = { open: openBoard, load, sync, joined: () => !!my.joined, data: () => data, utcWeek };
})();
