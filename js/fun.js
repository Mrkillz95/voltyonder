/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// VoltYonder extras: riding stats and badges, today's ride score, and loop-ride ideas.
// Everything is kept on this device (localStorage); nothing is sent anywhere except the usual
// weather, route and map lookups.
(() => {
  'use strict';
  const V = window.VY;
  if (!V) return;
  const { $, esc, M, S, CFG } = V;
  const MI = M.MI;
  const KEY = (window.VY_PROFILE?.key || (k => k))('voltyonder.stats.v1');
  const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const load = () => { try { return { days: {}, badges: {}, n: {}, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { days: {}, badges: {}, n: {} }; } };
  const st = load();
  st.goal ||= 10;                         // weekly goal, miles
  st.n ||= {};
  if (st.daily?.date !== dayKey()) st.daily = { date: dayKey(), n: {}, done: {} };
  let saveT = 0;
  const keep = (now = false) => {
    clearTimeout(saveT);
    const w = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* storage full */ } };
    if (now) w(); else saveT = setTimeout(w, 3000);
  };

  // ---------- the odometer: riding is counted while VoltYonder is open and you're moving at riding speed
  let last = null;
  V.on('fix', g => {
    if (!g || g.acc > 30 || V.manualStart()) return;
    const t = g.t || Date.now();
    if (!last || t - last.t > 120000) { last = { lat: g.lat, lon: g.lon, t }; return; }
    const d = M.dist(last, g), dt = (t - last.t) / 1000;
    if (d < Math.max(10, g.acc * 0.8)) return; // smaller than the GPS wobble
    const speed = d / Math.max(dt, 0.5);
    last = { lat: g.lat, lon: g.lon, t };
    if (speed < 1.5 || speed > 45) return; // walking pace, or in a car or train
    const day = st.days[dayKey(t)] ||= { m: 0, s: 0, wh: 0 };
    day.m += d;
    day.s += dt;
    try { day.wh += d / MI * V.prof().whPerMi; } catch { /* no vehicle yet */ }
    if (V.plusOn()) st.n.bonusXp = (st.n.bonusXp || 0) + d / MI * 10; // Plus: double XP for miles
    const h = new Date(t).getHours();
    if (h < 7) bump('early');
    if (h >= 21) bump('night');
    if (h < 12) bumpDay('am');
    if (h >= 18) bumpDay('pm');
    keep();
    checkBadges();
    paintStatsLine();
  });
  function bump(k, by = 1) { st.n[k] = (st.n[k] || 0) + by; keep(); }
  function bumpDay(k, by = 1) {
    if (st.daily.date !== dayKey()) st.daily = { date: dayKey(), n: {}, done: {} };
    st.daily.n[k] = (st.daily.n[k] || 0) + by;
    keep();
  }

  // ---------- XP and rider levels: 10 XP a mile, 50 a badge, plus daily challenges
  const TITLES = ['Rookie', 'Rider', 'Cruiser', 'Commuter', 'Explorer', 'Trailblazer', 'Road Captain', 'Volt Master', 'Legend'];
  const xp = () => Math.round(totals().all * 10 + (st.n.bonusXp || 0)) + 50 * Object.keys(st.badges).length + (st.n.cxp || 0);
  const levelFor = x => Math.floor((1 + Math.sqrt(1 + 0.08 * x)) / 2); // level L starts at 50·L·(L-1) XP
  const floorXp = L => 50 * L * (L - 1);
  const title = L => L <= TITLES.length ? TITLES[L - 1] : `Legend ${L - TITLES.length + 1}`;
  function checkLevel() {
    const L = levelFor(xp());
    if (!st.level) { st.level = L; keep(); return; }
    if (L > st.level) {
      st.level = L; keep(true);
      confetti();
      celebrate('⭐', `Level ${L}: ${title(L)}!`, 'Level up');
    }
  }

  // ---------- daily challenges: three a day, the same all day, different each day
  const CHALLENGES = [
    ['ride1', '🛴', 'Ride 1 mile today', 20, () => totals().today >= 1],
    ['ride3', '🚀', 'Ride 3 miles today', 40, () => totals().today >= 3],
    ['am', '🌅', 'Go for a ride before noon', 20, () => (st.daily.n.am || 0) > 0],
    ['pm', '🌇', 'Go for a ride after 6 PM', 20, () => (st.daily.n.pm || 0) > 0],
    ['plan', '🗺️', 'Plan a trip', 10, () => (st.daily.n.routes || 0) > 0],
    ['ideas', '🔁', 'Look for ride ideas', 10, () => (st.daily.n.ideas || 0) > 0],
    ['explore', '🎯', 'Drop the explorer pin in 3 places', 15, () => (st.daily.n.explore || 0) >= 3],
    ['nav', '🗣️', 'Follow spoken directions to a place', 30, () => (st.daily.n.arrived || 0) > 0],
    ['mode', '🏁', 'Ride 10 minutes in Ride mode', 30, () => (st.daily.n.modeMin || 0) >= 10],
    ['voice', '🎙️', 'Try a different directions voice', 10, () => (st.daily.n.voice || 0) > 0],
    ['game', '🎮', 'Play a round of Range Run', 10, () => (st.daily.n.game || 0) > 0],
    ['game2', '🕹️', 'Reach 2 miles in Range Run', 20, () => (st.daily.n.gameBest || 0) >= 2],
  ];
  function todays() {
    // A simple seeded shuffle of the pool by date; always one riding challenge first.
    let seed = [...st.daily.date].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
    const riding = CHALLENGES.filter(c => /^ride/.test(c[0])), rest = CHALLENGES.filter(c => !/^ride/.test(c[0]));
    const pick = riding[Math.floor(rnd() * riding.length)];
    const others = rest.map(c => [rnd(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 2);
    return [pick, ...others];
  }
  function checkChallenges() {
    if (st.daily.date !== dayKey()) st.daily = { date: dayKey(), n: {}, done: {} };
    for (const [id, icon, text, gain, test] of todays()) {
      if (st.daily.done[id] || !test()) continue;
      st.daily.done[id] = true;
      const got = V.plusOn() ? gain * 2 : gain; // Plus: double XP
      st.n.cxp = (st.n.cxp || 0) + got;
      keep(true);
      confetti();
      celebrate(icon, `${text} (+${got} XP${V.plusOn() ? ', 2× Plus' : ''})`, 'Challenge done');
    }
    checkLevel();
    paintMe();
  }

  // A burst of confetti (skipped for people who prefer less motion).
  function confetti() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = document.createElement('div');
    box.className = 'confetti';
    const colors = ['#4f6bff', '#16a34a', '#f97316', '#e11d48', '#eab308', '#a855f7', '#06b6d4'];
    for (let i = 0; i < 70; i++) {
      const c = document.createElement('i');
      c.style.cssText = `left:${50 + (Math.random() - 0.5) * 30}%;background:${colors[i % colors.length]};` +
        `--x:${(Math.random() - 0.5) * 120}vw;--y:${40 + Math.random() * 70}vh;--r:${Math.random() * 1080 - 540}deg;animation-delay:${Math.random() * 0.15}s`;
      box.appendChild(c);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 2600);
  }

  // ---------- totals
  function totals() {
    const keys = Object.keys(st.days).sort(), today = dayKey();
    const miOf = k => (st.days[k]?.m || 0) / MI;
    const all = keys.reduce((s, k) => s + miOf(k), 0);
    const wh = keys.reduce((s, k) => s + (st.days[k].wh || 0), 0);
    const weekAgo = Date.now() - 7 * 864e5;
    const week = keys.filter(k => new Date(k + 'T12:00').getTime() >= weekAgo).reduce((s, k) => s + miOf(k), 0);
    const best = keys.reduce((b, k) => Math.max(b, miOf(k)), 0);
    const rodeOn = new Set(keys.filter(k => miOf(k) >= 0.3));
    // Streak: days in a row with a ride, counting back from today (or yesterday, if no ride yet today).
    let streak = 0;
    const d = new Date();
    if (!rodeOn.has(today)) d.setDate(d.getDate() - 1);
    while (rodeOn.has(dayKey(d.getTime()))) { streak++; d.setDate(d.getDate() - 1); }
    const hours = keys.reduce((s, k) => s + (st.days[k].s || 0), 0) / 3600;
    // Versus driving the same miles: about 40¢ a mile for gas and wear, and 0.89 lb of CO₂ a mile;
    // charging costs about 17¢ a kWh and the grid emits about 0.85 lb of CO₂ per kWh.
    const kwh = wh / 1000;
    return {
      all, week, best, streak, hours, days: rodeOn.size, today: miOf(today),
      money: Math.max(0, all * 0.40 - kwh * 0.17), co2: Math.max(0, all * 0.89 - kwh * 0.85),
    };
  }

  // ---------- badges
  const BADGES = [
    ['first', '🛴', 'First ride', 'Ride half a mile with VoltYonder open', t => t.all >= 0.5],
    ['mi10', '🔟', '10 miles', 'Ride 10 miles in total', t => t.all >= 10],
    ['mi50', '🚀', '50 miles', 'Ride 50 miles in total', t => t.all >= 50],
    ['mi100', '💯', 'Century', 'Ride 100 miles in total', t => t.all >= 100],
    ['mi500', '🌍', '500 miles', 'Ride 500 miles in total', t => t.all >= 500],
    ['bigday', '🏁', 'Big day', 'Ride 10 miles in one day', t => t.best >= 10],
    ['streak3', '🔥', 'On a roll', 'Ride 3 days in a row', t => t.streak >= 3],
    ['streak7', '📅', 'Week warrior', 'Ride 7 days in a row', t => t.streak >= 7],
    ['streak30', '☄️', 'Unstoppable', 'Ride 30 days in a row', t => t.streak >= 30],
    ['early', '🌅', 'Early bird', 'Ride before 7 AM', () => (st.n.early || 0) > 0],
    ['night', '🌙', 'Night rider', 'Ride after 9 PM', () => (st.n.night || 0) > 0],
    ['explorer', '🧭', 'Explorer', 'Plan 10 trips', () => (st.n.routes || 0) >= 10],
    ['navigator', '🗣️', 'Navigator', 'Follow spoken directions all the way', () => (st.n.arrived || 0) > 0],
    ['looper', '🔁', 'Loop rider', 'Finish a ride idea loop', () => (st.n.loops || 0) > 0],
    ['planet', '🌱', 'Planet saver', 'Save 50 lb of CO₂ versus driving', t => t.co2 >= 50],
    ['saver', '💵', 'Money saver', 'Save $25 versus driving', t => t.money >= 25],
    ['founder', '⭐', 'Founding Rider', 'Join Plus during the beta', () => !!S.plus?.founder],
    ['team', '🤝', 'Team player', 'Help the community reach a weekly goal', () => (st.n.team || 0) > 0],
    ['arcade', '🎮', 'Range runner', 'Reach 3 miles in Range Run', () => (st.n.gameBest || 0) >= 3],
    ['arcade10', '🕹️', 'Arcade legend', 'Reach 10 miles in Range Run', () => (st.n.gameBest || 0) >= 10],
  ];
  function checkBadges() {
    const t = totals();
    for (const [id, icon, name, , test] of BADGES) {
      if (st.badges[id] || !test(t)) continue;
      st.badges[id] = Date.now();
      keep(true);
      celebrate(icon, name);
    }
    checkChallenges();
  }
  function celebrate(icon, name, label = 'New badge') {
    const el = document.createElement('div');
    el.className = 'badgepop';
    el.innerHTML = `<span>${icon}</span><div><small>${esc(label)}</small><b>${esc(name)}</b></div>`;
    document.body.appendChild(el);
    navigator.vibrate?.([60, 40, 60]);
    setTimeout(() => el.classList.add('out'), 3600);
    setTimeout(() => el.remove(), 4200);
  }

  // Counting trips planned, arrivals and finished loops.
  let lastTrip = null;
  V.on('trip', t => {
    if (!t?.r || t.line === lastTrip) return;
    lastTrip = t.line;
    bump('routes');
    bumpDay('routes');
    checkBadges();
  });
  for (const ev of ['explore', 'voice']) V.on(ev, () => { bumpDay(ev); checkChallenges(); });
  V.on('gameOver', g => {
    bumpDay('game');
    st.daily.n.gameBest = Math.max(st.daily.n.gameBest || 0, g.miles);
    st.n.gameBest = Math.max(st.n.gameBest || 0, g.miles);
    const room = Math.max(0, 40 - (st.daily.n.gxp || 0)), gain = Math.min(room, Math.round(g.miles * 5));
    if (gain) { st.daily.n.gxp = (st.daily.n.gxp || 0) + gain; st.n.cxp = (st.n.cxp || 0) + gain; }
    keep(true);
    g.xp = gain;
    checkBadges();
  });
  V.on('modeMinute', () => { bumpDay('modeMin'); checkChallenges(); });
  V.on('arrived', t => {
    bump('arrived');
    bumpDay('arrived');
    if (t?.dest?.loop) bump('loops');
    checkBadges();
  });

  // ---------- the stats screen
  const dlg = $('#statsDlg');
  dlg.addEventListener('click', e => {
    const r = dlg.getBoundingClientRect();
    const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (e.target.closest('[data-close]') || (e.target === dlg && outside)) dlg.close();
  });
  const one = x => x < 10 ? x.toFixed(1) : Math.round(x).toLocaleString();
  function openStats() {
    const t = totals(), got = BADGES.filter(b => st.badges[b[0]]).length;
    $('#statsBody').innerHTML =
      `<div class="statgrid">` +
      `<div><b>${one(t.all)}</b><small>miles ridden</small></div>` +
      `<div><b>${one(t.week)}</b><small>this week</small></div>` +
      `<div><b>${t.streak}</b><small>day streak ${t.streak ? '🔥' : ''}</small></div>` +
      `<div><b>${one(t.best)}</b><small>best day (mi)</small></div>` +
      `</div>` +
      `<p class="goalrow">Weekly goal: <input id="goalIn" type="number" min="1" max="500" value="${st.goal}" inputmode="numeric"> miles · Level ${levelFor(xp())} ${esc(title(levelFor(xp())))} · ${xp()} XP</p>` +
      (V.perks?.reportHtml?.() || '') +
      (V.play?.ridesHtml?.() || '') +
      `<p class="saved">Versus driving, you've saved about <b>$${t.money.toFixed(2)}</b> and <b>${one(t.co2)} lb of CO₂</b> over ${t.days} riding day${t.days === 1 ? '' : 's'}${t.hours >= 1 ? ` and ${one(t.hours)} hours in the saddle` : ''}.</p>` +
      `<h3>Badges <small>${got} of ${BADGES.length}</small></h3>` +
      `<ul class="badges">${BADGES.map(([id, icon, name, how]) => {
        const when = st.badges[id];
        return `<li class="${when ? 'got' : ''}"><span>${icon}</span><b>${esc(name)}</b><small>${when ? new Date(when).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : esc(how)}</small></li>`;
      }).join('')}</ul>` +
      `<p class="hint">Miles count while VoltYonder is open and you're moving at riding speed. Savings assume a car costs about 40¢ a mile to run.</p>` +
      `<button type="button" class="link danger" data-act="stats-reset">Reset stats and badges</button>`;
    if (!dlg.open) dlg.showModal();
  }

  // ---------- today's ride score
  // Sunrise and sunset from the date and place (the standard sunrise equation; no service needed).
  const sunTimes = (...a) => V.sunTimes(...a);
  const dark = (t, sun) => sun.polarNight || (!sun.midnightSun && (t < sun.rise - 15 * 6e4 || t > sun.set + 15 * 6e4));
  function rideScore(e, isDark) {
    const f = e.tempC * 9 / 5 + 32;
    let s = 100;
    if (f < 60) s -= (60 - f) * 2.2; else if (f > 82) s -= (f - 82) * 2.5;
    s -= Math.max(0, e.windMph - 8) * 2.5;
    if (e.rainMm >= 1) s -= 55; else if (e.rainMm >= 0.2) s -= 35; else if (/rain|sleet|snow/.test(e.sky)) s -= 20;
    if (/snow|sleet/.test(e.sky)) s -= 20;
    if (/thunder/.test(e.sky)) s -= 30;
    if (isDark) s -= 25;
    return Math.round(Math.max(0, Math.min(100, s)));
  }
  const LEVEL = s => s >= 80 ? ['great', 'Great riding'] : s >= 60 ? ['good', 'Good riding'] : s >= 40 ? ['ok', 'OK for a ride'] : ['poor', 'Not a great day to ride'];
  const timeOf = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const hourOf = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric' });
  let today = null, todayFor = null, todayT = 0;
  async function loadToday() {
    const o = V.origin();
    if (!o || (todayFor && M.dist(todayFor, o) < 5000 && Date.now() - todayT < 20 * 6e4)) return;
    todayFor = o; todayT = Date.now();
    try {
      const f = await V.forecastAt(o), now = Date.now(), sun = sunTimes(o.lat, o.lon);
      const cur = f.series.reduce((b, e) => Math.abs(e.t - now) < Math.abs(b.t - now) ? e : b, f.series[0]);
      // The best hour still to come today (daylight only).
      const end = new Date(); end.setHours(23, 59, 0, 0);
      const ahead = f.series.filter(e => e.t >= now - 30 * 6e4 && e.t <= end.getTime() && !dark(e.t, sun));
      const best = ahead.reduce((b, e) => !b || rideScore(e, false) > rideScore(b, false) ? e : b, null);
      today = { score: rideScore(cur, dark(now, sun)), cur, best: best && { t: best.t, score: rideScore(best, false) }, sun, isDark: dark(now, sun) };
    } catch { today = null; }
    paintToday();
  }
  function paintToday() {
    const box = $('#todayCard');
    if (!box) return;
    if (!today) { box.hidden = true; return; }
    const { score, cur, best, sun, isDark } = today, [cls, label] = LEVEL(score);
    const f = Math.round(cur.tempC * 9 / 5 + 32), wet = cur.rainMm >= 0.2 || /rain|sleet|snow/.test(cur.sky);
    const bits = [`${f}°F`, cur.windMph < 4 ? 'calm' : `wind ${Math.round(cur.windMph)} mph`, wet ? 'wet' : 'dry'];
    if (isDark) bits.push('dark');
    const when = [];
    if (best && best.score > score + 4) when.push(`Best at ${hourOf(best.t)} (${best.score})`);
    const now = Date.now();
    if (sun.set) when.push(now < sun.rise ? `Sunrise ${timeOf(sun.rise)}` : now < sun.set ? `Sunset ${timeOf(sun.set)}` : `Sunrise ${timeOf(sun.rise + 864e5)}`);
    const range = $('#rangeNum')?.textContent;
    box.hidden = false;
    box.className = `today ${cls}`;
    box.innerHTML = `<div class="score"><b>${score}</b><small>/100</small></div>` +
      `<div><b>${label} now</b><small>${esc(bits.join(' · '))}</small>` +
      `<small>${esc([...when, range && range !== '–' ? `${range} mi of range today` : ''].filter(Boolean).join(' · '))}</small></div>`;
  }

  // ---------- ride ideas: loops that fit your battery
  // A triangle out and back from where you are, in three directions and three lengths,
  // routed on bike-friendly streets and checked against your battery, hills included.
  let ideas = null, ideasFor = null, ideasBusy = false;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function findIdeas() {
    const o = V.origin();
    if (!o) { V.toast('Set where you are first: allow location or tap the map.'); return; }
    if (ideasBusy) return;
    if (ideas && ideasFor && M.dist(ideasFor, o) < 300) { paintIdeas(); return; }
    ideasBusy = true; ideas = []; ideasFor = o;
    bumpDay('ideas'); checkChallenges();
    paintIdeas();
    const p = V.prof(), base = Math.random() * 360;
    const reach = p.flatRoadM; // flat one-way range with today's battery and reserve
    const wants = [0.3, 0.5, 0.7].map(k => Math.min(40 * MI, Math.max(1.5 * MI, reach * k)));
    for (let i = 0; i < 3; i++) {
      const len = wants[i];
      for (let tryDir = 0; tryDir < 2; tryDir++) { // a second direction if the first hits water or nothing
        const bearing = (base + i * 120 + tryDir * 60) % 360, side = len / (3 * M.DETOUR);
        const p1 = M.dest(o, bearing, side), p2 = M.dest(o, bearing + 60, side);
        try {
          const r = await V.getJSON(CFG.route(o, o, 0, [p1, p2]), null, 30000);
          const f = r?.features?.[0], coords = f?.geometry?.coordinates;
          if (!coords?.length) throw new Error('no route');
          const line = coords.map(([lon, lat]) => ({ lat, lon }));
          const cum = [0];
          for (let k = 1; k < line.length; k++) cum.push(cum[k - 1] + M.dist(line[k - 1], line[k]));
          const pts = V.resample(line, cum, 150);
          let el;
          try { el = V.smooth(pts, await V.elevations(pts), Math.max(150, 2 * pts[1].d)); } catch { el = pts.map(() => 0); }
          const res = M.trip(p, pts, el);
          if (res.deadIdx > 0 || res.arrivePct < S.reserve) continue; // doesn't fit the battery
          let name = '';
          try {
            const g = (await V.getJSON(`https://photon.komoot.io/reverse?lat=${p1.lat.toFixed(5)}&lon=${p1.lon.toFixed(5)}&limit=1&lang=en`, null, 8000)).features?.[0]?.properties || {};
            name = g.name || g.street || g.district || g.city || '';
          } catch { /* the name is a nice-to-have */ }
          if (V.origin() && M.dist(V.origin(), o) > 300) { ideasBusy = false; return; } // we've moved on
          ideas.push({ p1, p2, name, distM: res.distM, minutes: res.minutes, usePct: res.outWh / p.whPerPct, climb: res.climb, back: res.arrivePct });
          paintIdeas();
          break;
        } catch { /* try the next direction */ }
        await sleep(300);
      }
    }
    ideasBusy = false;
    paintIdeas();
  }
  function paintIdeas() {
    const box = $('#ideas');
    if (!box) return;
    if (!ideas) { box.innerHTML = ''; return; }
    const rows = ideas.map((x, i) => `<li><span class="loopic">🔁</span><div><b>${V.mi(x.distM)} mi loop${x.name ? ` via ${esc(x.name)}` : ''}</b>` +
      `<small>about ${V.hm(x.minutes)} · uses ${V.pct(x.usePct)} · ${V.ft(x.climb)} ft of climbing · back with ${V.pct(x.back)}</small></div>` +
      `<button type="button" data-act="idea-go" data-i="${i}">Ride it</button></li>`).join('');
    box.innerHTML = `<ul class="ideas">${rows}</ul>` +
      (ideasBusy ? '<p class="tline busy">Finding loop rides that fit your battery…</p>'
        : ideas.length ? '<button type="button" class="link" data-act="ideas-more">Show different loops</button>'
          : '<p class="tline">Couldn’t find a loop that fits your battery here. Try again after charging, or from a spot nearer some streets.</p>');
  }

  // ---------- the panel section: today's card, plus the ideas and stats buttons
  function paintStatsLine() {
    const b = $('#statsBtn');
    if (!b) return;
    const t = totals(), got = BADGES.filter(x => st.badges[x[0]]).length;
    b.innerHTML = `🏅 ${t.all >= 0.05 ? one(t.all) + ' mi' : 'Stats'} · ${got} badge${got === 1 ? '' : 's'}`;
  }
  function paintBox() {
    const box = $('#funBox');
    if (!box || box.dataset.ready) return;
    box.dataset.ready = '1';
    box.innerHTML = '<div id="meRow" class="merow"></div><div id="todayCard" class="today" hidden></div>' +
      '<div class="funrow"><button type="button" data-act="ridemode">🏁 Ride mode</button><button type="button" data-act="ideas">🔁 Ride ideas</button>' +
      '<button type="button" data-act="game" class="gamebtn">🎮 Range Run</button><button type="button" data-act="board">🏆 Leaderboard</button>' +
      '<button type="button" data-act="community">🌍 Community</button><button type="button" id="statsBtn" data-act="stats"></button></div>' +
      '<div id="ideas"></div><details id="chalBox" class="chal"></details>';
    paintStatsLine();
    paintMe();
  }
  let chalOpen = true;
  function paintMe() {
    const row = $('#meRow'), cb = $('#chalBox');
    if (!row || !cb) return;
    const x = xp(), L = levelFor(x), lo = floorXp(L), hi = floorXp(L + 1);
    const t = totals(), goal = st.goal, k = Math.min(1, t.week / goal), C = 2 * Math.PI * 22;
    const prof = window.VY_PROFILE?.cur || {};
    row.innerHTML =
      `<button type="button" class="ring${V.plusOn() ? ' plusring' : ''}" data-act="me" aria-label="Weekly goal: ${one(t.week)} of ${goal} miles">` +
      `<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="22" class="track"/><circle cx="26" cy="26" r="22" class="prog" style="stroke-dasharray:${C};stroke-dashoffset:${C * (1 - k)}"/></svg>` +
      `<span>${prof.emoji || '🛴'}</span></button>` +
      `<div class="lvl"><b>${esc(prof.name ? prof.name + ' · ' : '')}Level ${L} ${esc(title(L))}${V.plusOn() ? ' <i class="plustag">⚡ Plus' + (S.plus?.founder ? ' ⭐' : '') + '</i>' : ''}</b>` +
      `<div class="xpbar"><i style="width:${Math.round((x - lo) / (hi - lo) * 100)}%"></i></div>` +
      `<small>${x - lo} / ${hi - lo} XP · this week ${one(t.week)} of ${goal} mi${k >= 1 ? ' ✅' : ''}</small></div>` +
      (t.streak ? `<span class="flamechip${t.streak >= 7 ? ' hot' : ''}" title="${t.streak}-day riding streak">🔥<b>${t.streak}</b></span>` : '') +
      (t.streak >= 2 && t.today < 0.3 && new Date().getHours() >= 15 ? `<p class="streakrisk">🔥 Ride today to keep your ${t.streak}-day streak going!</p>` : '');
    const list = todays();
    const done = list.filter(c => st.daily.done[c[0]]).length;
    cb.open = chalOpen;
    cb.innerHTML = `<summary>Today's challenges <small>${done} of ${list.length} done</small></summary><ul>` +
      list.map(([id, icon, text, gain]) => `<li class="${st.daily.done[id] ? 'done' : ''}"><span>${st.daily.done[id] ? '✅' : icon}</span>${esc(text)}<small>+${gain} XP</small></li>`).join('') + '</ul>';
  }
  document.addEventListener('toggle', e => { if (e.target.id === 'chalBox') chalOpen = e.target.open; }, true);
  let plusWas = V.plusOn();
  V.on('update', () => { paintBox(); loadToday(); paintToday(); if (V.plusOn() !== plusWas) { plusWas = V.plusOn(); checkBadges(); paintMe(); } });
  // A new day brings new challenges, even if the app stays open.
  setInterval(() => { if (st.daily.date !== dayKey()) { st.daily = { date: dayKey(), n: {}, done: {} }; keep(); paintMe(); } }, 60000);

  document.addEventListener('change', e => {
    if (e.target.id !== 'goalIn') return;
    st.goal = Math.max(1, Math.min(500, Math.round(+e.target.value) || 10));
    e.target.value = st.goal;
    keep(true); paintMe();
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'stats') openStats();
    else if (a === 'ideas') findIdeas();
    else if (a === 'ideas-more') { ideas = null; ideasFor = null; findIdeas(); }
    else if (a === 'idea-go') {
      const x = ideas?.[+b.dataset.i], o = V.origin();
      if (!x || !o) return;
      V.planRoute({ lat: o.lat, lon: o.lon, name: `${V.mi(x.distM)} mi loop${x.name ? ' via ' + x.name : ''}`, place: 'Ride idea', loop: true, via: [x.p1, x.p2] });
    } else if (a === 'stats-reset' && confirm('Reset all your riding stats and badges? This can’t be undone.')) {
      st.days = {}; st.badges = {}; st.n = {}; st.level = 1; st.daily = { date: dayKey(), n: {}, done: {} };
      keep(true);
      openStats();
      paintStatsLine();
    }
  });

  paintBox();
  checkChallenges();
  V.fun = { totals, openStats, findIdeas, sunTimes, rideScore, badges: () => ({ ...st.badges }), state: st,
    xp, level: () => levelFor(xp()), title, confetti, celebrate, bumpDay, checkChallenges, checkBadges, todays, paintMe };
})();
