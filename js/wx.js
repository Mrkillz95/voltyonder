/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// Weather you can see: the live wind blows across the map, rain and snow fall on it when they're
// happening where you are, and from December 1 to January 6 the app wears its winter holiday look
// (lights on the panel, a ❄️ on the logo and a little snow). Uses the same free MET Norway forecast
// as the range maths. Switched off for people who prefer less motion, and in Settings.
(() => {
  'use strict';
  const V = window.VY;
  if (!V) return;
  const { $, S, map, L } = V;
  S.fx ||= { wx: true, festive: true };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const festiveNow = (d = new Date()) => (d.getMonth() === 11) || (d.getMonth() === 0 && d.getDate() <= 6);

  // ---------- what the weather is doing now
  let now = null; // { windMph, windDir (from), kind: 'rain' | 'snow' | '', mm, tempC, sky }
  async function readWeather() {
    const o = V.origin() || (() => { const c = map.getCenter(); return { lat: c.lat, lon: c.lng }; })();
    if (!S.weather) { now = null; paint(); return; }
    try {
      const f = await V.forecastAt(o), t = Date.now();
      let e = null;
      for (const x of f.series) if (!e || Math.abs(x.t - t) < Math.abs(e.t - t)) e = x;
      if (!e || Math.abs(e.t - t) > 3 * 3600e3) { now = null; paint(); return; }
      const sky = e.sky || '', snowy = /snow|sleet/.test(sky) || (e.rainMm > 0.1 && e.tempC <= 0.5);
      const wet = e.rainMm >= 0.1 || /rain|sleet|snow|thunder/.test(sky);
      now = { windMph: e.windMph, windDir: e.windDir, tempC: e.tempC, mm: e.rainMm, sky, kind: wet ? (snowy ? 'snow' : 'rain') : '' };
    } catch { now = null; }
    paint();
  }
  setInterval(() => { if (document.visibilityState === 'visible') readWeather(); }, 10 * 60e3);
  let firstFix = false;
  V.on('fix', () => { if (!firstFix) { firstFix = true; readWeather(); } });
  setTimeout(readWeather, 2500);

  // ---------- the little weather pill on the map
  const chip = document.createElement('button');
  chip.type = 'button'; chip.id = 'wxChip'; chip.className = 'wxchip'; chip.hidden = true;
  $('#mapWrap').appendChild(chip);
  // Night by the real sun where the map is (whatever map style is showing).
  function isNight() {
    const c = map.getCenter(), sun = V.sunTimes(c.lat, c.lng), t = Date.now();
    return sun.polarNight || (!sun.midnightSun && (t < sun.rise || t > sun.set));
  }
  const units = () => S.voice?.units === 'km' || (S.voice?.units !== 'mi' && !/^en-(US|LR|MM)|^my/.test(navigator.language || 'en-US'));
  function chipText() {
    const w = now, metric = units();
    const wind = w.windMph < 1.5 ? 'Calm' : `${Math.round(metric ? w.windMph * 1.609 : w.windMph)} ${metric ? 'km/h' : 'mph'} from ${COMPASS[Math.round(((w.windDir % 360) + 360) % 360 / 45) % 8]}`;
    const temp = metric ? `${Math.round(w.tempC)}°C` : `${Math.round(w.tempC * 9 / 5 + 32)}°F`;
    const sky = w.kind === 'snow' ? '🌨 Snow' : w.kind === 'rain' ? (/thunder/.test(w.sky) ? '⛈ Storm' : '🌧 Rain') : /cloud|fog/.test(w.sky) ? '☁️' : isNight() ? '🌙' : '☀️';
    return `<span>${sky}</span><span>💨 ${wind}</span><span>${temp}</span>${S.fx.wx && !calm.matches ? '' : '<span class="off">effects off</span>'}`;
  }
  chip.addEventListener('click', () => {
    S.fx.wx = !S.fx.wx; V.save(); paint();
    V.toast(S.fx.wx ? 'Weather on the map: on. You’re seeing the live wind, rain and snow.' : 'Weather on the map: off. Tap the pill again to turn it back on.');
  });

  // ---------- the animated layer: a canvas pane between the map tiles and the range ring
  const pane = map.createPane('wxfx');
  pane.style.zIndex = 390;
  pane.style.pointerEvents = 'none';
  const cv = L.DomUtil.create('canvas', 'wxcanvas', pane);
  const g = cv.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  function place() {
    const s = map.getSize();
    dpr = Math.min(2, devicePixelRatio || 1);
    if (s.x !== W || s.y !== H) {
      W = s.x; H = s.y;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      seed();
    }
    L.DomUtil.setPosition(cv, map.containerPointToLayerPoint([0, 0]));
  }
  map.on('move resize viewreset zoomend', place);
  map.on('zoomstart', () => { cv.style.opacity = '0'; });
  map.on('zoomend', () => { cv.style.opacity = ''; });

  let wind = [], drops = [], flakes = [];
  const rnd = (a, b) => a + Math.random() * (b - a);
  function seed() {
    const w = now, on = S.fx.wx && w;
    const nWind = on && w.windMph >= 2 ? Math.min(240, Math.round(18 + w.windMph * 7)) : 0;
    wind = Array.from({ length: nWind }, () => ({ x: rnd(0, W), y: rnd(0, H), age: rnd(0, 1), life: rnd(1.2, 3), k: rnd(0.7, 1.3) }));
    const nRain = on && w.kind === 'rain' ? Math.min(380, Math.round(90 + w.mm * 90)) : 0;
    drops = Array.from({ length: nRain }, () => ({ x: rnd(0, W), y: rnd(0, H), k: rnd(0.7, 1.3) }));
    const realSnow = on && w.kind === 'snow', festive = S.fx.festive && festiveNow() && !(on && w.kind === 'rain');
    const nSnow = realSnow ? Math.min(260, Math.round(110 + w.mm * 80)) : festive && S.fx.wx ? 45 : 0;
    flakes = Array.from({ length: nSnow }, () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(1, realSnow ? 3.2 : 2.4), k: rnd(0.5, 1.2), ph: rnd(0, 6.3) }));
  }

  let raf = 0, lastT = 0;
  const running = () => (wind.length || drops.length || flakes.length) && !calm.matches && S.fx.wx &&
    document.visibilityState === 'visible' && $('#rideMode')?.hidden !== false && !document.body.classList.contains('gaming');
  function frame(t) {
    raf = 0;
    if (!running()) { g.clearRect(0, 0, cv.width, cv.height); return; }
    raf = requestAnimationFrame(frame);
    if (t - lastT < 30) return; // about 30 frames a second is plenty, and kinder to batteries
    const dt = Math.min(0.06, (t - (lastT || t)) / 1000) || 0.03;
    lastT = t;
    const dark = document.body.classList.contains('map-dark');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const w = now || { windMph: 0, windDir: 0 };
    const to = ((w.windDir || 0) + 180) * Math.PI / 180, dx = Math.sin(to), dy = -Math.cos(to);
    const gust = 1 + 0.25 * Math.sin(t / 1700) + 0.12 * Math.sin(t / 530);
    // Wind: streaks that drift across the map, fading in and out.
    if (wind.length) {
      const sp = (24 + w.windMph * 7) * gust, len = 7 + w.windMph * 0.9;
      g.lineCap = 'round';
      g.lineWidth = 1.6;
      for (const p of wind) {
        p.age += dt / p.life;
        p.x += dx * sp * p.k * dt; p.y += dy * sp * p.k * dt;
        if (p.age >= 1 || p.x < -20 || p.x > W + 20 || p.y < -20 || p.y > H + 20) { p.x = rnd(0, W); p.y = rnd(0, H); p.age = 0; p.life = rnd(1.2, 3); }
        const a = Math.sin(p.age * Math.PI) * 0.55;
        g.strokeStyle = dark ? `rgba(220,235,255,${a})` : `rgba(30,64,140,${a * 0.75})`;
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - dx * len * p.k, p.y - dy * len * p.k); g.stroke();
      }
    }
    // Rain: slanted by the wind.
    if (drops.length) {
      const fall = 520, slant = Math.max(-0.6, Math.min(0.6, dx * w.windMph / 25));
      g.lineWidth = 1.2;
      g.strokeStyle = dark ? 'rgba(160,195,255,.55)' : 'rgba(40,90,180,.45)';
      g.beginPath();
      for (const p of drops) {
        p.y += fall * p.k * dt; p.x += fall * slant * p.k * dt;
        if (p.y > H + 10) { p.y = -10; p.x = rnd(-40, W + 40); }
        if (p.x < -40) p.x = W + 30; else if (p.x > W + 40) p.x = -30;
        g.moveTo(p.x, p.y); g.lineTo(p.x - slant * 14 * p.k, p.y - 14 * p.k);
      }
      g.stroke();
    }
    // Snow: drifting flakes.
    if (flakes.length) {
      g.fillStyle = 'rgba(255,255,255,.92)';
      g.strokeStyle = dark ? 'rgba(0,0,0,0)' : 'rgba(70,90,130,.35)';
      g.lineWidth = 0.8;
      for (const p of flakes) {
        p.ph += dt * 1.4;
        p.y += (28 + p.r * 14) * p.k * dt;
        p.x += (Math.sin(p.ph) * 14 + dx * w.windMph * 1.6) * dt;
        if (p.y > H + 6) { p.y = -6; p.x = rnd(0, W); }
        if (p.x < -6) p.x = W + 5; else if (p.x > W + 6) p.x = -5;
        g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.283); g.fill(); if (!dark) g.stroke();
      }
    }
  }
  function kick() { if (!raf && running()) { lastT = 0; raf = requestAnimationFrame(frame); } }
  document.addEventListener('visibilitychange', kick);
  calm.addEventListener?.('change', () => { seed(); kick(); });

  // ---------- the holiday look (December 1 to January 6)
  function paintFestive() {
    const on = S.fx.festive && festiveNow();
    document.body.classList.toggle('festive', on);
    const d = new Date();
    // Happy New Year, once, on January 1.
    if (on && d.getMonth() === 0 && d.getDate() === 1 && localStorage.getItem('voltyonder.ny') !== String(d.getFullYear())) {
      localStorage.setItem('voltyonder.ny', String(d.getFullYear()));
      setTimeout(() => { V.fun?.confetti?.(); V.fun?.celebrate?.('🎆', `Happy New Year! Here’s to great rides in ${d.getFullYear()}`, 'Happy New Year'); }, 1500);
    }
  }

  function paint() {
    chip.hidden = !now;
    if (now) chip.innerHTML = chipText();
    place(); seed(); kick(); paintFestive();
  }
  V.on('update', () => { if (!now) return; chip.innerHTML = chipText(); });
  V.on('sky', () => { if (now) chip.innerHTML = chipText(); });

  // ---------- settings
  const setDlg = $('#settings');
  $('#setBtn')?.addEventListener('click', () => {
    $('#setWxFx').checked = S.fx.wx;
    $('#setFestive').checked = S.fx.festive;
  });
  setDlg?.addEventListener('change', e => {
    if (e.target.id === 'setWxFx') { S.fx.wx = e.target.checked; V.save(); paint(); }
    else if (e.target.id === 'setFestive') { S.fx.festive = e.target.checked; V.save(); paint(); }
  });

  place();
  paintFestive();
  V.weatherNow = () => now;
  V.wxfx = { refresh: readWeather, paint };
})();
