/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// Range Run: VoltYonder's own 3D arcade game. Ride as far as you can before the battery dies: switch lanes
// to dodge cones, rocks, potholes, barriers, cars and squirrels; jump (and fly off ramps); grab ⚡ charge,
// 🔋 batteries, coins and power-ups (🧲 magnet, 🛡️ shield, 🚀 turbo); Eco or Sport. Uphills drain faster,
// downhills give charge back. The world changes as you go (city, forest or snowy woods, beach, neon night)
// and follows real life (night, winter, rain or snow where you are).
// This file runs the menus, garage shop, missions, music, sounds, controls and scores; the 3D world is
// js/game3d.js (built from src/game3d.js with three.js), loaded the first time the game opens.
(() => {
  'use strict';
  const V = window.VY, P = window.VY_PROFILE;
  if (!V) return;
  const { $, esc } = V;
  const PK = P?.key || (k => k);
  const KEY = PK('voltyonder.game');
  const rec = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  rec.sound ??= true; rec.music ??= true; rec.coins ??= 0;
  rec.rides ||= ['kick']; rec.trails ||= ['electric']; rec.ride ||= 'kick'; rec.trail ||= 'electric';
  rec.totals ||= {}; rec.mtier ||= {}; rec.missions ||= []; rec.daily ||= { day: '', best: 0, plays: 0 };
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(rec)); } catch { /* storage full */ } };
  const utcDay = () => new Date().toISOString().slice(0, 10);
  const week = () => V.board?.utcWeek?.() || utcDay();
  const weekBest = w => rec.week === w ? rec.weekBest || 0 : 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const two = x => (Math.round(x * 100) / 100).toFixed(2);

  // ---------- the garage: rides and trails to unlock with coins (and two for Plus riders)
  const RIDES = [
    { id: 'kick', name: 'Kick scooter', icon: '🛴', price: 0 },
    { id: 'skate', name: 'E-skateboard', icon: '🛹', price: 250 },
    { id: 'ebike', name: 'E-bike', icon: '🚲', price: 500 },
    { id: 'moped', name: 'Moped', icon: '🛵', price: 800 },
    { id: 'hover', name: 'Hoverboard', icon: '🛸', price: 1200 },
    { id: 'rocket', name: 'Rocket scooter', icon: '🚀', price: 2000 },
    { id: 'golden', name: 'Golden Volt', icon: '⚡', plus: true },
  ];
  const TRAILS = [
    { id: 'electric', name: 'Electric', icon: '⚡', price: 0 },
    { id: 'hearts', name: 'Hearts', icon: '💗', price: 150 },
    { id: 'snow', name: 'Snowflakes', icon: '❄️', price: 200 },
    { id: 'rainbow', name: 'Rainbow', icon: '🌈', price: 300 },
    { id: 'fire', name: 'Fire', icon: '🔥', price: 400 },
    { id: 'sparkle', name: 'Sparkles', icon: '✨', price: 500 },
    { id: 'neon', name: 'Neon', icon: '💜', price: 700 },
    { id: 'aurora', name: 'Aurora', icon: '🌌', plus: true },
  ];
  const owns = (kind, id) => {
    const item = (kind === 'ride' ? RIDES : TRAILS).find(x => x.id === id);
    return !!item && (item.plus ? V.plusOn() : (kind === 'ride' ? rec.rides : rec.trails).includes(id));
  };
  function equipped() {
    if (!owns('ride', rec.ride)) rec.ride = 'kick';
    if (!owns('trail', rec.trail)) rec.trail = 'electric';
    return { ride: rec.ride, trail: rec.trail };
  }

  // ---------- missions: three at a time; finished ones pay coins and are replaced by harder ones
  const MISSIONS = [
    ['zaps', n => `Collect ${n} ⚡`, [10, 25, 50], 'sum'],
    ['coins', n => `Collect ${n} coins`, [60, 150, 300], 'sum'],
    ['ramps', n => `Jump off ${n} ramps`, [3, 8, 15], 'sum'],
    ['tricks', n => `Land ${n} ramp tricks`, [2, 6, 12], 'sum'],
    ['nearMisses', n => `Get ${n} close calls`, [3, 8, 16], 'sum'],
    ['powerups', n => `Grab ${n} power-ups`, [2, 5, 10], 'sum'],
    ['carsPassed', n => `Pass ${n} cars`, [5, 12, 25], 'sum'],
    ['smashes', n => `Smash ${n} things with 🚀 turbo`, [2, 6, 12], 'sum'],
    ['miles', n => `Ride ${n} mi in one run`, [1, 2, 3.5], 'max'],
    ['maxMult', n => `Reach a ×${n} coin combo`, [2, 3, 5], 'max'],
    ['ecoMiles', n => `Ride ${n} mi in Eco in one run`, [0.5, 1, 2], 'max'],
    ['clean', n => `Ride ${n} seconds without a crash`, [20, 45, 80], 'max'],
  ];
  const REWARD = [50, 100, 175];
  const mdef = id => MISSIONS.find(m => m[0] === id);
  function newMission() {
    const have = new Set(rec.missions.map(m => m.id));
    const pool = MISSIONS.filter(m => !have.has(m[0]));
    const [id, , ns, type] = pool[Math.floor(Math.random() * pool.length)];
    const tier = Math.min(2, rec.mtier[id] || 0);
    return { id, n: ns[tier], reward: REWARD[tier], base: type === 'sum' ? rec.totals[id] || 0 : 0, done: false };
  }
  rec.missions = rec.missions.filter(m => mdef(m.id));
  while (rec.missions.length < 3) rec.missions.push(newMission());
  const mprog = (m, live = {}) => mdef(m.id)[3] === 'sum' ? (rec.totals[m.id] || 0) + (live[m.id] || 0) - m.base : Math.max(m.best || 0, live[m.id] || 0);
  const mtext = m => mdef(m.id)[1](m.n);
  function missionsHtml(live) {
    return '<ul class="gmissions">' + rec.missions.map(m => {
      const p = Math.min(m.n, mprog(m, live)), k = Math.max(0, Math.min(1, p / m.n));
      return `<li class="${m.done ? 'done' : ''}"><span>${m.done ? '✅' : '🎯'}</span><div><b>${esc(mtext(m))}</b>` +
        `<i class="mbar"><i style="width:${k * 100}%"></i></i></div><small>${m.done ? 'Done!' : `🪙 ${m.reward}`}</small></li>`;
    }).join('') + '</ul>';
  }

  // ---------- sound: little synth effects and background music, made on the device
  let ac = null, master = null, noise = null;
  function audio() {
    if (ac) return ac;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch { ac = null; }
    return ac;
  }
  function tone(f1, f2, dur, type = 'sine', vol = 0.07, at = 0, out = master) {
    if (!ac) return;
    const t = ac.currentTime + at, o = ac.createOscillator(), v = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(v).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  function hiss(dur, vol = 0.08, f = 1200, at = 0, out = master) {
    if (!ac) return;
    const t = ac.currentTime + at, s = ac.createBufferSource(), fl = ac.createBiquadFilter(), v = ac.createGain();
    s.buffer = noise; fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = 0.8;
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(v).connect(out); s.start(t); s.stop(t + dur + 0.02);
  }
  const sfx = fn => { if (rec.sound && audio()) try { fn(); } catch { /* no sound */ } };
  const SFX = {
    lane: () => tone(380, 430, 0.05, 'sine', 0.025),
    jump: r => { tone(300, r ? 900 : 620, r ? 0.35 : 0.18, 'triangle', 0.06); if (r) hiss(0.35, 0.04, 2400); },
    land: () => { tone(120, 60, 0.12, 'sine', 0.09); hiss(0.08, 0.04, 500); },
    zap: () => tone(660, 1320, 0.12, 'triangle'),
    batt: () => { tone(523, 1046, 0.1, 'triangle'); tone(784, 1568, 0.14, 'triangle', 0.06, 0.08); },
    coin: c => tone(1046 * 2 ** ((c % 12) / 12), 1568 * 2 ** ((c % 12) / 12), 0.07, 'square', 0.03),
    power: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, f * 1.01, 0.18, 'triangle', 0.05, i * 0.06)),
    crash: () => { hiss(0.35, 0.16, 700); tone(180, 50, 0.32, 'sawtooth', 0.09); },
    smash: () => { hiss(0.2, 0.12, 1600); tone(240, 90, 0.18, 'square', 0.05); },
    shield: () => { tone(1500, 900, 0.25, 'sine', 0.06); tone(2200, 1400, 0.2, 'sine', 0.03, 0.05); },
    near: () => hiss(0.22, 0.07, 3000),
    trick: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, f, 0.12, 'square', 0.035, i * 0.07)),
    splash: () => hiss(0.25, 0.08, 900),
    world: () => [659, 880, 1318].forEach((f, i) => tone(f, f, 0.3, 'sine', 0.05, i * 0.1)),
    low: () => tone(880, 870, 0.09, 'square', 0.04),
    over: () => { tone(440, 220, 0.35, 'sawtooth', 0.07); tone(330, 110, 0.6, 'sawtooth', 0.07, 0.28); },
    mission: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.06, i * 0.08)),
    buy: () => [784, 1046, 1318].forEach((f, i) => tone(f, f, 0.14, 'triangle', 0.06, i * 0.07)),
    turbo: () => { hiss(0.6, 0.06, 1800); tone(200, 800, 0.5, 'sawtooth', 0.04); },
  };

  // Background music: a little chiptune loop that changes with each world and speeds up as you go.
  const PROG = {
    city: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
    forest: [[48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60]],
    snow: [[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55]],
    beach: [[53, 57, 60], [48, 52, 55], [55, 59, 62], [48, 52, 55]],
    neon: [[52, 55, 59], [48, 52, 55], [50, 54, 57], [47, 51, 54]],
  };
  const ARP = [0, 1, 2, 1, 2, 0, 1, 2];
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  const music = { on: false, gain: null, next: 0, step: 0, world: 'city', bpm: 118, timer: 0 };
  function musicStart() {
    if (!rec.music || music.on || !audio()) return;
    music.on = true;
    music.gain = ac.createGain(); music.gain.gain.value = 0.55; music.gain.connect(master);
    music.next = ac.currentTime + 0.05; music.step = 0;
    music.timer = setInterval(musicTick, 25);
  }
  function musicStop() {
    if (!music.on) return;
    music.on = false; clearInterval(music.timer);
    try { const g = music.gain; g.gain.setTargetAtTime(0, ac.currentTime, 0.08); setTimeout(() => g.disconnect(), 400); } catch { /* gone */ }
  }
  function musicTick() {
    if (!music.on) return;
    while (music.next < ac.currentTime + 0.12) {
      const s = music.step, t = Math.max(0, music.next - ac.currentTime), chord = (PROG[music.world] || PROG.city)[Math.floor(s / 8) % 4], b = s % 8, out = music.gain;
      if (b === 0 || b === 3 || b === 4 || b === 6) tone(hz(chord[0] - 12), hz(chord[0] - 12), 0.22, 'triangle', 0.09, t, out);
      const n = hz(chord[ARP[b]] + 12); tone(n, n, 0.11, 'square', 0.018, t, out);
      if (b % 2 === 1) hiss(0.04, 0.025, 7000, t, out);
      if (b === 0 || b === 4) tone(140, 45, 0.12, 'sine', 0.12, t, out);
      music.step++; music.next += 60 / music.bpm / 2;
    }
  }

  // ---------- the screen
  const box = $('#game');
  box.innerHTML =
    '<canvas class="g3" aria-hidden="true"></canvas>' +
    '<div class="gspeed" aria-hidden="true"></div><div class="gflash" aria-hidden="true"></div><div class="gfloats" aria-hidden="true"></div>' +
    '<div class="gtop"><span class="gwallet">🪙 <b>0</b></span><span class="gsp"></span>' +
    '<button type="button" class="gicon" data-g="music" aria-label="Music on or off"></button><button type="button" class="gicon" data-g="sound" aria-label="Sound on or off"></button>' +
    '<button type="button" class="gicon" data-g="close" aria-label="Close Range Run">✕</button></div>' +
    '<div class="ghud" hidden><div class="gbatt" aria-label="Battery"><i></i><b>100%</b></div>' +
    '<div class="gscore"><b>0.00</b><small>mi</small><em></em></div>' +
    '<div class="gcoins">🪙 <b>0</b><i class="gmult"></i></div>' +
    '<button type="button" class="gicon" data-g="pause" aria-label="Pause">⏸</button></div>' +
    '<div class="gpowers" aria-live="polite"></div><div class="gbanner" aria-live="polite"></div><div class="gtoast" aria-live="polite"></div>' +
    '<div class="gctrl" hidden><button type="button" class="gmode" data-g="mode"></button><button type="button" class="gjump" data-g="jump" aria-label="Jump">⤴</button></div>' +
    '<div class="gtut" hidden></div>' +
    '<div class="gscreen"></div>';
  const q = s => box.querySelector(s);
  const cv = q('.g3'), hud = q('.ghud'), top = q('.gtop'), screen = q('.gscreen'), ctrl = q('.gctrl'), banner = q('.gbanner'), toastEl = q('.gtoast');
  function paintToggles() {
    const m = q('[data-g="music"]'), s = q('[data-g="sound"]');
    m.textContent = rec.music ? '🎵' : '🔇'; m.classList.toggle('off', !rec.music);
    s.textContent = rec.sound ? '🔊' : '🔈'; s.classList.toggle('off', !rec.sound);
  }
  const paintWallet = () => { q('.gwallet b').textContent = rec.coins.toLocaleString(); };
  function showBanner(text) { banner.textContent = text; banner.classList.remove('show'); void banner.offsetWidth; banner.classList.add('show'); }
  let toastT = 0;
  function gtoast(text) { toastEl.textContent = text; toastEl.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('show'), 2600); }
  function flash(kind) { const f = q('.gflash'); f.className = 'gflash'; void f.offsetWidth; f.className = 'gflash ' + kind; }
  function floatText(text, x, y, color) {
    const el = document.createElement('div');
    el.className = 'gfloat'; el.textContent = text; el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.color = color || '#fff';
    q('.gfloats').appendChild(el); setTimeout(() => el.remove(), 1000);
  }

  // ---------- the 3D engine, loaded the first time
  let engine = null, loading = null, state = 'menu', daily = false, live = {}, lowSaid = 100;
  function loadEngine() {
    loading ||= import(new URL('js/game3d.js', document.baseURI).href).then(m => {
      engine = m.createEngine(cv, { hud: onHud, event: onEvent, over: onOver, float: floatText });
      return engine;
    }).catch(e => { loading = null; throw e; });
    return loading;
  }
  const color = () => { const c = P?.cur?.color; return /^#[0-9a-f]{6}$/i.test(c || '') ? parseInt(c.slice(1), 16) : 0x4f6bff; };
  function cond() {
    const w = V.weatherNow?.(), c = V.map.getCenter(), sun = V.sunTimes(c.lat, c.lng), t = Date.now(), m = new Date().getMonth();
    const night = sun.polarNight || (!sun.midnightSun && (t < sun.rise - 20 * 6e4 || t > sun.set + 20 * 6e4));
    return { night, winter: w?.kind === 'snow' || ((m === 11 || m <= 1) && (w ? w.tempC < 8 : true)), rain: w?.kind === 'rain', snow: w?.kind === 'snow' };
  }

  // ---------- menus
  // Where the 3D ride should show around a menu: above it on phones, to its left on wide screens.
  const wideScreen = () => innerWidth >= 900;
  function sheet(html, cls = '') {
    screen.hidden = false; screen.className = 'gscreen sheet ' + cls; screen.innerHTML = `<div class="gsheet">${html}</div>`;
    const h = screen.querySelector('.gsheet').offsetHeight / (box.clientHeight || innerHeight);
    engine?.frame(wideScreen() ? 0.2 : 0, wideScreen() ? 0 : Math.min(0.36, h / 2 + 0.02));
  }
  function card(html) { screen.hidden = false; screen.className = 'gscreen'; screen.innerHTML = `<div class="gcard">${html}</div>`; }
  addEventListener('resize', () => { if (!box.hidden && screen.classList.contains('sheet')) { const h = screen.querySelector('.gsheet')?.offsetHeight / (box.clientHeight || innerHeight) || 0; engine?.frame(wideScreen() ? 0.2 : 0, wideScreen() ? 0 : Math.min(0.36, h / 2 + 0.02)); } });
  function menu() {
    state = 'menu'; hud.hidden = true; ctrl.hidden = true; top.hidden = false; q('.gtut').hidden = true; q('.gspeed').classList.remove('on');
    musicStop();
    const e = equipped();
    engine?.showcase(e.ride, e.trail, color());
    const c = cond(), real = [c.night && '🌙 night', c.snow ? '🌨 snow' : c.winter && '❄️ winter', c.rain && '🌧 rain'].filter(Boolean);
    const today = rec.daily.day === utcDay();
    sheet('<h2 class="gtitle">⚡ Range Run</h2><p class="gsub">Ride as far as you can before your battery dies!</p>' +
      '<button type="button" class="primary big gplay" data-g="go">▶ Play</button>' +
      `<button type="button" class="gdaily" data-g="daily"><b>📅 Daily Run</b><small>The same road for everyone today${today && rec.daily.best ? ` · your best ${two(rec.daily.best)} mi` : ' · +50 🪙 for your first run'}</small></button>` +
      '<div class="grow"><button type="button" data-g="garage">🏪 Garage</button><button type="button" data-g="scores">🏆 Scores</button><button type="button" data-g="howto">❓ How to play</button></div>' +
      '<h3 class="gh">🎯 Missions</h3>' + missionsHtml() +
      `<p class="gbest">${rec.best ? `Best run: <b>${two(rec.best)} mi</b>` : 'Set your first score!'}${real.length ? ` · Real conditions: ${real.join(' · ')}` : ''}</p>`);
  }
  function howto() {
    state = 'howto';
    card('<h2>How to play</h2><ul class="ghow">' +
      '<li><b>👈 👉</b>Swipe or tap left and right (or ← →) to switch lanes</li>' +
      '<li><b>👆</b>Swipe up or tap ⤴ (or ↑ / Space) to jump over cones, rocks and holes. Swipe down to land fast</li>' +
      '<li><b>🛹</b>Ramps launch you high enough to fly over cars. Land it for a trick bonus!</li>' +
      '<li><b>⚡ 🔋</b>Grab charge to keep going. Coins buy new rides and trails in the Garage</li>' +
      '<li><b>🧲 🛡️ 🚀</b>Magnet pulls things in, shield blocks a crash, turbo smashes through everything</li>' +
      '<li><b>🌱 🔥</b>Eco saves battery; Sport is faster. Uphills drain more, downhills charge back</li>' +
      '<li><b>✨</b>Pickups, tricks and close calls build your combo: up to ×5 coins</li></ul>' +
      '<button type="button" class="primary big" data-g="menu">Got it</button>');
  }
  let gTab = 'ride', gSel = null;
  function garage() {
    state = 'garage'; top.hidden = false;
    const list = gTab === 'ride' ? RIDES : TRAILS, cur = gTab === 'ride' ? rec.ride : rec.trail;
    gSel ||= cur;
    const sel = list.find(x => x.id === gSel) || list[0];
    const e = equipped();
    engine?.showcase(gTab === 'ride' ? sel.id : e.ride, gTab === 'trail' ? sel.id : e.trail, color());
    const have = owns(gTab, sel.id), using = cur === sel.id;
    const action = using ? '<button type="button" class="primary big" disabled>✓ Using it</button>'
      : have ? `<button type="button" class="primary big" data-g="use" data-id="${sel.id}">Use the ${esc(sel.name)}</button>`
        : sel.plus ? '<button type="button" class="primary big" data-g="plus">⚡ Free with VoltYonder Plus</button>'
          : `<button type="button" class="primary big" data-g="buy" data-id="${sel.id}"${rec.coins < sel.price ? ' disabled' : ''}>Buy for 🪙 ${sel.price.toLocaleString()}</button>` +
            (rec.coins < sel.price ? `<p class="gsub">You need ${(sel.price - rec.coins).toLocaleString()} more coins. Keep riding!</p>` : '');
    sheet(`<div class="gtabs"><button type="button" data-g="gtab" data-tab="ride" aria-pressed="${gTab === 'ride'}">🛴 Rides</button><button type="button" data-g="gtab" data-tab="trail" aria-pressed="${gTab === 'trail'}">✨ Trails</button></div>` +
      `<div class="ggrid">${list.map(x => `<button type="button" class="gitem${x.id === sel.id ? ' sel' : ''}${owns(gTab, x.id) ? ' own' : ''}" data-g="gpick" data-id="${x.id}">` +
        `<span>${x.icon}</span><b>${esc(x.name)}</b><small>${cur === x.id ? '✓ Using' : owns(gTab, x.id) ? 'Owned' : x.plus ? '⚡ Plus' : '🪙 ' + x.price.toLocaleString()}</small></button>`).join('')}</div>` +
      action + '<button type="button" class="link" data-g="menu">‹ Back</button>', 'gshop');
  }

  // ---------- playing
  function go(isDaily) {
    if (!engine) return;
    audio(); try { ac?.resume?.(); } catch { /* fine */ }
    daily = !!isDaily;
    const e = equipped();
    const seed = daily ? [...('vy-daily-' + utcDay())].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) : 0;
    live = {}; lowSaid = 100;
    rec.missions.forEach(m => { m.done = m.done || mprog(m) >= m.n; });
    engine.frame(0, 0);
    onHud({ batt: 100, miles: 0, coins: 0, mult: 1, combo: 0, magnet: 0, shield: 0, turbo: 0, stats: {} });
    engine.start({ ride: e.ride, trail: e.trail, color: color(), seed, cond: cond() });
    state = 'play'; screen.hidden = true; hud.hidden = false; ctrl.hidden = false; top.hidden = true;
    setMode('eco');
    music.bpm = 118; music.world = 'city'; musicStart();
    if (!rec.tut) {
      const t = q('.gtut'); t.hidden = false; t.innerHTML = '<p>👈 👉 Swipe to switch lanes</p><p>👆 Swipe up to jump</p>';
      setTimeout(() => { t.hidden = true; }, 5000); rec.tut = true; keep();
    }
    showBanner(daily ? '📅 Daily Run: go!' : 'Go! 🛴');
  }
  function setMode(m) { const b = q('.gmode'); b.textContent = m === 'sport' ? '🔥 Sport' : '🌱 Eco'; b.classList.toggle('sport', m === 'sport'); }
  function pause() {
    if (state !== 'play') return;
    state = 'paused'; engine.pause(); musicStop();
    card(`<h2>Paused</h2>${missionsHtml(live)}<button type="button" class="primary big" data-g="resume">▶ Keep riding</button><button type="button" class="link" data-g="quit">Quit this run</button>`);
  }
  function resume() { state = 'play'; screen.hidden = true; engine.resume(); musicStart(); }

  function onHud(h) {
    live = h.stats;
    const b = q('.gbatt');
    b.querySelector('i').style.width = h.batt + '%';
    b.className = 'gbatt' + (h.batt <= 20 ? ' low' : h.batt <= 50 ? ' mid' : '');
    b.querySelector('b').textContent = Math.ceil(h.batt) + '%';
    q('.gscore b').textContent = two(h.miles);
    const best = daily ? (rec.daily.day === utcDay() ? rec.daily.best : 0) : rec.best;
    q('.gscore em').textContent = best ? `best ${two(best)}` : '';
    q('.gcoins b').textContent = h.coins;
    const mult = q('.gmult'); mult.textContent = h.mult > 1 ? `×${h.mult}` : ''; mult.classList.toggle('on', h.mult > 1);
    q('.gpowers').innerHTML = [['🧲', h.magnet, 9], ['🛡️', h.shield, 14], ['🚀', h.turbo, 3.4]].filter(x => x[1] > 0)
      .map(([e, t, max]) => `<span><b>${e}</b><i style="width:${Math.min(100, t / max * 100)}%"></i></span>`).join('');
    q('.gspeed').classList.toggle('on', h.turbo > 0 && !calm.matches);
    music.bpm = 118 + Math.min(26, h.miles * 7) + (h.turbo > 0 ? 10 : 0);
    if (state === 'play' && (h.batt <= 20 && lowSaid > 20 || h.batt <= 10 && lowSaid > 10) && h.batt > 0) {
      lowSaid = h.batt <= 10 ? 10 : 20; sfx(SFX.low); showBanner(h.batt <= 10 ? '🪫 10% left! Grab some ⚡' : '🔋 Battery low: switch to Eco');
    }
    if (h.batt > 25) lowSaid = 100;
    // missions finished during the run pay out straight away
    for (const m of rec.missions) {
      if (m.done || mprog(m, live) < m.n) continue;
      m.done = true; rec.coins += m.reward; rec.mtier[m.id] = (rec.mtier[m.id] || 0) + 1; keep();
      sfx(SFX.mission); gtoast(`✅ ${mtext(m)} · +${m.reward} 🪙`);
    }
  }
  let coinN = 0, coinT = 0;
  function onEvent(type, d) {
    switch (type) {
      case 'lane': sfx(SFX.lane); break;
      case 'jump': sfx(() => SFX.jump(d.ramp)); if (d.ramp) showBanner('🛹 Air time!'); break;
      case 'land': sfx(SFX.land); break;
      case 'pickup':
        if (d.kind === 'coin') { const n = Date.now(); coinN = n - coinT < 400 ? coinN + 1 : 0; coinT = n; sfx(() => SFX.coin(coinN)); }
        else if (d.kind === 'zap' || d.kind === 'batt') { sfx(d.kind === 'zap' ? SFX.zap : SFX.batt); flash('zap'); }
        else { sfx(d.kind === 'turbo' ? SFX.turbo : SFX.power); flash('power'); }
        if (d.mult > 1 && d.combo % 10 === 0) showBanner(`🔥 Combo ×${d.mult}!`);
        break;
      case 'crash': sfx(SFX.crash); flash('hit'); try { navigator.vibrate?.(120); } catch { /* not allowed */ } break;
      case 'smash': sfx(d.why === 'shield' ? SFX.shield : SFX.smash); break;
      case 'nearmiss': sfx(SFX.near); break;
      case 'trick': sfx(SFX.trick); break;
      case 'splash': sfx(SFX.splash); break;
      case 'world': if (state === 'play') { sfx(SFX.world); showBanner(d.name); } music.world = d.key; break;
      case 'hill': if (d.kind === 'up') showBanner('⛰️ Uphill! The battery drains faster'); else if (d.kind === 'down') showBanner('🏞️ Downhill: regen gives charge back'); break;
      case 'mode': setMode(d.mode); break;
      case 'empty': musicStop(); sfx(SFX.over); showBanner('🪫 Out of charge…'); break;
    }
  }
  async function onOver(res) {
    state = 'over'; hud.hidden = true; ctrl.hidden = true; q('.gspeed').classList.remove('on');
    const s = res.stats, miles = res.miles, w = week(), day = utcDay();
    let bonus = 0;
    if (daily) {
      if (rec.daily.day !== day) rec.daily = { day, best: 0, plays: 0 };
      if (!rec.daily.plays) bonus = 50;
      rec.daily.plays++; rec.daily.best = Math.max(rec.daily.best, miles);
    }
    rec.coins += res.coins + bonus;
    for (const m of rec.missions) if (mdef(m.id)[3] === 'max') m.best = Math.max(m.best || 0, s[m.id] || 0);
    for (const k of ['zaps', 'coins', 'ramps', 'tricks', 'nearMisses', 'powerups', 'carsPassed', 'smashes']) rec.totals[k] = (rec.totals[k] || 0) + (s[k] || 0);
    const doneNow = rec.missions.filter(m => m.done);
    rec.missions = rec.missions.filter(m => !m.done);
    while (rec.missions.length < 3) rec.missions.push(newMission());
    const newBest = miles > (rec.best || 0);
    rec.best = Math.max(rec.best || 0, miles);
    if (rec.week !== w) { rec.week = w; rec.weekBest = 0; }
    rec.weekBest = Math.max(rec.weekBest || 0, miles);
    rec.games = (rec.games || 0) + 1;
    keep(); paintWallet();
    const info = { miles, best: rec.best, newBest, daily };
    V.emit('gameOver', info);
    let rank = '';
    if (daily && V.board?.joined?.()) {
      try {
        const prof = P?.cur || {};
        const r = await V.community.call('POST', '/api/daily', { name: prof.name || 'Rider', emoji: prof.emoji || '🛴', color: prof.color || '', score: rec.daily.best, ride: equipped().ride, age13: true });
        if (r.you?.rank) rank = `You’re <b>#${r.you.rank}</b> of ${r.players} in today’s Daily Run`;
      } catch { /* offline: the best is kept here and sent after the next run */ }
    }
    if (newBest && miles > 0.3) V.fun?.confetti?.();
    setTimeout(() => {
      if (state !== 'over') return;
      top.hidden = false;
      card(`<div class="glogo">${newBest ? '🏆' : '🪫'}</div><h2>${newBest ? 'New best!' : 'Out of charge!'}</h2>` +
        `<p class="gbig"><b>${two(miles)}</b> mi</p>` +
        `<div class="gstats"><span>🪙 <b>+${res.coins + bonus}</b>${bonus ? ' (daily +50)' : ''}</span><span>⚡ ${s.zaps}</span><span>🛹 ${s.tricks}</span><span>😮 ${s.nearMisses}</span>${info.xp ? `<span>⭐ <b>+${info.xp} XP</b></span>` : ''}</div>` +
        (daily ? `<p class="gsub">📅 Daily Run · your best today ${two(rec.daily.best)} mi${rank ? '<br>' + rank : V.board?.joined?.() ? '' : '<br>Join the leaderboard to see how you rank.'}</p>`
          : `<p class="gsub">${newBest ? 'Your best run ever!' : `Your best: ${two(rec.best)} mi`}</p>`) +
        (doneNow.length ? `<p class="gdone">${doneNow.map(m => `✅ ${esc(mtext(m))} (+${m.reward} 🪙)`).join('<br>')}</p>` : '') +
        `<button type="button" class="primary big" data-g="${daily ? 'daily' : 'go'}">▶ Play again</button>` +
        '<div class="grow"><button type="button" data-g="garage">🏪 Garage</button><button type="button" data-g="menu">☰ Menu</button></div>');
    }, 500);
  }

  // ---------- open and close
  async function open() {
    if (V.play?.active?.() || V.nav?.active?.()) { V.toast('Finish your ride first. Eyes on the road! 🛴'); return; }
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    box.hidden = false; document.body.classList.add('gaming');
    paintToggles(); paintWallet(); top.hidden = false; hud.hidden = true; ctrl.hidden = true;
    if (!engine) {
      card('<div class="gspin"></div><h2>Building the 3D world…</h2><p class="gsub">Just a moment.</p>');
      try {
        if (!window.WebGLRenderingContext) throw new Error('no WebGL');
        await loadEngine();
      } catch (e) {
        console.warn('Range Run', e);
        card('<h2>3D isn’t available</h2><p class="gsub">This browser couldn’t start the 3D game. Try updating it, or play on another device.</p><button type="button" class="primary big" data-g="close">Close</button>');
        return;
      }
    }
    if (box.hidden) return;
    engine.setCond(cond());
    engine.wake();
    menu();
  }
  function close() {
    musicStop();
    if (state === 'play') engine?.pause();
    engine?.sleep();
    state = 'menu';
    box.hidden = true; document.body.classList.remove('gaming');
    V.wxfx?.paint?.();
  }

  // ---------- controls
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-g]');
    if (!b || b.disabled) return;
    const a = b.dataset.g;
    if (a === 'go') go(false);
    else if (a === 'daily') go(true);
    else if (a === 'menu') { gSel = null; menu(); }
    else if (a === 'howto') howto();
    else if (a === 'garage') { gSel = null; garage(); }
    else if (a === 'gtab') { gTab = b.dataset.tab; gSel = null; garage(); }
    else if (a === 'gpick') { gSel = b.dataset.id; garage(); }
    else if (a === 'buy') {
      const item = (gTab === 'ride' ? RIDES : TRAILS).find(x => x.id === b.dataset.id);
      if (!item || item.plus || rec.coins < item.price) return;
      rec.coins -= item.price; (gTab === 'ride' ? rec.rides : rec.trails).push(item.id);
      if (gTab === 'ride') rec.ride = item.id; else rec.trail = item.id;
      keep(); paintWallet(); sfx(SFX.buy); V.fun?.confetti?.(); garage();
      gtoast(`${item.icon} ${item.name} unlocked!`);
    } else if (a === 'use') { if (gTab === 'ride') rec.ride = b.dataset.id; else rec.trail = b.dataset.id; keep(); garage(); }
    else if (a === 'plus') { close(); V.openPlus?.(); }
    else if (a === 'scores') { close(); V.board?.open?.('daily'); }
    else if (a === 'pause') pause();
    else if (a === 'resume') resume();
    else if (a === 'quit') { engine.resume(); menu(); }
    else if (a === 'close') close();
    else if (a === 'jump') engine?.input('jump');
    else if (a === 'mode') engine?.input('mode');
    else if (a === 'sound') { rec.sound = !rec.sound; keep(); paintToggles(); }
    else if (a === 'music') { rec.music = !rec.music; keep(); paintToggles(); if (rec.music && state === 'play') musicStart(); else musicStop(); }
  });
  // Swipe or tap on the road.
  let sw = null;
  cv.addEventListener('pointerdown', e => { if (state !== 'play') return; sw = { x: e.clientX, y: e.clientY, done: false }; try { cv.setPointerCapture(e.pointerId); } catch { /* fine */ } });
  cv.addEventListener('pointermove', e => {
    if (!sw || sw.done || state !== 'play') return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 26) return;
    sw.done = true;
    engine.input(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'jump' : 'down'));
  });
  cv.addEventListener('pointerup', e => {
    if (!sw || state !== 'play') { sw = null; return; }
    if (!sw.done) { const r = cv.getBoundingClientRect(); engine.input(e.clientX - r.left < r.width / 2 ? 'left' : 'right'); }
    sw = null;
  });
  cv.addEventListener('pointercancel', () => { sw = null; });
  document.addEventListener('keydown', e => {
    if (box.hidden) return;
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); if (state === 'play') pause(); else if (state === 'garage' || state === 'paused' || state === 'howto') { if (state === 'paused') engine.resume(); menu(); } else close(); return; }
    if (state === 'play') {
      const keys = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'jump', w: 'jump', W: 'jump', ' ': 'jump', ArrowDown: 'down', s: 'down', S: 'down', e: 'mode', E: 'mode', Shift: 'mode' };
      if (keys[k]) { e.preventDefault(); engine.input(keys[k]); }
      else if (k === 'p' || k === 'P') pause();
    } else if (k === 'Enter' && state === 'menu' && !e.target.closest?.('button')) { e.preventDefault(); go(false); }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') pause(); });
  addEventListener('resize', () => { if (!box.hidden) engine?.resize(); });
  document.addEventListener('click', e => { if (e.target.closest('[data-act="game"]')) open(); });

  V.game = { open, close, best: () => rec.best || 0, weekBest, coins: () => rec.coins, dailyBest: () => rec.daily.day === utcDay() ? rec.daily.best : 0 };
})();
