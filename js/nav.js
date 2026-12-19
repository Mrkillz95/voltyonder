/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// VoltYonder spoken turn-by-turn directions. Uses the route's turn hints (from BRouter), street names
// from Photon, and the filtered GPS from app.js. Nothing here leaves the device except street lookups.
(() => {
  'use strict';
  const V = window.VY;
  if (!V) return;
  const { $, esc, M, map, LL, CFG } = V;
  let nav = null;          // set while directions are on
  let tripRef = null, steps = [], names = null, listOpen = false;

  // ---------- language, voice and units (Settings > Directions voice)
  const LANGS = window.VY_NAVLANG || {};
  const CMD = { 2: 0, 5: 1, 3: 2, 6: 3, 4: 4, 7: 5, 8: 6, 9: 7, 10: 8, 11: 8, 12: 8, 17: 9, 18: 10 }; // route hint -> phrase
  // Device voices are tagged like "en-GB", "es_MX" or "yue-HK"; the tags that belong to each language.
  const VOICE_PREFIX = { nb: ['nb', 'no', 'nn'], fil: ['fil', 'tl'], he: ['he', 'iw'], id: ['id', 'in'],
    zh: ['zh-CN', 'zh-SG', 'cmn', 'zh-Hans', 'zh'], 'zh-TW': ['zh-TW', 'zh-Hant'], 'zh-HK': ['zh-HK', 'zh-MO', 'yue'] };
  const tagOf = v => (v.lang || '').replace(/_/g, '-');
  const matches = (code, tag) => (VOICE_PREFIX[code] || [code]).some(p => {
    const a = tag.toLowerCase(), b = p.toLowerCase();
    return a === b || (a.startsWith(b + '-') && !(code === 'zh' && /^zh-(tw|hk|mo|hant)/.test(a)));
  });
  function defaultCode() { // the phone's own language, if we have it
    for (const l of navigator.languages || [navigator.language || 'en']) {
      const tag = String(l).replace(/_/g, '-');
      if (/^(zh-(HK|MO)|yue)/i.test(tag)) return 'zh-HK';
      if (/^zh-(TW|Hant)/i.test(tag)) return 'zh-TW';
      const c = Object.keys(LANGS).find(k => matches(k, tag));
      if (c) return c;
    }
    return 'en';
  }
  const prefs = () => (V.S.voice ||= { lang: defaultCode(), uri: '', units: 'auto' });
  const L = () => LANGS[prefs().lang] || LANGS.en;
  let voices = [];
  const loadVoices = () => { try { voices = speechSynthesis.getVoices() || []; } catch { voices = []; } };
  const voicesFor = code => voices.filter(v => matches(code, tagOf(v)));
  function chosenVoice() {
    const p = prefs(), list = voicesFor(p.lang);
    return list.find(v => v.voiceURI === p.uri) || list.find(v => v.default) || list.find(v => v.localService) || list[0] || null;
  }
  // Miles and feet for English and US voices unless chosen otherwise; metres and kilometres elsewhere.
  const imperial = () => {
    const u = prefs().units;
    if (u !== 'auto') return u === 'mi';
    const v = chosenVoice();
    return prefs().lang === 'en' || /-US$/i.test(v ? tagOf(v) : '');
  };
  const fill = (tpl, vars) => String(tpl).replace(/\{(\w)\}/g, (_, k) => vars[k] ?? '');
  const num = (x, d = 0) => { try { return new Intl.NumberFormat(prefs().lang, { maximumFractionDigits: d }).format(x); } catch { return String(x); } };
  const lower = t => t.charAt(0).toLocaleLowerCase(prefs().lang === 'tr' ? 'tr' : undefined) + t.slice(1);

  const arrow = angle => `<svg class="turn" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(${Math.round(angle || 0)}deg)"><path d="M12 3l7 8h-4.5v10h-5V11H5z"/></svg>`;
  const FLAG = '<svg class="turn" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4h11l-2 4 2 4H8v9z"/></svg>';

  function instruction(st, prevName, lang = L()) {
    if (st.arrive) return fill(lang.ar, { n: st.loop ? lang.le : st.name });
    const t = st.cmd === 14 || st.cmd === 15
      ? fill(lang.rb, { o: lang.o[(st.exit || 1) - 1] || num(st.exit) })
      : lang.t[CMD[st.cmd]] || '';
    return st.name && st.name !== prevName ? fill(lang.on, { t, n: st.name }) : t;
  }
  const shortDist = m => imperial()
    ? (m < 160 ? `${Math.max(50, Math.round(m / 0.3048 / 50) * 50)} ft` : `${(m / M.MI).toFixed(m < 16000 ? 1 : 0)} mi`)
    : (m < 1000 ? `${Math.max(10, Math.round(m / (m < 200 ? 10 : 50)) * (m < 200 ? 10 : 50))} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);
  function spokenDist(m, lang = L()) {
    if (imperial()) {
      const f = m / 0.3048;
      if (f < 1000) return fill(lang.ft, { n: num(Math.max(50, Math.round(f / 50) * 50)) });
      const x = m / M.MI;
      if (lang === LANGS.en && x < 0.35) return 'a quarter mile';
      if (lang === LANGS.en && x < 0.65) return 'half a mile';
      return fill(lang.mi, { n: num(x < 10 ? Math.round(x * 10) / 10 : Math.round(x), 1) });
    }
    if (m < 1000) { const r = m < 200 ? 10 : 50; return fill(lang.m, { n: num(Math.max(10, Math.round(m / r) * r)) }); }
    return fill(lang.km, { n: num(m < 10000 ? Math.round(m / 100) / 10 : Math.round(m / 1000), 1) });
  }

  // ---------- the steps of the current trip (with the arrival added), and their street names
  function stepsFor(t) {
    if (!t?.line || !t.steps) return [];
    if (t.line === tripRef) return steps;
    tripRef = t.line;
    const total = t.lineCum[t.lineCum.length - 1];
    steps = [...t.steps.map(s => ({ ...s })), { d: total, arrive: true, loop: !!t.dest?.loop, name: t.dest?.name || '', angle: 0 }];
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
        if (nav) paintBar(); // show the street name now, not only at the next GPS fix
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
      return `<li>${s.arrive ? FLAG : arrow(s.angle)}<span dir="auto">${esc(text)}${then}</span><small class="at">${shortDist(s.d)}</small></li>`;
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
  // Say something in the chosen language and voice (also used by the voice picker's samples).
  function speakNow(text) {
    if (!('speechSynthesis' in window)) return false;
    const u = new SpeechSynthesisUtterance(text), v = chosenVoice();
    if (v) u.voice = v;
    u.lang = v ? v.lang : prefs().lang;
    u.rate = 1.02;
    speechSynthesis.speak(u);
    return true;
  }
  function speak(text) {
    paintBar();
    if (!nav || nav.muted || !('speechSynthesis' in window)) return;
    try {
      // Let a line finish before the next one; only drop a backlog (more than one waiting).
      if (speechSynthesis.pending && speechSynthesis.speaking) speechSynthesis.cancel();
      speakNow(text);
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
    speak(L().st);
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
        speak(L().of);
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
    const lang = L(), text = instruction(next, prev);
    const said = after && !next.arrive && after.d - next.d < 60 ? fill(lang.th, { a: text, b: lower(instruction(after, next.name || prev)) }) : text;
    if (next.arrive && dist < 25) {
      const done = t.dest?.loop ? lang.lc : fill(lang.ad, { n: next.name });
      speak(done);
      V.toast(done);
      V.emit('arrived', t);
      stopNav();
      return;
    }
    if (dist <= nearM && !nav.said.has(k + 'now')) {
      nav.said.add(k + 'now'); nav.said.add(k + 'far');
      speak(said);
    } else if (dist <= farM && dist > nearM * 1.6 && !nav.said.has(k + 'far')) {
      nav.said.add(k + 'far');
      speak(fill(lang.in, { d: spokenDist(dist), t: lower(said) }));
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
      `<div><b>${offNow ? '⚠' : shortDist(next.d - s)}</b><span dir="auto">${esc(offNow ? L().of : instruction(next, prev))}</span></div>` +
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

  // ---------- the voice picker in Settings: tap a voice to hear it, or let it surprise you
  const sample = lang => fill(lang.in, { d: spokenDist(95, lang), t: lower(fill(lang.on, { t: lang.t[0], n: lang.sample })) });
  let regionNames = null;
  try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { /* older browser */ }
  const accentOf = v => {
    const region = tagOf(v).split('-').find((x, i) => i > 0 && /^[A-Z]{2}$/i.test(x));
    let where = region ? (regionNames?.of(region.toUpperCase()) || region.toUpperCase()) : '';
    if (/^yue/i.test(tagOf(v))) where = (where ? where + ', ' : '') + 'Cantonese';
    return where;
  };
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  function renderVoicePrefs() {
    const box = $('#voicePrefs');
    if (!box) return;
    loadVoices();
    const p = prefs(), codes = Object.keys(LANGS).sort((a, b) => LANGS[a].n.localeCompare(LANGS[b].n));
    const ours = voices.filter(v => codes.some(c => matches(c, tagOf(v))));
    const accents = new Set(ours.map(tagOf)).size, langsWith = codes.filter(c => voicesFor(c).length).length;
    const list = voicesFor(p.lang), cur = chosenVoice();
    box.innerHTML =
      '<h3 class="sub">Directions voice</h3>' +
      `<p class="hint">${ours.length ? `This device has <b>${plural(ours.length, 'voice')}</b> in <b>${plural(langsWith, 'language')}</b> and <b>${plural(accents, 'accent')}</b>. Tap one to hear it.` : 'This device has no voices for spoken directions yet; you can add some in its settings.'}</p>` +
      '<div class="grid">' +
      `<label>Language<select id="navLang">${codes.map(c => `<option value="${c}"${c === p.lang ? ' selected' : ''}>${esc(LANGS[c].n)}${voicesFor(c).length ? ` (${voicesFor(c).length})` : ' (no voice here)'}</option>`).join('')}</select></label>` +
      `<label>Distances<select id="navUnits"><option value="auto">Automatic</option><option value="mi">Miles and feet</option><option value="km">Kilometres and metres</option></select></label>` +
      '</div>' +
      (list.length
        ? `<div class="voicelist" role="radiogroup" aria-label="Voice and accent">${list.map(v => `<button type="button" role="radio" aria-checked="${v === cur}" data-voice="${esc(v.voiceURI)}"><b>${esc(accentOf(v) || LANGS[p.lang].n)}</b><small>${esc(v.name)}</small></button>`).join('')}</div>`
        : `<p class="hint warn">No ${esc(LANGS[p.lang].n)} voice on this device. Directions will be shown in ${esc(LANGS[p.lang].n)} but spoken by the default voice. To add one: iPhone, Settings → Accessibility → Spoken Content → Voices; Android, Settings → Text-to-speech.</p>`) +
      '<div class="btnrow"><button type="button" data-act="voice-test">▶ Hear a sample</button><button type="button" data-act="voice-random">🎲 Surprise me</button></div>';
    $('#navUnits').value = p.units || 'auto';
  }
  function pickVoice(code, uri, play = true) {
    const p = prefs();
    p.lang = code; p.uri = uri || '';
    V.save();
    renderVoicePrefs();
    renderDirs(); paintBar();
    if (play) { try { speechSynthesis.cancel(); } catch { /* none */ } speakNow(sample(L())); }
    V.emit('voice');
  }
  document.addEventListener('change', e => {
    if (e.target.id === 'navLang') pickVoice(e.target.value, '', true);
    else if (e.target.id === 'navUnits') { prefs().units = e.target.value; V.save(); renderDirs(); paintBar(); }
  });
  document.addEventListener('click', e => {
    const v = e.target.closest('[data-voice]');
    if (v) { pickVoice(prefs().lang, v.dataset.voice, true); return; }
    const a = e.target.closest('[data-act="voice-test"], [data-act="voice-random"]')?.dataset.act;
    if (a === 'voice-test') { try { speechSynthesis.cancel(); } catch { /* none */ } if (!speakNow(sample(L()))) V.toast('This browser can’t speak.'); }
    else if (a === 'voice-random') {
      loadVoices();
      const pool = voices.map(x => ({ x, c: Object.keys(LANGS).find(c => matches(c, tagOf(x))) })).filter(o => o.c);
      if (!pool.length) { V.toast('No voices on this device yet.'); return; }
      const pick = pool[Math.floor(Math.random() * pool.length)];
      pickVoice(pick.c, pick.x.voiceURI, true);
      V.toast(`${LANGS[pick.c].n}${accentOf(pick.x) ? ' · ' + accentOf(pick.x) : ''} · ${pick.x.name}`);
    }
  });
  $('#setBtn')?.addEventListener('click', () => setTimeout(renderVoicePrefs, 0));
  if ('speechSynthesis' in window) {
    loadVoices();
    speechSynthesis.addEventListener?.('voiceschanged', () => { loadVoices(); if ($('#settings')?.open) renderVoicePrefs(); });
  }

  V.nav = { start: startNav, stop: stopNav, active: () => !!nav, steps: () => stepsFor(V.trip()), instruction, sample, voices: () => voices, langs: LANGS, prefs };
})();
