/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
/* VoltYonder Plus: paid features built on the free app (window.VY comes from js/app.js).
   Everything here runs on the rider's device and is stored in this browser only. */
{
  const V = window.VY;
  const { S, save, M, CFG, L, map, $, esc, mi, pct, hm, clamp, LL, MI } = V;
  const plusOn = V.plusOn;

  // ---------- small helpers
  const median = a => {
    const s = [...a].sort((x, y) => x - y), n = s.length;
    return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null;
  };
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const closeOnBackdrop = dlg => dlg.addEventListener('click', e => {
    const r = dlg.getBoundingClientRect();
    const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (e.target.closest('[data-close]') || (e.target === dlg && outside)) dlg.close();
  });
  const dayLabel = t => new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const clock = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const localDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const vehicleByKey = key => {
    if (key.startsWith('custom:')) return S.custom && 'custom:' + S.custom.model === key ? S.custom : null;
    return VEHICLES.find(v => v.id === key) || VEHICLES.find(v => v.id === window.VEHICLE_ALIASES?.[key]) || null;
  };

  // ---------- upgrade screen
  const plusDlg = $('#plusDlg');
  closeOnBackdrop(plusDlg);
  V.openPlus = () => openPlus();
  let plan = 'yearly';
  const money = s => parseFloat(String(s).replace(/[^0-9.]/g, '')) || 0;
  function openPlus() {
    const c = CFG.plus, beta = c.mode !== 'paid', m = money(c.monthly), y = money(c.yearly);
    $('#plusMonthly').textContent = c.monthly;
    $('#plusYearly').textContent = c.yearly;
    if (m && y) {
      $('#plusSave').textContent = `Best value · save ${Math.round((1 - y / (m * 12)) * 100)}%`;
      $('#plusPerMonth').textContent = `about $${(y / 12).toFixed(2)} a month`;
    }
    const riders = V.community?.counts?.()?.riders;
    if (riders > 20) $('#plusSocial').textContent = `Join ${riders.toLocaleString()} riders on VoltYonder. Get a coach, alerts and perks for riding more.`;
    document.querySelectorAll('.plans .plan').forEach(b => b.setAttribute('aria-checked', String(b.dataset.plan === plan)));
    $('#plusNote').innerHTML = plusOn()
      ? `⚡ Plus is on for this device${S.plus.founder ? ' · ⭐ you’re a Founding Rider' : ''}.`
      : beta ? '🎁 <b>Free while it’s in beta.</b> Nothing is charged. Join now and keep the ⭐ <b>Founding Rider</b> badge forever.'
        : 'You’ll go to a secure checkout to pay. Cancel any time.';
    const label = beta ? 'Start free beta' : `Get Plus · ${plan === 'yearly' ? c.yearly + ' a year' : c.monthly + ' a month'}`;
    for (const id of ['#plusGo', '#plusGo2']) { $(id).hidden = plusOn(); $(id).textContent = label; }
    $('#plusOff').hidden = !plusOn();
    $('#plusKey').hidden = beta || plusOn();
    plusDlg.showModal();
    plusDlg.scrollTop = 0;
  }
  plusDlg.addEventListener('click', e => {
    const p = e.target.closest('.plans .plan');
    if (!p) return;
    plan = p.dataset.plan;
    openPlus();
  });
  // ---------- paid Plus: a license key from the checkout, checked by the community server
  async function checkKey(key) {
    const r = await fetch(CFG.community + '/api/license', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key }) });
    if (!r.ok) throw new Error('check failed');
    return !!(await r.json()).valid;
  }
  function turnOn(extra = {}) {
    S.plus = { on: true, since: Date.now(), beta: CFG.plus.mode !== 'paid', ...extra };
    save();
    rememberVehicle();
    plusDlg.close();
    V.toast('Plus is on. Enjoy! ⚡');
    placeMarks();
    calcCommute();
    V.update();
  }
  $('#plusKeyGo')?.addEventListener('click', async () => {
    const key = $('#plusKeyIn').value.trim();
    if (!key) { V.toast('Paste the license key from your receipt.'); return; }
    try {
      if (await checkKey(key)) turnOn({ key, checked: Date.now() });
      else V.toast('That key isn’t valid or active. Check your receipt email.');
    } catch { V.toast('Couldn’t check the key right now. Try again in a minute.'); }
  });
  // Re-check a paid key every few days; when Plus goes paid, the free beta ends on this device.
  (async () => {
    if (CFG.plus.mode !== 'paid' || !S.plus?.on) return;
    if (!S.plus.key) {
      S.plus = { on: false }; save();
      V.toast('The free Plus beta has ended. Thanks for testing! Get Plus to keep it.');
      return;
    }
    if (Date.now() - (S.plus.checked || 0) < 3 * 864e5) return;
    try {
      if (await checkKey(S.plus.key)) { S.plus.checked = Date.now(); save(); }
      else { S.plus = { on: false }; save(); V.update(); V.toast('Your Plus subscription has ended.'); }
    } catch { /* offline: try again next time */ }
  })();
  function goPlus() {
    if (CFG.plus.mode === 'paid') {
      const url = plan === 'yearly' ? CFG.plus.checkoutUrlYearly || CFG.plus.checkoutUrl : CFG.plus.checkoutUrl;
      if (url) location.href = url;
      return;
    }
    turnOn({ founder: true });
    V.fun?.confetti?.();
  }
  $('#plusGo').addEventListener('click', goPlus);
  $('#plusGo2').addEventListener('click', goPlus);
  // Everyone who had Plus during the beta is a Founding Rider.
  if (S.plus?.on && CFG.plus.mode !== 'paid' && !S.plus.founder) { S.plus.founder = true; save(); }
  $('#plusOff').addEventListener('click', () => {
    S.plus = { on: false };
    save();
    plusDlg.close();
    setCharging(false);
    V.setPlanWx(null);
    planLabel = '';
    placeMarks();
    V.update();
  });

  // ---------- garage: several vehicles, one tap to switch
  const gKey = g => g.vehicleId === 'custom' ? 'custom:' + (g.custom?.model || '') : g.vehicleId;
  const gVehicle = g => g.vehicleId === 'custom' ? g.custom
    : VEHICLES.find(v => v.id === g.vehicleId) || VEHICLES.find(v => v.id === window.VEHICLE_ALIASES?.[g.vehicleId]);
  function rememberVehicle() {
    if (!plusOn() || !V.vehicle()) return;
    const entry = S.vehicleId === 'custom' ? { vehicleId: 'custom', custom: S.custom } : { vehicleId: S.vehicleId };
    S.garage = [entry, ...S.garage.filter(g => gKey(g) !== gKey(entry))].slice(0, 10);
    save();
  }
  V.on('picked', () => { rememberVehicle(); renderBox(); });
  V.on('pickTop', () => {
    if (!plusOn() || !S.garage.length) return '';
    return '<h3>Your garage</h3>' + S.garage.map((g, i) => {
      const v = gVehicle(g);
      if (!v) return '';
      const cur = gKey(g) === V.calKey(V.vehicle()) || (g.vehicleId === S.vehicleId && g.vehicleId !== 'custom');
      return `<button type="button" data-garage="${i}" aria-current="${cur}">${V.avatar(v)}<span><b>${esc(V.vname(v))}</b><small>${v.wh} Wh · ${v.mph} mph${cur ? ' · riding now' : ''}</small></span></button>`;
    }).join('');
  });
  function useGarage(i) {
    const g = S.garage[i];
    if (!g || !gVehicle(g)) return;
    S.garage = [g, ...S.garage.filter((_, j) => j !== i)];
    V.setVehicle(g.vehicleId, g.vehicleId === 'custom' ? g.custom : null);
    $('#setup').open && $('#setup').close();
    V.toast(`Switched to ${V.vname(gVehicle(g))}`);
  }
  $('#setup').addEventListener('click', e => {
    const b = e.target.closest('[data-garage]');
    if (b) useGarage(+b.dataset.garage);
  });

  // ---------- ride tracking, My Real Range, battery health
  const PK = (window.VY_PROFILE?.key || (k => k));
  const RIDES = PK('voltyonder.rides.v1'), ACTIVE = PK('voltyonder.ride.active.v1');
  let rides = read(RIDES, []);
  let ride = read(ACTIVE, null); // a ride in progress survives a reload
  let wake = null, tick = 0, lastPersist = 0;

  async function keepAwake() {
    try { wake = await navigator.wakeLock?.request('screen'); } catch { wake = null; }
  }
  document.addEventListener('visibilitychange', () => { if (ride && document.visibilityState === 'visible') keepAwake(); });

  function startRide() {
    const g = V.gps();
    if (!g || V.manualStart()) { V.toast('Ride tracking needs your GPS. Allow location, then try again.'); return; }
    const v = V.vehicle();
    ride = {
      t0: Date.now(), startPct: S.battery, key: V.calKey(v), vname: V.vname(v), mode: S.mode[M.modeKey(v)],
      start: { lat: g.lat, lon: g.lon }, track: [[+g.lat.toFixed(6), +g.lon.toFixed(6), Date.now()]], distM: 0, warned: {},
    };
    // Only announce battery levels the ride actually goes down through.
    for (const lvl of [30, 20, 10]) if (S.battery <= lvl) ride.warned['b' + lvl] = true;
    write(ACTIVE, ride);
    keepAwake();
    askToNotify();
    startTick();
    renderBox();
    V.toast('Ride started. Keep VoltYonder open for live alerts.');
  }
  function startTick() { clearInterval(tick); tick = setInterval(() => ride && renderBox(), 5000); }

  V.on('fix', g => {
    if (!ride || g.acc > 50) return;
    const last = ride.track[ride.track.length - 1];
    const d = M.dist({ lat: last[0], lon: last[1] }, g);
    // Count a step only once it's bigger than the GPS wobble, so standing still adds nothing.
    if (d < Math.max(10, g.acc * 0.8)) return;
    if (g.speed != null && g.speed < 0.6 && d < 30) return;
    if (d > 1500 && Date.now() - last[2] < 15000) return; // a GPS jump, not real movement
    ride.track.push([+g.lat.toFixed(6), +g.lon.toFixed(6), Date.now()]);
    ride.distM += d;
    if (ride.track.length > 5000) ride.track = ride.track.filter((_, i) => i % 2 === 0 || i === ride.track.length - 1);
    if (Date.now() - lastPersist > 20000) { write(ACTIVE, ride); lastPersist = Date.now(); }
    checkAlerts(g);
    renderBox();
  });

  // Battery left now, worked out from distance ridden (the rider's own figure wins if lower).
  function estPct(p = V.prof()) {
    if (!ride) return S.battery;
    const used = ride.distM / MI * p.whPerMi / p.whPerPct;
    return Math.max(0, Math.min(S.battery, ride.startPct - used));
  }

  // ---------- live alerts
  function askToNotify() {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  }
  let alertT = 0;
  function alertRider(text, kind = 'warn', turn = false) {
    const bar = $('#alertBar');
    // Keep an urgent "turn back" warning on screen; a battery-level note is still spoken.
    const keep = !bar.hidden && bar.dataset.turn === '1' && !turn;
    if (S.alerts.voice && 'speechSynthesis' in window) {
      try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(text)); } catch { /* no voice */ }
    }
    if (S.alerts.vibrate) navigator.vibrate?.([300, 150, 300]);
    if (keep) return;
    bar.className = kind;
    bar.dataset.turn = turn ? '1' : '';
    bar.innerHTML = `<span>${esc(text)}</span><button type="button" data-act="alert-ok">OK</button>`;
    bar.hidden = false;
    clearTimeout(alertT);
    alertT = setTimeout(() => { bar.hidden = true; }, 20000);
    if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('VoltYonder', { body: text, icon: 'icons/icon-192.png', tag: 'voltyonder-alert' }); } catch { /* not allowed here */ }
    }
  }
  function checkAlerts(g) {
    if (!plusOn() || !ride) return;
    const p = V.prof();
    const left = estPct(p);
    const home = S.places.home || ride.start;
    const roadM = M.dist(g, home) * M.DETOUR;
    const needPct = roadM / MI * p.whPerMi / p.whPerPct;
    const spare = left - needPct;
    if (roadM > 800 && spare <= S.reserve + 3 && !ride.warned.turn) {
      ride.warned.turn = true;
      alertRider(`Turn back now to get ${S.places.home ? 'home' : 'back to your start'} with your ${S.reserve}% reserve. It's about ${mi(roadM)} miles.`, 'bad', true);
    }
    if (spare > S.reserve + 10) ride.warned.turn = false; // heading back: arm it again
    for (const lvl of [30, 20, 10]) {
      if (left <= lvl && !ride.warned['b' + lvl]) {
        ride.warned['b' + lvl] = true;
        alertRider(`Battery is about ${lvl} percent.`, lvl <= 10 ? 'bad' : 'warn');
      }
    }
  }

  // ---------- finishing a ride
  const endDlg = $('#endRideDlg');
  function paintEnd() {
    const el = $('#endBatt'), v = +el.value;
    $('#endBattOut').textContent = pct(v);
    el.style.setProperty('--pct', v + '%');
    el.style.setProperty('--fill', v <= 15 ? 'var(--bad)' : v <= 35 ? 'var(--warn)' : 'var(--accent)');
  }
  $('#endBatt').addEventListener('input', paintEnd);
  function endRide() {
    if (!ride) return;
    const mins = (Date.now() - ride.t0) / 60000;
    $('#endSummary').textContent = `${mi(ride.distM)} mi in ${hm(mins)}, starting at ${pct(ride.startPct)} battery.`;
    $('#endBatt').value = Math.round(estPct());
    paintEnd();
    endDlg.showModal();
  }
  $('#endDiscard').addEventListener('click', () => {
    if (!confirm('Discard this ride? It won’t be saved.')) return;
    stopRide();
    endDlg.close();
    renderBox();
  });
  function stopRide() {
    ride = null;
    localStorage.removeItem(ACTIVE);
    clearInterval(tick);
    try { wake?.release(); } catch { /* already released */ }
    wake = null;
    $('#alertBar').hidden = true;
  }
  $('#endSave').addEventListener('click', async () => {
    const r = ride, endPct = +$('#endBatt').value;
    endDlg.close();
    stopRide();
    const rec = {
      id: r.t0, t0: r.t0, t1: Date.now(), key: r.key, vname: r.vname, mode: r.mode, startPct: r.startPct, endPct,
      distM: Math.round(r.distM), riderLb: S.riderLb, cargoLb: S.cargoLb, tempF: V.liveWx()?.tempF ?? null,
      track: thin(r.track, 600),
    };
    rec.learn = rec.distM >= MI && rec.startPct - endPct >= 4;
    if (rec.learn) {
      V.status('Learning from your ride…', 'busy');
      try { await learn(rec); } catch (e) { console.warn('VoltYonder: could not learn from ride', e); }
      V.status();
    }
    rides = [...rides, rec].slice(-200);
    if (!write(RIDES, rides)) V.toast('Your device is out of space for ride history.');
    S.battery = endPct;
    save();
    V.paintBatt();
    retune(rec.key);
    V.update();
    V.toast(rec.ratio ? 'Ride saved. Your range is now tuned to how you ride.' : rec.learn ? 'Ride saved.' : 'Ride saved. Rides over a mile that use 4% or more teach VoltYonder your real range.');
  });
  function thin(track, max) {
    if (track.length <= max) return track;
    const k = Math.ceil(track.length / max);
    return track.filter((_, i) => i % k === 0 || i === track.length - 1);
  }

  // Compare what the ride really used with what the maths predicted for that exact route.
  async function learn(rec) {
    const v = vehicleByKey(rec.key) || V.vehicle();
    const line = rec.track.map(([lat, lon]) => ({ lat, lon }));
    const cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + M.dist(line[i - 1], line[i]));
    const pts = V.resample(line, cum, 150);
    const el = V.smooth(pts, await V.elevations(pts), Math.max(150, 2 * pts[1].d));
    const s = { ...S, battery: 100, reserve: 0, calib: 1, mode: { ...S.mode, [M.modeKey(v)]: rec.mode } };
    const p = M.profile(v, s, S.weather ? V.liveWx() : null);
    let predWh = 0, climb = 0;
    for (let i = 1; i < pts.length; i++) {
      const dh = el[i] - el[i - 1];
      predWh += M.segWh(p, pts[i].d - pts[i - 1].d, dh, M.bearing(pts[i - 1], pts[i]));
      if (dh > 0) climb += dh;
    }
    const actWh = (rec.startPct - rec.endPct) / 100 * p.fullWh;
    rec.predWh = Math.round(predWh);
    rec.actWh = Math.round(actWh);
    rec.climbM = Math.round(climb);
    const ratio = actWh / predWh;
    if (predWh > 1 && ratio > 0.3 && ratio < 3) rec.ratio = +ratio.toFixed(3);
  }

  // My Real Range: the middle of the last 8 learning rides (needs 2).
  function retune(key) {
    const r = rides.filter(x => x.key === key && x.ratio).slice(-8);
    if (r.length >= 2) S.calib[key] = +clamp(median(r.map(x => x.ratio)), 0.6, 1.8).toFixed(3);
    else delete S.calib[key];
    save();
  }

  // Battery health: early rides vs recent rides on the same vehicle (6+ rides over 3+ weeks).
  function health(key) {
    const r = rides.filter(x => x.key === key && x.ratio);
    if (r.length < 6 || r[r.length - 1].t0 - r[0].t0 < 21 * 864e5) return null;
    const early = median(r.slice(0, 3).map(x => x.ratio)), late = median(r.slice(-3).map(x => x.ratio));
    return { pct: clamp(early / late, 0.5, 1.05) * 100, n: r.length, since: r[0].t0 };
  }

  // ---------- ride history and GPX export
  const ridesDlg = $('#ridesDlg');
  closeOnBackdrop(ridesDlg);
  function openRides() {
    const key = V.calKey(V.vehicle());
    const mine = [...rides].reverse();
    const total = rides.reduce((a, r) => a + r.distM, 0);
    const k = S.calib[key], h = health(key), learnt = rides.filter(x => x.key === key && x.ratio).length;
    const tune = k ? `Your ${esc(V.vname(V.vehicle()))} uses <b>${Math.abs(Math.round((k - 1) * 100))}% ${k >= 1 ? 'more' : 'less'}</b> than the maths predicts, so every estimate is adjusted (from ${learnt} rides).`
      : `Log ${Math.max(0, 2 - learnt)} more ride${2 - learnt === 1 ? '' : 's'} over a mile on this vehicle to tune your range.`;
    const healthTxt = h ? `Battery health: about <b>${Math.round(h.pct)}%</b> of what it gave you on ${dayLabel(h.since)} (${h.n} rides).`
      : 'Battery health appears after 6 rides over 3 weeks or more.';
    $('#ridesBody').innerHTML =
      `<div class="sumrow"><div><b>${rides.length}</b><small>rides</small></div><div><b>${mi(total)}</b><small>miles</small></div><div><b>${learnt}</b><small>used to tune</small></div></div>` +
      `<p class="tline">${tune}</p><p class="tline">${healthTxt}</p>` +
      (mine.length ? '<ul class="ridelist">' + mine.map(r => {
        const used = r.startPct - r.endPct, mins = (r.t1 - r.t0) / 60000;
        const whmi = r.actWh && r.distM ? ` · ${Math.round(r.actWh / (r.distM / MI))} Wh/mi` : '';
        return `<li><div><b>${dayLabel(r.t0)}, ${clock(r.t0)}</b><small>${esc(r.vname)} · ${mi(r.distM)} mi · ${hm(mins)} · used ${pct(used)}${whmi}${r.ratio ? ' · tuned' : ''}</small></div>` +
          `<span><button type="button" data-act="gpx" data-id="${r.id}">GPX</button><button type="button" class="x" data-act="del-ride" data-id="${r.id}" aria-label="Delete this ride"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></span></li>`;
      }).join('') + '</ul>' : '<p class="hint">No rides yet. Tap Start ride before you set off.</p>');
    if (!ridesDlg.open) ridesDlg.showModal();
  }
  const xml = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
  function exportGpx(id) {
    const r = rides.find(x => x.id === id);
    if (!r) return;
    const name = `${r.vname} ride, ${dayLabel(r.t0)}`;
    const pts = r.track.map(([lat, lon, t]) => `<trkpt lat="${lat}" lon="${lon}"><time>${new Date(t).toISOString()}</time></trkpt>`).join('\n');
    const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="VoltYonder" xmlns="http://www.topografix.com/GPX/1/1">\n<metadata><name>${xml(name)}</name><time>${new Date(r.t0).toISOString()}</time></metadata>\n<trk><name>${xml(name)}</name><type>cycling</type><trkseg>\n${pts}\n</trkseg></trk>\n</gpx>\n`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
    a.download = `voltyonder-${localDate(new Date(r.t0))}-${clock(r.t0).replace(/\W+/g, '')}.gpx`;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  function deleteRide(id) {
    if (!confirm('Delete this ride from your history?')) return;
    const r = rides.find(x => x.id === id);
    rides = rides.filter(x => x.id !== id);
    write(RIDES, rides);
    if (r) retune(r.key);
    V.update();
    openRides();
  }

  // ---------- saved places and commute check
  const placeIcon = t => L.divIcon({ className: 'place', html: `<span>${t}</span>`, iconSize: [28, 28] });
  const marks = { home: L.marker([0, 0], { icon: placeIcon('H'), title: 'Home', keyboard: false }), work: L.marker([0, 0], { icon: placeIcon('W'), title: 'Work', keyboard: false }) };
  function placeMarks() {
    for (const k of ['home', 'work']) {
      const p = S.places[k];
      if (plusOn() && p) marks[k].setLatLng(LL(p)).addTo(map); else marks[k].remove();
    }
  }
  V.on('popup', at => plusOn()
    ? `<button type="button" data-act="save-place" data-kind="home" data-lat="${at.lat}" data-lon="${at.lon}">Set as Home</button><button type="button" data-act="save-place" data-kind="work" data-lat="${at.lat}" data-lon="${at.lon}">Set as Work</button>`
    : '');
  function savePlace(kind, lat, lon) {
    S.places[kind] = { lat: +lat, lon: +lon };
    save();
    map.closePopup();
    placeMarks();
    V.toast(kind === 'home' ? 'Home saved' : 'Work saved');
    calcCommute();
  }

  let commute = null, commuteFor = '';
  async function calcCommute() {
    const { home, work } = S.places;
    if (!plusOn() || !home || !work) { commute = null; commuteFor = ''; renderBox(); return; }
    const k = [home.lat, home.lon, work.lat, work.lon].map(x => (+x).toFixed(4)).join();
    if (k === commuteFor && commute && !commute.error) { renderBox(); return; }
    commuteFor = k;
    commute = { loading: true };
    renderBox();
    try {
      const r = await V.getJSON(CFG.route(home, work, 0), null, 30000);
      const coords = r?.features?.[0]?.geometry?.coordinates;
      if (!coords?.length) throw new Error('No route');
      const line = coords.map(([lon, lat]) => ({ lat, lon }));
      const cum = [0];
      for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + M.dist(line[i - 1], line[i]));
      const pts = V.resample(line, cum, 150);
      let el;
      try { el = V.smooth(pts, await V.elevations(pts), Math.max(150, 2 * pts[1].d)); } catch { el = pts.map(() => 0); }
      if (k === commuteFor) commute = { pts, el };
    } catch {
      if (k === commuteFor) commute = { error: true };
    }
    renderBox();
  }
  function commuteHtml(p) {
    const { home, work } = S.places;
    if (!home || !work) {
      return `<p class="hint">${home ? 'Tap the map at work and choose Set as Work' : 'Tap the map at home and choose Set as Home'} to check your commute.</p>`;
    }
    if (!commute || commute.loading) return '<p class="hint">Checking your commute…</p>';
    if (commute.error) return '<p class="hint">Couldn’t route your commute. <button type="button" class="link" data-act="commute-retry">Try again</button></p>';
    const t = M.trip(p, commute.pts, commute.el);
    const round = (t.outWh + t.backWh) / p.whPerPct;
    const days = Math.floor((100 - S.reserve) / Math.max(round, 0.1));
    const after = S.battery - round;
    return `<div class="commute"><b>Home ⇄ Work</b><small>${mi(t.distM)} mi each way · a round trip uses ${pct(round)}</small>` +
      `<p>A full charge covers <b>${days} day${days === 1 ? '' : 's'}</b> of commuting, keeping your ${S.reserve}% reserve.</p>` +
      `<p class="${after < S.reserve ? 'warn' : ''}">${after >= S.reserve ? `With ${pct(S.battery)} now, you’d finish today’s round trip with ${pct(after)}.` : `With ${pct(S.battery)} now, charge before today’s round trip.`}</p>` +
      `<div class="btns"><button type="button" data-act="go-place" data-kind="work">Route to work</button><button type="button" data-act="go-place" data-kind="home">Route home</button></div></div>`;
  }

  // ---------- ride planner (forecast weather for a chosen time)
  const planDlg = $('#planDlg');
  closeOnBackdrop(planDlg);
  let forecast = null, planLabel = '';
  async function openPlan() {
    const o = V.origin();
    if (!o) { V.toast('Set where you are first: allow location or tap the map.'); return; }
    const days = $('#planDay'), hours = $('#planHour');
    const now = new Date();
    days.innerHTML = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      return `<option value="${localDate(d)}">${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'long' })}</option>`;
    }).join('');
    hours.innerHTML = Array.from({ length: 19 }, (_, i) => i + 5).map(h =>
      `<option value="${h}">${new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' })}</option>`).join('');
    days.value = localDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
    hours.value = '8';
    $('#planPreview').textContent = 'Getting the forecast…';
    planDlg.showModal();
    try {
      forecast = await V.forecastAt(o);
      previewPlan();
    } catch {
      $('#planPreview').textContent = 'Couldn’t get the forecast. Check your connection and try again.';
    }
  }
  function planSlot() {
    if (!forecast) return null;
    const [y, m, d] = $('#planDay').value.split('-').map(Number), h = +$('#planHour').value;
    const w = V.wxAt(forecast, new Date(y, m - 1, d, h).getTime());
    return w && { ...w, when: `${$('#planDay').value}T${String(h).padStart(2, '0')}:00` };
  }
  const slotName = () => `${$('#planDay').selectedOptions[0]?.textContent} ${$('#planHour').selectedOptions[0]?.textContent}`;
  function previewPlan() {
    const w = planSlot();
    $('#planPreview').textContent = w ? `${slotName()}: ${Math.round(w.tempF)}°F, wind ${Math.round(w.windMph)} mph.` : 'No forecast for that time.';
  }
  $('#planDay').addEventListener('change', previewPlan);
  $('#planHour').addEventListener('change', previewPlan);
  $('#planApply').addEventListener('click', () => {
    const w = planSlot();
    if (!w) return;
    planLabel = `${slotName()} · ${Math.round(w.tempF)}°F, wind ${Math.round(w.windMph)} mph`;
    planDlg.close();
    V.setPlanWx(w);
  });

  // ---------- charging spots (OpenStreetMap, via Overpass)
  // Every public charging station in view. Ones that suit e-bikes and scooters (marked for bikes,
  // scooters or motorbikes, or with an ordinary wall socket) are green; car chargers are blue.
  const chargeLayer = L.layerGroup();
  let chargingOn = false, chargeBox = null, chargeT = 0, chargeTok = 0, announce = false;
  const pinIcon = cls => L.divIcon({ className: 'chargept ' + cls, html: '<span>⚡</span>', iconSize: [26, 26] });
  const BIKE_PIN = pinIcon('bike'), CAR_PIN = pinIcon('car');
  const HOUSEHOLD = ['schuko', 'typee', 'bs1363', 'nema_5_15', 'nema_5_20', 'cee_blue', 'as3112'];
  const SOCKET_NAMES = { type2: 'Type 2', type2_combo: 'CCS', chademo: 'CHAdeMO', type1: 'J1772', type1_combo: 'CCS1', tesla_supercharger: 'Tesla', nacs: 'Tesla (NACS)', schuko: 'wall socket (Schuko)', typee: 'wall socket (Type E)', bs1363: 'wall socket (UK)', nema_5_15: 'wall outlet', nema_5_20: 'wall outlet', cee_blue: 'blue camping socket', as3112: 'wall socket' };
  const forBikes = tg => /^(yes|designated)$/.test(tg.bicycle || '') || tg.scooter === 'yes' || tg.motorcycle === 'yes' || tg['e-bike'] === 'yes' || tg.small_electric_vehicle === 'yes'
    || HOUSEHOLD.some(s => tg['socket:' + s] && tg['socket:' + s] !== 'no');

  function setCharging(onNow) {
    chargingOn = onNow;
    $('#chargeBtn').setAttribute('aria-pressed', String(onNow));
    $('#chargeBtn').classList.toggle('on', onNow);
    if (!onNow) { chargeLayer.remove(); return; }
    chargeLayer.addTo(map);
    announce = true;
    // Too far out to search: zoom in around you (or the middle of the map) first.
    if (map.getZoom() < 12) {
      const o = V.origin();
      map.setView(o ? V.LL(o) : map.getCenter(), 13);
      return; // moving the map loads them
    }
    loadCharging();
  }
  $('#chargeBtn').addEventListener('click', () => {
    if (!plusOn()) { openPlus(); return; }
    setCharging(!chargingOn);
  });
  map.on('moveend', () => {
    if (!chargingOn) return;
    clearTimeout(chargeT);
    chargeT = setTimeout(loadCharging, 700);
  });

  async function loadCharging() {
    if (map.getZoom() < 11) { if (announce) V.toast('Zoom in a little to see charging spots.'); return; }
    const b = map.getBounds();
    if (chargeBox && chargeBox.contains(b)) return;
    const pad = b.pad(0.3), tok = ++chargeTok;
    const bb = [pad.getSouth(), pad.getWest(), pad.getNorth(), pad.getEast()].map(x => x.toFixed(4)).join(',');
    // Stations are mapped as points or as areas (car parks); "out center" gives one spot for each.
    const q = `[out:json][timeout:25];nwr["amenity"="charging_station"](${bb});out center tags 800;`;
    V.status('Looking for charging spots…', 'busy');
    try {
      // Each server gets up to 3 tries: the free ones often answer "busy" (429/504) for a moment.
      let r = null, lastErr = null;
      servers: for (const [i, url] of CFG.overpass.entries()) {
        for (let attempt = 0; attempt < 3; attempt++) {
          if (tok !== chargeTok) return;
          try { r = await V.getJSON(url(q), null, i === 0 ? 20000 : 45000); break servers; }
          catch (e) {
            lastErr = e;
            if (!(e.status >= 429)) break; // a broken server (bad answer) won't fix itself in seconds
            await new Promise(res => setTimeout(res, 1500 * (attempt + 1)));
          }
        }
      }
      if (!r) throw lastErr;
      if (tok !== chargeTok) return;
      const spots = (r.elements || [])
        .map(n => ({ lat: n.lat ?? n.center?.lat, lon: n.lon ?? n.center?.lon, tg: n.tags || {} }))
        .filter(n => Number.isFinite(n.lat) && !/^(private|no)$/.test(n.tg.access || ''));
      chargeBox = pad;
      chargeLayer.clearLayers();
      let bikes = 0;
      for (const n of spots) {
        const tg = n.tg, bike = forBikes(tg);
        if (bike) bikes++;
        const sockets = Object.keys(tg).filter(k => /^socket:[^:]+$/.test(k) && tg[k] !== 'no')
          .map(k => { const s = k.slice(7); return `${SOCKET_NAMES[s] || s.replace(/_/g, ' ')}${/^\d+$/.test(tg[k]) ? ' ×' + tg[k] : ''}`; });
        const lines = [
          bike ? '✔ Good for e-bikes and scooters' : 'Car charger: bring your own charger only if it has a wall socket',
          tg.operator || tg.network, tg.opening_hours && `Open ${tg.opening_hours}`,
          tg.fee && `Fee: ${tg.fee}`, tg.access === 'customers' && 'For customers', sockets.length && `Plugs: ${sockets.join(', ')}`,
        ].filter(Boolean);
        const name = tg.name || (bike ? 'E-bike charging' : 'Charging station');
        L.marker([n.lat, n.lon], { icon: bike ? BIKE_PIN : CAR_PIN, keyboard: false, title: name, zIndexOffset: bike ? 500 : 0 })
          .bindPopup(`<div class="pop"><p><b>${esc(name)}</b></p>${lines.map(x => `<p>${esc(x)}</p>`).join('')}` +
            `<div class="btns"><button type="button" class="primary" data-act="route-charge" data-lat="${n.lat}" data-lon="${n.lon}" data-name="${esc(name)}">Route here</button></div></div>`)
          .addTo(chargeLayer);
      }
      V.status();
      if (announce) {
        announce = false;
        V.toast(spots.length
          ? `${spots.length} charging spot${spots.length === 1 ? '' : 's'} here${bikes ? `, ${bikes} good for e-bikes and scooters (green)` : '. All are car chargers (blue)'}.`
          : 'No charging spots are mapped around here. Try moving or zooming out.');
      }
    } catch (err) {
      console.warn('VoltYonder: charging spots failed', err);
      if (tok !== chargeTok) return;
      V.status();
      V.toast('The free charging map isn’t answering. Try again in a minute.');
    }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act="route-charge"]');
    if (!b) return;
    map.closePopup();
    V.planRoute({ lat: +b.dataset.lat, lon: +b.dataset.lon, name: b.dataset.name, place: 'Charging spot' });
  });

  // ---------- the Plus panel
  function renderBox() {
    const box = $('#plusBox'), v = V.vehicle();
    if (!v) { box.innerHTML = ''; return; }
    if (!plusOn()) {
      box.innerHTML = `<div class="plus-promo"><div><b>VoltYonder Plus</b><span>Learn your real range, get turn-back alerts, save home and work, and keep a ride history.</span></div>` +
        `<button type="button" data-act="plus">${CFG.plus.mode === 'paid' ? 'See Plus' : 'Try Plus free'}</button></div>`;
      return;
    }
    const p = V.prof();
    const key = V.calKey(v), k = S.calib[key], learnt = rides.filter(x => x.key === key && x.ratio).length;
    let h = '<div class="plus-head"><b>Plus</b><button type="button" class="link" data-act="plus">Manage</button></div>';
    if (planLabel) h += `<p class="planbar">Planning for ${esc(planLabel)} <button type="button" class="link" data-act="plan-off">Back to now</button></p>`;
    if (ride) {
      const mins = (Date.now() - ride.t0) / 60000, left = estPct(p);
      h += `<div class="ridecard"><div class="sumrow"><div><b>${mi(ride.distM)}</b><small>miles</small></div><div><b>${hm(mins)}</b><small>riding</small></div><div><b>≈${pct(left)}</b><small>battery left</small></div></div>` +
        `<button type="button" class="primary stop" data-act="ride-end">End ride</button></div>`;
    } else {
      h += `<div class="plus-actions"><button type="button" class="primary" data-act="ride-start">Start ride</button>` +
        `<button type="button" data-act="rides">Rides${rides.length ? ` (${rides.length})` : ''}</button><button type="button" data-act="plan">Plan ahead</button></div>` +
        '<div class="plus-actions more"><button type="button" data-act="charge-helper">🔌 Charge helper</button><button type="button" data-act="gpx-import">📂 GPX route</button></div>';
    }
    h += `<p class="tune">${k ? `<b>My Real Range:</b> tuned from ${learnt} rides. You use ${Math.abs(Math.round((k - 1) * 100))}% ${k >= 1 ? 'more' : 'less'} than the maths predicts, so your range is adjusted.`
      : `<b>My Real Range:</b> ${learnt ? 'one more ride' : 'log 2 rides'} over a mile on this vehicle and VoltYonder learns how much battery you really use.`}</p>`;
    if (S.garage.length > 1) {
      h += '<div class="garage"><small>Garage</small>' + S.garage.map((g, i) => {
        const gv = gVehicle(g);
        return gv ? `<button type="button" data-act="garage" data-i="${i}" aria-pressed="${gKey(g) === key || g.vehicleId === S.vehicleId && g.vehicleId !== 'custom'}">${V.avatar(gv, 'vic sm')}${esc(gv.model)}</button>` : '';
      }).join('') + '</div>';
    }
    h += commuteHtml(p);
    box.innerHTML = h;
  }
  V.on('update', renderBox);
  V.on('vehicle', renderBox);

  // ---------- one place for all Plus buttons
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'plus') openPlus();
    else if (!plusOn()) return;
    else if (a === 'ride-start') startRide();
    else if (a === 'ride-end') endRide();
    else if (a === 'rides') openRides();
    else if (a === 'gpx') exportGpx(+b.dataset.id);
    else if (a === 'del-ride') deleteRide(+b.dataset.id);
    else if (a === 'plan') openPlan();
    else if (a === 'plan-off') { planLabel = ''; V.setPlanWx(null); }
    else if (a === 'save-place') savePlace(b.dataset.kind, b.dataset.lat, b.dataset.lon);
    else if (a === 'go-place') { const pl = S.places[b.dataset.kind]; if (pl) V.planRoute({ ...pl, name: b.dataset.kind === 'home' ? 'Home' : 'Work', place: 'Saved place' }); }
    else if (a === 'commute-retry') { commuteFor = ''; calcCommute(); }
    else if (a === 'garage') useGarage(+b.dataset.i);
    else if (a === 'alert-ok') $('#alertBar').hidden = true;
  });

  // Ride alerts preferences live in Settings.
  const prefs = $('#alertPrefs');
  if (prefs) {
    $('#setBtn').addEventListener('click', () => {
      prefs.hidden = !plusOn();
      $('#alVoice').checked = S.alerts.voice;
      $('#alVibrate').checked = S.alerts.vibrate;
    });
    $('#alVoice').addEventListener('change', e => { S.alerts.voice = e.target.checked; save(); });
    $('#alVibrate').addEventListener('change', e => { S.alerts.vibrate = e.target.checked; save(); });
  }

  // ---------- start
  if (ride) { keepAwake(); startTick(); }
  placeMarks();
  calcCommute();
  renderBox();
}
