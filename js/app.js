/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
/* VoltYonder: how far your e-bike or e-scooter battery will take you. */
{
  const M = window.VYModel;
  const MI = M.MI, FT = 0.3048;

  // Every outside service lives here, so a paid version can swap in commercial plans.
  const CFG = {
    tiles: {
      // Day & night: the street map by day, warm at sunrise and sunset, and the dark map at night (from the real sun).
      auto: { label: 'Day & night map', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19, attr: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
      street: { label: 'Street map', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19, attr: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
      hills: { label: 'Hills map', url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', max: 17, attr: '&copy; OpenStreetMap, SRTM | &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)' },
      // The dark map is the street map with its colours flipped on this device (no extra service).
      dark: { label: 'Dark map', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19, cls: 'tiles-dark', attr: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
    },
    // Bike routes: BRouter's public server (free, no key). idx 0 is the best route, 1-3 are alternatives.
    route: (a, b, idx = 0, via = []) => `https://brouter.de/brouter?lonlats=${[a, ...via, b].map(p => p.lon.toFixed(6) + ',' + p.lat.toFixed(6)).join('|')}&profile=trekking&alternativeidx=${idx}&format=geojson&timode=3`,
    // Hill data: AWS Terrain Tiles, free open data (paid apps allowed, no daily limit). Each PNG tile
    // stores the height of every pixel in its colours.
    terrain: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`,
    // Weather: MET Norway (free, paid apps allowed, credit required). One call covers now and the next ~9 days.
    weather: p => `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${p.lat.toFixed(3)}&lon=${p.lon.toFixed(3)}`,
    // OpenStreetMap search (Overpass) servers, tried in turn: Private.coffee (free, paid apps allowed),
    // then mail.ru's public server (free, no published terms).
    overpass: [
      q => `https://overpass.private.coffee/api/interpreter?data=${encodeURIComponent(q)}`,
      q => `https://maps.mail.ru/osm/tools/overpass/api/interpreter?data=${encodeURIComponent(q)}`,
    ],
    // VoltYonder Plus. mode 'beta' = free to switch on; 'paid' = the Upgrade button opens checkoutUrl
    // (a Stripe Payment Link or Lemon Squeezy checkout) and unlocking needs a license check (see README).
    plus: { mode: 'beta', monthly: '$4.99', yearly: '$34.99', checkoutUrl: '', checkoutUrlYearly: '' },
    // Community (public ride posts): the Cloudflare Worker in community/ (a local copy while testing on this PC).
    community: location.hostname === 'localhost' ? 'http://localhost:8787' : 'https://voltyonder-community.voltyonder-community.workers.dev',
    turnstileKey: '0x4AAAAAAG3GdzlFMxabfWzi', // Cloudflare Turnstile site key: the bot check when posting
    // Street name at a spot (for spoken directions): Photon, streets only.
    reverse: p => `https://photon.komoot.io/reverse?lat=${p.lat.toFixed(5)}&lon=${p.lon.toFixed(5)}&limit=1&lang=en&layer=street`,
    search: (q, near) => `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lang=en${near ? `&lat=${near.lat.toFixed(3)}&lon=${near.lon.toFixed(3)}` : ''}`,
  };

  const ICON = {
    scooter: '<svg viewBox="0 0 64 40"><circle cx="12" cy="32" r="6"/><circle cx="52" cy="32" r="6"/><path d="M14 30h30l5-10M52 32 46 6M40 6h12"/></svg>',
    ebike: '<svg viewBox="0 0 64 40"><circle cx="13" cy="27" r="9"/><circle cx="51" cy="27" r="9"/><path d="M13 27 24 12l7 15zM24 12h18L31 27M42 12l9 15M42 12l-2-6h5M20 10h8"/></svg>',
  };

  // ---------- helpers
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const mi = m => { const x = Math.max(0, m) / MI; return x < 10 ? x.toFixed(1) : String(Math.round(x)); };
  const ft = m => Math.round(m / FT).toLocaleString();
  const pct = x => `${Math.round(x)}%`;
  const hm = min => min < 60 ? `${Math.max(1, Math.round(min))} min` : `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`;
  const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  const dirName = b => DIRS[Math.round((((b % 360) + 360) % 360) / 45) % 8];
  const DIRS16 = ['north', 'north-north-east', 'north-east', 'east-north-east', 'east', 'east-south-east', 'south-east', 'south-south-east',
    'south', 'south-south-west', 'south-west', 'west-south-west', 'west', 'west-north-west', 'north-west', 'north-north-west'];
  const dirName16 = b => DIRS16[Math.round((((b % 360) + 360) % 360) / 22.5) % 16];
  const LL = p => [p.lat, p.lon];
  const vname = v => (['Generic', 'Rental', ''].includes(v.brand) ? '' : v.brand + ' ') + v.model;
  const wide = matchMedia('(min-width: 900px)');

  async function getJSON(url, signal, ms = 20000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    signal?.addEventListener('abort', () => ctl.abort());
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) {
        const err = new Error(`HTTP ${r.status}`);
        err.status = r.status;
        err.retryAfter = +r.headers.get('retry-after') || 0;
        err.body = (await r.text().catch(() => '')).slice(0, 300);
        throw err;
      }
      return await r.json();
    } finally {
      clearTimeout(t);
    }
  }

  // ---------- saved settings (this device only)
  // Each rider on this device has their own settings (see js/profile.js); the first keeps the plain key.
  const KEY = (window.VY_PROFILE?.key || (k => k))('voltyonder.v1');
  const OLD_KEYS = KEY === 'voltyonder.v1' ? ['spokehalo.v1', 'voltrange.v1'] : []; // the app's earlier names
  const DEF = { vehicleId: null, custom: null, riderLb: 165, cargoLb: 0, battery: 100, reserve: 10, age: 'new', weather: true, mode: { scooter: 'normal', ebike: 'med', moto: 'normal' }, map: 'auto',
    plus: { on: false }, calib: {}, garage: [], places: {}, alerts: { voice: true, vibrate: true } };
  const S = load();
  function load() {
    try {
      const raw = localStorage.getItem(KEY) ?? OLD_KEYS.map(k => localStorage.getItem(k)).find(Boolean) ?? '{}';
      const s = JSON.parse(raw);
      return { ...DEF, ...s, mode: { ...DEF.mode, ...(s.mode || {}) }, plus: { ...DEF.plus, ...(s.plus || {}) },
        calib: { ...(s.calib || {}) }, garage: [...(s.garage || [])], places: { ...(s.places || {}) }, alerts: { ...DEF.alerts, ...(s.alerts || {}) } };
    } catch {
      return JSON.parse(JSON.stringify(DEF));
    }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: settings just won't stick */ }
  }
  const plusOn = () => !!S.plus?.on;
  // Learned corrections are kept per vehicle; your own specs are told apart by name.
  const calKey = v => !v ? '' : v.id === 'custom' ? 'custom:' + v.model : v.id;
  // Tiny event hub the Plus module listens to.
  const hooks = {};
  const on = (name, fn) => (hooks[name] = hooks[name] || []).push(fn);
  const emit = (name, arg) => (hooks[name] || []).forEach(fn => { try { fn(arg); } catch (e) { console.warn('VoltYonder hook', name, e); } });
  const collect = (name, arg) => (hooks[name] || []).map(fn => { try { return fn(arg) || ''; } catch { return ''; } }).join('');
  // A saved model that was renamed in the list is found through its alias.
  const vehicle = () => S.vehicleId === 'custom' ? S.custom
    : VEHICLES.find(v => v.id === S.vehicleId) || VEHICLES.find(v => v.id === window.VEHICLE_ALIASES?.[S.vehicleId]) || null;

  // Brands A to Z, rental next, "pick by battery size" last.
  const tail = b => b === 'Generic' ? 2 : b === 'Rental' ? 1 : 0;
  VEHICLES.sort((a, b) => tail(a.brand) - tail(b.brand) || a.brand.localeCompare(b.brand));

  // Search: each vehicle's words (brand, nicknames, model, battery) plus squashed brand and model,
  // so "level2" finds "Level.2" and "g30p" finds "Max G30P". v.q is a looser fallback.
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const NICK = {
    'Segway-Ninebot': 'segway ninebot kickscooter', Xiaomi: 'mi', Dualtron: 'minimotors',
    'Rad Power Bikes': 'rad radpower', Surron: 'sur ron',  'Pure Electric': 'pure', Rental: 'lime bird voi tier dott spin veo shared',
    Generic: 'generic other unknown battery', Specialized: 'spesh', 'Riese & Müller': 'riese muller',
  };
  for (const v of VEHICLES) {
    const q = norm(`${v.brand} ${NICK[v.brand] || ''} ${v.model} ${v.wh}wh ${v.volts}v`);
    v.words = [...q.split(' '), norm(v.brand).replace(/ /g, ''), norm(v.model).replace(/ /g, '')];
    v.q = q + ' ' + q.replace(/ /g, '');
  }
  // Words shop listings add that say nothing about which model it is.
  const FILLER = new Set('electric e bike bikes ebike ebikes scooter scooters kickscooter kick for adult adults teen teens with and the new off road dirt moto motorcycle commuter folding foldable fat tire tires long range mph mile miles motor'.split(' '));
  // A typed word matches the start of a vehicle's word. Numbers match whole: "4" finds
  // "Scooter 4" and "4 Pro" but not a 474 Wh battery.
  const hit = (v, w) => v.words.some(x => /^\d+$/.test(w)
    ? x === w || (x.startsWith(w) && /[a-z]/.test(x[w.length]))
    : x.startsWith(w));
  // Brands known by more than one spelling show both, so either one is easy to spot.
  const AKA = { Surron: 'Surron (Sur-Ron)' };
  const groupName = b => b === 'Generic' ? 'Not listed? Pick by battery size' : b === 'Rental' ? 'Rental and shared' : AKA[b] || b;

  // ---------- ride icons and the rider's own photo
  // Which drawing (see the <symbol>s in index.html) suits a vehicle, from its specs and name.
  function iconFor(v) {
    if (!v) return 'scooter';
    const n = ` ${v.brand} ${v.model} `.toLowerCase(), f = v.flags || '';
    if (v.type === 'scooter') {
      if (/kid|youth|junior|pocket|zing|\be[1-3]00\b|toddler/.test(n) || (v.wh < 150 && v.mph <= 12)) return 'scooter-kids';
      return v.mph >= 28 || v.w >= 1200 ? 'scooter-perf' : 'scooter';
    }
    if (/dirt rocket|mcgrath|rambler|hyper bee|stacyc|\bsx-e|\b[ms]x\d{3}\b/.test(n)) return 'moto-kids';
    if (f.includes('x')) return v.wh < 700 || /kid|youth|mini|arc-i|spark|pit/.test(n) ? 'moto-kids' : 'moto';
    if (/(^|[^a-z])e?-?trike|\btriker\b|triketan|tricycle/.test(n)) return 'trike';
    if (/cargo|wagon|\bgsd\b|\bhsd\b|fetch\+|packster|load|longtail|long tail|babboe|urban arrow|abound|radrunner|pakyak|quick haul|orox|\bmule\b/.test(n)) return 'cargo';
    if (/super73|juiced|ariel rider|scrambler|moped|\bcafe\b|hyperscorpion|riprunner|ripracer|\bict\b|villain|stage2|sondors metacycle/.test(n)) return 'moped';
    if (/fold|brompton|gocycle|sinch|\bxp\b|xp \d|xp lite|vektron|\bbyb\b|\bcgo\b|expand|fiido (d|x)/.test(n)) return 'fold';
    if (f.includes('f')) return 'fat';
    if (/\brail\b|powerfly|fuel exe|levo|kenevo|trance|reign|\bstance|\bstrike\b|stereo|heckler|moterra|habit|\bmtb\b|mountain|allmtn|alltrail|nduro|sduro|\bwild\b|\brise\b|\bjam|one-sixty|enduro|marlin\+|talon e/.test(n)) return 'mtb';
    if (/domane|creo|\broad\b|topstone|checkpoint|gravel|synapse|vado sl|e-road|\bgrade\b/.test(n)) return 'road';
    if (/step|low ?step|mid ?step|\bst\b|stagger|thru|townie|\bcomo\b|lafree|amiti|embolden|dutch|city/.test(n)) return 'step';
    return 'ebike';
  }
  const iconHtml = (v, cls = 'vic') => `<svg class="${cls}" viewBox="0 0 64 40" aria-hidden="true"><use href="#ic-${iconFor(v)}"/></svg>`;
  const PHOTO_KEY = (window.VY_PROFILE?.key || (k => k))('voltyonder.photos.v1');
  const photos = (() => { try { return JSON.parse(localStorage.getItem(PHOTO_KEY) || '{}'); } catch { return {}; } })();
  const photoOf = v => (v && photos[calKey(v)]) || '';
  // The rider's own photo if they added one, otherwise the drawing.
  const avatar = (v, cls = 'vic') => photoOf(v) ? `<img class="${cls} vphoto" src="${esc(photoOf(v))}" alt="">` : iconHtml(v, cls);

  // ---------- map
  const map = L.map('map', { worldCopyJump: true }).setView([39.8, -98.6], 4);
  map.zoomControl.setPosition('topright');
  let base = null;
  // Sunrise and sunset for a place and day (the standard sunrise equation; no service needed).
  function sunTimes(lat, lon, when = Date.now()) {
    const rad = Math.PI / 180, jd = when / 864e5 + 2440587.5;
    const n = Math.round(jd - 2451545.0 + 0.0008), J = n - lon / 360;
    const Mm = (357.5291 + 0.98560028 * J) % 360;
    const C = 1.9148 * Math.sin(Mm * rad) + 0.02 * Math.sin(2 * Mm * rad) + 0.0003 * Math.sin(3 * Mm * rad);
    const lam = (Mm + C + 180 + 102.9372) % 360;
    const transit = 2451545.0 + J + 0.0053 * Math.sin(Mm * rad) - 0.0069 * Math.sin(2 * lam * rad);
    const dec = Math.asin(Math.sin(lam * rad) * Math.sin(23.44 * rad));
    const cosW = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
    if (cosW > 1) return { polarNight: true };
    if (cosW < -1) return { midnightSun: true };
    const w = Math.acos(cosW) / rad / 360, ms = j => (j - 2440587.5) * 864e5;
    return { rise: ms(transit - w), set: ms(transit + w) };
  }
  // Where the sun is for the map: 'day', 'dawn', 'dusk' or 'night'.
  function skyPhase(t = Date.now()) {
    const c = map.getCenter(), sun = sunTimes(c.lat, c.lng, t), m = 6e4;
    if (sun.polarNight) return 'night';
    if (sun.midnightSun) return 'day';
    if (t < sun.rise - 30 * m || t > sun.set + 35 * m) return 'night';
    if (t < sun.rise + 40 * m) return 'dawn';
    if (t > sun.set - 50 * m) return 'dusk';
    return 'day';
  }
  let phase = '';
  function paintSky() {
    if (!base) return;
    const auto = S.map === 'auto', p = auto ? skyPhase() : '';
    const el = base.getContainer();
    if (el) for (const c of ['night', 'dawn', 'dusk']) el.classList.toggle('tiles-' + c, p === c);
    el?.classList.toggle('tiles-dark', S.map === 'dark' || p === 'night');
    document.body.classList.toggle('map-dark', S.map === 'dark' || p === 'night');
    document.body.dataset.sky = p || 'off';
    if (p !== phase) { phase = p; emit('sky', p); }
    if (!document.body.classList.contains('sky-anim')) setTimeout(() => document.body.classList.add('sky-anim'), 500);
  }
  setInterval(paintSky, 60000);
  map.on('moveend', () => { if (S.map === 'auto') paintSky(); });
  function setBase(name) {
    const key = CFG.tiles[name] ? name : 'street';
    const t = CFG.tiles[key];
    if (base) map.removeLayer(base);
    base = L.tileLayer(t.url, { maxZoom: t.max, subdomains: t.sub || 'abc', attribution: t.attr, className: (t.cls || '') + ' basetiles' }).addTo(map);
    S.map = key;
    save();
    paintSky();
  }

  const ringOne = L.polygon([], { className: 'ring-one', interactive: false }).addTo(map);
  const ringRound = L.polygon([], { className: 'ring-round', interactive: false }).addTo(map);
  const accCircle = L.circle([0, 0], { radius: 1, className: 'acc', interactive: false });
  const meMark = L.marker([0, 0], { icon: L.divIcon({ className: 'me', html: '<span></span>', iconSize: [22, 22] }), interactive: false, keyboard: false, zIndexOffset: 1000 });
  const pin = cls => L.divIcon({ className: `pin ${cls}`, html: '<svg viewBox="0 0 30 40"><path d="M15 39S2 23 2 14a13 13 0 0 1 26 0c0 9-13 25-13 25z"/><circle cx="15" cy="14" r="5" fill="#fff"/></svg>', iconSize: [30, 40], iconAnchor: [15, 39] });
  const startMark = L.marker([0, 0], { icon: pin('start'), keyboard: false, title: 'Your start point' });
  const destMark = L.marker([0, 0], { icon: pin('dest'), keyboard: false, title: 'Destination' });
  const deadMark = L.marker([0, 0], { icon: pin('dead'), keyboard: false, title: 'Battery runs out here' });
  const routeLine = L.polyline([], { className: 'route', interactive: false });
  const altLayer = L.layerGroup().addTo(map); // Plus: the other route choices, drawn faintly
  const deadLine = L.polyline([], { className: 'route-dead', interactive: false });

  // ---------- where you are
  let gps = null, manual = null, firstFix = true, watchId = null;
  let fitNext = true; // zoom to show the whole range once it's worked out
  const origin = () => manual || (gps && { lat: gps.lat, lon: gps.lon }) || null;

  function startGPS() {
    if (!('geolocation' in navigator)) {
      status('This device can’t share its location. Tap the map to set where you are.', 'warn');
      return;
    }
    if (watchId !== null) return;
    if (!origin()) status('Finding you…', 'busy');
    // Fresh satellite fixes only (no cached ones), as precise as the phone can give.
    watchId = navigator.geolocation.watchPosition(onFix, onGpsError, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }

  // Phones mix quick rough fixes (from Wi-Fi and cell towers) with sharper satellite ones, and even
  // good fixes wobble by a few metres. A Kalman filter tracks where you are and how fast you're going
  // (east and north separately), predicts each next spot, then blends in the new fix by how much it can
  // be trusted. Rough guesses after a sharp fix are skipped and impossible jumps thrown out.
  const ACCEL = 2.5; // m/s², how quickly a rider can speed up, slow down or turn
  const gf = { ref: null, e: null, n: null, t: 0, rejects: 0, rough: 0, warned: false, hist: [] };
  const axis = (x, r) => ({ x, v: 0, p00: r, p01: 0, p11: 25 });
  function kfPredict(s, dt) {
    const q = ACCEL * ACCEL, dt2 = dt * dt;
    s.x += s.v * dt;
    s.p00 += dt * (2 * s.p01 + dt * s.p11) + q * dt2 * dt2 / 4;
    s.p01 += dt * s.p11 + q * dt2 * dt / 2;
    s.p11 += q * dt2;
  }
  function kfPos(s, z, r) {
    const k0 = s.p00 / (s.p00 + r), k1 = s.p01 / (s.p00 + r), y = z - s.x;
    s.x += k0 * y; s.v += k1 * y;
    s.p11 -= k1 * s.p01; s.p00 *= 1 - k0; s.p01 *= 1 - k0;
  }
  function kfVel(s, z, r) {
    const k0 = s.p01 / (s.p11 + r), k1 = s.p11 / (s.p11 + r), y = z - s.v;
    s.x += k0 * y; s.v += k1 * y;
    s.p00 -= k0 * s.p01; s.p01 *= 1 - k1; s.p11 *= 1 - k1;
  }
  const toEN = (lat, lon) => [(lon - gf.ref.lon) * 111320 * Math.cos(gf.ref.lat * Math.PI / 180), (lat - gf.ref.lat) * 111320];
  const fromEN = (e, n) => ({ lat: gf.ref.lat + n / 111320, lon: gf.ref.lon + e / (111320 * Math.cos(gf.ref.lat * Math.PI / 180)) });
  function filterFix(c, t) {
    const acc = Math.max(c.accuracy || 50, 3), r = acc * acc;
    const reset = () => {
      gf.ref = { lat: c.latitude, lon: c.longitude };
      Object.assign(gf, { e: axis(0, r), n: axis(0, r), t, rejects: 0 });
      return true;
    };
    gf.hist.push({ lat: c.latitude, lon: c.longitude, t });
    gf.hist = gf.hist.filter(h => t - h.t <= 20000);
    if (!gf.e) return reset();
    const dt = clamp((t - gf.t) / 1000, 0.05, 120);
    const [ze, zn] = toEN(c.latitude, c.longitude);
    const pe = { ...gf.e }, pn = { ...gf.n };
    kfPredict(pe, dt); kfPredict(pn, dt);
    const sd = Math.sqrt((pe.p00 + pn.p00) / 2);
    // A much rougher fix soon after a sharp one is a Wi-Fi or cell-tower guess.
    if (acc > Math.max(60, sd * 4) && dt < 30) return false;
    // Further from where we expected than the error could explain: a glitch.
    // Three in a row means our position was wrong, so start again from the new fixes.
    if (Math.hypot(ze - pe.x, zn - pn.x) > 3 * Math.hypot(acc, sd) + 30) {
      if (++gf.rejects < 3) return false;
      return reset();
    }
    gf.rejects = 0;
    kfPos(pe, ze, r); kfPos(pn, zn, r);
    // The phone's own speed and direction (from the satellites' Doppler shift) are very good.
    if (Number.isFinite(c.speed) && c.speed >= 0) {
      if (c.speed < 0.3) { kfVel(pe, 0, 0.25); kfVel(pn, 0, 0.25); }
      else if (Number.isFinite(c.heading)) {
        const h = c.heading * Math.PI / 180;
        kfVel(pe, c.speed * Math.sin(h), 1); kfVel(pn, c.speed * Math.cos(h), 1);
      }
    } else if (standingStill(t)) {
      kfVel(pe, 0, 0.25); kfVel(pn, 0, 0.25);
    }
    Object.assign(gf, { e: pe, n: pn, t });
    // Keep the local grid centred near us.
    if (Math.hypot(pe.x, pn.x) > 20000) {
      const here = fromEN(pe.x, pn.x);
      gf.ref = here; pe.x = 0; pn.x = 0;
    }
    return true;
  }
  const filtered = () => fromEN(gf.e.x, gf.n.x);
  // For phones that don't report speed: if the average of the last 10 seconds of fixes is where the
  // 10 seconds before averaged, we're standing still (so the wobble isn't mistaken for riding).
  function standingStill(t) {
    const a = gf.hist.filter(h => t - h.t <= 10000), b = gf.hist.filter(h => t - h.t > 10000);
    if (a.length < 4 || b.length < 4) return false;
    const mid = arr => {
      const en = arr.map(h => toEN(h.lat, h.lon));
      return [en.reduce((s, x) => s + x[0], 0) / en.length, en.reduce((s, x) => s + x[1], 0) / en.length, arr.reduce((s, h) => s + h.t, 0) / arr.length];
    };
    const [ae, an, at] = mid(a), [be, bn, bt] = mid(b);
    return Math.hypot(ae - be, an - bn) / Math.max(1, (at - bt) / 1000) < 1.2;
  }

  function onFix(pos) {
    const c = pos.coords, t = pos.timestamp || Date.now();
    if (!filterFix(c, t)) return;
    const f = filtered();
    gps = { lat: f.lat, lon: f.lon, acc: c.accuracy, speed: Number.isFinite(c.speed) ? c.speed : Math.hypot(gf.e.v, gf.n.v), t };
    meMark.setLatLng(LL(gps)).addTo(map);
    accCircle.setLatLng(LL(gps)).setRadius(Math.min(c.accuracy, 5000)).addTo(map);
    // Phones set to share only an approximate location give fixes a mile or more out.
    gf.rough = c.accuracy >= 1000 ? gf.rough + 1 : 0;
    if (gf.rough >= 3 && !gf.warned && !manual) {
      gf.warned = true;
      toast('Your phone is sharing only a rough location. Turn on Precise Location for this site for an exact range.');
    }
    if (firstFix) {
      firstFix = false;
      if (!manual) map.setView(LL(gps), 13);
    }
    if (!manual) maybeRefresh();
    liveTrip();
    emit('fix', gps);
  }

  function onGpsError(e) {
    if (gps) return;
    if (e.code === 1) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
      if (!manual) status('Location is blocked. Allow it for this site, or tap the map to set where you are.', 'warn');
    } else if (!manual) {
      status('Still looking for your location. You can tap the map to set it instead.', 'warn');
    }
  }

  function setStart(p) {
    manual = p;
    fitNext = !trip;
    startMark.setLatLng(LL(p)).addTo(map);
    refreshRing();
    if (trip?.dest) planRoute(trip.dest);
  }

  function useGPS() {
    manual = null;
    fitNext = !trip;
    startMark.remove();
    if (gps) {
      map.setView(LL(gps), Math.max(map.getZoom(), 13));
      refreshRing();
      if (trip?.dest) planRoute(trip.dest);
    } else {
      startGPS();
      update();
    }
  }

  // ---------- outside data
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  try { localStorage.removeItem('voltyonder.elev.v1'); } catch { /* old hill cache, no longer used */ }

  // Heights come from terrain tiles: 256 x 256 pixel squares of the map whose colours encode height.
  // A zoom level is picked so one lookup needs at most a dozen tiles; tiles are kept in memory.
  const TILE = 256, MAX_TILES = 12, tiles = new Map();
  function tileXY(p, z) {
    const n = 2 ** z, s = Math.sin(clamp(p.lat, -85, 85) * Math.PI / 180);
    return [(p.lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
  }
  function pickZoom(pts) {
    for (let z = 13; z > 5; z--) {
      const seen = new Set(pts.map(p => tileXY(p, z).map(Math.floor).join('/')));
      if (seen.size <= MAX_TILES) return z;
    }
    return 5;
  }
  function loadTile(key) {
    if (tiles.has(key)) {
      const t = tiles.get(key);
      tiles.delete(key);
      tiles.set(key, t); // most recently used last
      return t;
    }
    const t = (async () => {
      const [z, x, y] = key.split('/');
      const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
      try {
        const r = await fetch(CFG.terrain(z, x, y), { signal: ctl.signal });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const img = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
        const c = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(TILE, TILE) : Object.assign(document.createElement('canvas'), { width: TILE, height: TILE });
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        const px = g.getImageData(0, 0, TILE, TILE).data, h = new Float32Array(TILE * TILE);
        // The tiles include sea-floor depths; treat water as roughly sea level (dry land below -10 m is very rare).
        for (let i = 0; i < h.length; i++) h[i] = Math.max(-10, px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768);
        return h;
      } finally {
        clearTimeout(timer);
      }
    })();
    t.catch(() => tiles.delete(key));
    tiles.set(key, t);
    while (tiles.size > 48) tiles.delete(tiles.keys().next().value);
    return t;
  }
  // Height in metres at each point (smoothly blended between pixels).
  async function elevations(pts) {
    const z = pickZoom(pts);
    const at = pts.map(p => { const [x, y] = tileXY(p, z); return { x, y, key: `${z}/${Math.floor(x)}/${Math.floor(y)}` }; });
    const keys = [...new Set(at.map(a => a.key))];
    const got = await Promise.allSettled(keys.map(loadTile));
    const data = new Map(keys.map((k, i) => [k, got[i].status === 'fulfilled' ? got[i].value : null]));
    if (![...data.values()].some(Boolean)) throw new Error('Hill data unavailable');
    const out = at.map(({ x, y, key }) => {
      const h = data.get(key);
      if (!h) return null;
      const fx = clamp((x - Math.floor(x)) * TILE - 0.5, 0, TILE - 1.001), fy = clamp((y - Math.floor(y)) * TILE - 0.5, 0, TILE - 1.001);
      const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j;
      const a = h[j * TILE + i], b = h[j * TILE + i + 1], c = h[(j + 1) * TILE + i], d = h[(j + 1) * TILE + i + 1];
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    });
    const first = out.find(e => e != null) ?? 0;
    for (let i = 0; i < out.length; i++) if (out[i] == null) out[i] = i ? out[i - 1] : first;
    return out;
  }

  // Terrain data has some pixel-to-pixel noise, so average it over ~150 m each way
  // to keep real hills and drop the bumps.
  function smooth(pts, el, radius = 150) {
    return el.map((_, i) => {
      let sum = 0, wsum = 0;
      for (let j = i; j >= 0 && pts[i].d - pts[j].d <= radius; j--) {
        const w = 1 - (pts[i].d - pts[j].d) / radius;
        sum += el[j] * w; wsum += w;
      }
      for (let j = i + 1; j < el.length && pts[j].d - pts[i].d <= radius; j++) {
        const w = 1 - (pts[j].d - pts[i].d) / radius;
        sum += el[j] * w; wsum += w;
      }
      return sum / wsum;
    });
  }

  // Forecast for a spot: hourly for ~2½ days, then every 6 hours. Kept for 30 minutes.
  let fc = null;
  async function forecastAt(o) {
    if (fc && Date.now() - fc.t < 30 * 60e3 && M.dist(fc.at, o) < 5000) return fc;
    const r = await getJSON(CFG.weather(o));
    const series = (r.properties?.timeseries || []).map(e => {
      const d = e.data?.instant?.details || {}, next = e.data?.next_1_hours || e.data?.next_6_hours;
      return { t: Date.parse(e.time), tempC: d.air_temperature, windMph: d.wind_speed * 2.23694, windDir: d.wind_from_direction,
        rainMm: next?.details?.precipitation_amount ?? 0, sky: next?.summary?.symbol_code || '' };
    }).filter(e => Number.isFinite(e.tempC) && Number.isFinite(e.windMph));
    if (!series.length) throw new Error('No forecast');
    fc = { at: o, t: Date.now(), series };
    return fc;
  }
  // The forecast nearest a time (within 3½ hours), in the shape the range model uses.
  function wxAt(f, when) {
    let best = null;
    for (const e of f.series) if (!best || Math.abs(e.t - when) < Math.abs(best.t - when)) best = e;
    if (!best || Math.abs(best.t - when) > 3.5 * 3600e3) return null;
    return { tempF: best.tempC * 9 / 5 + 32, tempC: best.tempC, windMph: best.windMph, windDir: best.windDir, t: Date.now(), at: f.at };
  }

  let wx = null;
  async function loadWeather(o) {
    if (!S.weather || !o) return;
    if (wx && Date.now() - wx.t < 15 * 60e3 && M.dist(wx.at, o) < 5000) return;
    try {
      const w = wxAt(await forecastAt(o), Date.now());
      if (w) { wx = w; update(); }
    } catch { /* weather is a bonus; range still works without it */ }
  }

  let planWx = null; // Plus ride planner: forecast weather for a chosen time instead of now
  const curWx = () => planWx || (S.weather && wx ? wx : null);
  const prof = (over = {}) => M.profile(vehicle(), { ...S, calib: plusOn() ? S.calib[calKey(vehicle())] : 1, ...over }, curWx());

  // ---------- range ring
  const RAYS = 20, STEPS = 12;
  let ring = null, ringTok = 0, ringLoading = null, lastFetch = 0, lastRes = null;

  function rayLength() {
    const p = M.profile(vehicle(), { ...S, battery: 100, reserve: 0 }, null);
    return clamp(p.flatRoadM / M.DETOUR * 1.45, 3000, 120000);
  }

  function maybeRefresh() {
    const o = origin();
    if (!o) return;
    if (!ring) return refreshRing();
    // The range was worked out from a rough first fix and a much sharper one has come in: redo it there.
    if (ring.acc > 150 && gps && gps.acc < ring.acc / 3 && M.dist(ring.o, o) > 100) return refreshRing(true);
    // While riding, redraw the ring every ~2 km (and at most every 2 minutes).
    if (M.dist(ring.o, o) > Math.max(2000, ring.D * 0.1) && Date.now() - lastFetch > 120000) refreshRing(true);
  }

  async function refreshRing(force = false) {
    const o = origin();
    if (!o || !vehicle()) return update();
    loadWeather(o);
    const D = rayLength();
    if (!force && ring && M.dist(ring.o, o) < 400 && ring.D >= D * 0.98) return update();
    if (ringLoading && M.dist(ringLoading, o) < 400) return;
    const tok = ++ringTok, oAcc = manual ? 0 : gps?.acc ?? 0; // how sure we were of the start
    ringLoading = o;
    lastFetch = Date.now();
    status('Reading the hills around you…', 'busy');
    update();
    const pts = [o];
    for (let b = 0; b < RAYS; b++) for (let k = 1; k <= STEPS; k++) pts.push(M.dest(o, b * 360 / RAYS, D * k / STEPS));
    try {
      const el = await elevations(pts);
      if (tok !== ringTok) return;
      const rays = [];
      for (let b = 0; b < RAYS; b++) {
        rays.push({ bearing: b * 360 / RAYS, step: D / STEPS, elev: [el[0], ...el.slice(1 + b * STEPS, 1 + (b + 1) * STEPS)] });
      }
      ring = { o, D, rays, acc: oAcc };
      status();
    } catch {
      if (tok !== ringTok) return;
      ring = { o, D, rays: null, acc: oAcc };
      status('Couldn’t load hill data, so this shows flat-ground range.', 'warn');
    } finally {
      if (tok === ringTok) ringLoading = null;
    }
    update();
    // Let the new halo grow into place.
    for (const l of [ringOne, ringRound]) {
      const el = l.getElement?.();
      if (el) { el.style.animation = 'none'; void el.getBoundingClientRect(); el.style.animation = ''; }
    }
    if (fitNext && !trip && ringOne.getLatLngs()[0]?.length) {
      fitNext = false;
      map.fitBounds(ringOne.getBounds(), { paddingTopLeft: [20, wide.matches ? 20 : 80], paddingBottomRight: [70, sheetH() + 20] });
    }
  }

  function reachAt(res, b) {
    const n = res.rays.length, x = ((((b % 360) + 360) % 360) / 360) * n;
    const i = Math.floor(x) % n, j = (i + 1) % n, f = x - Math.floor(x);
    const a = res.rays[i], c = res.rays[j];
    return { one: a.one + (c.one - a.one) * f, round: a.round + (c.round - a.round) * f };
  }

  // ---------- the panel
  // Numbers glide to their new value (skipped for people who prefer less motion).
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function countTo(el, text) {
    const to = parseFloat(text), from = parseFloat(el.textContent);
    cancelAnimationFrame(el._anim);
    if (calm.matches || !Number.isFinite(to) || !Number.isFinite(from) || Math.abs(to - from) < 0.15) { el.textContent = text; return; }
    const dec = text.includes('.') ? 1 : 0, t0 = performance.now(), dur = 650;
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3;
      el.textContent = k < 1 ? (from + (to - from) * e).toFixed(dec) : text;
      if (k < 1) el._anim = requestAnimationFrame(step);
    };
    el._anim = requestAnimationFrame(step);
  }

  function update() {
    const v = vehicle();
    if (!v) return;
    const p = prof();
    $('#speedOut').textContent = `cruising about ${Math.round(p.speedMph)} mph`;
    $('#flatNum').textContent = mi(p.flatRoadM);
    $('#claimNum').textContent = String(v.mi || '–');
    const o = origin();
    const res = ring && o ? (ring.rays ? M.ring(p, ring.rays) : M.flatRing(p)) : null;
    lastRes = res;
    if (res) {
      ringOne.setLatLngs(res.rays.map(r => LL(M.dest(ring.o, r.bearing, r.one))));
      ringRound.setLatLngs(res.rays.map(r => LL(M.dest(ring.o, r.bearing, r.round))));
      countTo($('#rangeNum'), mi(res.oneRoadM));
      $('#rtNum').textContent = mi(res.roundRoadM);
      $('#rangeLbl').textContent = res.flat ? 'One-way range (flat ground)' : 'One-way range from here, hills and wind included';
      const best = res.best.one * M.DETOUR, worst = res.worst.one * M.DETOUR;
      let sub = '';
      if (!res.flat && best > 0) {
        // Name the two directions finely enough to tell them apart (south-south-west and south-south-east,
        // not "south" twice).
        let bn = dirName(res.best.bearing), wn = dirName(res.worst.bearing);
        if (bn === wn) { bn = dirName16(res.best.bearing); wn = dirName16(res.worst.bearing); }
        sub = (best - worst) / best <= 0.12 ? 'About the same in every direction.'
          : bn === wn ? `Up to ${mi(best)} mi in some directions, but only ${mi(worst)} mi in others.`
          : `Up to ${mi(best)} mi heading ${bn}, but only ${mi(worst)} mi heading ${wn}.`;
      }
      $('#rangeSub').textContent = sub;
      $('#key').hidden = false;
    } else {
      $('#key').hidden = true;
      ringOne.setLatLngs([]);
      ringRound.setLatLngs([]);
      countTo($('#rangeNum'), mi(p.flatRoadM));
      $('#rtNum').textContent = mi(p.flatRoadM / 2);
      $('#rangeLbl').textContent = o ? 'One-way range (checking the hills…)' : 'One-way range on flat ground';
      $('#rangeSub').textContent = o ? '' : 'Allow location, or tap the map, to see your range around you.';
    }
    if (p.availWh <= 0) $('#rangeSub').textContent = `Your battery is at or below the ${S.reserve}% you keep in reserve.`;
    renderConds(p);
    if (trip?.pts) {
      trip.r = M.trip(p, trip.pts, trip.el);
      renderTrip(p);
      drawTrip();
    }
    emit('update', p);
  }

  function renderVehicle() {
    const v = vehicle();
    $('#vehIcon').innerHTML = avatar(v);
    $('#vehName').textContent = v ? v.model : 'Pick your ride';
    $('#vehSpecs').textContent = v
      ? [['Generic', 'Rental', ''].includes(v.brand) ? '' : v.brand, `${Math.round(v.wh)} Wh`, `${v.mph} mph top`].filter(Boolean).join(' · ')
      : 'Scooter or e-bike';
    $('#modeLbl').textContent = !v ? 'Speed mode' : M.isMoto(v) ? 'Ride mode' : v.type === 'ebike' ? 'Pedal assist' : 'Speed mode';
    renderModes();
    emit('vehicle', v);
  }

  function renderModes() {
    const v = vehicle();
    const box = $('#modes');
    if (!v) { box.innerHTML = ''; return; }
    const modes = M.modesFor(v), k = M.modeKey(v);
    const cur = modes.some(m => m.id === S.mode[k]) ? S.mode[k] : modes[1].id;
    box.innerHTML = modes.map(m => `<button type="button" role="radio" data-mode="${m.id}" aria-checked="${m.id === cur}" tabindex="${m.id === cur ? 0 : -1}">${m.label}</button>`).join('');
  }

  function pickMode(id) {
    const v = vehicle();
    S.mode[M.modeKey(v)] = id;
    save();
    renderModes();
    $(`[data-mode="${id}"]`)?.focus();
    update();
  }
  $('#modes').addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (b) pickMode(b.dataset.mode);
  });
  $('#modes').addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const modes = M.modesFor(vehicle());
    const i = modes.findIndex(m => m.id === S.mode[M.modeKey(vehicle())]);
    pickMode(modes[(i + step + modes.length) % modes.length].id);
  });

  const batt = $('#batt');
  function paintBatt() {
    batt.value = S.battery;
    $('#battOut').textContent = pct(S.battery);
    batt.style.setProperty('--pct', S.battery + '%');
    batt.style.setProperty('--fill', S.battery <= 15 ? 'var(--bad)' : S.battery <= 35 ? 'var(--warn)' : 'var(--accent)');
  }
  let raf = 0;
  batt.addEventListener('input', () => {
    S.battery = +batt.value;
    paintBatt();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => { update(); liveTrip(); });
  });
  batt.addEventListener('change', save);

  function renderConds(p) {
    const c = [];
    if (manual) c.push('<span class="chip">Starting from a spot you picked · <button type="button" class="link" data-act="gps" style="margin:0;padding:0;font-size:13px">Use my GPS</button></span>');
    const w = curWx();
    if (w) {
      const cold = p.cold < 0.97;
      const word = w.tempF < 45 ? 'cold' : 'cool';
      c.push(`<span class="chip${cold ? ' warn' : ''}"><b>${Math.round(w.tempF)}°F</b>${cold ? ` · ${word} battery, ${Math.round((1 - p.cold) * 100)}% less range` : ''}</span>`);
      c.push(`<span class="chip"><b>${Math.round(w.windMph)} mph</b> wind from the ${dirName(w.windDir)}</span>`);
    }
    if (p.health < 1) c.push(`<span class="chip">Battery wear <b>−${Math.round((1 - p.health) * 100)}%</b></span>`);
    if (S.reserve) c.push(`<span class="chip"><b>${S.reserve}%</b> kept in reserve</span>`);
    c.push(`<span class="chip"><b>${Math.round(p.whPerMi)} Wh</b> per mile on the flat</span>`);
    if (gps && !manual) c.push(gps.acc >= 1000
      ? `<span class="chip warn">Rough location only (within <b>${mi(gps.acc)} mi</b>): turn on Precise Location for this site</span>`
      : `<span class="chip">GPS within <b>${Math.round(gps.acc / FT).toLocaleString()} ft</b></span>`);
    $('#conds').innerHTML = c.join('');
  }

  function status(msg = '', kind = '') {
    const el = $('#status');
    el.className = kind;
    el.textContent = msg;
  }

  let toastT = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, 3200);
  }

  // ---------- tap the map
  let popAt = null;
  map.on('click', e => {
    popAt = { lat: e.latlng.lat, lon: e.latlng.lng };
    const o = origin();
    let msg = 'Start from here?';
    if (o) {
      const d = M.dist(o, popAt);
      msg = `${mi(d)} mi away in a straight line.`;
      if (lastRes && d > 30) {
        const r = reachAt(lastRes, M.bearing(o, popAt));
        msg += d <= r.round ? ' You can get there and back.' : d <= r.one ? ' Inside your one-way range.' : ' Outside your range.';
      }
    }
    const html = `<div class="pop"><p>${msg}</p><div class="btns">${o ? '<button type="button" class="primary" data-act="route">Route here</button>' : ''}<button type="button" data-act="start">Start from here</button>${collect('popup', popAt)}</div></div>`;
    L.popup({ closeButton: false, autoPanPaddingTopLeft: [20, 80], autoPanPaddingBottomRight: [20, sheetH() + 20] }).setLatLng(e.latlng).setContent(html).openOn(map);
  });

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'route' && popAt) {
      map.closePopup();
      planRoute({ ...popAt, name: 'Dropped pin', place: `${popAt.lat.toFixed(4)}, ${popAt.lon.toFixed(4)}` });
    } else if (act === 'start' && popAt) {
      map.closePopup();
      setStart(popAt);
    } else if (act === 'gps') {
      useGPS();
    } else if (act === 'clear-trip') {
      clearTrip();
    } else if (act === 'retry-trip' && trip?.dest) {
      planRoute(trip.dest);
    } else if (act === 'pick-alt') {
      pickAlt(+b.dataset.i);
    }
  });

  // ---------- search
  const q = $('#q'), results = $('#results');
  let sT = 0, sCtl = null, hits = [], sel = -1;
  q.addEventListener('input', () => {
    clearTimeout(sT);
    const t = q.value.trim();
    if (t.length < 3) { results.hidden = true; return; }
    sT = setTimeout(() => runSearch(t), 300);
  });
  async function runSearch(t) {
    sCtl?.abort();
    sCtl = new AbortController();
    const near = origin() || { lat: map.getCenter().lat, lon: map.getCenter().lng };
    try {
      const r = await getJSON(CFG.search(t, near), sCtl.signal);
      const seen = new Set();
      hits = (r.features || []).map(f => {
        const p = f.properties || {};
        const [lon, lat] = f.geometry.coordinates;
        const street = [p.housenumber, p.street].filter(Boolean).join(' ');
        const name = p.name || street || p.city || 'Unnamed place';
        const place = [p.name ? street : '', p.city || p.county, p.state, p.countrycode].filter(Boolean).join(', ');
        return { lat, lon, name, place };
      }).filter(h => { const k = h.name + h.place; if (seen.has(k)) return false; seen.add(k); return true; });
      sel = -1;
      renderHits();
    } catch (e) {
      if (sCtl.signal.aborted && e.name === 'AbortError') return;
      results.innerHTML = '<li class="none">Search isn’t answering right now. Try again, or tap the map.</li>';
      results.hidden = false;
    }
  }
  function renderHits() {
    const o = origin();
    results.innerHTML = hits.length
      ? hits.map((h, i) => `<li><button type="button" role="option" data-hit="${i}" aria-selected="${i === sel}"><b>${esc(h.name)}</b><small>${esc(h.place)}${o ? ` · ${mi(M.dist(o, h))} mi` : ''}</small></button></li>`).join('')
      : '<li class="none">No places found. Try adding the town.</li>';
    results.hidden = false;
  }
  function chooseHit(i) {
    const h = hits[i];
    if (!h) return;
    q.value = h.name;
    results.hidden = true;
    q.blur();
    planRoute(h);
  }
  results.addEventListener('click', e => {
    const b = e.target.closest('[data-hit]');
    if (b) chooseHit(+b.dataset.hit);
  });
  q.addEventListener('keydown', e => {
    if (e.key === 'Escape') { results.hidden = true; return; }
    if (results.hidden || !hits.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
      renderHits();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      chooseHit(Math.max(0, sel));
    }
  });
  document.addEventListener('pointerdown', e => {
    if (!e.target.closest('.search')) results.hidden = true;
  });

  // ---------- trip to a destination
  let trip = null, tripTok = 0;

  async function planRoute(dest) {
    for (const fn of hooks.dest || []) { try { dest = fn(dest) || dest; } catch (e) { console.warn('VoltYonder hook dest', e); } }
    const o = origin();
    if (!vehicle()) return openSetup('type');
    if (!o) { toast('First let VoltYonder find you, or tap the map to set your start.'); return; }
    const tok = ++tripTok;
    if (!wide.matches && $('#panel').classList.contains('hide')) setSheet('min');
    trip = { dest, o, loading: true };
    destMark.setLatLng(LL(dest)).addTo(map);
    routeLine.remove(); deadLine.remove(); deadMark.remove();
    renderTrip();
    $('#panel').scrollTop = 0;
    // One request at a time: the free route server is shared, and a route takes it a few seconds.
    const fetchRoute = async idx => {
      try {
        return await getJSON(CFG.route(o, dest, idx, dest.via), null, 30000);
      } catch (e) {
        // BRouter answers 400 both for "no road or path near that spot" and for "too busy, gave up".
        if (e.status === 400 && /not mapped|no track found|datafile|not found/i.test(e.body || '')) throw Object.assign(e, { noRoute: true });
        if (idx) throw e;
        await sleep(1500);
        return getJSON(CFG.route(o, dest, idx, dest.via), null, 30000);
      }
    };
    const toAlt = async r => {
      const f = r?.features?.[0];
      const coords = f?.geometry?.coordinates;
      if (!coords?.length) throw Object.assign(new Error('No route'), { noRoute: true });
      const line = coords.map(([lon, lat]) => ({ lat, lon }));
      const lineCum = [0];
      for (let i = 1; i < line.length; i++) lineCum.push(lineCum[i - 1] + M.dist(line[i - 1], line[i]));
      const pts = resample(line, lineCum, 200);
      let el, flat = false;
      try {
        el = smooth(pts, await elevations(pts), Math.max(150, 2 * pts[1].d));
      } catch {
        el = pts.map(() => 0); // hill data unavailable: still give the route, as if flat
        flat = true;
      }
      // Turn-by-turn steps from the route server's hints: [point, command, roundabout exit, metres to next, angle].
      // Going straight on (1), "off route" (13) and straight-line legs (16) aren't announced.
      const steps = (f.properties?.voicehints || [])
        .filter(h => h[0] > 0 && h[0] < line.length - 1 && ![1, 13, 16, 100].includes(h[1]))
        .map(h => ({ i: h[0], d: lineCum[h[0]], cmd: h[1], exit: h[2], angle: h[4] }));
      return { line, lineCum, pts, el, flat, steps, sig: `${coords.length}:${f.properties?.['track-length']}` };
    };
    try {
      const first = await toAlt(await fetchRoute(0));
      if (tok !== tripTok) return;
      trip = { dest, o, alts: [first], sel: 0, ...first, moreLoading: plusOn() };
      update();
      fitTrip();
      if (!plusOn() || dest.via) return; // loop rides keep the route that was suggested
      // Plus: look at up to 2 other routes and switch to the one that uses the least battery.
      const alts = [first];
      for (const idx of [1, 2]) {
        try {
          const a = await toAlt(await fetchRoute(idx));
          if (tok !== tripTok) return;
          if (!alts.some(b => b.sig === a.sig)) alts.push(a);
        } catch { break; }
      }
      if (tok !== tripTok) return;
      const p0 = prof();
      const used = a => M.trip(p0, a.pts, a.el).outWh;
      const sel = trip.userPicked ? trip.sel : alts.reduce((best, a, i) => used(a) < used(alts[best]) - 0.5 ? i : best, 0);
      trip = { ...trip, alts, sel, ...alts[sel], moreLoading: false };
      update();
    } catch (err) {
      console.warn('VoltYonder: route failed', err);
      if (tok !== tripTok) return;
      if (trip?.alts?.length) { trip = { ...trip, moreLoading: false }; return update(); }
      trip = { dest, o, error: true, noRoute: !!err.noRoute, offline: !navigator.onLine };
      renderTrip();
    }
  }

  function resample(line, cum, maxN) {
    if (line.length < 2) return [{ ...line[0], d: 0 }, { ...line[0], d: 1 }];
    const total = cum[cum.length - 1];
    const step = Math.max(40, total / (maxN - 1));
    const out = [];
    let j = 0;
    for (let d = 0; d < total - step / 4; d += step) {
      while (j < cum.length - 2 && cum[j + 1] < d) j++;
      const f = (d - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
      out.push({ lat: line[j].lat + (line[j + 1].lat - line[j].lat) * f, lon: line[j].lon + (line[j + 1].lon - line[j].lon) * f, d });
    }
    out.push({ ...line[line.length - 1], d: Math.max(total, 1) });
    if (out.length < 2) out.unshift({ ...line[0], d: 0 });
    return out;
  }

  function clearTrip() {
    tripTok++;
    trip = null;
    q.value = '';
    [destMark, routeLine, deadLine, deadMark].forEach(l => l.remove());
    altLayer.clearLayers();
    renderTrip();
  }

  function pickAlt(i) {
    if (!trip?.alts?.[i]) return;
    trip = { ...trip, ...trip.alts[i], sel: i, userPicked: true };
    update();
  }

  function sheetH() {
    return wide.matches ? 0 : $('#panel').offsetHeight;
  }

  function fitTrip() {
    if (!trip?.line) return;
    const b = L.latLngBounds(trip.line.map(LL)).extend(LL(trip.o));
    // On small phones the panel can cover nearly all of the map; keep at least 140 px to fit the route
    // into, or Leaflet zooms right in to street level.
    const top = wide.matches ? 30 : 90, bottom = Math.max(30, Math.min(sheetH() + 30, map.getSize().y - top - 140));
    map.fitBounds(b, { paddingTopLeft: [30, top], paddingBottomRight: [70, bottom], maxZoom: 16 });
  }

  function drawTrip() {
    if (!trip?.r) return;
    altLayer.clearLayers();
    (trip.alts || []).forEach((a, i) => {
      if (i !== trip.sel) L.polyline(a.line.map(LL), { className: 'route-alt', interactive: false }).addTo(altLayer);
    });
    const all = trip.line.map(LL);
    if (trip.r.deadIdx > 0) {
      const deadD = trip.pts[trip.r.deadIdx].d;
      let k = trip.lineCum.findIndex(d => d >= deadD);
      if (k < 1) k = all.length - 1;
      routeLine.setLatLngs(all.slice(0, k + 1)).addTo(map);
      deadLine.setLatLngs(all.slice(k)).addTo(map);
      deadMark.setLatLng(all[k]).addTo(map);
    } else {
      routeLine.setLatLngs(all).addTo(map);
      deadLine.remove();
      deadMark.remove();
    }
  }

  const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';

  function renderTrip(p) {
    const box = $('#trip');
    if (!trip) { box.hidden = true; box.innerHTML = ''; emit('trip', null); return; }
    box.hidden = false;
    const head = `<div class="thead"><h3>${esc(trip.dest.name)}<small>${esc(trip.dest.place || '')}</small></h3><button type="button" class="x" data-act="clear-trip" aria-label="Clear this trip">${X_ICON}</button></div>`;
    if (trip.loading) {
      box.innerHTML = head + '<p class="tline">Finding a bike route and checking its hills…</p>';
      return;
    }
    if (trip.error || !trip.r) {
      const why = trip.offline ? 'You seem to be offline. Check your connection and try again.'
        : trip.noRoute ? 'There’s no bike route to that exact spot (it may be on a highway or private land). Tap the map nearer a street or path.'
        : 'The route server isn’t answering right now. Try again in a moment.';
      box.innerHTML = head + `<p class="tline warn">${why}</p>` +
        '<div class="btnrow"><button type="button" data-act="retry-trip">Try again</button></div>';
      emit('trip', trip);
      return;
    }
    p = p || prof();
    const r = trip.r, v = vehicle();
    let cls = 'ok', big = `${trip.dest.loop ? 'Back with' : 'Arrive with'} ${pct(r.arrivePct)}`;
    if (r.deadIdx > 0) {
      cls = 'bad';
      big = `Runs out after ${mi(trip.pts[r.deadIdx].d)} of ${mi(r.distM)} mi`;
    } else if (r.arrivePct < S.reserve) {
      cls = 'warn';
    }
    const lines = [];
    if (r.deadIdx > 0) {
      lines.push(['bad', `This trip needs about ${pct(r.outWh / p.whPerPct)} of your battery and you have ${pct(S.battery)}. Charge first, or pick somewhere closer.`]);
    } else {
      if (r.arrivePct < S.reserve) lines.push(['warn', `That’s below the ${S.reserve}% you like to keep in reserve.`]);
      if (trip.dest.loop) {
        lines.push(['', 'This loop ends back where it starts.']);
      } else if (r.homePct >= 0) {
        lines.push([r.homePct < S.reserve ? 'warn' : '', `Ride back the same way and you’d get home with ${pct(r.homePct)}.`]);
      } else {
        lines.push(['bad', `Not enough to ride back: you’d run out about ${mi(r.backDeadM)} mi from your start. Charge at your destination.`]);
      }
    }
    if (trip.flat) lines.push(['warn', 'Hill data is busy right now, so this route is worked out as if it were flat. Hills will use more battery.']);
    const steep = Math.round(r.maxUp * 100);
    if (r.maxUp > p.maxGrade * 0.85) {
      lines.push(['warn', `Steepest climb is about ${steep}%, near the limit for your ${M.isMoto(v) ? 'bike' : v.type === 'ebike' ? 'e-bike' : 'scooter'} (about ${Math.round(p.maxGrade * 100)}%). Expect to slow right down${M.isMoto(v) ? '' : v.type === 'ebike' ? ' and pedal hard' : ', or walk it'}.`]);
    } else if (steep >= 6) {
      lines.push(['', `Steepest climb is about ${steep}%.`]);
    }
    // Route choices (Plus), or a pointer to them.
    let choices = '';
    if (trip.alts?.length > 1) {
      const uses = trip.alts.map((a, i) => i === trip.sel ? r : M.trip(p, a.pts, a.el));
      const least = uses.reduce((b, u, i) => u.outWh < uses[b].outWh ? i : b, 0);
      choices = '<div class="alts" role="radiogroup" aria-label="Route choices">' + trip.alts.map((a, i) => {
        const u = uses[i];
        const name = i === least ? 'Battery saver' : i === 0 ? 'Main route' : `Route ${i + 1}`;
        const save = i !== least ? '' : uses.length > 1 ? ` · saves ${pct(Math.max(...uses.map(x => x.outWh)) / p.whPerPct - u.outWh / p.whPerPct)}` : '';
        return `<button type="button" role="radio" data-act="pick-alt" data-i="${i}" aria-checked="${i === trip.sel}"><b>${name}</b><small>${mi(u.distM)} mi · uses ${pct(u.outWh / p.whPerPct)}${save}</small></button>`;
      }).join('') + '</div>';
    }
    if (trip.moreLoading) {
      choices += '<p class="tline busy">Checking other routes for one that saves battery…</p>';
    } else if (!plusOn() && !(trip.alts?.length > 1)) {
      choices = '<p class="tline tease">Plus compares up to 3 routes and picks the one that uses the least battery. <button type="button" class="link" data-act="plus">See Plus</button></p>';
    }
    box.innerHTML = head +
      `<p class="arrive ${cls}">${big}</p>` +
      `<ul class="tstats"><li><b>${mi(r.distM)} mi</b></li><li><b>${hm(r.minutes)}</b></li><li>up <b>${ft(r.climb)} ft</b></li><li>down <b>${ft(r.drop)} ft</b></li><li>uses <b>${pct(r.outWh / p.whPerPct)}</b></li></ul>` +
      lines.map(([c, t]) => `<p class="tline ${c}">${esc(t)}</p>`).join('') +
      choices +
      '<div id="tripx"></div>' +
      '<div id="dirs"></div>' +
      '<p id="live" class="tline live" hidden></p>' +
      '<svg id="profile" role="img" aria-label="Elevation and battery along the route"></svg>' +
      `<div class="legend"><span><i style="background:var(--accent)"></i>Battery left</span>${trip.flat ? '' : `<span><i style="background:var(--muted)"></i>Elevation ${ft(Math.min(...trip.el))}–${ft(Math.max(...trip.el))} ft</span>`}</div>`;
    drawChart(p);
    liveTrip();
    emit('trip', trip);
  }

  function drawChart(p) {
    const svg = $('#profile');
    if (!svg || !trip?.r) return;
    p = p || prof();
    const w = Math.round(svg.getBoundingClientRect().width) || 340, h = 120, top = 10, bot = 18;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const { pts, el, r } = trip;
    const total = r.distM || 1;
    const lo = Math.min(...el), span = Math.max(Math.max(...el) - lo, 30);
    const X = d => (d / total) * w;
    const Ye = e => h - bot - ((e - lo) / span) * (h - top - bot) * 0.55;
    const left = i => clamp(S.battery - r.cum[i] / p.whPerPct, 0, 100);
    const Yb = v => top + (1 - v / 100) * (h - top - bot);
    const f = n => n.toFixed(1);
    const area = `M0 ${h - bot}` + pts.map((q, i) => `L${f(X(q.d))} ${f(Ye(el[i]))}`).join('') + `L${w} ${h - bot}Z`;
    const line = pts.map((q, i) => `${i ? 'L' : 'M'}${f(X(q.d))} ${f(Yb(left(i)))}`).join('');
    const end = r.deadIdx > 0 ? r.deadIdx : pts.length - 1;
    const endPct = left(end);
    svg.innerHTML =
      `<path class="elev" d="${area}"/>` +
      `<path class="batt" d="${line}"/>` +
      (r.deadIdx > 0 ? `<circle class="dead" cx="${f(X(pts[r.deadIdx].d))}" cy="${f(Yb(0))}" r="5"/>` : '') +
      `<text class="bl" x="2" y="${f(Math.max(10, Yb(S.battery) - 4))}">${pct(S.battery)}</text>` +
      `<text class="bl" x="${w - 2}" y="${f(Math.max(10, Yb(endPct) - 5))}" text-anchor="end">${pct(endPct)}</text>` +
      `<text x="0" y="${h - 3}">0 mi</text><text x="${w}" y="${h - 3}" text-anchor="end">${mi(total)} mi</text>`;
  }

  function liveTrip() {
    const el = $('#live');
    if (!el || !trip?.r || !gps || manual) return;
    let bi = -1, bd = Infinity;
    trip.pts.forEach((q, i) => { const d = M.dist(q, gps); if (d < bd) { bd = d; bi = i; } });
    if (bd > 150 || bi <= 0) { el.hidden = true; return; }
    const p = prof();
    const leftM = trip.r.distM - trip.pts[bi].d;
    const arrive = S.battery - (trip.r.outWh - trip.r.cum[bi]) / p.whPerPct;
    el.hidden = false;
    el.textContent = arrive > 0
      ? `On the way: ${mi(leftM)} mi to go. With ${pct(S.battery)} now, you’ll arrive with about ${pct(arrive)}.`
      : `On the way: ${mi(leftM)} mi to go, but ${pct(S.battery)} won’t get you there. Look for somewhere to charge.`;
  }

  // ---------- first-run setup and vehicle picker
  const setup = $('#setup');
  let pickType = 'scooter';

  function openSetup(step) {
    showStep(step);
    if (!setup.open) setup.showModal();
  }

  function showStep(step) {
    setup.querySelectorAll('[data-step]').forEach(s => { s.hidden = s.dataset.step !== step; });
    if (step === 'type' && !S.welcomed) { S.welcomed = true; save(); }
    if (step === 'welcome') requestAnimationFrame(() => { setup.scrollTop = 0; });
    if (step === 'pick') {
      $('#pickTitle').textContent = pickType === 'ebike' ? 'Which e-bike?' : 'Which scooter?';
      $('#pickQ').value = '';
      renderPick();
      $('#pickList').scrollTop = 0;
    } else if (step === 'custom') {
      fillCustom();
    } else if (step === 'you') {
      $('#youRider').value = S.riderLb;
      $('#youCargo').value = S.cargoLb;
      $('#youBatt').value = S.battery;
      paintYouBatt();
    }
  }

  function renderPick() {
    const words = norm($('#pickQ').value).split(' ').filter(Boolean);
    const ofType = VEHICLES.filter(v => v.type === pickType);
    // Word starts first; only if nothing matches that way, any part of the name.
    let list = ofType.filter(v => words.every(w => hit(v, w)));
    if (!list.length) list = ofType.filter(v => words.every(w => v.q.includes(w)));
    // Shop listings add words we don't use ("2026", "Electric E-Moto"): show the closest models.
    let closest = false;
    const core = words.filter(w => !FILLER.has(w));
    if (!list.length && words.length > 1 && core.length) {
      const score = v => core.filter(w => hit(v, w)).length;
      const best = Math.max(...ofType.map(score));
      const need = core.length === 1 ? 1 : Math.max(2, Math.ceil(core.length / 2));
      if (best >= need) { list = ofType.filter(v => score(v) === best); closest = true; }
    }
    const kind = pickType === 'ebike' ? 'e-bikes' : 'scooters';
    const models = ofType.filter(v => v.brand !== 'Generic');
    let html;
    if (!words.length) {
      // No search yet: a tap-able brand list instead of thousands of rows.
      const count = new Map();
      for (const v of models) count.set(v.brand, (count.get(v.brand) || 0) + 1);
      const brands = [...count].sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: 'base' }));
      html = collect('pickTop', pickType) + `<p class="count">${models.length} ${kind} from ${brands.length} brands. Search above, or tap a brand:</p>` +
        `<div class="brands">${brands.map(([b, n]) => `<button type="button" class="bchip" data-brand="${esc(b)}">${esc(groupName(b))} <small>${n}</small></button>`).join('')}</div>`;
      list = ofType.filter(v => v.brand === 'Generic');
    } else if (list.length) {
      html = `<p class="count">${closest ? 'Closest matches' : `${list.length} match${list.length === 1 ? '' : 'es'}`}</p>`;
    } else {
      html = '<p class="none">No model matches that. Pick by battery size below (it’s printed on the battery, like “36V 10Ah”), or enter your own specs.</p>';
      list = ofType.filter(v => v.brand === 'Generic');
    }
    let brand = '';
    for (const v of list) {
      if (v.brand !== brand) { brand = v.brand; html += `<h3>${esc(groupName(brand))}</h3>`; }
      const est = (v.flags || '').includes('e');
      const bits = [`${v.wh} Wh`, `${v.mph} mph`, v.mi ? `${v.mi} mi claimed` : '', est ? 'some specs estimated' : ''].filter(Boolean).join(' · ');
      html += `<button type="button" data-pick="${esc(v.id)}" aria-current="${v.id === S.vehicleId}">${avatar(v)}<span><b>${esc(v.model)}</b><small>${bits}</small></span></button>`;
    }
    $('#pickList').innerHTML = html;
  }
  $('#pickQ').addEventListener('input', renderPick);

  setup.addEventListener('click', e => {
    const t = e.target.closest('[data-type]');
    if (t) { pickType = t.dataset.type; showStep('pick'); return; }
    if (e.target.closest('#welcomeGo')) { showStep('type'); return; }
    const g = e.target.closest('[data-go]');
    if (g) { showStep(g.dataset.go); return; }
    const bc = e.target.closest('[data-brand]');
    if (bc) { $('#pickQ').value = bc.dataset.brand; renderPick(); $('#pickList').scrollTop = 0; return; }
    const pk = e.target.closest('[data-pick]');
    if (pk) { S.vehicleId = pk.dataset.pick; save(); showStep('you'); }
  });
  setup.addEventListener('cancel', e => { if (!vehicle()) e.preventDefault(); });

  function fillCustom() {
    const cur = vehicle();
    const v = cur && cur.type === pickType ? cur : null;
    const eb = pickType === 'ebike';
    $('#cName').value = v ? vname(v) : '';
    $('#cVolts').value = v?.volts ?? (eb ? 48 : 36);
    $('#cAh').value = v ? +(v.wh / v.volts).toFixed(1) : (eb ? 14 : 10);
    $('#cW').value = v?.w ?? (eb ? 500 : 350);
    $('#cMph').value = v?.mph ?? (eb ? 20 : 15.5);
    $('#cLb').value = v?.lb ?? (eb ? 60 : 35);
    $('#cMi').value = v?.mi ?? (eb ? 45 : 25);
    $('#cWheel').value = v?.wheel ?? (eb ? 27.5 : 10);
    $('#cRegen').checked = v ? v.flags.includes('r') : !eb;
    $('#cFat').checked = v ? v.flags.includes('f') : false;
    $('#cFatBox').hidden = !eb;
    showWh();
  }
  function showWh() {
    const wh = (parseFloat($('#cVolts').value) || 0) * (parseFloat($('#cAh').value) || 0);
    $('#cWh').textContent = wh ? `That’s a ${Math.round(wh)} Wh battery.` : '';
  }
  $('#cVolts').addEventListener('input', showWh);
  $('#cAh').addEventListener('input', showWh);

  $('#customSave').addEventListener('click', () => {
    const num = (id, lo, hi) => {
      const x = parseFloat($('#' + id).value);
      return Number.isFinite(x) && x >= lo && x <= hi ? x : null;
    };
    const volts = num('cVolts', 12, 100), ah = num('cAh', 1, 100), w = num('cW', 100, 10000), mph = num('cMph', 5, 70), lb = num('cLb', 10, 1000);
    if ([volts, ah, w, mph, lb].includes(null)) {
      toast('Check the numbers: volts, amp-hours, motor watts, top speed and weight are all needed.');
      return;
    }
    const eb = pickType === 'ebike';
    S.custom = {
      id: 'custom', type: pickType, brand: '',
      model: $('#cName').value.trim().slice(0, 40) || (eb ? 'My e-bike' : 'My scooter'),
      volts, wh: Math.round(volts * ah), w, mph, lb,
      mi: num('cMi', 1, 200) ?? 0,
      wheel: num('cWheel', 5, 30) ?? (eb ? 27.5 : 10),
      flags: ($('#cRegen').checked ? 'r' : '') + (eb && $('#cFat').checked ? 'f' : ''),
    };
    S.vehicleId = 'custom';
    save();
    showStep('you');
  });

  function paintYouBatt() {
    const el = $('#youBatt'), v = +el.value;
    $('#youBattOut').textContent = pct(v);
    el.style.setProperty('--pct', v + '%');
    el.style.setProperty('--fill', v <= 15 ? 'var(--bad)' : v <= 35 ? 'var(--warn)' : 'var(--accent)');
  }
  $('#youBatt').addEventListener('input', paintYouBatt);
  $('#setupDone').addEventListener('click', () => {
    S.riderLb = clamp(+$('#youRider').value || 165, 50, 1000);
    S.cargoLb = clamp(+$('#youCargo').value || 0, 0, 1000);
    S.battery = clamp(+$('#youBatt').value, 0, 100);
    save();
    setup.close();
    fitNext = !trip;
    renderVehicle();
    paintBatt();
    if (!origin()) startGPS();
    refreshRing();
    emit('picked', vehicle());
  });

  $('#vehBtn').addEventListener('click', () => {
    pickType = vehicle()?.type || 'scooter';
    openSetup(vehicle() ? 'pick' : 'type');
  });

  // ---------- settings
  const setDlg = $('#settings');
  $('#setBtn').addEventListener('click', () => {
    $('#setRider').value = S.riderLb;
    $('#setCargo').value = S.cargoLb;
    $('#setReserve').value = String(S.reserve);
    $('#setAge').value = S.age;
    $('#setMap').value = S.map;
    $('#setWeather').checked = S.weather;
    photoUI();
    const v = vehicle(), src = $('#specSrc');
    let host = '';
    try { host = v?.src ? new URL(v.src).hostname.replace(/^www\./, '') : ''; } catch { /* not a URL */ }
    src.hidden = !v;
    if (v) {
      src.innerHTML = (v.flags || '').includes('e')
        ? `Some specs for ${esc(vname(v))} are estimates, because the maker doesn't publish them. Check the label on your battery (volts and Ah) and use Edit vehicle specs if it differs.`
        : host
        ? `Specs for ${esc(vname(v))} from <a href="${esc(v.src)}" target="_blank" rel="noopener">${esc(host)}</a>. Something wrong? Use Edit vehicle specs.`
        : `Specs for ${esc(vname(v))} are typical figures. If yours differ, use Edit vehicle specs.`;
    }
    setDlg.showModal();
  });
  setDlg.addEventListener('click', e => {
    const r = setDlg.getBoundingClientRect();
    const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (e.target.closest('[data-close]') || (e.target === setDlg && outside)) setDlg.close();
  });
  $('#setRider').addEventListener('change', e => { S.riderLb = clamp(+e.target.value || 165, 50, 1000); e.target.value = S.riderLb; save(); update(); });
  $('#setCargo').addEventListener('change', e => { S.cargoLb = clamp(+e.target.value || 0, 0, 1000); e.target.value = S.cargoLb; save(); update(); });
  $('#setReserve').addEventListener('change', e => { S.reserve = +e.target.value; save(); update(); });
  $('#setAge').addEventListener('change', e => { S.age = e.target.value; save(); update(); });
  $('#setMap').addEventListener('change', e => setBase(e.target.value));
  $('#setWeather').addEventListener('change', e => {
    S.weather = e.target.checked;
    save();
    if (S.weather) loadWeather(origin());
    update();
  });
  function photoUI() {
    const has = !!photoOf(vehicle());
    $('#photoBtn').textContent = has ? 'Change photo' : 'Add a photo of your ride';
    $('#photoNote').hidden = !has;
  }
  function keepPhotos() {
    try { localStorage.setItem(PHOTO_KEY, JSON.stringify(photos)); return true; } catch { toast('Not enough space on this device for the photo.'); return false; }
  }
  $('#photoBtn').addEventListener('click', () => $('#photoIn').click());
  $('#photoIn').addEventListener('change', async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const v = vehicle();
    if (!file || !v) return;
    try {
      // Shrink to a small square on this device; nothing is uploaded.
      const url = URL.createObjectURL(file);
      const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url; });
      const side = Math.min(img.naturalWidth, img.naturalHeight), size = 192;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      photos[calKey(v)] = c.toDataURL('image/jpeg', 0.82);
      if (keepPhotos()) { renderVehicle(); photoUI(); toast('Photo added'); }
    } catch {
      toast('Couldn’t use that photo. Try a JPEG or PNG.');
    }
  });
  $('#photoDel').addEventListener('click', () => {
    delete photos[calKey(vehicle())];
    keepPhotos();
    renderVehicle();
    photoUI();
  });

  $('#editSpecs').addEventListener('click', () => {
    pickType = vehicle()?.type || 'scooter';
    setDlg.close();
    openSetup('custom');
  });
  $('#changeVeh').addEventListener('click', () => { setDlg.close(); openSetup('type'); });
  $('#resetAll').addEventListener('click', () => {
    if (!confirm('Reset VoltYonder? This forgets your vehicle and settings on this device.')) return;
    try { localStorage.removeItem(KEY); } catch { /* nothing saved */ }
    location.reload();
  });

  const STYLES = Object.keys(CFG.tiles);
  $('#layerBtn').addEventListener('click', () => {
    const next = STYLES[(STYLES.indexOf(S.map) + 1) % STYLES.length];
    setBase(next);
    toast(CFG.tiles[next].label);
  });
  $('#locBtn').addEventListener('click', () => {
    if (manual) { useGPS(); return; }
    if (gps) map.setView(LL(gps), Math.max(map.getZoom(), 14));
    else { startGPS(); toast('Looking for your location…'); }
  });

  // ---------- phone sheet
  const panel = $('#panel');
  function sizeSheet() {
    document.documentElement.style.setProperty('--sheet', sheetH() + 'px');
  }
  const panelObs = new ResizeObserver(() => { sizeSheet(); drawChart(); });
  panelObs.observe(panel);
  wide.addEventListener('change', () => { sizeSheet(); map.invalidateSize(); });
  // Three sizes: full, small (vehicle, range and battery), and slid down out of the way (a strip
  // with the range). Drag the bar at the top, or pull down on the panel when it's scrolled to the top.
  const grip = $('#grip'), peek = $('#peek'), SHEET = ['full', 'min', 'hide'];
  let sheetState = 'full', drag = null;
  function setSheet(s) {
    sheetState = s;
    panel.classList.toggle('min', s === 'min');
    panel.classList.toggle('hide', s === 'hide');
    peek.hidden = s !== 'hide';
    grip.setAttribute('aria-expanded', String(s === 'full'));
    grip.setAttribute('aria-label', s === 'full' ? 'Make the panel smaller' : 'Show more');
    paintPeek();
  }
  function paintPeek() {
    if (sheetState !== 'hide') return;
    const arrive = !$('#trip').hidden && $('#trip .arrive')?.textContent;
    const html = arrive
      ? `<b>${esc(arrive)}</b><small>▲ more</small>`
      : `<b>${esc($('#rangeNum').textContent)} mi</b> one way · ${esc($('#battOut').textContent)} battery<small>▲ more</small>`;
    if (peek.innerHTML !== html) peek.innerHTML = html;
  }
  // Keep the strip's text current (ignoring changes to the strip itself).
  new MutationObserver(list => { if (list.some(m => !peek.contains(m.target))) paintPeek(); })
    .observe(panel, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
  const tapSheet = () => setSheet(sheetState === 'full' ? 'min' : sheetState === 'min' ? 'full' : 'min');

  function dragStart(y) { drag = { y0: y, y, t0: performance.now(), moved: false }; }
  function dragMove(y) {
    drag.y = y;
    const dy = y - drag.y0;
    if (Math.abs(dy) > 6) drag.moved = true;
    if (!drag.moved) return;
    panel.classList.add('dragging');
    panel.style.transform = `translateY(${dy > 0 ? dy : dy * 0.25}px)`; // follows the finger down, resists up
  }
  function dragEnd() {
    const d = drag;
    drag = null;
    panel.classList.remove('dragging');
    panel.style.transform = '';
    if (!d?.moved) return false;
    const dy = d.y - d.y0, v = dy / Math.max(1, performance.now() - d.t0); // px per ms
    const i = SHEET.indexOf(sheetState);
    let next = i;
    if (dy > 40 || v > 0.6) next = dy > panel.offsetHeight * 0.55 || v > 1.4 ? 2 : Math.min(2, i + 1);
    else if (dy < -40 || v < -0.6) next = dy < -220 || v < -1.4 ? 0 : Math.max(0, i - 1);
    if (next !== i) setSheet(SHEET[next]);
    return true;
  }
  for (const el of [grip, peek]) {
    el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); dragStart(e.clientY); });
    el.addEventListener('pointermove', e => { if (drag) dragMove(e.clientY); });
    el.addEventListener('pointerup', () => { if (drag && !dragEnd()) tapSheet(); });
    el.addEventListener('pointercancel', () => { if (drag) dragEnd(); });
    el.addEventListener('click', e => { if (e.detail === 0) tapSheet(); }); // keyboard
  }
  // Pull the panel itself: down from the top of its scroll, or either way when it's small.
  let pull = null;
  panel.addEventListener('touchstart', e => {
    if (wide.matches || e.target.closest('#grip, #peek, input, select, textarea, .alts')) return;
    pull = { y: e.touches[0].clientY, top: panel.scrollTop, on: false };
  }, { passive: true });
  panel.addEventListener('touchmove', e => {
    if (!pull) return;
    const y = e.touches[0].clientY, dy = y - pull.y;
    if (!pull.on) {
      const ok = sheetState === 'full' ? pull.top <= 0 && panel.scrollTop <= 0 && dy > 8 : Math.abs(dy) > 8;
      if (!ok) { if (Math.abs(dy) > 8) pull = null; return; }
      pull.on = true;
      dragStart(pull.y);
    }
    e.preventDefault();
    dragMove(y);
  }, { passive: false });
  const endPull = () => { if (pull?.on && drag) dragEnd(); pull = null; };
  panel.addEventListener('touchend', endPull);
  panel.addEventListener('touchcancel', endPull);

  // ---------- install as an app
  let deferred = null;
  addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferred = e;
    $('#install').hidden = false;
  });
  $('#install').addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    $('#install').hidden = true;
  });
  $('#iosHint').hidden = !(/iphone|ipad|ipod/i.test(navigator.userAgent) && !navigator.standalone);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ });
  }

  // ---------- what js/plus.js builds on
  window.VY = {
    version: 'build 2026-12-19',
    S, save, M, CFG, L, map, $, esc, mi, ft, pct, hm, clamp, LL, FT, MI, ICON, wide, iconFor, avatar,
    ringOrigin: () => ring && { ...ring.o, acc: ring.acc },
    // How far you can get in a direction (metres in a straight line): one way, and out and back.
    reach: b => lastRes?.rays ? reachAt(lastRes, b) : null,
    vehicle, vname, calKey, plusOn, prof, origin, on, emit, getJSON, elevations, forecastAt, wxAt, smooth, resample,
    update, refreshRing, renderVehicle, paintBatt, planRoute, toast, status, openSetup, sheetH, setSheet, sunTimes, sky: () => phase,
    gps: () => gps, manualStart: () => manual, trip: () => trip, liveWx: () => wx,
    setPlanWx: w => { planWx = w; update(); },
    setVehicle: (id, custom) => {
      S.vehicleId = id;
      if (custom) S.custom = custom;
      save(); renderVehicle(); paintBatt(); fitNext = !trip; refreshRing(true);
    },
  };

  // ---------- go
  setBase(S.map);
  renderVehicle();
  // The battery bar fills up to its level as the app opens.
  batt.style.setProperty('--pct', '0%');
  requestAnimationFrame(() => requestAnimationFrame(paintBatt));
  $('#battOut').textContent = pct(S.battery);
  update();
  sizeSheet();
  if (vehicle()) startGPS();
  else openSetup(S.welcomed ? 'type' : 'welcome');
}
