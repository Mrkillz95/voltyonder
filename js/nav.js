// VoltYonder spoken turn-by-turn directions. Uses the route's turn hints (from BRouter), street names
// from Photon, and the filtered GPS from app.js. Nothing here leaves the device except street lookups.
(() => {
  'use strict';
  const V = window.VY;
  if (!V) return;
  const { $, esc, M, map, LL, CFG } = V;
  let nav = null;          // set while directions are on
  let tripRef = null, steps = [], names = null, listOpen = false;

  const VERB = {
    2: 'Turn left', 3: 'Bear left', 4: 'Turn sharp left', 5: 'Turn right', 6: 'Bear right', 7: 'Turn sharp right',
    8: 'Keep left', 9: 'Keep right', 10: 'Make a U-turn', 11: 'Make a U-turn', 12: 'Make a U-turn',
    17: 'Take the exit on the left', 18: 'Take the exit on the right',
  };
  const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
  const arrow = angle => `<svg class="turn" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${Math.round(angle || 0)}deg)"><path d="M12 3l7 8h-4.5v10h-5V11H5z"/></svg>`;
  const FLAG = '<svg class="turn" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4h11l-2 4 2 4H8v9z"/></svg>';

  function instruction(st, prevName) {
    if (st.arrive) return `Arrive at ${st.name}`;
    let t = st.cmd === 14 || st.cmd === 15
      ? `At the roundabout, take the ${ORD[(st.exit || 1) - 1] || st.exit + 'th'} exit`
      : VERB[st.cmd] || 'Continue';
    // (roundabout exits past the eighth are spoken as a number)
    if (st.name && st.name !== prevName) t += ` onto ${st.name}`;
    return t;
  }
  const lower = t => t.charAt(0).toLowerCase() + t.slice(1);
  const shortDist = m => m < 160 ? `${Math.max(50, Math.round(m / 0.3048 / 50) * 50)} ft` : `${(m / M.MI).toFixed(m < 16000 ? 1 : 0)} mi`;
  const spokenDist = m => {
    const f = m / 0.3048;
    if (f < 1000) return `${Math.max(50, Math.round(f / 50) * 50)} feet`;
    const x = m / M.MI;
    return x < 0.35 ? 'a quarter mile' : x < 0.65 ? 'half a mile' : `${x < 10 ? x.toFixed(1) : Math.round(x)} miles`;
  };

  // ---------- the steps of the current trip (with the arrival added), and their street names
  function stepsFor(t) {
    if (!t?.line || !t.steps) return [];
    if (t.line === tripRef) return steps;
    tripRef = t.line;
    const total = t.lineCum[t.lineCum.length - 1];
    steps = [...t.steps.map(s => ({ ...s })), { d: total, arrive: true, name: t.dest?.via ? 'the end of the loop' : t.dest?.name || 'your destination', angle: 0 }];
    names = null;
    return steps;
  }
  const at = (t, d) => { // the point d metres along the route
    const c = t.lineCum;
    let j = 1;
    while (j < c.length - 1 && c[j] < d) j++;
    const f = (d - c[j - 1]) / ((c[j] - c[j - 1]) || 1), a = t.line[j - 1], b = t.line[j];
    return { lat: a.lat + (b.lat - a.lat) * f, lon: a.lon + (b.lon - a.lon) * f };
  };
  const nameCache = new Map();
  function fetchNames(t) {
    if (names || !steps.length) return names;
    const ref = tripRef;
    names = (async () => {
      const turns = steps.filter(s => !s.arrive).slice(0, 30);
      for (let k = 0; k < turns.length; k++) {
        const s = turns[k], next = turns[k + 1] || steps[steps.length - 1];
        // A little way along the new road, so the lookup finds it and not the one we're leaving.
        const p = at(t, s.d + Math.min(35, Math.max(8, (next.d - s.d) / 2)));
        const key = p.lat.toFixed(4) + ',' + p.lon.toFixed(4);
        if (!nameCache.has(key)) {
          try { nameCache.set(key, (await V.getJSON(CFG.reverse(p), null, 8000)).features?.[0]?.properties?.name || ''); }
          catch { nameCache.set(key, ''); }
          await new Promise(r => setTimeout(r, 150)); // be gentle with the free service
        }
        if (ref !== tripRef) return;
        s.name = nameCache.get(key) || '';
        renderDirs();
      }
    })();
    return names;
  }

  // ---------- the directions list in the trip card
  function renderDirs() {
    const box = $('#dirs'), t = V.trip();
    if (!box) return;
    const st = stepsFor(t);
    if (!t?.r || !st.length) { box.innerHTML = ''; return; }
    let prev = '';
    const items = st.map((s, k) => {
      const text = instruction(s, prev);
      prev = s.name || prev;
      const then = st[k + 1] ? `<small>then ${shortDist(st[k + 1].d - s.d)}</small>` : '';
      return `<li>${s.arrive ? FLAG : arrow(s.angle)}<span>${esc(text)}${then}</span><small class="at">${shortDist(s.d)}</small></li>`;
    }).join('');
    const turns = st.length - 1;
    box.innerHTML =
      `<div class="btnrow navrow"><button type="button" class="${nav ? '' : 'primary'}" data-act="${nav ? 'nav-stop' : 'nav-start'}">${nav ? 'Stop directions' : '▶ Start directions'}</button></div>` +
      `<details class="dirs"${listOpen ? ' open' : ''}><summary>Directions · ${turns} turn${turns === 1 ? '' : 's'}</summary><ol>${items}</ol></details>`;
    box.querySelector('details').addEventListener('toggle', e => {
      listOpen = e.target.open;
      if (listOpen) fetchNames(t);
    });
  }
  V.on('trip', t => {
    if (!t && nav) stopNav(); // trip cleared
    renderDirs();
  });

  // ---------- following the route
  function speak(text) {
    paintBar();
    if (!nav || nav.muted || !('speechSynthesis' in window)) return;
    try {
      // Let a line finish before the next one; only drop a backlog (more than one waiting).
      if (speechSynthesis.pending && speechSynthesis.speaking) speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.02;
      speechSynthesis.speak(u);
    } catch { /* no voice on this device */ }
  }
  async function keepAwake() {
    try { if (nav && 'wakeLock' in navigator && document.visibilityState === 'visible') nav.wake = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ }
  }
  document.addEventListener('visibilitychange', () => { if (nav && document.visibilityState === 'visible') keepAwake(); });

  function startNav() {
    const t = V.trip(), g = V.gps();
    if (!t?.r) return;
    if (!g || V.manualStart()) { V.toast('Directions follow your GPS. Tap “Go to my location” first.'); return; }
    nav = { muted: false, said: new Set(), lastS: 0, off: 0, rerouteAt: 0, dragAt: 0, ref: null, joinM: 0 };
    stepsFor(t);
    fetchNames(t);
    keepAwake();
    if (!V.wide.matches) V.setSheet('hide');
    map.setView(LL(g), Math.max(map.getZoom(), 17));
    // Speaking from the tap itself lets phones (iPhone especially) allow the voice afterwards.
    speak('Starting directions.');
    onFix(g);
    renderDirs();
  }
  function stopNav() {
    try { nav?.wake?.release(); } catch { /* already released */ }
    nav = null;
    try { speechSynthesis.cancel(); } catch { /* no voice */ }
    $('#navBar').hidden = true;
    renderDirs();
  }
  map.on('dragstart', () => { if (nav) nav.dragAt = Date.now(); });

  // Where along the route we are (metres from the start) and how far off it.
  function project(t, g) {
    const k = 111320 * Math.cos(g.lat * Math.PI / 180);
    const xy = p => [(p.lon - g.lon) * k, (p.lat - g.lat) * 111320];
    let best = null;
    for (let i = 1; i < t.line.length; i++) {
      const [ax, ay] = xy(t.line[i - 1]), [bx, by] = xy(t.line[i]);
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
      const f = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      const off = Math.hypot(ax + dx * f, ay + dy * f), s = t.lineCum[i - 1] + f * (t.lineCum[i] - t.lineCum[i - 1]);
      // Prefer the stretch just ahead of where we were, so a route that doubles back (or a loop,
      // whose end is its start) doesn't confuse us: no going backwards, no leaping far ahead.
      const score = off + (s < nav.lastS - 40 ? 60 : 0) + (s > nav.lastS + 400 ? 60 : 0);
      if (!best || score < best.score) best = { s, off, score };
    }
    return best;
  }

  function onFix(g) {
    if (!nav) return;
    const t = V.trip();
    if (!t?.line || t.loading || !t.r) return;
    const st = stepsFor(t);
    if (nav.ref !== t.line) {
      // A new route (or the first): it may start at the nearest street rather than right where we are,
      // so being that far from it doesn't count as off route until we've joined it.
      nav.ref = t.line; nav.said = new Set(); nav.lastS = 0; nav.off = 0;
      nav.joinM = M.dist(g, t.line[0]) + 30;
      fetchNames(t);
    }
    const { s, off } = project(t, g);
    if (Date.now() - nav.dragAt > 15000) map.panTo(LL(g), { animate: true });

    // Off the route for a few fixes in a row: find a new one from here.
    if (nav.joinM && s > 40 && off < 25) nav.joinM = 0; // on the route now
    if (off > Math.max(40, (g.acc || 10) * 1.5, nav.joinM || 0)) {
      if (++nav.off >= 3 && Date.now() - nav.rerouteAt > 20000) {
        nav.rerouteAt = Date.now();
        nav.off = 0;
        speak('Off route. Finding a new route.');
        V.planRoute(t.dest);
      }
      paintBar(s);
      return;
    }
    nav.off = 0;
    nav.lastS = Math.max(nav.lastS - 20, s);

    const k = st.findIndex(x => x.d > s + 3);
    if (k < 0) return;
    const next = st[k], after = st[k + 1], dist = next.d - s;
    const speed = Math.max(3, g.speed || 5);
    const nearM = Math.max(25, speed * 5), farM = Math.max(150, speed * 20);
    const prev = k > 0 ? st[k - 1].name || '' : '';
    const text = instruction(next, prev);
    const then = after && !next.arrive && after.d - next.d < 60 ? `, then ${lower(instruction(after, next.name || prev))}` : '';
    if (next.arrive && dist < 25) {
      speak(t.dest?.via ? 'Loop complete. Nice ride!' : `You have arrived at ${next.name}.`);
      V.toast(t.dest?.via ? 'Loop complete. Nice ride!' : `You’ve arrived at ${next.name}.`);
      V.emit('arrived', t);
      stopNav();
      return;
    }
    if (dist <= nearM && !nav.said.has(k + 'now')) {
      nav.said.add(k + 'now'); nav.said.add(k + 'far');
      speak(text + then);
    } else if (dist <= farM && dist > nearM * 1.6 && !nav.said.has(k + 'far')) {
      nav.said.add(k + 'far');
      speak(`In ${spokenDist(dist)}, ${lower(text)}${then}`);
    }
    paintBar(s);
  }
  V.on('fix', onFix);

  // The big instruction at the top of the map while directions are on.
  function paintBar(s = nav?.lastS || 0) {
    const bar = $('#navBar'), t = V.trip();
    if (!nav || !bar) return;
    const st = stepsFor(t);
    const k = st.findIndex(x => x.d > s + 3);
    if (!t?.r || k < 0) { bar.hidden = true; return; }
    const next = st[k], prev = k > 0 ? st[k - 1].name || '' : '';
    const offNow = nav.off > 0;
    bar.innerHTML = `${next.arrive ? FLAG : arrow(next.angle)}` +
      `<div><b>${offNow ? 'Off route' : shortDist(next.d - s)}</b><span>${esc(offNow ? 'Head back to the route, or wait for a new one' : instruction(next, prev))}</span></div>` +
      `<button type="button" data-act="nav-mute" aria-label="${nav.muted ? 'Turn voice on' : 'Mute voice'}">${nav.muted ? '🔇' : '🔊'}</button>` +
      '<button type="button" data-act="nav-stop" aria-label="Stop directions">✕</button>';
    bar.hidden = false;
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act^="nav-"]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'nav-start') startNav();
    else if (a === 'nav-stop') stopNav();
    else if (a === 'nav-mute' && nav) {
      nav.muted = !nav.muted;
      if (nav.muted) try { speechSynthesis.cancel(); } catch { /* no voice */ }
      paintBar();
    }
  });

  V.nav = { start: startNav, stop: stopNav, active: () => !!nav, steps: () => stepsFor(V.trip()), instruction };
})();
