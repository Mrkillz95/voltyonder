/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// Range Run: VoltYonder's own little arcade game. Ride as far as you can before the battery dies:
// switch lanes to dodge cones, rocks, potholes, cars and squirrels, grab ⚡ charge and 🔋 batteries, and
// choose Eco (slower, saves battery) or Sport (faster, drains it). Uphills drain faster and downhills give
// a little back, like on a real ride. The scenery follows real life: snow in winter, night after dark and
// rain when it's raining where you are. Your best run this week goes on the leaderboard if you've joined.
(() => {
  'use strict';
  const V = window.VY, P = window.VY_PROFILE;
  if (!V) return;
  const { $, esc } = V;
  const PK = P?.key || (k => k);
  const KEY = PK('voltyonder.game');
  const rec = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  rec.sound ??= true;
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(rec)); } catch { /* storage full */ } };
  const week = () => V.board?.utcWeek?.() || new Date().toISOString().slice(0, 10);
  const weekBest = w => rec.week === w ? rec.weekBest || 0 : 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const PX_MI = 9000; // pixels of road in a game mile
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = list => { let r = Math.random() * list.reduce((s, x) => s + x[1], 0); for (const x of list) if ((r -= x[1]) <= 0) return x[0]; return list[0][0]; };
  const TIPS = [
    'Eco mode drains the battery slower. Save Sport for the downhills.',
    'Uphills use more battery, in the game and on real rides. VoltYonder’s range halo counts every hill.',
    'Downhills give a little charge back, just like regenerative braking.',
    'Cold weather shrinks real batteries. VoltYonder uses live weather to adjust your range.',
    'Crashes cost a lot of battery. Smooth riding goes further!',
    'On real rides, keep a reserve. VoltYonder warns you before it runs low.',
  ];

  // ---------- the screen
  const box = $('#game');
  box.innerHTML =
    '<canvas class="gcv" aria-hidden="true"></canvas>' +
    '<div class="ghud"><div class="gbatt" aria-label="Battery"><i></i><b>100%</b></div>' +
    '<div class="gscore"><b>0.00</b><small>mi</small><em></em></div>' +
    '<button type="button" class="gicon" data-g="sound" aria-label="Sound on or off"></button>' +
    '<button type="button" class="gicon" data-g="close" aria-label="Close Range Run">✕</button></div>' +
    '<div class="gbanner" aria-live="polite"></div>' +
    '<button type="button" class="gmode" data-g="mode" hidden></button>' +
    '<div class="gscreen" aria-live="polite"></div>';
  const cv = box.querySelector('.gcv'), g = cv.getContext('2d');
  const hudBatt = box.querySelector('.gbatt'), hudScore = box.querySelector('.gscore'), banner = box.querySelector('.gbanner');
  const modeBtn = box.querySelector('.gmode'), screen = box.querySelector('.gscreen'), soundBtn = box.querySelector('[data-g="sound"]');
  let W = 0, H = 0, dpr = 1, PW = 0, OX = 0, RX = 0, RW = 0, LW = 0, PY = 0;
  function layout() {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = box.clientWidth; H = box.clientHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    PW = Math.min(W, 480); OX = (W - PW) / 2;
    RW = PW * 0.74; RX = OX + (PW - RW) / 2; LW = RW / 3;
    PY = H - Math.max(130, H * 0.2);
  }
  const laneX = i => RX + LW * (i + 0.5);
  addEventListener('resize', () => { if (!box.hidden) { layout(); if (G) G.x = laneX(G.lane); } });

  // ---------- sound (tiny synth beeps, made on the device)
  let ac = null;
  function tone(f1, f2, dur, type = 'sine', vol = 0.07) {
    if (!rec.sound) return;
    try {
      ac ||= new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), v = ac.createGain(), t = ac.currentTime;
      o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(v).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
    } catch { /* no sound on this device */ }
  }
  const SFX = {
    zap: () => tone(660, 1320, 0.12, 'triangle'),
    batt: () => { tone(520, 1040, 0.12, 'triangle'); setTimeout(() => tone(780, 1560, 0.16, 'triangle'), 90); },
    star: () => tone(1200, 1800, 0.09, 'square', 0.04),
    hit: () => tone(220, 55, 0.28, 'sawtooth', 0.11),
    splash: () => tone(500, 200, 0.18, 'sine', 0.06),
    low: () => tone(880, 870, 0.08, 'square', 0.04),
    over: () => { tone(440, 220, 0.3, 'sawtooth', 0.08); setTimeout(() => tone(330, 110, 0.5, 'sawtooth', 0.08), 260); },
    lane: () => tone(320, 360, 0.04, 'sine', 0.02),
  };
  const paintSound = () => { soundBtn.textContent = rec.sound ? '🔊' : '🔇'; };

  // ---------- the scene follows real life
  function scene() {
    const w = V.weatherNow?.(), m = new Date().getMonth();
    const c = V.map.getCenter(), sun = V.sunTimes(c.lat, c.lng), now = Date.now();
    const night = sun.polarNight || (!sun.midnightSun && (now < sun.rise - 20 * 6e4 || now > sun.set + 20 * 6e4));
    const winter = w?.kind === 'snow' || ((m === 11 || m <= 1) && (w ? w.tempC < 8 : true));
    return { night, winter, rain: w?.kind === 'rain', snow: w?.kind === 'snow',
      side: winter ? (night ? '#2b3444' : '#e9f1f8') : (night ? '#17281c' : '#5fb760'),
      side2: winter ? (night ? '#323d50' : '#dce8f3') : (night ? '#1c3022' : '#55a957'),
      road: night ? '#272b33' : '#4b5260', edge: night ? '#e5e7eb55' : '#f3f4f6',
      deco: winter ? ['🌲', '🌲', '⛄', '🏠', '🌲'] : ['🌳', '🌲', '🌷', '🏠', '🌳', '🌼'] };
  }

  // ---------- the game
  let G = null, S0 = scene(), raf = 0, last = 0, state = 'idle';
  function newGame() {
    S0 = scene();
    G = { t: 0, dist: 0, bonus: 0, batt: 100, lane: 1, x: laneX(1), mode: 'eco', objs: [], deco: [], parts: [], texts: [], wx: [],
      spawn: 0.9, pickT: 2.2, decoT: 0, inv: 0, shake: 0, slow: 0, hill: null, hillT: rnd(14, 20), lowSaid: 100, scroll: 0 };
    for (let i = 0; i < 10; i++) addDeco(rnd(-40, H));
    if (S0.rain || S0.snow) G.wx = Array.from({ length: S0.rain ? 90 : 70 }, () => ({ x: rnd(0, W), y: rnd(0, H), k: rnd(0.6, 1.3) }));
  }
  function addDeco(y) {
    const left = Math.random() < 0.5, x = left ? rnd(OX - 20, RX - 18) : rnd(RX + RW + 18, OX + PW + 20);
    G.deco.push({ x, y, e: S0.deco[Math.floor(Math.random() * S0.deco.length)], s: rnd(24, 34) });
  }
  const OBST = {
    cone: { e: '🚧', r: 17, dmg: 14 }, rock: { e: '🪨', r: 17, dmg: 14 }, hole: { r: 18, dmg: 10 },
    car: { r: 26, dmg: 24, rel: 0.45 }, squirrel: { e: '🐿️', r: 14, dmg: 8 }, puddle: { r: 20, dmg: 0 },
  };
  const CAR_COLORS = ['#ef4444', '#3b82f6', '#eab308', '#10b981', '#a855f7', '#f97316', '#e5e7eb'];
  function spawnRow() {
    const t = G.t, kinds = [['cone', 30], ['rock', 18], ['hole', 22], ['puddle', 12]];
    if (t > 8) kinds.push(['car', 16]);
    if (t > 14) kinds.push(['squirrel', 10]);
    const lanes = [0, 1, 2].sort(() => Math.random() - 0.5), n = t > 28 && Math.random() < 0.38 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const type = pick(kinds), o = { type, ...OBST[type], lane: lanes[i], x: laneX(lanes[i]), y: -60, rel: OBST[type].rel || 1 };
      if (type === 'car') { o.color = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]; o.y = -90; }
      if (type === 'squirrel') o.vx = (Math.random() < 0.5 ? -1 : 1) * rnd(50, 90);
      G.objs.push(o);
    }
  }
  function spawnPickup() {
    const free = [0, 1, 2].filter(l => !G.objs.some(o => o.lane === l && o.y < 60 && o.y > -140));
    if (!free.length) return;
    const lane = free[Math.floor(Math.random() * free.length)];
    const type = pick([['zap', 68], ['batt', 12], ['star', 20]]);
    G.objs.push({ type, pickup: true, e: { zap: '⚡', batt: '🔋', star: '⭐' }[type], r: 18, lane, x: laneX(lane), y: -50, rel: 1, bob: rnd(0, 6) });
  }
  const say = (text, x, y, color) => G.texts.push({ text, x, y, color, a: 1 });
  function showBanner(text) {
    banner.textContent = text; banner.classList.remove('show'); void banner.offsetWidth; banner.classList.add('show');
  }
  function move(dir) {
    if (state !== 'play') return;
    const n = Math.max(0, Math.min(2, G.lane + dir));
    if (n !== G.lane) { G.lane = n; SFX.lane(); }
  }
  function setMode(m) {
    if (!G) return;
    G.mode = m || (G.mode === 'eco' ? 'sport' : 'eco');
    modeBtn.textContent = G.mode === 'eco' ? '🌱 Eco · tap for Sport' : '🔥 Sport · tap for Eco';
    modeBtn.classList.toggle('sport', G.mode === 'sport');
  }

  function step(dt) {
    const t = (G.t += dt);
    // Hills: an uphill stretch, then a downhill one.
    if ((G.hillT -= dt) <= 0) {
      if (!G.hill) { G.hill = { kind: 'up', left: 5 }; showBanner('⛰️ Uphill! The battery drains faster'); }
      else if (G.hill.kind === 'up') { G.hill = { kind: 'down', left: 3.5 }; showBanner('🏞️ Downhill: regen gives charge back'); }
      else { G.hill = null; G.hillT = rnd(14, 24); return; }
      G.hillT = G.hill.left;
    }
    const sport = G.mode === 'sport', hill = G.hill?.kind;
    let speed = (300 + Math.min(270, t * 5)) * (sport ? 1.45 : 1) * (hill === 'up' ? 0.86 : hill === 'down' ? 1.15 : 1);
    if (G.slow > 0) { G.slow -= dt; speed *= 0.62; }
    const drain = (1.15 + Math.min(1.5, t * 0.013)) * (sport ? 1.85 : 1);
    G.batt += hill === 'down' ? 0.9 * dt : -drain * (hill === 'up' ? 2.1 : 1) * dt;
    G.batt = Math.min(100, G.batt);
    G.dist += speed * dt;
    G.scroll = (G.scroll + speed * dt) % 64;
    if (G.batt <= 20 && G.lowSaid > 20 || G.batt <= 10 && G.lowSaid > 10) { G.lowSaid = G.batt <= 10 ? 10 : 20; SFX.low(); showBanner(G.batt <= 10 ? '🪫 10% left! Grab some ⚡' : '🔋 Battery low: switch to Eco'); }
    if (G.batt > 25) G.lowSaid = 100;
    // Spawning: faster as you go.
    if ((G.spawn -= dt) <= 0) { spawnRow(); G.spawn = Math.max(0.42, 1.05 - t * 0.008) * (sport ? 0.8 : 1); }
    if ((G.pickT -= dt) <= 0) { spawnPickup(); G.pickT = Math.min(4.2, 1.9 + t * 0.018); }
    if ((G.decoT -= dt) <= 0) { addDeco(-40); G.decoT = rnd(0.25, 0.6) * 360 / speed; }
    // Move everything down the screen.
    G.x += (laneX(G.lane) - G.x) * Math.min(1, dt * 16);
    G.inv = Math.max(0, G.inv - dt); G.shake = Math.max(0, G.shake - dt);
    for (const d of G.deco) d.y += speed * dt;
    G.deco = G.deco.filter(d => d.y < H + 50);
    for (const o of G.objs) {
      o.y += speed * o.rel * dt;
      if (o.vx) { o.x += o.vx * dt; if (o.x < RX + 14 || o.x > RX + RW - 14) o.vx *= -1; }
      if (o.done || Math.abs(o.y - PY) > 60) continue;
      const hitR = o.type === 'car' ? 0 : o.r;
      const hit = o.type === 'car' ? Math.abs(o.x - G.x) < 30 && Math.abs(o.y - PY) < 46 : Math.hypot(o.x - G.x, o.y - PY) < 18 + hitR;
      if (!hit) continue;
      o.done = true;
      if (o.pickup) {
        if (o.type === 'zap') { G.batt = Math.min(100, G.batt + 12); say('+12% ⚡', o.x, o.y, '#facc15'); SFX.zap(); }
        else if (o.type === 'batt') { G.batt = Math.min(100, G.batt + 30); say('+30% 🔋', o.x, o.y, '#4ade80'); SFX.batt(); }
        else { G.bonus += 0.1; say('+0.1 mi ⭐', o.x, o.y, '#fde047'); SFX.star(); }
        for (let i = 0; i < 12; i++) G.parts.push({ x: o.x, y: o.y, vx: rnd(-120, 120), vy: rnd(-160, 40), a: 1, c: o.type === 'batt' ? '#4ade80' : '#facc15' });
      } else if (o.type === 'puddle') {
        G.slow = 0.9; say(S0.winter ? 'Ice! 🧊' : 'Splash! 💦', o.x, o.y, '#7dd3fc'); SFX.splash();
      } else if (G.inv <= 0) {
        G.batt -= o.dmg; G.inv = 1.2; G.shake = 0.35;
        say(`-${o.dmg}%`, G.x, PY - 30, '#f87171'); SFX.hit();
        try { navigator.vibrate?.(90); } catch { /* not allowed */ }
      }
    }
    G.objs = G.objs.filter(o => o.y < H + 100 && !(o.pickup && o.done));
    // The electric trail and floating text.
    if (!calm.matches) G.parts.push({ x: G.x + rnd(-6, 6), y: PY + 20, vx: rnd(-20, 20), vy: rnd(80, 160), a: 0.9, c: sport ? '#fb923c' : '#22d3ee', trail: true });
    for (const p of G.parts) { p.x += p.vx * dt; p.y += p.vy * dt + (p.trail ? speed * dt * 0.3 : 0); p.a -= dt * (p.trail ? 2.2 : 1.6); }
    G.parts = G.parts.filter(p => p.a > 0);
    for (const x of G.texts) { x.y -= 60 * dt; x.a -= dt * 0.9; }
    G.texts = G.texts.filter(x => x.a > 0);
    for (const p of G.wx) { p.y += (S0.rain ? 700 : 90) * p.k * dt + speed * 0.2 * dt; if (S0.snow) p.x += Math.sin((t + p.k) * 2) * 20 * dt; if (p.y > H) { p.y = -10; p.x = rnd(0, W); } }
    G.speed = speed;
    if (G.batt <= 0) gameOver();
  }

  // ---------- drawing
  function draw() {
    const sc = S0, t = G ? G.t : performance.now() / 1000;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (G?.shake && !calm.matches) g.translate(rnd(-1, 1) * G.shake * 18, rnd(-1, 1) * G.shake * 12);
    g.fillStyle = sc.side; g.fillRect(-20, -20, W + 40, H + 40);
    // grass or snow stripes
    g.fillStyle = sc.side2;
    const off = G ? G.scroll * 2 % 128 : 0;
    for (let y = -128 + off; y < H; y += 128) { g.fillRect(OX - 30, y, RX - OX + 30, 64); g.fillRect(RX + RW, y, OX + PW - RX - RW + 30, 64); }
    // the road
    const hill = G?.hill?.kind;
    g.fillStyle = sc.road; g.fillRect(RX, -20, RW, H + 40);
    if (hill) { g.fillStyle = hill === 'up' ? 'rgba(180,83,9,.22)' : 'rgba(22,163,74,.2)'; g.fillRect(RX, -20, RW, H + 40); }
    g.fillStyle = sc.edge; g.fillRect(RX - 4, -20, 4, H + 40); g.fillRect(RX + RW, -20, 4, H + 40);
    g.fillStyle = sc.night ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.8)';
    const dash = G ? G.scroll : (t * 120) % 64;
    for (let l = 1; l < 3; l++) for (let y = -64 + dash; y < H; y += 64) g.fillRect(RX + LW * l - 2, y, 4, 30);
    if (hill) { // chevrons show the slope
      g.fillStyle = hill === 'up' ? 'rgba(254,215,170,.35)' : 'rgba(187,247,208,.35)'; g.font = 'bold 28px system-ui'; g.textAlign = 'center';
      for (let y = -64 + dash; y < H; y += 128) for (let l = 0; l < 3; l++) g.fillText(hill === 'up' ? '︿' : '﹀', laneX(l), y);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (G) {
      for (const d of G.deco) { g.font = `${d.s}px system-ui`; g.fillText(d.e, d.x, d.y); }
      for (const o of G.objs) {
        if (o.done && !o.pickup && o.type !== 'puddle') g.globalAlpha = 0.45;
        if (o.type === 'hole') { g.fillStyle = '#111318'; g.beginPath(); g.ellipse(o.x, o.y, 22, 13, 0, 0, 6.283); g.fill(); g.strokeStyle = '#6b7280'; g.lineWidth = 2; g.stroke(); }
        else if (o.type === 'puddle') { g.fillStyle = sc.winter ? 'rgba(186,230,253,.85)' : 'rgba(56,189,248,.6)'; g.beginPath(); g.ellipse(o.x, o.y, 26, 14, 0, 0, 6.283); g.fill(); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(o.x - 7, o.y - 4, 8, 3, 0, 0, 6.283); g.fill(); }
        else if (o.type === 'car') {
          g.fillStyle = 'rgba(0,0,0,.25)'; roundRect(o.x - 21, o.y - 33, 46, 72, 10); g.fill();
          g.fillStyle = o.color; roundRect(o.x - 23, o.y - 36, 46, 72, 10); g.fill();
          g.fillStyle = 'rgba(15,23,42,.75)'; roundRect(o.x - 17, o.y - 4, 34, 18, 5); g.fill(); roundRect(o.x - 17, o.y - 28, 34, 12, 4); g.fill();
          g.fillStyle = '#fecaca'; g.fillRect(o.x - 20, o.y + 31, 9, 4); g.fillRect(o.x + 11, o.y + 31, 9, 4);
        } else if (o.pickup) {
          const bob = Math.sin(t * 5 + o.bob) * 4;
          g.fillStyle = o.type === 'batt' ? 'rgba(74,222,128,.28)' : 'rgba(250,204,21,.28)';
          g.beginPath(); g.arc(o.x, o.y + bob, 22 + Math.sin(t * 8) * 2, 0, 6.283); g.fill();
          g.font = '28px system-ui'; g.fillText(o.e, o.x, o.y + bob);
        } else { g.font = `${o.type === 'squirrel' ? 28 : 32}px system-ui`; g.fillText(o.e, o.x, o.y); }
        g.globalAlpha = 1;
      }
      for (const p of G.parts) { g.globalAlpha = Math.max(0, p.a); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.trail ? 3 : 3.5, 0, 6.283); g.fill(); }
      g.globalAlpha = 1;
      // headlight at night
      if (sc.night) {
        const grd = g.createRadialGradient(G.x, PY - 120, 10, G.x, PY - 120, 150);
        grd.addColorStop(0, 'rgba(255,244,200,.28)'); grd.addColorStop(1, 'rgba(255,244,200,0)');
        g.fillStyle = grd; g.beginPath(); g.moveTo(G.x - 10, PY - 10); g.lineTo(G.x - 110, PY - 290); g.lineTo(G.x + 110, PY - 290); g.closePath(); g.fill();
      }
      // you
      const prof = P?.cur || {}, color = /^#[0-9a-f]{6}$/i.test(prof.color || '') ? prof.color : '#4f6bff';
      g.globalAlpha = G.inv > 0 && Math.floor(G.inv * 10) % 2 ? 0.35 : 1;
      g.shadowColor = G.mode === 'sport' ? '#fb923c' : '#22d3ee'; g.shadowBlur = 18;
      g.fillStyle = sc.night ? '#111827' : '#fff'; g.beginPath(); g.arc(G.x, PY, 23, 0, 6.283); g.fill();
      g.shadowBlur = 0; g.lineWidth = 4; g.strokeStyle = color; g.stroke();
      g.font = '25px system-ui'; g.fillText(prof.emoji || '🛴', G.x, PY + 1);
      g.globalAlpha = 1;
      for (const x of G.texts) { g.globalAlpha = Math.max(0, x.a); g.font = 'bold 18px system-ui'; g.fillStyle = x.color; g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 3; g.strokeText(x.text, x.x, x.y); g.fillText(x.text, x.x, x.y); }
      g.globalAlpha = 1;
      if (G.wx.length) {
        g.strokeStyle = 'rgba(191,219,254,.6)'; g.fillStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1.4;
        for (const p of G.wx) { if (S0.rain) { g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - 2, p.y - 14); g.stroke(); } else { g.beginPath(); g.arc(p.x, p.y, 2 * p.k, 0, 6.283); g.fill(); } }
      }
      if (sc.night) { g.fillStyle = 'rgba(5,10,25,.18)'; g.fillRect(0, 0, W, H); }
    }
  }
  function roundRect(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  function hud() {
    if (!G) return;
    const b = Math.max(0, G.batt), miles = G.dist / PX_MI + G.bonus;
    hudBatt.querySelector('i').style.width = b + '%';
    hudBatt.className = 'gbatt' + (b <= 20 ? ' low' : b <= 50 ? ' mid' : '');
    hudBatt.querySelector('b').textContent = Math.ceil(b) + '%';
    hudScore.querySelector('b').textContent = miles.toFixed(2);
    hudScore.querySelector('em').textContent = rec.best ? `best ${rec.best.toFixed(2)}` : '';
  }
  function loop(ts) {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.033, (ts - (last || ts)) / 1000);
    last = ts;
    if (state === 'play') { step(dt); hud(); }
    else if (state === 'idle' && G) { G.scroll = (G.scroll + 120 * dt) % 64; for (const d of G.deco) d.y = (d.y + 120 * dt) % (H + 50); }
    draw();
  }

  // ---------- start, pause, game over
  function startScreen() {
    state = 'idle';
    newGame();
    modeBtn.hidden = true;
    const sc = S0, w = V.weatherNow?.();
    const real = [sc.night && '🌙 night', sc.snow ? '🌨 snow' : sc.winter && '❄️ winter', sc.rain && '🌧 rain'].filter(Boolean);
    screen.hidden = false;
    screen.innerHTML = `<div class="gcard"><div class="glogo">⚡</div><h2>Range Run</h2>` +
      `<p>Ride as far as you can before your battery dies!</p>` +
      `<ul class="ghow"><li><b>👈 👉</b> Tap the left or right side (or ← →) to switch lanes</li>` +
      `<li><b>⚡ 🔋</b> Grab charge · <b>⭐</b> bonus distance</li><li><b>🚧 🪨 🚗 🐿️</b> Dodge! Crashes cost battery</li>` +
      `<li><b>🌱 🔥</b> Eco saves battery, Sport goes faster</li></ul>` +
      (real.length ? `<p class="greal">Real conditions where you are: ${real.join(' · ')}${w ? ` · ${Math.round(w.tempC * 9 / 5 + 32)}°F` : ''}</p>` : '') +
      `<button type="button" class="primary big" data-g="go">▶ Start</button>` +
      `<p class="gbest">${rec.best ? `Your best: <b>${rec.best.toFixed(2)} mi</b>${weekBest(week()) ? ` · this week ${weekBest(week()).toFixed(2)} mi` : ''}` : 'Set your first score!'}</p></div>`;
    hud();
    screen.querySelector('[data-g="go"]').focus();
  }
  function go() {
    newGame();
    state = 'play';
    screen.hidden = true; screen.innerHTML = '';
    modeBtn.hidden = false; setMode('eco');
    showBanner('Go! 🛴');
    try { ac?.resume?.(); } catch { /* fine */ }
    tone(440, 880, 0.15, 'triangle');
  }
  function pause() {
    if (state !== 'play') return;
    state = 'paused';
    screen.hidden = false;
    screen.innerHTML = '<div class="gcard"><h2>Paused</h2><button type="button" class="primary big" data-g="resume">▶ Keep riding</button><button type="button" class="link" data-g="close">Quit</button></div>';
  }
  function resume() { state = 'play'; screen.hidden = true; last = 0; }
  function gameOver() {
    state = 'over';
    const miles = Math.round((G.dist / PX_MI + G.bonus) * 100) / 100, w = week();
    const newBest = miles > (rec.best || 0);
    rec.best = Math.max(rec.best || 0, miles);
    if (rec.week !== w) { rec.week = w; rec.weekBest = 0; }
    rec.weekBest = Math.max(rec.weekBest || 0, miles);
    rec.games = (rec.games || 0) + 1;
    keep();
    const info = { miles, best: rec.best, newBest };
    V.emit('gameOver', info);
    SFX.over();
    hud();
    modeBtn.hidden = true;
    const joined = V.board?.joined?.();
    setTimeout(() => {
      if (newBest && miles > 0.3) V.fun?.confetti?.();
      screen.hidden = false;
      screen.innerHTML = `<div class="gcard"><div class="glogo">${newBest ? '🏆' : '🪫'}</div><h2>${newBest ? 'New best!' : 'Out of charge!'}</h2>` +
        `<p class="gbig"><b>${miles.toFixed(2)}</b> mi</p>` +
        `<p>${newBest ? 'Your best run ever.' : `Your best: ${rec.best.toFixed(2)} mi`}${info.xp ? ` · <b>+${info.xp} XP</b>` : ''}</p>` +
        `<p class="gtip">💡 ${esc(TIPS[Math.floor(Math.random() * TIPS.length)])}</p>` +
        `<button type="button" class="primary big" data-g="go">▶ Play again</button>` +
        `<div class="btnrow"><button type="button" data-g="board">🏆 ${joined ? 'See the leaderboard' : 'Join the leaderboard'}</button><button type="button" data-g="close">Done</button></div></div>`;
      screen.querySelector('[data-g="go"]').focus();
    }, 700);
  }

  function openGame() {
    if (V.play?.active?.() || V.nav?.active?.()) { V.toast('Finish your ride first. Eyes on the road! 🛴'); return; }
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    box.hidden = false;
    document.body.classList.add('gaming');
    layout();
    paintSound();
    startScreen();
    last = 0;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }
  function closeGame() {
    cancelAnimationFrame(raf); raf = 0;
    state = 'idle';
    box.hidden = true;
    document.body.classList.remove('gaming');
    V.wxfx?.paint?.();
  }

  // ---------- controls
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-g]');
    if (!b) return;
    const a = b.dataset.g;
    if (a === 'go') go();
    else if (a === 'resume') resume();
    else if (a === 'close') closeGame();
    else if (a === 'mode') setMode();
    else if (a === 'sound') { rec.sound = !rec.sound; keep(); paintSound(); }
    else if (a === 'board') { closeGame(); V.board?.open?.('game'); }
  });
  cv.addEventListener('pointerdown', e => {
    if (state !== 'play') return;
    e.preventDefault();
    const r = cv.getBoundingClientRect();
    move(e.clientX - r.left < r.width / 2 ? -1 : 1);
  });
  document.addEventListener('keydown', e => {
    if (box.hidden) return;
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); if (state === 'play') pause(); else closeGame(); return; }
    if (state === 'play') {
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { e.preventDefault(); move(-1); }
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') { e.preventDefault(); move(1); }
      else if (k === ' ' || k === 'ArrowUp' || k === 'w' || k === 'W') { e.preventDefault(); setMode(); }
      else if (k === 'p' || k === 'P') pause();
    } else if ((k === 'Enter' || k === ' ') && (state === 'idle' || state === 'over') && !e.target.closest?.('button')) { e.preventDefault(); go(); }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') pause(); });
  document.addEventListener('click', e => { if (e.target.closest('[data-act="game"]')) openGame(); });

  V.game = { open: openGame, close: closeGame, best: () => rec.best || 0, weekBest };
})();
