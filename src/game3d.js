/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// Range Run 3D: the game world. This is the source; tools/build-game.cmd bundles it with the parts of
// three.js (MIT licence, vendor/three) it uses into js/game3d.js. js/game.js runs the menus, shop,
// missions, music and scores, and drives this engine through createEngine().
import * as THREE from '../vendor/three/three.module.js';

const LANE = 2.3, LANES = [-LANE, 0, LANE], ROAD_W = LANE * 3 + 1.2;
const MILE = 700;        // world units in a game mile
const FAR = -150;        // where things appear (hidden in the fog)
const GONE = 14;         // where they're removed, behind the camera
const WORLD_LEN = 560;   // a new world every 0.8 mi
export const RIDES = ['kick', 'skate', 'ebike', 'moped', 'hover', 'rocket', 'golden'];
export const TRAILS = ['electric', 'rainbow', 'fire', 'sparkle', 'hearts', 'snow', 'neon', 'aurora'];

// A small seeded random generator, so the Daily Run is the same road for everyone.
function seeded(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const pickW = (R, list) => { let r = R() * list.reduce((s, x) => s + x[1], 0); for (const x of list) if ((r -= x[1]) <= 0) return x[0]; return list[0][0]; };
const shuffle = (a, R) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const rnd = (a, b) => a + Math.random() * (b - a);

const WORLDS = {
  city: { name: '🏙️ City Streets', sky: 0x9fd0f5, fog: 0xc4def4, gl: 0x8e9a7c, gr: 0x8e9a7c, road: 0xffffff, hs: 0xe4f1ff, hg: 0x6e7360, mount: 0x8ea6c0 },
  forest: { name: '🌲 Forest Trail', sky: 0xa6dcff, fog: 0xc9e7d4, gl: 0x56a14a, gr: 0x56a14a, road: 0xf2f2f2, hs: 0xe8fff0, hg: 0x3f6b35, mount: 0x5d856c },
  snow: { name: '❄️ Snowy Woods', sky: 0xc9def3, fog: 0xe5edf6, gl: 0xf1f6fb, gr: 0xf1f6fb, road: 0xd5dbe5, hs: 0xffffff, hg: 0x9fb0c4, mount: 0xa8b9ce, snowing: true },
  beach: { name: '🏖️ Sunny Beach', sky: 0x7ccfff, fog: 0xbfe8ff, gl: 0xf0d79c, gr: 0x2a9fd8, road: 0xffffff, hs: 0xfff8e6, hg: 0xc8a96a, mount: 0x77b7da },
  neon: { name: '🌃 Neon Night', sky: 0x0e0b27, fog: 0x1c1342, gl: 0x13102c, gr: 0x13102c, road: 0x9a8bd0, hs: 0x6a5cff, hg: 0x1a0f33, mount: 0x2b1e58, night: true },
};

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const emojiCache = {};
const emojiTex = e => emojiCache[e] ||= canvasTex(128, 128, g => {
  g.font = '96px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 64, 70);
});

export function createEngine(canvas, hooks) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: (devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(66, 1, 0.1, 420);
  scene.fog = new THREE.Fog(0xc4def4, 50, 145);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x555555, 1.15); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.5); sun.position.set(-10, 18, 8); scene.add(sun);
  const headlight = new THREE.PointLight(0xfff0c8, 0, 34, 1.4); scene.add(headlight);

  // ---------- shared geometry and materials (everything is built from simple shapes)
  const G = {
    box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(1, 1, 1, 12), cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
    cone: new THREE.ConeGeometry(1, 1, 10), cone6: new THREE.ConeGeometry(1, 1, 6), ball: new THREE.IcosahedronGeometry(1, 1),
    sph: new THREE.SphereGeometry(1, 16, 12), rock: new THREE.DodecahedronGeometry(1, 0), disc: new THREE.CircleGeometry(1, 24),
    torus: new THREE.TorusGeometry(1, 0.13, 8, 20), wheel: new THREE.CylinderGeometry(1, 1, 1, 16).rotateZ(Math.PI / 2),
    coin: new THREE.CylinderGeometry(0.36, 0.36, 0.09, 20).rotateX(Math.PI / 2), capsule: new THREE.CapsuleGeometry(1, 1, 4, 10),
  };
  const MATS = {};
  const mat = (color, o = {}) => MATS[color + '|' + JSON.stringify(o)] ||= new THREE.MeshLambertMaterial({ color, flatShading: true, ...o });
  const glow = (color, o = {}) => MATS['g' + color + JSON.stringify(o)] ||= new THREE.MeshBasicMaterial({ color, ...o });
  const lampMat = new THREE.MeshLambertMaterial({ color: 0xfff6d0, emissive: 0xffe9a8, emissiveIntensity: 0 });
  const winTex = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let y = 8; y < h; y += 16) for (let x = 6; x < w; x += 14) { g.fillStyle = Math.random() < 0.25 ? '#c9d2dc' : '#7d8da0'; g.fillRect(x, y, 8, 9); }
  });
  const winLit = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let y = 8; y < h; y += 16) for (let x = 6; x < w; x += 14) { g.fillStyle = Math.random() < 0.55 ? '#ffd88a' : '#000'; g.fillRect(x, y, 8, 9); }
  });
  winTex.wrapS = winTex.wrapT = winLit.wrapS = winLit.wrapT = THREE.RepeatWrapping;
  const buildingMats = [0xf1dcc0, 0xcad8e3, 0xf3cbb9, 0xbccbdd, 0xdccbea, 0xe9e2c9].map(c => new THREE.MeshLambertMaterial({ color: c, map: winTex, emissiveMap: winLit, emissive: 0xffffff, emissiveIntensity: 0 }));
  const part = (geo, m, sx, sy, sz, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.scale.set(sx, sy, sz); o.position.set(x, y, z); return o; };

  // ---------- road, ground, horizon
  const roadTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#5a606b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.06)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = '#f4f4f4'; g.fillRect(4, 0, 9, h); g.fillRect(w - 13, 0, 9, h);
    g.fillStyle = 'rgba(255,255,255,.92)'; for (const x of [w / 3, 2 * w / 3]) g.fillRect(x - 4, 0, 8, h * 0.45);
  });
  roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping; roadTex.repeat.set(1, 50); roadTex.anisotropy = 4;
  const roadMat = new THREE.MeshLambertMaterial({ map: roadTex });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_W, 400), roadMat);
  road.rotation.x = -Math.PI / 2; road.position.z = -150; scene.add(road);
  const glMat = new THREE.MeshLambertMaterial({ color: 0x8e9a7c }), grMat = new THREE.MeshLambertMaterial({ color: 0x8e9a7c });
  const gL = new THREE.Mesh(new THREE.PlaneGeometry(320, 400), glMat), gR = new THREE.Mesh(new THREE.PlaneGeometry(320, 400), grMat);
  gL.rotation.x = gR.rotation.x = -Math.PI / 2; gL.position.set(-160 - ROAD_W / 2, -0.03, -150); gR.position.set(160 + ROAD_W / 2, -0.03, -150);
  scene.add(gL, gR);
  const mountMat = new THREE.MeshBasicMaterial({ color: 0x8ea6c0, fog: false });
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(G.cone6, mountMat), h = rnd(25, 70);
    m.scale.set(rnd(30, 60), h, rnd(20, 40)); m.position.set(rnd(-260, 260), h / 2 - 4, rnd(-330, -290)); scene.add(m);
  }
  const sunDisc = new THREE.Mesh(G.disc, new THREE.MeshBasicMaterial({ color: 0xfff2b0, fog: false })); sunDisc.scale.setScalar(14); sunDisc.position.set(70, 95, -380); scene.add(sunDisc);
  const starGeo = new THREE.BufferGeometry(), starPos = new Float32Array(300 * 3);
  for (let i = 0; i < 300; i++) { const a = rnd(-1.2, 1.2), b = rnd(0.12, 0.9); starPos.set([Math.sin(a) * 360, Math.sin(b) * 300, -Math.cos(a) * 360], i * 3); }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0 }));
  scene.add(stars);

  // ---------- particles: sparks and debris, the trail, rain and snow
  const dotTex = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  function pointCloud(n, size, additive = true) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    pts.frustumCulled = false; scene.add(pts);
    return { pts, geo, n, p: Array.from({ length: n }, () => ({ life: 0 })), i: 0 };
  }
  const sparks = pointCloud(220, 0.32), trail = pointCloud(90, 0.34), weather = pointCloud(420, 0.16, false);
  const tmpC = new THREE.Color();
  function emit(pc, x, y, z, vx, vy, vz, color, life, grav = 0) {
    const p = pc.p[pc.i = (pc.i + 1) % pc.n];
    Object.assign(p, { x, y, z, vx, vy, vz, life, max: life, grav }); p.c = tmpC.set(color).toArray();
  }
  function stepCloud(pc, dt, dz) {
    const pos = pc.geo.attributes.position.array, col = pc.geo.attributes.color.array;
    for (let i = 0; i < pc.n; i++) {
      const p = pc.p[i];
      if (p.life > 0) {
        p.life -= dt; p.vy -= p.grav * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt + dz;
        const k = Math.max(0, p.life / p.max);
        pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
        col[i * 3] = p.c[0] * k; col[i * 3 + 1] = p.c[1] * k; col[i * 3 + 2] = p.c[2] * k;
      } else { col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; pos[i * 3 + 1] = -50; }
    }
    pc.geo.attributes.position.needsUpdate = true; pc.geo.attributes.color.needsUpdate = true;
  }
  function burst(x, y, z, color, n = 16, speed = 6, grav = 9) {
    for (let i = 0; i < n; i++) emit(sparks, x, y, z, rnd(-1, 1) * speed, rnd(0.3, 1.2) * speed, rnd(-1, 1) * speed * 0.6, Array.isArray(color) ? color[i % color.length] : color, rnd(0.4, 0.8), grav);
  }
  // weather: rain and snow around the camera
  const wx = weather.p.map(() => ({ x: rnd(-14, 14), y: rnd(0, 16), z: rnd(-50, 8), k: rnd(0.7, 1.3) }));

  // ---------- the rides (built from simple shapes)
  const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
  function rider(color, seated, skin) {
    const g = new THREE.Group(), c = mat(color), dark = mat(0x2b2f3a), sk = mat(skin);
    const hip = seated ? 1.0 : 0.95;
    if (!seated) { g.add(part(G.box, dark, 0.14, hip - 0.2, 0.16, -0.12, (hip + 0.2) / 2, 0.05), part(G.box, dark, 0.14, hip - 0.2, 0.16, 0.12, (hip + 0.2) / 2, -0.05)); }
    else { g.add(part(G.box, dark, 0.14, 0.16, 0.55, -0.13, hip, -0.18), part(G.box, dark, 0.14, 0.16, 0.55, 0.13, hip, -0.18)); }
    const torso = part(G.capsule, c, 0.22, 0.42, 0.2, 0, hip + 0.42, 0); torso.rotation.x = seated ? -0.35 : -0.15; g.add(torso);
    const armL = part(G.cyl, c, 0.06, 0.62, 0.06, -0.28, hip + 0.48, -0.22), armR = armL.clone(); armR.position.x = 0.28;
    armL.rotation.x = armR.rotation.x = -1.05; g.add(armL, armR);
    g.add(part(G.sph, sk, 0.19, 0.19, 0.19, 0, hip + 0.95, -0.06));
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.215, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(color, { emissive: 0x000000 }));
    helmet.position.set(0, hip + 0.98, -0.06); g.add(helmet);
    return g;
  }
  function buildRide(kind, color) {
    const g = new THREE.Group(), wheels = [];
    const black = mat(0x1d1f26), grey = mat(0x6b7280), accent = mat(color);
    const W = (r, w, x, y, z) => { const m = part(G.wheel, black, w, r, r, x, y, z); wheels.push(m); return m; };
    const gold = mat(0xffcf40, { emissive: 0x5a3c00 });
    const body = kind === 'golden' ? gold : grey;
    let seated = false, hover = false, skin = SKIN[Math.abs(color) % SKIN.length], riderY = 0.18;
    if (kind === 'kick' || kind === 'rocket' || kind === 'golden') {
      g.add(part(G.box, body, 0.44, 0.08, 1.25, 0, 0.2, 0), part(G.box, accent, 0.46, 0.02, 1.0, 0, 0.25, 0));
      g.add(W(0.2, 0.13, 0, 0.2, -0.6), W(0.2, 0.13, 0, 0.2, 0.6));
      const stem = part(G.cyl, body, 0.045, 1.15, 0.045, 0, 0.78, -0.62); stem.rotation.x = 0.12; g.add(stem);
      g.add(part(G.cyl, black, 0.04, 0.72, 0.04, 0, 1.35, -0.69).rotateZ(Math.PI / 2));
      if (kind === 'rocket') {
        g.add(part(G.cyl, mat(0xe5e7eb), 0.16, 0.9, 0.16, 0, 0.42, 0.55).rotateX(Math.PI / 2));
        g.add(part(G.cone, mat(0xef4444), 0.16, 0.3, 0.16, 0, 0.42, 0.95).rotateX(Math.PI / 2));
        const flame = part(G.cone, glow(0xff8a1f, { transparent: true, opacity: 0.85 }), 0.14, 0.6, 0.14, 0, 0.42, 1.35); flame.rotation.x = -Math.PI / 2; flame.name = 'flame'; g.add(flame);
      }
    } else if (kind === 'skate') {
      g.add(part(G.box, accent, 0.5, 0.06, 1.45, 0, 0.2, 0), part(G.box, black, 0.3, 0.08, 0.5, 0, 0.13, 0));
      for (const z of [-0.5, 0.5]) for (const x of [-0.2, 0.2]) g.add(W(0.08, 0.1, x, 0.08, z));
      riderY = 0.22;
    } else if (kind === 'ebike') {
      seated = true; riderY = 0.15;
      g.add(W(0.42, 0.08, 0, 0.42, -0.78), W(0.42, 0.08, 0, 0.42, 0.78));
      const down = part(G.box, accent, 0.09, 0.09, 1.05, 0, 0.62, -0.22); down.rotation.x = 0.55; g.add(down);
      g.add(part(G.box, accent, 0.09, 0.09, 0.9, 0, 0.98, -0.05), part(G.box, mat(0x111827), 0.14, 0.2, 0.5, 0, 0.66, -0.15));
      g.add(part(G.box, black, 0.22, 0.06, 0.32, 0, 1.12, 0.38), part(G.cyl, black, 0.035, 0.7, 0.035, 0, 1.3, -0.72).rotateZ(Math.PI / 2));
      const fork = part(G.cyl, grey, 0.035, 0.8, 0.035, 0, 0.85, -0.74); g.add(fork);
    } else if (kind === 'moped') {
      seated = true; riderY = 0.1;
      g.add(W(0.3, 0.16, 0, 0.3, -0.72), W(0.3, 0.16, 0, 0.3, 0.72));
      g.add(part(G.box, accent, 0.55, 0.42, 1.0, 0, 0.6, 0.2), part(G.box, black, 0.45, 0.12, 0.6, 0, 0.88, 0.25));
      g.add(part(G.box, accent, 0.5, 0.75, 0.18, 0, 0.75, -0.6), part(G.box, mat(0xbfdbfe, { transparent: true, opacity: 0.55 }), 0.46, 0.35, 0.05, 0, 1.3, -0.66));
      g.add(part(G.cyl, black, 0.035, 0.7, 0.035, 0, 1.18, -0.6).rotateZ(Math.PI / 2), part(G.sph, glow(0xfff7cc), 0.09, 0.09, 0.05, 0, 0.95, -0.7));
    } else if (kind === 'hover') {
      hover = true; riderY = 0.38;
      g.add(part(G.box, accent, 0.75, 0.12, 1.35, 0, 0.32, 0), part(G.box, glow(0x67e8f9, { transparent: true, opacity: 0.8 }), 0.7, 0.03, 1.25, 0, 0.24, 0));
    }
    const r = rider(color, seated, skin); r.position.y = riderY; g.add(r);
    const shadow = new THREE.Mesh(G.disc, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.scale.set(0.7, 1.1, 1); shadow.position.y = 0.02;
    const bubble = new THREE.Mesh(G.sph, new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.22, depthWrite: false }));
    bubble.scale.setScalar(1.25); bubble.position.y = 0.95; bubble.visible = false;
    const out = new THREE.Group(); out.add(g, shadow, bubble);
    out.userData = { body: g, wheels, shadow, bubble, hover, flame: g.getObjectByName('flame') };
    return out;
  }

  // ---------- things on the road
  function sprite(e, s, y) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTex(e), transparent: true })); m.scale.setScalar(s); m.position.y = y; return m; }
  const stripeTex = canvasTex(128, 32, (g, w, h) => { for (let x = -h; x < w; x += 32) { g.fillStyle = (x / 32) % 2 ? '#ffffff' : '#ef4444'; g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, 0); g.lineTo(x + 32, 0); g.lineTo(x + 16, h); g.fill(); } });
  const rampTex = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#facc15'; g.fillRect(0, 0, w, h); g.fillStyle = '#1f2937'; for (let y = 10; y < h; y += 34) { g.beginPath(); g.moveTo(w / 2, y); g.lineTo(w - 10, y + 18); g.lineTo(w - 22, y + 18); g.lineTo(w / 2, y + 8); g.lineTo(22, y + 18); g.lineTo(10, y + 18); g.fill(); } });
  const rampGeo = (() => {
    const w = 0.95, l = 1.7, h = 1.05; // a wedge: low at the near end (+z), high at the far end (-z)
    const v = [-w, 0, l, w, 0, l, -w, 0, -l, w, 0, -l, -w, h, -l, w, h, -l];
    const idx = [0, 1, 5, 0, 5, 4, 2, 4, 5, 2, 5, 3, 0, 4, 2, 1, 3, 5, 0, 2, 3, 0, 3, 1];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1], 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    return geo.toNonIndexed();
  })();
  const CAR_COLORS = [0xef4444, 0x3b82f6, 0xfacc15, 0x10b981, 0xa855f7, 0xf97316, 0xe5e7eb, 0x0ea5e9];
  const MAKE = {
    cone: () => { const g = new THREE.Group(); g.add(part(G.cone, mat(0xf97316), 0.34, 0.9, 0.34, 0, 0.47, 0), part(G.cyl, mat(0xffffff), 0.22, 0.12, 0.22, 0, 0.55, 0), part(G.box, mat(0x1f2937), 0.75, 0.06, 0.75, 0, 0.03, 0)); return { mesh: g, kind: 'cone', w: 0.45, h: 0.9, d: 0.6, dmg: 12 }; },
    rock: () => { const m = part(G.rock, mat(0x8b8f98), 0.6, 0.48, 0.55, 0, 0.36, 0); m.rotation.set(rnd(0, 3), rnd(0, 3), 0); return { mesh: m, kind: 'rock', w: 0.55, h: 0.8, d: 0.6, dmg: 14 }; },
    barrier: () => { const g = new THREE.Group(); g.add(part(G.box, new THREE.MeshLambertMaterial({ map: stripeTex }), 1.9, 0.32, 0.1, 0, 0.72, 0), part(G.box, mat(0x374151), 0.08, 0.85, 0.08, -0.8, 0.42, 0), part(G.box, mat(0x374151), 0.08, 0.85, 0.08, 0.8, 0.42, 0), part(G.box, lampMat, 0.12, 0.12, 0.12, -0.8, 0.92, 0), part(G.box, lampMat, 0.12, 0.12, 0.12, 0.8, 0.92, 0)); return { mesh: g, kind: 'barrier', w: 0.95, h: 1.0, d: 0.5, dmg: 16 }; },
    hole: () => { const m = part(G.disc, new THREE.MeshBasicMaterial({ color: 0x0d0f14 }), 0.85, 0.6, 1, 0, 0.03, 0); m.rotation.x = -Math.PI / 2; const rim = part(G.torus, mat(0x3f4450), 0.86, 0.6, 0.4, 0, 0.03, 0); rim.rotation.x = -Math.PI / 2; const g = new THREE.Group(); g.add(m, rim); return { mesh: g, kind: 'hole', w: 0.6, h: 0.25, d: 0.6, dmg: 10 }; },
    puddle: (winter) => { const m = part(G.disc, new THREE.MeshLambertMaterial({ color: winter ? 0xdbeafe : 0x38bdf8, transparent: true, opacity: winter ? 0.9 : 0.7, emissive: winter ? 0x3b82f6 : 0x075985, emissiveIntensity: 0.25 }), 0.95, 0.6, 1, 0, 0.03, 0); m.rotation.x = -Math.PI / 2; return { mesh: m, kind: 'puddle', w: 0.7, h: 0.2, d: 0.7, dmg: 0 }; },
    car: () => {
      const g = new THREE.Group(), c = mat(CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]);
      g.add(part(G.box, c, 1.75, 0.62, 3.4, 0, 0.62, 0), part(G.box, c, 1.5, 0.55, 1.8, 0, 1.2, 0.2), part(G.box, mat(0x1e293b), 1.52, 0.42, 1.6, 0, 1.22, 0.2));
      for (const x of [-0.8, 0.8]) for (const z of [-1.1, 1.1]) g.add(part(G.wheel, mat(0x111111), 0.22, 0.33, 0.33, x, 0.33, z));
      g.add(part(G.box, glow(0xff2d2d), 0.35, 0.14, 0.05, -0.6, 0.78, 1.71), part(G.box, glow(0xff2d2d), 0.35, 0.14, 0.05, 0.6, 0.78, 1.71));
      return { mesh: g, kind: 'car', w: 0.9, h: 1.55, d: 1.8, dmg: 22, rel: 0.55 };
    },
    squirrel: () => { const s = sprite('🐿️', 1.2, 0.6); return { mesh: s, kind: 'squirrel', w: 0.35, h: 0.6, d: 0.5, dmg: 8, vx: (Math.random() < 0.5 ? -1 : 1) * rnd(1.6, 2.6) }; },
    ramp: () => { const m = new THREE.Mesh(rampGeo, new THREE.MeshLambertMaterial({ map: rampTex, flatShading: true, side: THREE.DoubleSide })); return { mesh: m, kind: 'ramp', w: 0.9, h: 0, d: 1.7 }; },
    zap: () => { const g = new THREE.Group(); g.add(sprite('⚡', 1.05, 0), part(G.sph, glow(0xfde047, { transparent: true, opacity: 0.25, depthWrite: false }), 0.6, 0.6, 0.6)); return { mesh: g, kind: 'zap', pickup: true, y: 1.0, spin: 0 }; },
    batt: () => { const g = new THREE.Group(); g.add(part(G.cyl, mat(0x22c55e, { emissive: 0x14532d }), 0.32, 0.8, 0.32), part(G.cyl, mat(0xe5e7eb), 0.14, 0.14, 0.14, 0, 0.47, 0), part(G.box, mat(0xffffff), 0.05, 0.3, 0.05, 0, 0.05, -0.33), part(G.box, mat(0xffffff), 0.3, 0.05, 0.05, 0, 0.05, -0.33)); g.rotation.z = 0.35; return { mesh: g, kind: 'batt', pickup: true, y: 1.0, spin: 2.2 }; },
    coin: () => { const m = new THREE.Mesh(G.coin, mat(0xfbbf24, { emissive: 0x7c4a03 })); return { mesh: m, kind: 'coin', pickup: true, y: 0.9, spin: 4 }; },
    magnet: () => power('🧲', 'magnet', 0xf472b6), shield: () => power('🛡️', 'shield', 0x60a5fa), turbo: () => power('🚀', 'turbo', 0xfb923c),
  };
  function power(e, kind, color) { const g = new THREE.Group(); g.add(sprite(e, 1.1, 0), part(G.sph, glow(color, { transparent: true, opacity: 0.3, depthWrite: false }), 0.75, 0.75, 0.75)); return { mesh: g, kind, pickup: true, power: true, y: 1.1, spin: 0 }; }

  // ---------- scenery
  let world = 'city', props = [];
  function addProp(m, x, z) { m.position.x = x; m.position.z = z; scene.add(m); props.push(m); }
  function tree(snowy) {
    const g = new THREE.Group(), h = rnd(2.6, 4.6);
    g.add(part(G.cyl6, mat(0x7c4a26), 0.18, h * 0.4, 0.18, 0, h * 0.2, 0));
    const green = mat(snowy ? 0x2f6b4f : [0x2e8b3d, 0x3c9a46, 0x267a39][Math.floor(Math.random() * 3)]);
    g.add(part(G.cone6, green, h * 0.36, h * 0.55, h * 0.36, 0, h * 0.55, 0), part(G.cone6, green, h * 0.28, h * 0.45, h * 0.28, 0, h * 0.8, 0));
    if (snowy) g.add(part(G.cone6, mat(0xffffff), h * 0.15, h * 0.2, h * 0.15, 0, h * 0.98, 0));
    return g;
  }
  function lamp(side) {
    const g = new THREE.Group(), pole = mat(world === 'neon' ? 0x312e81 : 0x4b5563);
    g.add(part(G.cyl6, pole, 0.07, 4.2, 0.07, 0, 2.1, 0), part(G.box, pole, 1.0, 0.07, 0.07, -side * 0.45, 4.15, 0), part(G.box, world === 'neon' ? glow(0x22d3ee) : lampMat, 0.42, 0.12, 0.22, -side * 0.9, 4.05, 0));
    return g;
  }
  const NEON = [0xff2bd6, 0x22d3ee, 0xfacc15, 0x8b5cf6, 0x34d399];
  function spawnProps(z) {
    for (const side of [-1, 1]) {
      const edge = side * (ROAD_W / 2);
      if (world === 'city') {
        if (Math.random() < 0.8) {
          const w = rnd(4, 7.5), h = rnd(6, 18), d = rnd(4, 7);
          const b = new THREE.Mesh(G.box, buildingMats[Math.floor(Math.random() * buildingMats.length)]); b.scale.set(w, h, d); b.position.y = h / 2;
          addProp(b, edge + side * rnd(4.5, 9) + side * w / 2, z + rnd(-3, 3));
        }
        if (Math.random() < 0.35) addProp(lamp(side), edge + side * 0.9, z);
        if (Math.random() < 0.25) addProp(tree(false), edge + side * rnd(2, 3.5), z + rnd(-2, 2));
      } else if (world === 'forest' || world === 'snow') {
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) addProp(tree(world === 'snow'), edge + side * rnd(2.5, 24), z + rnd(-4, 4));
        if (world === 'snow' && Math.random() < 0.06) { const s = new THREE.Group(); s.add(part(G.sph, mat(0xffffff), 0.6, 0.6, 0.6, 0, 0.6, 0), part(G.sph, mat(0xffffff), 0.42, 0.42, 0.42, 0, 1.45, 0), part(G.cone, mat(0xf97316), 0.06, 0.3, 0.06, 0, 1.5, 0.45).rotateX(Math.PI / 2)); addProp(s, edge + side * rnd(3, 6), z); }
        if (world === 'forest' && Math.random() < 0.3) addProp(part(G.ball, mat(0x3f8f3a), rnd(0.6, 1.1), rnd(0.5, 0.8), rnd(0.6, 1.1), 0, 0.4, 0), edge + side * rnd(1.6, 4), z);
      } else if (world === 'beach') {
        if (side < 0) {
          if (Math.random() < 0.55) {
            const g = new THREE.Group(), h = rnd(3.5, 5.5), trunk = part(G.cyl6, mat(0x9a6a3a), 0.14, h, 0.14, 0, h / 2, 0); trunk.rotation.z = rnd(-0.18, 0.18); g.add(trunk);
            for (let i = 0; i < 6; i++) { const leaf = part(G.box, mat(0x2fa84f), 0.4, 0.05, 2.0, Math.cos(i) * 0.7, h, Math.sin(i) * 0.7); leaf.rotation.y = i * 1.05; leaf.rotation.x = 0.35; g.add(leaf); }
            addProp(g, edge - rnd(2.5, 12), z + rnd(-3, 3));
          }
          if (Math.random() < 0.18) { const u = new THREE.Group(), c = [0xef4444, 0x3b82f6, 0xfacc15][Math.floor(Math.random() * 3)]; u.add(part(G.cyl6, mat(0xffffff), 0.04, 2.0, 0.04, 0, 1.0, 0), part(G.cone, mat(c), 1.2, 0.55, 1.2, 0, 2.0, 0)); addProp(u, edge - rnd(3, 9), z); }
        } else if (Math.random() < 0.06) {
          const b = new THREE.Group(); b.add(part(G.box, mat(0xffffff), 1.2, 0.4, 3, 0, 0.2, 0), part(G.cone, mat(0xf8fafc), 1.0, 3.2, 0.1, 0, 2.0, 0)); addProp(b, edge + rnd(18, 50), z);
        }
      } else if (world === 'neon') {
        if (Math.random() < 0.8) {
          const w = rnd(4, 7), h = rnd(8, 22), g = new THREE.Group(), c = NEON[Math.floor(Math.random() * NEON.length)];
          g.add(part(G.box, mat(0x17123a), w, h, w, 0, h / 2, 0));
          for (let y = 2; y < h; y += rnd(2.5, 4.5)) g.add(part(G.box, glow(c), w + 0.06, 0.12, w + 0.06, 0, y, 0));
          addProp(g, edge + side * (rnd(4.5, 8) + w / 2), z + rnd(-3, 3));
        }
        if (Math.random() < 0.3) addProp(lamp(side), edge + side * 0.9, z);
        if (side > 0 && Math.random() < 0.05) { // a glowing arch over the road
          const g = new THREE.Group(), c = glow(NEON[Math.floor(Math.random() * NEON.length)]);
          g.add(part(G.box, c, 0.25, 6, 0.25, -ROAD_W / 2 - 0.4, 3, 0), part(G.box, c, 0.25, 6, 0.25, ROAD_W / 2 + 0.4, 3, 0), part(G.box, c, ROAD_W + 1.05, 0.25, 0.25, 0, 6, 0));
          addProp(g, 0, z);
        }
      }
    }
  }

  // ---------- colours: worlds blend into each other; night dims everything
  let cond = { night: false, winter: false, rain: false, snow: false };
  const cur = { sky: new THREE.Color(), fog: new THREE.Color(), gl: new THREE.Color(), gr: new THREE.Color(), road: new THREE.Color(), hs: new THREE.Color(), hg: new THREE.Color(), mount: new THREE.Color(), hi: 1.1, si: 1.5, night: 0 };
  const tgt = { sky: new THREE.Color(), fog: new THREE.Color(), gl: new THREE.Color(), gr: new THREE.Color(), road: new THREE.Color(), hs: new THREE.Color(), hg: new THREE.Color(), mount: new THREE.Color(), hi: 1.1, si: 1.5, night: 0 };
  const NIGHT = new THREE.Color(0x0a1430);
  function setTarget(name, now) {
    world = name;
    const w = WORLDS[name], night = w.night || cond.night;
    for (const k of ['sky', 'fog', 'gl', 'gr', 'road', 'hs', 'hg', 'mount']) tgt[k].set(w[k]);
    if (night && !w.night) { tgt.sky.lerp(NIGHT, 0.85); tgt.fog.lerp(NIGHT, 0.8); for (const k of ['gl', 'gr', 'mount']) tgt[k].multiplyScalar(0.32); tgt.road.multiplyScalar(0.55); }
    tgt.hi = night ? 0.55 : 1.15; tgt.si = night ? 0.18 : 1.5; tgt.night = night ? 1 : 0;
    if (now) { for (const k of ['sky', 'fog', 'gl', 'gr', 'road', 'hs', 'hg', 'mount']) cur[k].copy(tgt[k]); cur.hi = tgt.hi; cur.si = tgt.si; cur.night = tgt.night; }
  }
  function paintColors(dt) {
    const k = Math.min(1, dt * 1.6);
    for (const key of ['sky', 'fog', 'gl', 'gr', 'road', 'hs', 'hg', 'mount']) cur[key].lerp(tgt[key], k);
    cur.hi += (tgt.hi - cur.hi) * k; cur.si += (tgt.si - cur.si) * k; cur.night += (tgt.night - cur.night) * k;
    scene.background = cur.sky; scene.fog.color.copy(cur.fog);
    glMat.color.copy(cur.gl); grMat.color.copy(cur.gr); roadMat.color.copy(cur.road); mountMat.color.copy(cur.mount);
    hemi.color.copy(cur.hs); hemi.groundColor.copy(cur.hg); hemi.intensity = cur.hi; sun.intensity = cur.si;
    lampMat.emissiveIntensity = cur.night * 1.2; for (const m of buildingMats) m.emissiveIntensity = cur.night * 0.9;
    stars.material.opacity = cur.night * 0.9; sunDisc.material.color.set(cur.night > 0.5 ? 0xe8eefc : 0xfff2b0); sunDisc.scale.setScalar(cur.night > 0.5 ? 8 : 14);
    headlight.intensity = cur.night * 9;
  }

  // ---------- state
  let mode = 'show', run = null, raf = 0, last = 0, paused = false, rideObj = null, rideKind = '', trailKind = 'electric', rideColor = 0x4f6bff;
  let shake = 0, fovKick = 0, hudT = 0, showSpin = 0, off = { x: 0, y: 0 };
  // Menus cover part of the screen: shift the picture so the ride shows in the space that's left.
  function applyOffset() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    if (off.x || off.y) camera.setViewOffset(w, h, off.x * w, off.y * h, w, h); else camera.clearViewOffset();
  }
  const ORDER = () => ['city', cond.winter ? 'snow' : 'forest', 'beach', 'neon'];
  function setRide(kind, trailK, color) {
    if (rideObj) scene.remove(rideObj);
    rideKind = kind; trailKind = trailK || 'electric'; rideColor = color ?? rideColor;
    rideObj = buildRide(kind, rideColor); scene.add(rideObj);
  }
  function clearWorld() {
    for (const m of props) scene.remove(m); props = [];
    if (run) for (const o of run.objs) scene.remove(o.mesh);
    for (const pc of [sparks, trail]) for (const p of pc.p) p.life = 0;
  }
  function fillProps() { for (let z = 10; z > FAR; z -= 7) spawnProps(z); }

  // ---------- spawning (by distance, so the Daily Run's road is the same for everyone)
  function add(o, lane, z) {
    o.lane = lane; o.x = LANES[lane]; o.z = z; o.y ??= 0;
    o.mesh.position.set(o.x, o.y, z);
    scene.add(o.mesh); run.objs.push(o);
    return o;
  }
  function laneFree(lane, z, gap = 7) { return !run.objs.some(o => o.lane === lane && Math.abs(o.z - z) < gap); }
  function coinLine(lane, z, n) { for (let i = 0; i < n; i++) add(MAKE.coin(), lane, z - i * 2.3); }
  function coinArc(lane, z) { for (let i = 0; i < 7; i++) { const o = MAKE.coin(); o.y = 0.9 + 2.3 * Math.sin(Math.PI * (i + 0.5) / 7); add(o, lane, z - 2.5 - i * 2.4); } }
  function spawnRow() {
    const R = run.rnd, lvl = run.dist / MILE, z = FAR, lanes = shuffle([0, 1, 2], R), p = R();
    if (run.dist > 150 && p < 0.12) {
      add(MAKE.ramp(), lanes[0], z); coinArc(lanes[0], z);
      if (lvl > 0.5 && R() < 0.55) add(MAKE.car(), lanes[1], z - 3);
      return;
    }
    if (p < 0.26) { coinLine(lanes[0], z, 5 + Math.floor(R() * 5)); if (R() < 0.45) add(obstacle(R), lanes[1], z - 4); return; }
    if (run.dist > 330 && p < 0.36) { add(MAKE.car(), lanes[0], z); if (lvl > 1.1 && R() < 0.45) add(MAKE.car(), lanes[1], z - 7); return; }
    if (run.dist > 240 && p < 0.42) { add(MAKE.squirrel(), lanes[0], z); return; }
    const n = lvl > 0.7 && R() < 0.42 ? 2 : 1;
    for (let i = 0; i < n; i++) add(obstacle(R), lanes[i], z);
  }
  function obstacle(R) {
    const k = pickW(R, [['cone', 30], ['rock', 18], ['barrier', 14], ['hole', 18], ['puddle', 12]]);
    return MAKE[k](cond.winter || world === 'snow');
  }
  function spawnZap() {
    const R = run.rnd, z = FAR - 5, free = [0, 1, 2].filter(l => laneFree(l, z));
    if (!free.length) return;
    add(R() < 0.11 ? MAKE.batt() : MAKE.zap(), free[Math.floor(R() * free.length)], z);
  }
  function spawnPower() {
    const R = run.rnd, z = FAR - 9, free = [0, 1, 2].filter(l => laneFree(l, z));
    if (!free.length) return;
    add(MAKE[pickW(R, [['magnet', 4], ['shield', 3], ['turbo', 3]])](), free[Math.floor(R() * free.length)], z);
  }

  // ---------- the run
  const ev = (type, data = {}) => hooks.event?.(type, data);
  const v3 = new THREE.Vector3();
  function float(text, x, y, z, color) {
    v3.set(x, y, z).project(camera);
    const r = canvas.getBoundingClientRect();
    hooks.float?.(text, (v3.x + 1) / 2 * r.width, (1 - v3.y) / 2 * r.height, color);
  }
  function start(opts) {
    clearWorld();
    setRide(opts.ride, opts.trail, opts.color);
    cond = { ...cond, ...(opts.cond || {}) };
    run = { dist: 0, t: 0, batt: 100, coins: 0, combo: 0, mult: 1, lane: 1, x: 0, y: 0, vy: 0, air: false, ramp: false, spin: 0, mode: 'eco',
      inv: 0, shield: 0, magnet: 0, turbo: 0, slow: 0, hill: null, nextHill: 320, rowAcc: 0, zapAcc: 0, powAcc: 200, propAcc: 0, world: 0, objs: [],
      rnd: opts.seed ? seeded(opts.seed) : Math.random, lastLaneT: -9, slowmo: 0, dying: false, overT: 0, cleanFrom: 0, queue: [],
      stats: { zaps: 0, batts: 0, coins: 0, ramps: 0, tricks: 0, nearMisses: 0, powerups: 0, carsPassed: 0, smashes: 0, maxMult: 1, ecoMiles: 0, clean: 0, crashes: 0, miles: 0 } };
    setTarget(ORDER()[0], true);
    fillProps();
    mode = 'play'; paused = false; shake = 0; fovKick = 0;
    ev('world', { name: WORLDS[world].name, key: world });
  }
  function input(a) {
    if (mode !== 'play' || !run || run.dying || paused) return;
    if (a === 'left' || a === 'right') {
      const n = Math.max(0, Math.min(2, run.lane + (a === 'left' ? -1 : 1)));
      if (n !== run.lane) { run.lane = n; run.lastLaneT = run.t; ev('lane'); }
    } else if (a === 'jump') {
      if (!run.air) { run.air = true; run.vy = 8.6; run.ramp = false; ev('jump', { ramp: false }); }
    } else if (a === 'down') {
      if (run.air) { run.vy = Math.min(run.vy, -16); ev('drop'); }
    } else if (a === 'mode') {
      run.mode = run.mode === 'eco' ? 'sport' : 'eco'; ev('mode', { mode: run.mode });
    }
  }
  function collect(o) {
    const r = run; o.done = true; scene.remove(o.mesh);
    r.combo++; r.mult = Math.min(5, 1 + Math.floor(r.combo / 10)); r.stats.maxMult = Math.max(r.stats.maxMult, r.mult);
    const y = o.mesh.position.y, x = o.mesh.position.x, z = o.mesh.position.z;
    if (o.kind === 'zap') { r.batt = Math.min(100, r.batt + 12); r.stats.zaps++; float('+12% ⚡', x, y + 0.6, z, '#fde047'); burst(x, y, z, [0xfde047, 0xffffff], 18, 5, 4); }
    else if (o.kind === 'batt') { r.batt = Math.min(100, r.batt + 30); r.stats.batts++; float('+30% 🔋', x, y + 0.6, z, '#4ade80'); burst(x, y, z, [0x4ade80, 0xffffff], 26, 6, 4); }
    else if (o.kind === 'coin') { r.coins += r.mult; r.stats.coins += r.mult; burst(x, y, z, 0xfbbf24, 6, 3, 6); }
    else {
      r.stats.powerups++;
      if (o.kind === 'magnet') r.magnet = 9;
      else if (o.kind === 'shield') r.shield = 14;
      else if (o.kind === 'turbo') { r.turbo = 3.4; fovKick = 1; }
      float({ magnet: '🧲 Magnet!', shield: '🛡️ Shield!', turbo: '🚀 TURBO!' }[o.kind], x, y + 0.8, z, '#ffffff');
      burst(x, y, z, [0xf472b6, 0x60a5fa, 0xfb923c, 0xffffff], 34, 7, 3);
    }
    ev('pickup', { kind: o.kind, combo: r.combo, mult: r.mult });
  }
  function smash(o, why) {
    o.done = true; o.fly = { vx: (o.x - run.x || rnd(-1, 1)) * 5, vy: rnd(7, 10), r: rnd(4, 9) };
    run.stats.smashes++; run.coins += 2 * run.mult; run.stats.coins += 2 * run.mult;
    burst(o.x, 0.8, o.z, [0xffffff, 0xfb923c, 0xfacc15], 22, 7, 12);
    float(why === 'shield' ? '🛡️ Blocked!' : '💥 Smash! +2', o.x, 1.8, o.z, '#ffffff');
    ev('smash', { why });
  }
  function hit(o) {
    const r = run; o.done = true;
    if (o.kind === 'puddle') { r.slow = 0.8; burst(o.x, 0.2, o.z, cond.winter || world === 'snow' ? 0xffffff : 0x7dd3fc, 14, 4, 10); float(cond.winter || world === 'snow' ? 'Ice! 🧊' : 'Splash! 💦', o.x, 1.2, o.z, '#7dd3fc'); ev('splash'); return; }
    if (r.turbo > 0) { smash(o, 'turbo'); return; }
    if (r.inv > 0) { o.done = false; return; }
    if (r.shield > 0) { r.shield = 0; r.inv = 0.8; smash(o, 'shield'); r.stats.smashes--; ev('shieldBreak'); return; }
    r.batt -= o.dmg; r.inv = 1.15; r.combo = 0; r.mult = 1; r.stats.crashes++; r.cleanFrom = r.t; r.slowmo = 0.28; shake = 0.5;
    o.fly = { vx: (o.x - r.x || rnd(-1, 1)) * 3, vy: o.kind === 'car' ? 0 : rnd(4, 7), r: o.kind === 'car' ? 0 : rnd(3, 7) };
    burst(r.x, 0.9, 0, [0xef4444, 0xfacc15, 0xffffff], 30, 7, 12);
    float(`-${o.dmg}% 💥`, r.x, 2.2, 0, '#f87171');
    ev('crash', { kind: o.kind, dmg: o.dmg });
  }
  function land() {
    const r = run;
    burst(r.x, 0.1, 0.4, cond.winter || world === 'snow' ? 0xffffff : 0xd6c7a1, 10, 3, 8);
    if (r.ramp) {
      r.stats.tricks++; r.coins += 5 * r.mult; r.stats.coins += 5 * r.mult; r.combo++;
      float('Trick! +5 🪙', r.x, 2.4, 0, '#fbbf24'); ev('trick');
    }
    r.ramp = false; shake = Math.max(shake, 0.12); ev('land');
  }
  function update(dt) {
    const r = run; r.t += dt;
    if (r.slowmo > 0) { r.slowmo -= dt; dt *= 0.35; }
    if (!r.hill && r.dist > r.nextHill) { r.hill = { kind: 'up', end: r.dist + 130 }; ev('hill', { kind: 'up' }); }
    else if (r.hill && r.dist > r.hill.end) {
      if (r.hill.kind === 'up') { r.hill = { kind: 'down', end: r.dist + 90 }; ev('hill', { kind: 'down' }); }
      else { r.hill = null; r.nextHill = r.dist + 380 + r.rnd() * 260; ev('hill', { kind: 'flat' }); }
    }
    const lvl = r.dist / MILE, hill = r.hill?.kind;
    let speed = (15 + Math.min(14, lvl * 4.5)) * (r.mode === 'sport' ? 1.35 : 1) * (r.turbo > 0 ? 1.75 : 1) * (hill === 'up' ? 0.88 : hill === 'down' ? 1.12 : 1);
    if (r.slow > 0) { r.slow -= dt; speed *= 0.6; }
    if (r.dying) { r.overT += dt; speed *= Math.max(0, 1 - r.overT * 1.1); }
    if (!r.dying) {
      if (hill === 'down') r.batt += 0.9 * dt;
      else if (r.turbo <= 0) r.batt -= (1.1 + Math.min(1.5, r.t * 0.012)) * (r.mode === 'sport' ? 1.8 : 1) * (hill === 'up' ? 2 : 1) * dt;
      r.batt = Math.min(100, r.batt);
    }
    const dz = speed * dt;
    r.dist += dz; if (r.mode === 'eco') r.stats.ecoMiles += dz / MILE;
    r.stats.miles = r.dist / MILE; r.stats.clean = Math.max(r.stats.clean, r.t - r.cleanFrom);
    roadTex.offset.y = (roadTex.offset.y + dz / 8) % 1;
    const order = ORDER(), wi = Math.floor(r.dist / WORLD_LEN) % order.length;
    if (order[wi] !== world) { setTarget(order[wi]); ev('world', { name: WORLDS[world].name, key: world }); }
    // spawning
    r.rowAcc += dz; r.zapAcc += dz; r.powAcc -= dz; r.propAcc += dz;
    if (r.rowAcc >= Math.max(10, 21 - lvl * 2.2)) { r.rowAcc = 0; spawnRow(); }
    if (r.zapAcc >= Math.min(30, 13 + lvl * 4)) { r.zapAcc = 0; spawnZap(); }
    if (r.powAcc <= 0) { r.powAcc = 230 + r.rnd() * 150; spawnPower(); }
    if (r.propAcc >= 7) { r.propAcc = 0; spawnProps(FAR); }
    // you
    const tx = LANES[r.lane]; r.x += (tx - r.x) * Math.min(1, dt * 13);
    if (r.air) { r.vy -= 26 * dt; r.y += r.vy * dt; if (r.ramp) r.spin += dt * Math.PI * 2.3; if (r.y <= 0) { r.y = 0; r.vy = 0; r.air = false; r.spin = 0; land(); } }
    r.inv = Math.max(0, r.inv - dt); r.magnet = Math.max(0, r.magnet - dt); r.shield = Math.max(0, r.shield - dt);
    if (r.turbo > 0) { r.turbo -= dt; if (r.turbo <= 0) { r.turbo = 0; ev('turboEnd'); } }
    // everything on the road
    for (const o of r.objs) {
      if (o.fly) { o.fly.vy -= 22 * dt; o.mesh.position.x += o.fly.vx * dt; o.mesh.position.y = Math.max(-2, o.mesh.position.y + o.fly.vy * dt); o.mesh.rotation.x += o.fly.r * dt; o.z += dz; o.mesh.position.z = o.z; continue; }
      o.z += dz * (o.rel ?? 1);
      if (o.vx) { o.x += o.vx * dt; if (o.x < -LANE - 0.3 || o.x > LANE + 0.3) o.vx *= -1; o.lane = Math.round(o.x / LANE) + 1; }
      if (o.pickup) {
        if (o.spin) o.mesh.rotation.y += o.spin * dt;
        o.mesh.position.y = o.y + Math.sin(r.t * 4 + o.z) * 0.12;
        if (r.magnet > 0 && o.z > -38 && o.z < 2 && !o.done) { const k = Math.min(1, dt * 7); o.x += (r.x - o.x) * k; o.y += (r.y + 0.9 - o.y) * k; }
      }
      o.mesh.position.x = o.x; o.mesh.position.z = o.z;
      if (o.done) continue;
      const dx = Math.abs(o.x - r.x);
      if (Math.abs(o.z) < (o.d || 0.9)) {
        if (o.pickup) { if (dx < 1.15 && Math.abs(r.y + 0.9 - o.y) < 1.5) collect(o); }
        else if (o.kind === 'ramp') { if (dx < 1.0 && !r.air) { r.air = true; r.vy = 12.2; r.ramp = true; r.stats.ramps++; ev('jump', { ramp: true }); } }
        else if (dx < o.w + 0.35 && r.y < o.h) hit(o);
      }
      if (!o.passed && o.z > (o.d || 0.9) + 0.2) {
        o.passed = true;
        if (o.kind === 'car') r.stats.carsPassed++;
        if (!o.pickup && o.kind !== 'ramp' && o.kind !== 'puddle' && o.kind !== 'hole' && dx > 1.2 && dx < 3.3 && r.t - r.lastLaneT < 0.75 && !r.dying) {
          r.stats.nearMisses++; r.combo++; r.coins += 2 * r.mult; r.stats.coins += 2 * r.mult;
          float('Close call! +2', r.x, 2.2, 0, '#a5f3fc'); ev('nearmiss');
        }
      }
    }
    r.objs = r.objs.filter(o => { if (o.z > GONE || (o.fly && o.mesh.position.y < -1.5)) { scene.remove(o.mesh); return false; } return true; });
    moveProps(dz);
    // the ride itself
    const ride = rideObj, u = ride.userData;
    ride.position.set(r.x, r.y + (u.hover ? 0.15 + Math.sin(r.t * 5) * 0.06 : 0), 0);
    u.body.rotation.z = (r.x - tx) * 0.22; u.body.rotation.y = r.spin; u.body.rotation.x = r.air && !r.ramp ? -0.15 : 0;
    u.shadow.position.y = 0.02 - r.y; u.shadow.scale.setScalar(Math.max(0.3, 1 - r.y * 0.2)); u.shadow.scale.y *= 1.5;
    for (const w of u.wheels) w.rotation.x -= speed * dt * 3;
    u.bubble.visible = r.shield > 0 && (r.shield > 2 || Math.floor(r.t * 8) % 2 === 0);
    u.body.visible = !(r.inv > 0 && Math.floor(r.t * 14) % 2 === 0);
    if (u.flame) u.flame.scale.y = 0.6 * (r.turbo > 0 ? 2.2 : 1) * rnd(0.8, 1.2);
    emitTrail(r.x, r.y, speed, r.turbo > 0 || r.mode === 'sport');
    headlight.position.set(r.x, 1.6 + r.y, -3);
    // weather and sparks
    stepCloud(sparks, dt, dz); stepCloud(trail, dt, dz); stepWeather(dt, speed);
    // camera
    camFollow(dt, r.x, r.y, hill, r.turbo > 0 ? 1 : 0, r.mode === 'sport');
    // HUD
    if ((hudT -= dt) <= 0) { hudT = 0.08; hooks.hud?.(hudState()); }
    if (r.batt <= 0 && !r.dying) { r.batt = 0; r.dying = true; ev('empty'); }
    if (r.dying && r.overT > 1.2) finish();
  }
  function hudState() {
    const r = run;
    return { batt: Math.max(0, r.batt), miles: r.dist / MILE, coins: r.coins, mult: r.mult, combo: r.combo, magnet: r.magnet, shield: r.shield, turbo: r.turbo, mode: r.mode, hill: r.hill?.kind, stats: r.stats };
  }
  function finish() {
    const r = run; mode = 'over';
    hooks.hud?.(hudState());
    hooks.over?.({ miles: Math.round(r.dist / MILE * 100) / 100, coins: r.coins, stats: { ...r.stats } });
  }
  function moveProps(dz) {
    for (const m of props) m.position.z += dz;
    if (props.length && props[0].position.z > GONE + 6) props = props.filter(m => { if (m.position.z > GONE + 6) { scene.remove(m); return false; } return true; });
  }
  function camFollow(dt, x, y, hill, turbo, sport) {
    const asp = camera.aspect, vfov = 64;
    const dist = Math.min(13, Math.max(6.6, 3.9 / (Math.tan(vfov / 2 * Math.PI / 180) * asp)));
    fovKick += ((turbo ? 1 : 0) - fovKick) * Math.min(1, dt * 3);
    camera.fov = vfov + fovKick * 16 + (sport ? 3 : 0); applyOffset(); camera.updateProjectionMatrix();
    const sx = shake > 0 ? rnd(-1, 1) * shake * 0.6 : 0, sy = shake > 0 ? rnd(-1, 1) * shake * 0.4 : 0; shake = Math.max(0, shake - dt * 1.6);
    camera.position.set(x * 0.55 + sx, 2.4 + dist * 0.19 + y * 0.45 + sy, dist);
    const pitch = hill === 'up' ? 1.6 : hill === 'down' ? -1.0 : 0;
    camFollow.p = (camFollow.p || 0) + (pitch - (camFollow.p || 0)) * Math.min(1, dt * 2);
    camera.lookAt(x * 0.7, 0.9 + y * 0.35 + camFollow.p, -12);
  }
  const TRAIL_COL = { electric: [0x22d3ee, 0xe0f2fe], fire: [0xff7a18, 0xffd23f, 0xff3b1f], sparkle: [0xffffff, 0xfde68a, 0xfbbf24], hearts: [0xff5fa2, 0xff9ccc], snow: [0xffffff, 0xdbeafe], neon: [0xff2bd6, 0x22d3ee], aurora: [0x34d399, 0x22d3ee, 0xa78bfa] };
  let trailHue = 0;
  function emitTrail(x, y, speed, hot) {
    const n = hot ? 3 : 2;
    for (let i = 0; i < n; i++) {
      let c;
      if (trailKind === 'rainbow') { trailHue = (trailHue + 0.013) % 1; c = tmpC.setHSL(trailHue, 0.9, 0.6).getHex(); }
      else { const list = TRAIL_COL[trailKind] || TRAIL_COL.electric; c = list[Math.floor(Math.random() * list.length)]; }
      const up = trailKind === 'fire' ? rnd(0.5, 2) : trailKind === 'snow' ? rnd(-0.3, 0.3) : rnd(-0.2, 0.6);
      emit(trail, x + rnd(-0.18, 0.18), y + rnd(0.15, 0.45), 0.75, rnd(-0.4, 0.4), up, speed * 0.25, c, rnd(0.35, 0.6));
    }
  }
  function stepWeather(dt, speed) {
    const on = cond.rain || cond.snow || WORLDS[world].snowing, snowy = cond.snow || WORLDS[world].snowing;
    weather.pts.visible = on;
    if (!on) return;
    const pos = weather.geo.attributes.position.array, col = weather.geo.attributes.color.array;
    weather.pts.material.size = snowy ? 0.2 : 0.09;
    for (let i = 0; i < weather.n; i++) {
      const p = wx[i];
      p.y -= (snowy ? 2.2 : 16) * p.k * dt; p.z += speed * 0.35 * dt; if (snowy) p.x += Math.sin(p.z * 0.3 + i) * dt * 0.8;
      if (p.y < 0 || p.z > 10) { p.y = rnd(8, 16); p.z = rnd(-55, 6); p.x = rnd(-14, 14); }
      pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
      const c = snowy ? 1 : 0.75; col[i * 3] = c; col[i * 3 + 1] = c; col[i * 3 + 2] = snowy ? 1 : 0.95;
    }
    weather.geo.attributes.position.needsUpdate = true; weather.geo.attributes.color.needsUpdate = true;
  }

  // ---------- the menu view: your ride turning slowly on the road
  function showcase(kind, trailK, color, worldKey) {
    mode = 'show'; run = null;
    clearWorld();
    setRide(kind, trailK, color);
    setTarget(worldKey || ORDER()[0], true);
    fillProps();
  }
  function updateShow(dt) {
    showSpin += dt * 0.55;
    const dz = 6 * dt; roadTex.offset.y = (roadTex.offset.y + dz / 8) % 1;
    showUpdate.acc = (showUpdate.acc || 0) + dz; if (showUpdate.acc > 7) { showUpdate.acc = 0; spawnProps(FAR); }
    moveProps(dz);
    const u = rideObj.userData;
    rideObj.position.set(0, u.hover ? 0.15 + Math.sin(showSpin * 4) * 0.06 : 0, 0);
    rideObj.rotation.y = showSpin; u.body.rotation.set(0, 0, 0); u.body.visible = true; u.bubble.visible = false;
    for (const w of u.wheels) w.rotation.x -= dt * 8;
    if (u.flame) u.flame.scale.y = 0.6 * rnd(0.8, 1.2);
    // trail drifting behind the turning ride
    const back = new THREE.Vector3(0, 0, 0.75).applyAxisAngle(new THREE.Vector3(0, 1, 0), showSpin);
    for (let i = 0; i < 2; i++) {
      let c; if (trailKind === 'rainbow') { trailHue = (trailHue + 0.01) % 1; c = tmpC.setHSL(trailHue, 0.9, 0.6).getHex(); } else { const l = TRAIL_COL[trailKind] || TRAIL_COL.electric; c = l[Math.floor(Math.random() * l.length)]; }
      emit(trail, back.x + rnd(-0.1, 0.1), rnd(0.2, 0.5), back.z, back.x * 1.2, trailKind === 'fire' ? rnd(0.4, 1.4) : rnd(0, 0.4), back.z * 1.2, c, rnd(0.4, 0.7));
    }
    stepCloud(trail, dt, 0); stepCloud(sparks, dt, 0); stepWeather(dt, 4);
    const asp = camera.aspect, d = Math.min(10.5, Math.max(5.2, 2.6 / (Math.tan(28 * Math.PI / 180) * asp)));
    camera.fov = 56; applyOffset(); camera.updateProjectionMatrix();
    camera.position.set(0, 1.7 + d * 0.1, d); camera.lookAt(0, 0.85, 0);
  }
  const showUpdate = { acc: 0 };

  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
    if (!paused) {
      if (mode === 'play' && run) update(dt);
      else if (mode === 'show' && rideObj) updateShow(dt);
      else if (mode === 'over') { stepCloud(sparks, dt, 0); stepCloud(trail, dt, 0); }
      paintColors(dt);
    }
    renderer.render(scene, camera);
  }
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  function wake() { resize(); if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }
  function sleep() { cancelAnimationFrame(raf); raf = 0; }

  setTarget('city', true);
  return {
    start, input, showcase, resize, wake, sleep,
    frame: (x = 0, y = 0) => { off = { x, y }; },
    pause: () => { paused = true; }, resume: () => { paused = false; last = 0; },
    setCond: c => { cond = { ...cond, ...c }; setTarget(world, true); },
    worlds: () => ORDER().map(k => WORLDS[k].name),
    state: () => (run ? hudState() : null),
  };
}
