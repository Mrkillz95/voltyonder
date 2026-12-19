/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// VoltYonder rider profiles. Loaded before everything else: picks the current rider on this device,
// gives every saved key that rider's suffix (the first rider keeps the plain keys, so nothing moves),
// and applies their colour. Profiles live only in this browser's storage.
// Recent errors, kept in memory only, so a bug report can include them (if the rider ticks the box).
window.VY_ERRORS = [];
addEventListener('error', e => { window.VY_ERRORS.push(`${e.message} @ ${(e.filename || '').split('/').pop()}:${e.lineno}`); window.VY_ERRORS.splice(0, window.VY_ERRORS.length - 8); });
addEventListener('unhandledrejection', e => { window.VY_ERRORS.push('promise: ' + String(e.reason?.message || e.reason).slice(0, 200)); window.VY_ERRORS.splice(0, window.VY_ERRORS.length - 8); });

(() => {
  'use strict';
  const STORE = 'voltyonder.profiles';
  let db = null;
  try { db = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { /* start fresh */ }
  if (!db?.list?.length) db = { current: 'main', list: [{ id: 'main', name: '', emoji: '🛴', color: '' }] };
  let cur = db.list.find(p => p.id === db.current) || db.list[0];
  db.current = cur.id;
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch { /* storage full */ } };
  function paint() {
    const root = document.documentElement.style;
    if (cur.color) {
      root.setProperty('--accent', cur.color);
      root.setProperty('--accent-soft', `color-mix(in srgb, ${cur.color} 18%, transparent)`);
    } else {
      root.removeProperty('--accent');
      root.removeProperty('--accent-soft');
    }
  }
  paint();
  window.VY_PROFILE = {
    db, save, paint,
    get cur() { return cur; },
    key: k => cur.id === 'main' ? k : `${k}@${cur.id}`,
    switchTo(id) { if (!db.list.some(p => p.id === id)) return; db.current = id; save(); location.reload(); },
    add(p) {
      const id = 'r' + Date.now().toString(36);
      db.list.push({ id, name: p.name || '', emoji: p.emoji || '🚲', color: p.color || '' });
      db.current = id; save(); location.reload();
    },
    remove(id) {
      if (id === 'main') return;
      // Clear that rider's saved data, then go back to the first rider.
      for (const k of Object.keys(localStorage)) if (k.endsWith('@' + id)) localStorage.removeItem(k);
      db.list = db.list.filter(p => p.id !== id);
      db.current = 'main'; save(); location.reload();
    },
    update(fields) { Object.assign(cur, fields); save(); paint(); },
  };
})();
