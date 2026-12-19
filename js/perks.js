/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// VoltYonder Plus perks: the range coach (Ride mode), rain alerts, the charge helper and reminders,
// the monthly ride report, multi-stop trips and GPX routes. Free riders get a peek (🔒) at the right moments.
(() => {
  'use strict';
  const V = window.VY;
  if (!V) return;
  const { $, esc, M, S } = V;
  const MI = M.MI, MPH = 2.23694;
  const plusOn = () => V.plusOn();
  const one = x => x < 10 ? x.toFixed(1) : Math.round(x).toLocaleString();
  const speakOnce = text => { try { if (S.alerts?.voice !== false && 'speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(text)); } catch { /* no voice */ } };
  const lock = (what, why) => `<p class="tease lockline">🔒 <b>${what}</b> ${why} <button type="button" class="link" data-act="plus">See Plus</button></p>`;

  // ================= range coach (shown in Ride mode) =================
  // Compares the battery you'll have left at the mode you're in with the most frugal mode, using the same
  // physics as the range halo, and says when switching would make the difference.
  let coachSaid = '';
  function remainingM() {
    const t = V.trip(), g = V.gps();
    if (!t?.pts || !t.r || !g) return null;
    let bi = 0, bd = Infinity;
    t.pts.forEach((q, i) => { const d = M.dist(q, g); if (d < bd) { bd = d; bi = i; } });
    if (bd > 300) return null;
    return t.r.distM - t.pts[bi].d;
  }
  function coachHtml() {
    const v = V.vehicle();
    if (!v) return '';
    if (!plusOn()) return lock('Range coach', 'gives live tips to stretch your battery, like when to switch to Eco.');
    const batt = V.play?.battery?.() ?? S.battery;
    const key = M.modeKey(v), modes = M.modesFor(v), eco = modes[0].id, cur = S.mode[key];
    const p = V.prof(), pe = cur === eco ? p : V.prof({ mode: { ...S.mode, [key]: eco } });
    const rem = remainingM();
    let text, urgent = false;
    if (rem != null) {
      const remMi = rem / MI, now = batt - remMi * p.whPerMi / p.whPerPct, ecoAt = batt - remMi * pe.whPerMi / pe.whPerPct;
      if (now < 0 && ecoAt < 0) { text = `You won’t make it on this charge: about ${one(-ecoAt * pe.whPerPct / pe.whPerMi)} mi short even in ${modes[0].label}. Look for a charger.`; urgent = true; }
      else if (cur !== eco && ecoAt - now >= 3) { text = `Switch to ${modes[0].label} to arrive with ${V.pct(ecoAt)} instead of ${V.pct(Math.max(0, now))}.`; urgent = now < S.reserve; }
      else text = `On track: you’ll arrive with about ${V.pct(Math.max(0, now))}.`;
    } else {
      const left = Math.max(0, (batt - S.reserve) * p.whPerPct / p.whPerMi), leftEco = Math.max(0, (batt - S.reserve) * pe.whPerPct / pe.whPerMi);
      text = cur !== eco && leftEco - left >= 0.5
        ? `About ${one(left)} mi left at this pace, or ${one(leftEco)} mi in ${modes[0].label}.`
        : `About ${one(left)} mi left before your ${S.reserve}% reserve.`;
    }
    if (urgent && coachSaid !== text) { coachSaid = text; speakOnce('Range coach. ' + text); navigator.vibrate?.([200, 100, 200]); }
    return `<div class="coach${urgent ? ' urgent' : ''}"><b>🧭 Range coach</b><span>${esc(text)}</span></div>`;
  }

  // ================= rain alerts =================
  let rainWarned = '', rainSoon = null;
  async function checkRain() {
    const o = V.origin();
    if (!o || !S.weather || document.visibilityState !== 'visible') return;
    try {
      const f = await V.forecastAt(o), now = Date.now();
      const wet = f.series.find(e => e.t > now - 30 * 60e3 && e.t < now + 3 * 3600e3 && (e.rainMm >= 0.3 || /rain|sleet|snow|thunder/.test(e.sky)));
      rainSoon = wet ? { t: wet.t, snow: /snow|sleet/.test(wet.sky) } : null;
      paintTip();
      if (!wet || !plusOn()) return;
      const key = new Date(wet.t).toISOString().slice(0, 13);
      if (rainWarned === key) return;
      rainWarned = key;
      const when = new Date(wet.t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
      const mins = Math.round((wet.t - now) / 60000);
      const msg = `${rainSoon.snow ? '🌨 Snow' : '🌧 Rain'} likely around ${when}${mins > 5 ? ` (in about ${mins} min)` : ''}. Plan to finish your ride before then.`;
      V.toast(msg);
      if (V.play?.active?.() || V.nav?.active?.()) speakOnce(msg.replace(/^\S+\s/, ''));
    } catch { /* no forecast right now */ }
  }
  let rainSoonChecked = false;
  setInterval(checkRain, 10 * 60e3);
  V.on('fix', () => { if (!rainSoonChecked) { rainSoonChecked = true; setTimeout(checkRain, 4000); } });

  // A friendly line under the panel's buttons: for Plus riders a useful heads-up, for others a peek at Plus.
  function paintTip() {
    const box = $('#funBox');
    if (!box) return;
    let tip = $('#plusTip');
    if (!tip) { tip = document.createElement('div'); tip.id = 'plusTip'; box.appendChild(tip); }
    if (rainSoon && plusOn()) {
      tip.innerHTML = `<p class="tipline">${rainSoon.snow ? '🌨' : '🌧'} ${rainSoon.snow ? 'Snow' : 'Rain'} expected around ${new Date(rainSoon.t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}.</p>`;
    } else if (rainSoon) {
      tip.innerHTML = lock('Rain is on the way today.', 'Plus tells you when, before you head out.');
    } else if (!plusOn() && S.battery <= 30) {
      tip.innerHTML = lock('Low battery?', 'The Plus charge helper shows how long to full and what it costs.');
    } else tip.innerHTML = '';
  }
  V.on('update', paintTip);

  // ================= charge helper and reminders =================
  const chargeDlg = $('#chargeDlg');
  if (chargeDlg) chargeDlg.addEventListener('click', e => {
    const r = chargeDlg.getBoundingClientRect();
    if (e.target.closest('[data-close]') || (e.target === chargeDlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom))) chargeDlg.close();
  });
  function chargeCalc(fromPct = S.battery, toPct) {
    const v = V.vehicle(), c = (S.charge ||= { amps: v?.type === 'scooter' ? 2 : 3, price: 0.17, to: 100 });
    toPct = toPct ?? c.to;
    const needWh = Math.max(0, (toPct - fromPct) / 100 * (v?.wh || 0));
    const watts = (v?.volts || 36) * 1.12 * c.amps; // chargers push a little above the battery's nominal voltage
    let hours = needWh / (watts * 0.88);
    if (toPct > 80) hours += Math.min(toPct - Math.max(80, fromPct), 20) / 20 * 0.4; // the last stretch charges slower
    return { needWh, hours, cost: needWh / 0.85 / 1000 * c.price, c };
  }
  const hm = h => h < 1 / 60 ? 'no time' : h < 1 ? `${Math.round(h * 60)} min` : `${Math.floor(h)} h ${Math.round(h % 1 * 60)} min`;
  function paintCharge() {
    const r = chargeCalc(), v = V.vehicle(), done = new Date(Date.now() + r.hours * 3600e3);
    $('#chargeOut').innerHTML = r.needWh < 1 ? '<p>Your battery is already full. 🔋</p>'
      : `<div class="statgrid"><div><b>${hm(r.hours)}</b><small>to ${r.c.to}%</small></div><div><b>$${r.cost.toFixed(2)}</b><small>to charge</small></div></div>` +
        `<p>Plug in now and it’s ready at about <b>${done.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</b>. Charging ${Math.round(r.needWh)} Wh of ${v?.wh || '?'} Wh.</p>` +
        (r.c.to === 100 ? '<p class="hint">Tip: charging to 80–90% for everyday rides helps the battery last more years.</p>' : '');
  }
  function openCharge() {
    if (!plusOn()) { V.toast('The charge helper is part of VoltYonder Plus.'); V.openPlus?.(); return; }
    const r = chargeCalc();
    $('#chAmps').value = r.c.amps; $('#chPrice').value = r.c.price; $('#chTo').value = r.c.to;
    paintCharge();
    chargeDlg.showModal();
  }
  document.addEventListener('input', e => {
    if (!['chAmps', 'chPrice', 'chTo'].includes(e.target.id)) return;
    const c = S.charge;
    c.amps = Math.max(0.5, Math.min(20, +$('#chAmps').value || 2));
    c.price = Math.max(0, Math.min(2, +$('#chPrice').value || 0.17));
    c.to = Math.max(50, Math.min(100, +$('#chTo').value || 100));
    V.save(); paintCharge();
  });
  // A reminder after a ride that left the battery low.
  V.on('rideEnded', rec => {
    if (!plusOn()) return;
    const left = Math.max(0, S.battery - (rec?.usedPct || 0));
    if (left > 35) return;
    const r = chargeCalc(left);
    const msg = `🔌 About ${Math.round(left)}% left. Plug in tonight: ${hm(r.hours)} to ${r.c.to}%, about $${r.cost.toFixed(2)}.`;
    setTimeout(() => V.toast(msg), 2500);
    if (document.visibilityState !== 'visible' && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('VoltYonder', { body: msg, icon: 'icons/icon-192.png', tag: 'voltyonder-charge' }); } catch { /* not allowed */ }
    }
  });

  // ================= monthly ride report (in Stats) =================
  function reportHtml() {
    const st = V.fun?.state;
    if (!st) return '';
    const days = st.days || {}, now = new Date();
    const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    // Miles per week for the last 8 weeks (Monday to Sunday).
    const weeks = [];
    const monday = new Date(now); monday.setHours(12, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    for (let w = 7; w >= 0; w--) {
      let m = 0;
      for (let d = 0; d < 7; d++) { const x = new Date(monday); x.setDate(monday.getDate() - w * 7 + d); m += (days[key(x)]?.m || 0) / MI; }
      const start = new Date(monday); start.setDate(monday.getDate() - w * 7);
      weeks.push({ m, label: start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) });
    }
    const max = Math.max(1, ...weeks.map(w => w.m));
    const bars = weeks.map((w, i) => `<g><rect x="${i * 40 + 6}" y="${110 - w.m / max * 90}" width="28" height="${Math.max(2, w.m / max * 90)}" rx="5"/><text x="${i * 40 + 20}" y="128">${esc(w.label.split(' ')[1] || w.label)}</text>${w.m ? `<text class="v" x="${i * 40 + 20}" y="${104 - w.m / max * 90}">${one(w.m)}</text>` : ''}</g>`).join('');
    // This month.
    const prefix = key(now).slice(0, 7), mk = Object.keys(days).filter(k => k.startsWith(prefix));
    const miles = mk.reduce((s, k) => s + days[k].m / MI, 0), hours = mk.reduce((s, k) => s + (days[k].s || 0), 0) / 3600;
    const kwh = mk.reduce((s, k) => s + (days[k].wh || 0), 0) / 1000;
    const best = mk.reduce((b, k) => days[k].m > (days[b]?.m || 0) ? k : b, '');
    const byDay = [0, 0, 0, 0, 0, 0, 0];
    mk.forEach(k => { byDay[new Date(k + 'T12:00').getDay()] += days[k].m; });
    const busiest = byDay.indexOf(Math.max(...byDay));
    const body = `<svg class="weekchart" viewBox="0 0 320 134" role="img" aria-label="Miles per week">${bars}</svg>` +
      `<div class="statgrid"><div><b>${one(miles)}</b><small>miles this month</small></div><div><b>${mk.filter(k => days[k].m > 480).length}</b><small>riding days</small></div>` +
      `<div><b>${one(hours)}</b><small>hours riding</small></div><div><b>$${Math.max(0, miles * 0.40 - kwh * 0.17).toFixed(2)}</b><small>saved vs driving</small></div></div>` +
      (best ? `<p class="hint">Best day: ${new Date(best + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })} (${one(days[best].m / MI)} mi). You ride most on ${new Date(2024, 0, 7 + busiest).toLocaleDateString(undefined, { weekday: 'long' })}s.</p>` : '<p class="hint">Ride with VoltYonder open this month and your report fills in.</p>');
    return `<h3>📊 ${now.toLocaleDateString(undefined, { month: 'long' })} report</h3>` +
      (plusOn() ? body : `<div class="locked-report"><div class="blur">${body}</div>${lock('Monthly ride report', 'with charts of your weeks, best days and savings.')}</div>`);
  }

  // ================= multi-stop trips and GPX routes =================
  let addingStop = false;
  // planRoute asks this before it plans: while adding a stop, the place picked becomes a stop on the way.
  V.on('dest', dest => {
    const t = V.trip();
    if (!addingStop || !t?.dest || dest.loop || dest === t.dest) return;
    addingStop = false;
    const stops = [...(t.dest.stops || []), { lat: dest.lat, lon: dest.lon, name: dest.name || 'Stop' }].slice(0, 3);
    return { ...t.dest, stops, via: stops.map(s => ({ lat: s.lat, lon: s.lon })) };
  });
  function tripExtras(t) {
    const box = $('#tripx');
    if (!box || !t?.r || t.dest?.loop) { if (box) box.innerHTML = ''; return; }
    const stops = t.dest.stops || [];
    if (!plusOn()) { box.innerHTML = lock('Add stops', 'to your trip (up to 3) with Plus.'); return; }
    box.innerHTML = (stops.length ? `<ol class="stops">${stops.map((s, i) => `<li>📍 ${esc(s.name)} <button type="button" class="link" data-act="stop-del" data-i="${i}">Remove</button></li>`).join('')}<li>🏁 ${esc(t.dest.name)}</li></ol>` : '') +
      (stops.length < 3 ? `<button type="button" class="link addstop" data-act="stop-add">＋ Add a stop on the way</button>` : '');
  }
  V.on('trip', tripExtras);
  function gpxImport(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const doc = new DOMParser().parseFromString(String(r.result), 'application/xml');
        const pts = [...doc.querySelectorAll('trkpt, rtept')].map(p => ({ lat: +p.getAttribute('lat'), lon: +p.getAttribute('lon') })).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon));
        if (pts.length < 2) { V.toast('That file has no route in it.'); return; }
        // The route server follows up to 8 points along the file, plus its start and end.
        const pick = [pts[0], ...Array.from({ length: 8 }, (_, i) => pts[Math.round((i + 1) * (pts.length - 1) / 9)]).filter(Boolean)];
        const end = pts[pts.length - 1];
        const name = (doc.querySelector('trk > name, rte > name, metadata > name')?.textContent || file.name.replace(/\.gpx$/i, '')).trim().slice(0, 60);
        V.planRoute({ lat: end.lat, lon: end.lon, name: name || 'GPX route', place: 'GPX route: from your spot, to its start, then along it', via: pick });
        V.toast('Planning your GPX route…');
      } catch { V.toast('Couldn’t read that GPX file.'); }
    };
    r.readAsText(file);
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'charge-helper') openCharge();
    else if (a === 'gpx-import') { if (!plusOn()) { V.openPlus?.(); return; } $('#gpxIn').click(); }
    else if (a === 'stop-add') {
      addingStop = true;
      if (!V.wide.matches) V.setSheet('min');
      V.toast('Search for your stop, or tap the map and choose “Route here”.');
      $('#q')?.focus();
    } else if (a === 'stop-del') {
      const t = V.trip(); if (!t?.dest) return;
      const stops = (t.dest.stops || []).filter((_, i) => i !== +b.dataset.i);
      V.planRoute({ ...t.dest, stops, via: stops.map(s => ({ lat: s.lat, lon: s.lon })) });
    }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'gpxIn' && e.target.files?.[0]) { gpxImport(e.target.files[0]); e.target.value = ''; }
  });

  V.perks = { coachHtml, reportHtml, chargeCalc, openCharge, checkRain, rain: () => rainSoon };
})();
