/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// VoltYonder Community: a public feed of ride pictures with likes and comments, free for everyone
// (no Plus needed). It shows up on the main panel, in the top bar and after every ride. Talks to the Community server
// (community/worker.js on Cloudflare). No accounts: a random key on this device proves which posts
// are yours. Pictures are re-drawn before upload, which drops any location data in photos, and ride
// cards leave out the first and last 300 m of the route.
(() => {
  'use strict';
  const V = window.VY, P = window.VY_PROFILE;
  if (!V) return;
  const { $, esc, CFG } = V;
  const API = CFG.community;
  const PK = P?.key || (k => k);
  const KEY = PK('voltyonder.author'), AGE = 'voltyonder.age13';
  const one = x => x < 10 ? x.toFixed(1) : Math.round(x).toLocaleString();

  // This device's private key (kept here only); the server only ever sees what it can't reverse.
  let secret = localStorage.getItem(KEY);
  if (!/^[a-f0-9]{32}$/.test(secret || '')) {
    secret = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(KEY, secret); } catch { /* storage full */ }
  }
  let me = '';
  crypto.subtle.digest('SHA-256', new TextEncoder().encode('vy-author:' + secret))
    .then(d => { me = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join(''); });

  async function call(method, path, payload) {
    const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json' }, body: payload ? JSON.stringify({ secret, license: V.S.plus?.key || '', ...payload }) : undefined });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error || `HTTP ${r.status}`), { status: r.status });
    return data;
  }
  const ago = t => {
    const s = (Date.now() - t) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
    if (s < 7 * 86400) return `${Math.floor(s / 86400)} d ago`;
    return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };
  const closeOnBackdrop = dlg => dlg.addEventListener('click', e => {
    const r = dlg.getBoundingClientRect();
    const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    if (e.target.closest('[data-close]') || (e.target === dlg && outside)) dlg.close();
  });

  // ---------- the feed
  const dlg = $('#commDlg'), postDlg = $('#postDlg');
  closeOnBackdrop(dlg); closeOnBackdrop(postDlg);
  let posts = [], loading = false, done = false, openComments = new Set(), commentCache = {}, sort = 'new', focusId = '';
  function card(p) {
    const color = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : 'var(--accent)';
    const stats = [p.miles != null && `${one(p.miles)} mi`, p.secs && `${Math.round(p.secs / 60)} min`, p.vehicle].filter(Boolean).join(' · ');
    const open = openComments.has(p.id), cs = commentCache[p.id];
    return `<article class="cpost${p.id === focusId ? ' focus' : ''}" data-post="${p.id}">` +
      `<header><span class="cav" style="border-color:${color}">${esc(p.emoji)}</span><div><b>${esc(p.name)}</b><small>${esc(ago(p.created))}${stats ? ' · ' + esc(stats) : ''}</small></div>` +
      `<button type="button" class="more" data-act="c-more" aria-label="More">⋯</button></header>` +
      `<img src="${API}${p.img}" alt="Ride picture from ${esc(p.name)}" loading="lazy">` +
      `<div class="cacts"><button type="button" data-act="c-like" aria-pressed="${p.liked}" aria-label="Like">${p.liked ? '❤️' : '🤍'} <b>${p.likes || ''}</b></button>` +
      `<button type="button" data-act="c-comments" aria-expanded="${open}">💬 <b>${p.comments || ''}</b></button></div>` +
      (p.caption ? `<p class="ccap"><b>${esc(p.name)}</b> ${esc(p.caption)}</p>` : '') +
      (open ? `<div class="ccoms">${cs ? cs.map(c => `<p data-comment="${c.id}"><b>${esc(c.emoji)} ${esc(c.name)}</b> ${esc(c.text)} <small>${esc(ago(c.created))}</small>` +
        `<button type="button" class="link" data-act="${c.mine ? 'c-delcom' : 'c-repcom'}">${c.mine ? 'Delete' : 'Report'}</button></p>`).join('') || '<p class="hint">No comments yet. Say something nice!</p>' : '<p class="hint">Loading…</p>'}` +
        `<form class="cform" data-act="c-addcom"><input name="t" maxlength="300" placeholder="Add a comment…" autocomplete="off"><button type="submit">Post</button></form></div>` : '') +
      '</article>';
  }
  function paintFeed() {
    const list = $('#commFeed');
    const empty = sort === 'top' ? 'No posts this week yet. Share one and it could be the top ride! 🏆' : 'No posts yet. Be the first to share a ride! 🛴';
    list.innerHTML = posts.map(card).join('') +
      (loading ? '<p class="hint center">Loading…</p>' : done ? (posts.length ? '<p class="hint center">That’s everything so far.</p>' : `<p class="hint center">${empty}</p>`)
        : '<button type="button" class="link center" data-act="c-more-posts">Show more</button>');
    document.querySelectorAll('.csort button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sort === sort)));
  }
  function paintStats(r) {
    if (!Number.isFinite(r?.total)) return;
    $('#commStats').innerHTML = r.total ? `📸 <b>${r.week.toLocaleString()}</b> ride${r.week === 1 ? '' : 's'} shared this week · <b>${r.total.toLocaleString()}</b> in all` : '📸 The feed is brand new. Your ride could be the first!';
  }
  async function loadMore(reset = false) {
    if (loading) return;
    if (reset) { posts = []; done = false; }
    loading = true; paintFeed();
    try {
      const q = sort === 'top' ? `sort=top&skip=${posts.length}` : `before=${posts.length ? posts[posts.length - 1].created : ''}`;
      const r = await call('GET', `/api/posts?${q}&me=${me}`);
      posts.push(...r.posts);
      paintStats(r);
      if (r.posts.length < 20) done = true;
      if (sort === 'new' && reset) seen(r.posts[0]?.created);
    } catch {
      V.toast('Couldn’t load the community feed. Check your connection.');
      done = true;
    }
    loading = false; paintFeed();
    if (focusId) {
      const el = document.querySelector(`.cpost[data-post="${focusId}"]`);
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setTimeout(() => { focusId = ''; document.querySelector('.cpost.focus')?.classList.remove('focus'); }, 2500);
    }
  }
  function openCommunity(opts = {}) {
    const fresh = $('#commBtn')?.classList.contains('new');
    sort = opts.sort || (opts.focus || fresh ? 'new' : sort); // something new? show it first
    focusId = opts.focus || '';
    if (!dlg.open) dlg.showModal();
    seen(newest);
    loadMore(true);
  }

  // ---------- posting
  let pic = null; // { b64, from }
  function openPost(rec) {
    pic = null;
    const rides = V.play?.rides?.() || [];
    $('#postBody').innerHTML =
      `<div class="seg postsrc"><button type="button" data-act="p-src" data-src="ride" aria-pressed="true">🏁 Ride card</button><button type="button" data-act="p-src" data-src="photo" aria-pressed="false">📷 Photo</button></div>` +
      `<div id="postRide">${rides.length ? `<select id="postRideSel">${rides.slice(0, 10).map(r => `<option value="${r.id}">${new Date(r.t0).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · ${one(r.distM / V.MI)} mi</option>`).join('')}</select>` : '<p class="hint">Ride with 🏁 Ride mode to make a ride card, or post a photo instead.</p>'}</div>` +
      '<div id="postPhoto" hidden><button type="button" data-act="p-pick">Choose a photo</button><input id="postFile" type="file" accept="image/*" hidden></div>' +
      '<div class="ppreview"><img id="postImg" alt=""></div>' +
      '<label>Caption<textarea id="postCap" maxlength="280" rows="2" placeholder="Where did you ride? How was it?"></textarea></label>' +
      `<label class="check"><input id="postAge" type="checkbox"${localStorage.getItem(AGE) ? ' checked' : ''}> I'm 13 or older, and my post follows the rules</label>` +
      '<p class="hint">Rules: be kind; no nudity, violence, hate, ads or anyone’s personal details (<a href="rules.html" target="_blank">Community Guidelines</a>). Anyone can report a post, and 3 reports hide it. Ride cards leave out the start and end of your route, and photo locations are removed.</p>' +
      '<div id="tsBox"></div>' +
      '<button type="button" class="primary big" data-act="p-send">Share with everyone</button>';
    postDlg.showModal();
    if (rides.length) useRide(rec || rides[0]);
    mountTurnstile();
  }
  const toB64 = c => c.toDataURL('image/jpeg', 0.82);
  function showPic(b64, from) {
    pic = { b64, from };
    const img = $('#postImg');
    img.src = b64;
    img.parentElement.classList.add('on');
  }
  function useRide(rec) {
    if (!rec || !V.play?.drawCard) return;
    const sel = $('#postRideSel');
    if (sel) sel.value = rec.id;
    showPic(toB64(V.play.drawCard(rec)), 'ride');
    postDlg.dataset.ride = rec.id;
  }
  async function usePhoto(file) {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); // re-drawing drops the photo's location data
      showPic(toB64(c), 'photo');
    } catch { V.toast('Couldn’t use that picture. Try a JPEG or PNG.'); }
  }
  // Cloudflare's free bot check, when it's switched on (CFG.turnstileKey).
  let tsToken = '', tsLoaded = null;
  function mountTurnstile() {
    tsToken = '';
    if (!CFG.turnstileKey) return;
    tsLoaded ||= new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      s.onload = ok; s.onerror = fail;
      document.head.appendChild(s);
    });
    tsLoaded.then(() => window.turnstile?.render('#tsBox', { sitekey: CFG.turnstileKey, callback: t => { tsToken = t; }, 'expired-callback': () => { tsToken = ''; } })).catch(() => {});
  }
  async function send(btn) {
    if (!pic) { V.toast('Pick a ride card or a photo first.'); return; }
    if (!$('#postAge').checked) { V.toast('Please confirm you’re 13 or older and follow the rules.'); return; }
    if (CFG.turnstileKey && !tsToken) { V.toast('One moment: finishing the bot check…'); return; }
    localStorage.setItem(AGE, '1');
    const prof = P?.cur || {}, rec = pic.from === 'ride' ? (V.play?.rides?.() || []).find(r => String(r.id) === postDlg.dataset.ride) : null;
    btn.disabled = true; btn.textContent = 'Sharing…';
    try {
      await call('POST', '/api/posts', {
        name: prof.name || 'Rider', emoji: prof.emoji || '🛴', color: prof.color || '', caption: $('#postCap').value,
        img: pic.b64, miles: rec ? rec.distM / V.MI : null, secs: rec ? rec.secs : null, vehicle: V.vehicle() ? V.vname(V.vehicle()) : '',
        age13: true, turnstile: tsToken,
      });
      postDlg.close();
      V.toast('Shared! 🎉');
      V.fun?.confetti?.();
      V.emit('posted');
      openCommunity({ sort: 'new' });
      loadStrip();
    } catch (e) {
      V.toast(e.message || 'Couldn’t share that. Try again.');
      try { window.turnstile?.reset('#tsBox'); } catch { /* none */ }
      tsToken = '';
    }
    btn.disabled = false; btn.textContent = 'Share with everyone';
  }

  // ---------- likes, comments, reports
  const postOf = el => posts.find(p => p.id === el.closest('[data-post]')?.dataset.post);
  async function like(p) {
    p.liked = !p.liked; p.likes += p.liked ? 1 : -1; paintFeed(); // feels instant
    try { const r = await call('POST', `/api/posts/${p.id}/like`, {}); p.liked = r.liked; p.likes = r.likes; }
    catch { p.liked = !p.liked; p.likes += p.liked ? 1 : -1; V.toast('Couldn’t like that right now.'); }
    paintFeed();
  }
  async function loadComments(p) {
    try { commentCache[p.id] = (await call('GET', `/api/posts/${p.id}/comments?me=${me}`)).comments; }
    catch { commentCache[p.id] = []; }
    paintFeed();
  }
  async function addComment(p, text) {
    if (!localStorage.getItem(AGE) && !confirm('Are you 13 or older? (Needed to comment.)')) return;
    localStorage.setItem(AGE, '1');
    const prof = P?.cur || {};
    try {
      await call('POST', `/api/posts/${p.id}/comments`, { name: prof.name || 'Rider', emoji: prof.emoji || '🛴', text, age13: true });
      p.comments++;
      await loadComments(p);
    } catch (e) { V.toast(e.message || 'Couldn’t post that comment.'); }
  }
  async function more(p) {
    const choice = p.mine ? confirm('Delete your post?') && 'delete' : confirm('Report this post as breaking the rules?') && 'report';
    if (!choice) return;
    try {
      if (choice === 'delete') { await call('DELETE', `/api/posts/${p.id}`, {}); posts = posts.filter(x => x !== p); V.toast('Post deleted.'); }
      else { await call('POST', '/api/report', { kind: 'post', id: p.id }); V.toast('Thanks. We’ll take a look.'); }
    } catch (e) { V.toast(e.message || 'Couldn’t do that right now.'); }
    paintFeed();
  }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    if (a === 'community') openCommunity();
    else if (a === 'c-sort') { sort = b.dataset.sort; loadMore(true); }
    else if (a === 'c-open') openCommunity({ focus: b.dataset.id });
    else if (a === 'c-new') openPost();
    else if (a === 'post-ride') { const r = (V.play?.rides?.() || []).find(x => String(x.id) === b.dataset.id); openPost(r); }
    else if (a === 'c-more-posts') loadMore();
    else if (a === 'c-like') { const p = postOf(b); if (p) like(p); }
    else if (a === 'c-comments') {
      const p = postOf(b); if (!p) return;
      if (openComments.has(p.id)) openComments.delete(p.id); else { openComments.add(p.id); loadComments(p); }
      paintFeed();
    } else if (a === 'c-more') { const p = postOf(b); if (p) more(p); }
    else if (a === 'c-repcom' || a === 'c-delcom') {
      const id = b.closest('[data-comment]')?.dataset.comment, p = postOf(b);
      if (!id || !p) return;
      if (a === 'c-delcom' ? !confirm('Delete your comment?') : !confirm('Report this comment as breaking the rules?')) return;
      (a === 'c-delcom' ? call('DELETE', `/api/comments/${id}`, {}).then(() => { p.comments = Math.max(0, p.comments - 1); }) : call('POST', '/api/report', { kind: 'comment', id }))
        .then(() => { V.toast(a === 'c-delcom' ? 'Comment deleted.' : 'Thanks. We’ll take a look.'); loadComments(p); })
        .catch(err => V.toast(err.message || 'Couldn’t do that right now.'));
    } else if (a === 'p-src') {
      const photo = b.dataset.src === 'photo';
      document.querySelectorAll('.postsrc button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      $('#postRide').hidden = photo; $('#postPhoto').hidden = !photo;
      if (photo) { pic = null; $('#postImg').parentElement.classList.remove('on'); }
      else { const r = (V.play?.rides?.() || [])[0]; if (r) useRide(r); }
    } else if (a === 'p-pick') $('#postFile').click();
    else if (a === 'p-send') send(b);
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'postFile' && e.target.files?.[0]) usePhoto(e.target.files[0]);
    else if (e.target.id === 'postRideSel') useRide((V.play?.rides?.() || []).find(r => String(r.id) === e.target.value));
  });
  document.addEventListener('submit', e => {
    const f = e.target.closest('[data-act="c-addcom"]');
    if (!f) return;
    e.preventDefault();
    const p = postOf(f), t = f.elements.t.value.trim();
    if (p && t) { f.elements.t.value = ''; addComment(p, t); }
  });

  // ---------- the community on the main screen: a strip of the latest rides, and a 🌍 button with a
  // dot when there's something new since you last looked
  const SEEN = PK('voltyonder.commSeen');
  let newest = 0;
  function seen(t) {
    if (t) { localStorage.setItem(SEEN, String(Math.max(t, +localStorage.getItem(SEEN) || 0))); }
    paintDot();
  }
  function paintDot() {
    const b = $('#commBtn');
    if (b) b.classList.toggle('new', newest > (+localStorage.getItem(SEEN) || 0));
  }
  let strip = null;
  function paintStrip() {
    const box = $('#commStrip');
    if (!box) return;
    if (!strip) { box.hidden = true; return; }
    box.hidden = false;
    const thumbs = strip.posts.slice(0, 10).map(p => {
      const color = /^#[0-9a-f]{6}$/i.test(p.color || '') ? p.color : 'var(--accent)';
      return `<button type="button" class="cthumb" data-act="c-open" data-id="${p.id}" aria-label="Ride from ${esc(p.name)}${p.miles != null ? ', ' + one(p.miles) + ' miles' : ''}">` +
        `<img src="${API}${p.img}" alt="" loading="lazy"><span class="cav" style="border-color:${color}">${esc(p.emoji)}</span>` +
        `<small>${p.likes ? '❤️ ' + p.likes : esc(ago(p.created))}</small></button>`;
    }).join('');
    const sub = strip.week ? `${strip.week.toLocaleString()} ride${strip.week === 1 ? '' : 's'} shared this week` : strip.total ? `${strip.total.toLocaleString()} rides shared` : 'Share your rides with everyone';
    box.innerHTML = `<div class="row"><h3>🌍 Community <small>${esc(sub)}</small></h3><button type="button" class="link" data-act="community">See all ›</button></div>` +
      `<div class="cstrip"><button type="button" class="cthumb share" data-act="c-new"><b>＋</b><small>Share a ride</small></button>${thumbs}` +
      (strip.posts.length ? '' : '<p class="hint">No posts yet: be the first! 🛴</p>') + '</div>';
  }
  async function loadStrip() {
    try {
      const r = await call('GET', `/api/posts?me=${me}`);
      strip = r;
      newest = r.posts[0]?.created || 0;
      if (!localStorage.getItem(SEEN) && newest) localStorage.setItem(SEEN, String(newest)); // first visit: nothing is "new" yet
    } catch { strip = null; } // server not reachable: the strip stays hidden
    paintStrip(); paintDot();
  }
  setTimeout(loadStrip, 1500);
  setInterval(() => { if (document.visibilityState === 'visible') loadStrip(); }, 5 * 60e3);
  $('#commBtn')?.addEventListener('click', () => openCommunity());

  // ---------- live counter: everyone who has opened VoltYonder, and who's on it right now
  // Each device makes a random ID (nothing personal) so it's only counted once.
  const VKEY = 'voltyonder.visitor';
  let vid = localStorage.getItem(VKEY);
  if (!/^[a-f0-9]{32}$/.test(vid || '')) {
    vid = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(VKEY, vid); } catch { /* storage full */ }
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function roll(el, to) {
    const from = parseInt(el.textContent.replace(/\D/g, ''), 10) || 0;
    cancelAnimationFrame(el._anim);
    if (calm.matches || from === to || document.visibilityState !== 'visible') { el.textContent = to.toLocaleString(); return; }
    const t0 = performance.now(), dur = Math.min(1600, 500 + Math.abs(to - from) * 40);
    const step = now => {
      const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3;
      el.textContent = Math.round(from + (to - from) * e).toLocaleString();
      if (k < 1) el._anim = requestAnimationFrame(step);
    };
    el._anim = requestAnimationFrame(step);
  }
  let last = null;
  function paintCount(c) {
    if (!c || !Number.isFinite(c.riders)) return;
    const pill = $('#liveCount');
    pill.hidden = false;
    roll($('#lcOnline'), Math.max(1, c.online));
    roll($('#lcRiders'), c.riders);
    if (last && (c.riders > last.riders || c.online > last.online)) { // someone new: a little pop
      pill.classList.remove('bump'); void pill.offsetWidth; pill.classList.add('bump');
    }
    last = c;
    const w = $('#welcomeCount');
    if (w && c.riders > 1) { w.hidden = false; w.innerHTML = `Join <b>${c.riders.toLocaleString()}</b> riders already using VoltYonder`; }
  }
  async function hello() {
    try {
      const r = await fetch(API + '/api/hello', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: vid }) });
      if (r.ok) paintCount(await r.json());
    } catch { /* server not reachable: the counter just stays hidden */ }
  }
  async function refreshCount() {
    try { const r = await fetch(API + '/api/count'); if (r.ok) paintCount(await r.json()); } catch { /* offline */ }
  }
  hello();
  setInterval(() => { if (document.visibilityState === 'visible') refreshCount(); }, 20000); // live: every 20 s
  setInterval(() => { if (document.visibilityState === 'visible') hello(); }, 120000);       // still here
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') hello(); });
  $('#liveCount')?.addEventListener('click', () => V.toast(`${last?.riders?.toLocaleString() || 'All'} riders have opened VoltYonder, and ${last?.online || 'some'} ${last?.online === 1 ? 'is' : 'are'} on it right now. Each phone counts once.`));

  // ---------- feedback and bug reports
  const fbDlg = $('#fbDlg');
  if (fbDlg) closeOnBackdrop(fbDlg);
  let fbKind = 'bug';
  function techDetails() {
    const v = V.vehicle(), s = V.S;
    return [
      `App: ${V.version || '?'} · ${location.host}`,
      `Browser: ${navigator.userAgent}`,
      `Screen: ${innerWidth}×${innerHeight} @${devicePixelRatio}x · ${matchMedia('(display-mode: standalone)').matches ? 'installed app' : 'browser tab'}`,
      `Vehicle: ${v ? V.vname(v) + ' (' + (v.id || 'custom') + ')' : 'none'} · battery ${s.battery}% · reserve ${s.reserve}% · mode ${JSON.stringify(s.mode)}`,
      `Plus: ${V.plusOn() ? 'on' : 'off'} · map ${s.map} · units ${s.voice?.units || 'auto'} · voice ${s.voice?.lang || '-'}`,
      `GPS: ${V.gps() ? 'accuracy ' + Math.round(V.gps().acc) + ' m' : 'none'}${V.manualStart() ? ' (start set by tapping the map)' : ''}`,
      `Recent errors: ${(window.VY_ERRORS || []).join(' | ') || 'none'}`,
    ].join('\n');
  }
  function openFeedback(kind) {
    fbKind = kind || 'bug';
    document.querySelectorAll('[data-fbkind]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.fbkind === fbKind)));
    $('#settings')?.open && $('#settings').close();
    if (!fbDlg.open) fbDlg.showModal();
    $('#fbText').focus();
  }
  async function sendFeedback(btn) {
    const text = $('#fbText').value.trim();
    if (!text) { V.toast('Write a few words first.'); return; }
    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const r = await fetch(API + '/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ kind: fbKind, text, contact: $('#fbContact').value.trim(), tech: $('#fbTech').checked ? techDetails() : '' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Couldn’t send that.');
      $('#fbText').value = '';
      fbDlg.close();
      V.toast('Thanks! Your message was sent. 🙏');
    } catch (e) { V.toast(e.message || 'Couldn’t send that. Check your connection.'); }
    btn.disabled = false; btn.textContent = 'Send';
  }
  document.addEventListener('click', e => {
    const k = e.target.closest('[data-fbkind]');
    if (k) { fbKind = k.dataset.fbkind; document.querySelectorAll('[data-fbkind]').forEach(b => b.setAttribute('aria-pressed', String(b === k))); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'feedback') openFeedback(e.target.closest('[data-act]').dataset.kind);
    else if (a === 'fb-send') sendFeedback(e.target.closest('[data-act]'));
  });
  // voltyonder.com/#feedback (linked from the policy pages) opens it straight away.
  if (location.hash === '#feedback') setTimeout(() => openFeedback('other'), 600);
  addEventListener('hashchange', () => { if (location.hash === '#feedback') openFeedback('other'); });

  V.community = { open: openCommunity, post: openPost, reload: () => loadMore(true), counts: () => last, feedback: openFeedback, strip: loadStrip,
    call, me: () => me, ago };
})();
