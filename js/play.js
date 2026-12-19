/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// VoltYonder play: rider profiles screen, the drag-a-pin explorer, Ride mode (a live dashboard),
// and ride replays with a picture card to share. Rides are kept on this device only.
(() => {
  'use strict';
  const V = window.VY, P = window.VY_PROFILE;
  if (!V) return;
  const { $, esc, M, S, map, LL } = V;
  const MI = M.MI, MPH = 2.23694;
  const PK = P?.key || (k => k);
  const SESS = PK('voltyonder.sessions.v1');
  const one = x => x < 10 ? x.toFixed(1) : Math.round(x).toLocaleString();
  const clock = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
  const loadRides = () => { try { return JSON.parse(localStorage.getItem(SESS) || '[]'); } catch { return []; } };
  const saveRides = list => { try { localStorage.setItem(SESS, JSON.stringify(list.slice(0, 30))); } catch { /* storage full */ } };
  const closeOnBackdrop = dlg => dlg.addEventListener('click', e => {
    const r = dlg.getBoundingClientRect();
    const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (e.target.closest('[data-close]') || (e.target === dlg && outside)) dlg.close();
  });

  // ================= profiles =================
  const EMOJI = ['🛴', '🚲', '⚡', '🦊', '🐯', '🐼', '🦄', '🐸', '🐙', '🚀', '🌈', '🔥', '🌊', '🌵', '🍕', '🎧', '🎮', '👾', '🤖', '😎', '🥷', '🦸', '🐉', '🏁'];
  const COLORS = ['', '#16a34a', '#f97316', '#e11d48', '#a855f7', '#06b6d4', '#eab308', '#ec4899'];
  // Plus-only looks.
  const PLUS_EMOJI = ['👑', '💎', '🦁', '🐺', '🦅', '🏍️', '🌌', '🛸'];
  const PLUS_COLORS = ['#d4af37', '#14b8a6', '#8b5cf6', '#ff3864', '#22d3ee', '#84cc16'];
  const meDlg = $('#meDlg');
  if (meDlg) closeOnBackdrop(meDlg);
  function paintAvatar() {
    const b = $('#meBtn');
    if (b && P) { b.textContent = P.cur.emoji || '🛴'; b.classList.toggle('plusring', V.plusOn()); }
  }
  V.on('update', paintAvatar);
  function openMe() {
    if (!P || !meDlg) return;
    const cur = P.cur, f = V.fun;
    const L = f?.level?.() || 1, x = f?.xp?.() || 0, t = f?.totals?.() || { all: 0 };
    $('#meBody').innerHTML =
      `<div class="mehead"><span class="bigav">${cur.emoji || '🛴'}</span><div><b>${esc(cur.name || 'Rider')}</b>` +
      `<small>Level ${L} ${esc(f?.title?.(L) || '')} · ${x} XP · ${one(t.all)} mi · ${Object.keys(f?.badges?.() || {}).length} badges</small></div></div>` +
      `<label>Your name<input id="meName" type="text" maxlength="24" autocomplete="nickname" value="${esc(cur.name || '')}" placeholder="Rider"></label>` +
      `<p class="lbl">Avatar</p><div class="emojis">${EMOJI.map(e => `<button type="button" data-emoji="${e}" aria-pressed="${e === cur.emoji}">${e}</button>`).join('')}` +
        PLUS_EMOJI.map(e => `<button type="button" data-emoji="${e}" data-plus="1" class="${V.plusOn() ? '' : 'locked'}" aria-pressed="${e === cur.emoji}" title="Plus">${e}</button>`).join('') + '</div>' +
      `<p class="lbl">Colour</p><div class="swatches">${COLORS.map(c => `<button type="button" data-color="${c}" aria-pressed="${c === (cur.color || '')}" aria-label="${c || 'Default blue'}" style="background:${c || '#4f6bff'}"></button>`).join('')}` +
        PLUS_COLORS.map(c => `<button type="button" data-color="${c}" data-plus="1" class="${V.plusOn() ? '' : 'locked'}" aria-pressed="${c === (cur.color || '')}" aria-label="Plus colour ${c}" style="background:${c}"></button>`).join('') + '</div>' +
      (V.plusOn() ? '' : '<p class="hint">🔒 The last avatars and colours are Plus looks. <button type="button" class="link" data-act="plus">See Plus</button></p>') +
      `<p class="lbl">Riders on this phone</p><ul class="riders">${P.db.list.map(p => `<li class="${p.id === cur.id ? 'cur' : ''}"><span>${p.emoji || '🛴'}</span><b>${esc(p.name || 'Rider')}</b>` +
        (p.id === cur.id ? '<small>riding now</small>' : `<button type="button" data-rider="${p.id}">Switch</button>`) + '</li>').join('')}</ul>` +
      `<div class="btnrow"><button type="button" data-act="rider-add">+ Add a rider</button>` +
      (cur.id !== 'main' ? `<button type="button" class="link danger" data-act="rider-del">Remove ${esc(cur.name || 'this rider')}</button>` : '') + '</div>' +
      '<p class="hint">Each rider has their own ride, settings, stats, badges and colour. Everything stays on this phone.</p>';
    if (!meDlg.open) meDlg.showModal();
  }
  document.addEventListener('input', e => {
    if (e.target.id === 'meName' && P) { P.update({ name: e.target.value.trim() }); V.fun?.paintMe?.(); }
  });
  document.addEventListener('click', e => {
    const em = e.target.closest('[data-emoji]'), co = e.target.closest('[data-color]'), rd = e.target.closest('[data-rider]');
    if ((em || co)?.dataset.plus && !V.plusOn()) { V.toast('That’s a Plus look.'); V.openPlus?.(); return; }
    if (em && P) { P.update({ emoji: em.dataset.emoji }); paintAvatar(); openMe(); V.fun?.paintMe?.(); return; }
    if (co && P) { P.update({ color: co.dataset.color }); openMe(); return; }
    if (rd && P) { P.switchTo(rd.dataset.rider); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'me') openMe();
    else if (a === 'rider-add' && P) {
      const name = prompt('Name for the new rider?', '');
      if (name !== null) P.add({ name: name.trim(), emoji: EMOJI[1 + Math.floor(Math.random() * (EMOJI.length - 1))], color: COLORS[1 + Math.floor(Math.random() * (COLORS.length - 1))] });
    } else if (a === 'rider-del' && P && confirm(`Remove ${P.cur.name || 'this rider'} and all their rides, stats and settings from this phone?`)) {
      P.remove(P.cur.id);
    }
  });
  $('#meBtn')?.addEventListener('click', openMe);
  paintAvatar();

  // ================= drag-a-pin explorer =================
  // Drag the pin anywhere: an instant estimate of the battery you'd arrive with, from the range halo
  // (hills and wind included). Tap the pin for the exact route.
  let pin = null, pinState = '';
  const pinIcon = cls => L.divIcon({ className: 'explorepin ' + cls, html: '<span>🎯</span>', iconSize: [44, 44], iconAnchor: [22, 40] });
  function estimate(at) {
    const o = V.origin();
    if (!o) return null;
    const p = V.prof(), d = M.dist(o, at), b = M.bearing(o, at);
    const r = V.reach(b) || { one: p.flatRoadM / M.DETOUR, round: p.flatRoadM / M.DETOUR / 2 };
    const B = S.battery, R = S.reserve;
    if (d > r.one) return { cls: 'far', d, short: (d - r.one) * M.DETOUR, face: '🚫' };
    const arrive = R + (B - R) * (1 - d / r.one);
    if (d > r.round) return { cls: 'oneway', d, arrive, face: '😬' };
    return { cls: 'ok', d, arrive, home: R + (B - R) * (1 - d / r.round), face: '😎' };
  }
  function paintPin() {
    if (!pin) return;
    const e = estimate(pin.getLatLng() && { lat: pin.getLatLng().lat, lon: pin.getLatLng().lng });
    if (!e) { pin.setTooltipContent('Set where you are first'); return; }
    const text = e.cls === 'far' ? `${e.face} Too far: about ${V.mi(e.short)} mi short`
      : e.cls === 'oneway' ? `${e.face} You'd get there with about ${V.pct(e.arrive)}, but not back`
        : `${e.face} You can make it! Arrive with ~${V.pct(e.arrive)}, back home with ~${V.pct(e.home)}`;
    pin.setTooltipContent(`<b>${esc(text)}</b><small>${V.mi(e.d * M.DETOUR)} mi away by road (about) · tap for the exact route</small>`);
    if (e.cls !== pinState) {
      if (pinState) navigator.vibrate?.(e.cls === 'ok' ? 30 : [40, 40, 40]);
      pinState = e.cls;
      pin.setIcon(pinIcon(e.cls));
    }
  }
  function toggleExplore() {
    const btn = $('#exploreBtn');
    if (pin) { pin.remove(); pin = null; pinState = ''; btn?.classList.remove('on'); return; }
    if (!V.origin()) { V.toast('Set where you are first: allow location or tap the map.'); return; }
    pin = L.marker(map.getCenter(), { draggable: true, icon: pinIcon(''), autoPan: true, zIndexOffset: 2000 })
      .bindTooltip('', { permanent: true, direction: 'top', offset: [0, -40], className: 'exploretip' }).addTo(map);
    let raf = 0;
    pin.on('drag', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paintPin); });
    pin.on('dragend', () => { paintPin(); V.emit('explore'); });
    pin.on('click', () => {
      const ll = pin.getLatLng();
      V.planRoute({ lat: ll.lat, lon: ll.lng, name: 'Explorer pin', place: `${ll.lat.toFixed(4)}, ${ll.lng.toFixed(4)}` });
    });
    btn?.classList.add('on');
    paintPin();
    V.toast('Drag the 🎯 pin anywhere to see if you can make it.');
  }
  $('#exploreBtn')?.addEventListener('click', toggleExplore);
  V.on('update', () => { if (pin) paintPin(); });

  // ================= Ride mode =================
  const rm = $('#rideMode');
  let ride = null, tick = 0, wake = null, minuteMark = 0;
  async function keepAwake() { try { if (ride && 'wakeLock' in navigator && document.visibilityState === 'visible') wake = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ } }
  document.addEventListener('visibilitychange', () => { if (ride && document.visibilityState === 'visible') keepAwake(); });
  function startRideMode() {
    if (!V.gps() || V.manualStart()) { V.toast('Ride mode needs your GPS. Tap “Go to my location” first.'); return; }
    const p = V.prof(), g = V.gps();
    ride = { t0: Date.now(), distM: 0, top: 0, speed: 0, last: { lat: g.lat, lon: g.lon, t: Date.now() }, track: [[+g.lat.toFixed(6), +g.lon.toFixed(6)]],
      startPct: S.battery, whPerMi: p.whPerMi, whPerPct: p.whPerPct, vname: V.vname(V.vehicle()) };
    minuteMark = 0;
    rm.hidden = false;
    document.body.classList.add('riding');
    keepAwake();
    paintRide();
    clearInterval(tick);
    tick = setInterval(() => {
      paintRide();
      const mins = Math.floor((Date.now() - ride.t0) / 60000);
      while (minuteMark < mins) { minuteMark++; V.emit('modeMinute'); }
    }, 1000);
  }
  V.on('fix', g => {
    if (!ride || !g || g.acc > 30) return;
    const t = g.t || Date.now(), d = M.dist(ride.last, g);
    ride.speed = Math.max(0, g.speed || 0);
    if (g.acc <= 20 && ride.speed * MPH < 80) ride.top = Math.max(ride.top, ride.speed);
    if (d >= Math.max(8, g.acc * 0.8) && !(g.speed != null && g.speed < 0.6 && d < 30)) {
      ride.distM += d;
      ride.last = { lat: g.lat, lon: g.lon, t };
      ride.track.push([+g.lat.toFixed(6), +g.lon.toFixed(6)]);
      if (ride.track.length > 3000) ride.track = ride.track.filter((_, i) => i % 2 === 0 || i === ride.track.length - 1);
    }
    paintRide();
  });
  const battNow = () => Math.max(0, ride.startPct - ride.distM / MI * ride.whPerMi / ride.whPerPct);
  function paintRide() {
    if (!ride || rm.hidden) return;
    const secs = (Date.now() - ride.t0) / 1000, batt = battNow(), avg = secs > 5 ? ride.distM / secs : 0;
    const leftMi = Math.max(0, (batt - S.reserve) * ride.whPerPct / ride.whPerMi);
    const C = 2 * Math.PI * 92, k = Math.max(0, Math.min(1, batt / 100));
    const next = document.querySelector('#navBar:not([hidden])')?.innerText.replace(/[🔊🔇✕]/g, '').replace(/\s+/g, ' ').trim();
    rm.innerHTML =
      `<div class="rmtop"><b>${esc(ride.vname)}</b><button type="button" class="icon" data-act="rm-end" aria-label="End ride">✕</button></div>` +
      (next ? `<div class="rmnext">${esc(next)}</div>` : '') +
      `<div class="gauge"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="92" class="track"/>` +
      `<circle cx="100" cy="100" r="92" class="batt ${batt <= 15 ? 'low' : batt <= 35 ? 'mid' : ''}" style="stroke-dasharray:${C};stroke-dashoffset:${C * (1 - k)}"/></svg>` +
      `<div class="speed"><b>${Math.round(ride.speed * MPH)}</b><small>mph</small></div>` +
      `<div class="bat">🔋 ${V.pct(batt)} · ~${one(leftMi)} mi left</div></div>` +
      (V.perks?.coachHtml?.() || '') +
      `<div class="rmtiles"><div><b>${one(ride.distM / MI)}</b><small>miles</small></div><div><b>${clock(secs)}</b><small>time</small></div>` +
      `<div><b>${Math.round(avg * MPH)}</b><small>avg mph</small></div><div><b>${Math.round(ride.top * MPH)}</b><small>top mph</small></div></div>` +
      '<button type="button" class="primary big" data-act="rm-end">End ride</button>';
  }
  function endRideMode() {
    if (!ride) return;
    clearInterval(tick);
    try { wake?.release(); } catch { /* released */ }
    const secs = (Date.now() - ride.t0) / 1000;
    const rec = { id: Date.now(), t0: ride.t0, secs: Math.round(secs), distM: Math.round(ride.distM), top: ride.top, usedPct: ride.startPct - battNow(),
      vname: ride.vname, track: ride.track.length > 800 ? ride.track.filter((_, i) => i % Math.ceil(ride.track.length / 800) === 0) : ride.track };
    ride = null;
    document.body.classList.remove('riding');
    if (rec.distM > 50) { const list = loadRides(); list.unshift(rec); saveRides(list); }
    V.emit('rideEnded', rec);
    rm.innerHTML = `<div class="rmdone"><span class="bigemoji">${rec.distM > 1600 ? '🏆' : '👏'}</span><h2>${rec.distM > 50 ? 'Nice ride!' : 'Ride ended'}</h2>` +
      `<p>${one(rec.distM / MI)} mi in ${clock(rec.secs)} · top ${Math.round(rec.top * MPH)} mph · used about ${V.pct(Math.max(0, rec.usedPct))}</p>` +
      (rec.distM > 50 ? `<button type="button" class="primary big rmpost" data-act="post-ride" data-id="${rec.id}">🌍 Share it with the community</button>` +
        `<div class="btnrow"><button type="button" data-act="replay" data-id="${rec.id}">▶ Replay</button><button type="button" data-act="share" data-id="${rec.id}">📤 Share card</button></div>` : '') +
      '<button type="button" class="link" data-act="rm-close">Done</button></div>';
    if (rec.distM > 1600) V.fun?.confetti?.();
  }

  // ================= replay and share =================
  let replayLine = null, replayDot = null, replayRaf = 0;
  function replay(rec) {
    rm.hidden = true;
    if (!V.wide.matches) V.setSheet('hide');
    cancelAnimationFrame(replayRaf);
    replayLine?.remove(); replayDot?.remove();
    const pts = rec.track.map(([a, b]) => [a, b]);
    if (pts.length < 2) return;
    map.fitBounds(L.latLngBounds(pts), { padding: [60, 60] });
    replayLine = L.polyline([], { className: 'replay-line', interactive: false }).addTo(map);
    replayDot = L.circleMarker(pts[0], { radius: 8, className: 'replay-dot', interactive: false }).addTo(map);
    const dur = Math.min(9000, 2500 + pts.length * 8), t0 = performance.now();
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), n = Math.max(2, Math.ceil(pts.length * k));
      replayLine.setLatLngs(pts.slice(0, n));
      replayDot.setLatLng(pts[n - 1]);
      if (k < 1) replayRaf = requestAnimationFrame(step);
      else V.toast(`Replayed: ${one(rec.distM / MI)} mi in ${clock(rec.secs)}. Tap ▶ again in Stats to watch it again.`);
    };
    replayRaf = requestAnimationFrame(step);
    setTimeout(() => { replayLine?.remove(); replayDot?.remove(); replayLine = replayDot = null; }, dur + 15000);
  }
  // Routes start and end at home more often than not, so shared pictures leave out the first and
  // last 300 m: friends see the ride, not where you live.
  function trimTrack(track, m = 300) {
    if (track.length < 3) return track;
    const d = [0];
    for (let i = 1; i < track.length; i++) d.push(d[i - 1] + M.dist({ lat: track[i - 1][0], lon: track[i - 1][1] }, { lat: track[i][0], lon: track[i][1] }));
    const total = d[d.length - 1];
    if (total < 3 * m) return track.slice(Math.floor(track.length / 4), Math.ceil(track.length * 3 / 4)); // short ride: keep the middle half
    return track.filter((_, i) => d[i] >= m && d[i] <= total - m);
  }
  // A picture of the ride (route shape and stats) to share or save.
  function drawCard(rec) {
    const W = 1080, H = 1350, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d'), accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#4f6bff';
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0b0f1a'); bg.addColorStop(1, '#131a2e');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const prof = P?.cur || {};
    g.fillStyle = '#fff';
    g.font = '700 64px Inter, system-ui, sans-serif';
    g.fillText(`${prof.emoji || '🛴'} ${prof.name ? prof.name + '’s ride' : 'My ride'}`, 70, 130);
    g.fillStyle = '#9aa3b5';
    g.font = '500 36px Inter, system-ui, sans-serif';
    g.fillText(`${new Date(rec.t0).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} · ${rec.vname || ''}`, 70, 185);
    // the route, scaled into a box
    const box = { x: 90, y: 250, w: 900, h: 640 };
    const track = trimTrack(rec.track), lat0 = track[0][0], kx = Math.cos(lat0 * Math.PI / 180);
    const xs = track.map(p => p[1] * kx), ys = track.map(p => -p[0]);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const sc = Math.min(box.w / ((maxX - minX) || 1e-6), box.h / ((maxY - minY) || 1e-6));
    const ox = box.x + (box.w - (maxX - minX) * sc) / 2, oy = box.y + (box.h - (maxY - minY) * sc) / 2;
    const X = i => ox + (xs[i] - minX) * sc, Y = i => oy + (ys[i] - minY) * sc;
    g.lineJoin = g.lineCap = 'round';
    g.shadowColor = accent; g.shadowBlur = 30;
    g.strokeStyle = accent; g.lineWidth = 14;
    g.beginPath(); xs.forEach((_, i) => i ? g.lineTo(X(i), Y(i)) : g.moveTo(X(i), Y(i))); g.stroke();
    g.shadowBlur = 0;
    g.fillStyle = '#16a34a'; g.beginPath(); g.arc(X(0), Y(0), 18, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(X(xs.length - 1), Y(xs.length - 1), 18, 0, 7); g.fill();
    // stats
    const tiles = [[one(rec.distM / MI), 'miles'], [clock(rec.secs), 'time'], [String(Math.round(rec.distM / Math.max(1, rec.secs) * MPH)), 'avg mph'], [`${Math.max(0, Math.round(rec.usedPct))}%`, 'battery used']];
    tiles.forEach(([v, l], i) => {
      const x = 70 + (i % 2) * 480, y = 960 + Math.floor(i / 2) * 150;
      g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); g.roundRect ? g.roundRect(x, y, 450, 130, 24) : g.rect(x, y, 450, 130); g.fill();
      g.fillStyle = accent; g.font = '700 64px Inter, system-ui, sans-serif'; g.fillText(v, x + 30, y + 78);
      g.fillStyle = '#9aa3b5'; g.font = '500 30px Inter, system-ui, sans-serif'; g.fillText(l, x + 30, y + 115);
    });
    g.fillStyle = '#fff'; g.font = '700 40px Inter, system-ui, sans-serif';
    g.fillText('⚡ VoltYonder', 70, H - 50);
    g.fillStyle = '#9aa3b5'; g.font = '500 34px Inter, system-ui, sans-serif';
    g.textAlign = 'right'; g.fillText('voltyonder.com', W - 70, H - 50);
    return c;
  }
  async function shareCard(rec) {
    const c = drawCard(rec);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const day = new Date(rec.t0), stamp = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    const file = new File([blob], `voltyonder-ride-${stamp}.png`, { type: 'image/png' });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'My ride', text: `${one(rec.distM / MI)} mi on VoltYonder` }); return; }
    } catch (e) { if (e?.name === 'AbortError') return; }
    // No share sheet here: show it and offer a download.
    const url = URL.createObjectURL(blob);
    const dlg = $('#cardDlg');
    $('#cardBody').innerHTML = `<img src="${url}" alt="Your ride card"><a class="primary big" download="${file.name}" href="${url}">Save picture</a>`;
    dlg.showModal();
  }
  const cardDlg = $('#cardDlg');
  if (cardDlg) closeOnBackdrop(cardDlg);

  // Recent rides in the Stats screen.
  function ridesHtml() {
    const list = loadRides().slice(0, 8);
    if (!list.length) return '<p class="hint">Tap 🏁 Ride mode on your next ride to record it here, with a replay and a picture card to share.</p>';
    return '<h3>Recent rides</h3><ul class="recent">' + list.map(r => `<li><div><b>${one(r.distM / MI)} mi · ${clock(r.secs)}</b><small>${new Date(r.t0).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · top ${Math.round(r.top * MPH)} mph</small></div>` +
      `<button type="button" data-act="replay" data-id="${r.id}" aria-label="Replay">▶</button><button type="button" data-act="share" data-id="${r.id}" aria-label="Share card">📤</button><button type="button" data-act="post-ride" data-id="${r.id}" aria-label="Post to the community">🌍</button></li>`).join('') + '</ul>';
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act, rec = () => loadRides().find(r => String(r.id) === b.dataset.id);
    if (a === 'ridemode') startRideMode();
    else if (a === 'rm-end') endRideMode();
    else if (a === 'rm-close') { rm.hidden = true; rm.innerHTML = ''; }
    else if (a === 'replay') { const r = rec(); if (r) { $('#statsDlg')?.close(); replay(r); } }
    else if (a === 'share') { const r = rec(); if (r) shareCard(r); }
  });

  V.play = { battery: () => ride ? battNow() : null, drawCard, trimTrack, ridesHtml, startRideMode, endRideMode, replay, shareCard, toggleExplore, estimate, rides: loadRides, active: () => !!ride };
})();
