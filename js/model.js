/* © 2026 VoltYonder. All rights reserved. This code is not licensed for reuse: see LICENSE. */
// VoltYonder range model: how much battery a ride takes, from physics.
// Rolling resistance + air drag + climbing, through motor efficiency, with regen on descents,
// pedal help on e-bikes, cold-battery loss, battery age and a reserve.
(function () {
  const G = 9.81, RHO = 1.2, LB = 0.45359237, MPH = 0.44704, MI = 1609.344;
  const DETOUR = 1.25; // roads are about 25% longer than a straight line
  const STOP_GO = 1.12; // stops, starts and weaving cost ~12% over a steady ride
  const RIDER_W = 100; // most a casual e-bike rider pedals for long
  const AGE = { new: 1, y1: 0.92, y2: 0.85, y3: 0.78 };

  const MODES = {
    scooter: [
      { id: 'eco', label: 'Eco', speed: v => Math.min(v.mph, Math.max(8, v.mph * 0.62)) },
      { id: 'normal', label: 'Normal', speed: v => v.mph * 0.82 },
      { id: 'sport', label: 'Sport', speed: v => v.mph },
    ],
    // share = part of the work the motor does; the rider pedals the rest, up to RIDER_W
    ebike: [
      { id: 'low', label: 'Low', speed: v => Math.min(v.mph, 14), share: 0.5 },
      { id: 'med', label: 'Medium', speed: v => Math.min(v.mph, 17), share: 0.6 },
      { id: 'high', label: 'High', speed: v => Math.min(v.mph, 22), share: 0.75 },
      { id: 'throttle', label: 'Throttle', speed: v => Math.min(v.mph, 20), share: 1 },
    ],
    // Electric dirt bikes (flag x, e.g. Sur-Ron): no pedals, ridden well below their top speed.
    moto: [
      // Eco: 45% of top speed, but at least 15 mph on fast bikes; always slower than Normal.
      { id: 'eco', label: 'Eco', speed: v => Math.max(v.mph * 0.45, Math.min(15, v.mph * 0.55)) },
      { id: 'normal', label: 'Normal', speed: v => v.mph * 0.62 },
      { id: 'sport', label: 'Sport', speed: v => v.mph * 0.8 },
    ],
  };
  const isMoto = v => (v.flags || '').includes('x');
  // Which mode set a vehicle uses, and the settings key its chosen mode is saved under.
  const modeKey = v => isMoto(v) ? 'moto' : v.type;
  const modesFor = v => MODES[modeKey(v)];

  function coldFactor(tempC) {
    if (tempC >= 20) return 1;
    if (tempC >= 0) return 0.85 + 0.0075 * tempC;
    return Math.max(0.6, 0.85 + 0.01 * tempC);
  }

  // Everything the energy maths needs for one vehicle, rider and set of conditions.
  function profile(v, s, wx) {
    const modes = modesFor(v);
    const mode = modes.find(m => m.id === s.mode?.[modeKey(v)]) || modes[1];
    const speedMph = mode.speed(v);
    const moto = isMoto(v);
    const ebike = v.type === 'ebike' && !moto;
    const flags = v.flags || '';
    const p = {
      v, mode, speedMph,
      vms: speedMph * MPH,
      massKg: (s.riderLb + s.cargoLb + v.lb) * LB,
      // Knobby dirt-bike tyres roll harder; an upright rider on a dirt bike catches more air.
      crr: moto ? 0.02 : ebike ? (flags.includes('f') ? 0.013 : 0.009)
        : v.wheel <= 8.5 ? 0.016 : v.wheel <= 10 ? 0.013 : 0.011,
      cda: moto ? 0.8 : 0.6,
      eta: moto ? 0.85 : ebike ? (flags.includes('m') ? 0.78 : 0.72) : 0.74,
      share: mode.share ?? 1,
      regen: flags.includes('r') ? 0.12 : 0,
      idleW: 6,
      tempC: wx ? wx.tempC : 20,
      // Forecast wind is measured 10 m up; at rider height among buildings and trees it's about
      // half that, and real roads wind about, so only part of it is head-on or behind you.
      windMs: wx ? wx.windMph * MPH * 0.5 * 0.8 : 0,
      windFrom: wx ? wx.windDir : 0,
      // Plus "My Real Range": how much more (or less) this rider really uses than the maths
      // predicts, learned from their logged rides. 1 = no correction.
      calib: Number.isFinite(s.calib) && s.calib >= 0.5 && s.calib <= 2 ? s.calib : 1,
    };
    p.cold = coldFactor(p.tempC);
    p.health = AGE[s.age] ?? 1;
    // Lithium: the BMS cut-off leaves ~10% unusable. Lead-acid (flag s) gives only ~55% of its
    // label under scooter-sized loads.
    p.fullWh = v.wh * (flags.includes('s') ? 0.55 : 0.9) * p.health * p.cold;
    p.whPerPct = p.fullWh / 100;
    p.availWh = Math.max(0, p.fullWh * (s.battery - s.reserve) / 100);
    p.battery = s.battery;
    p.reserve = s.reserve;
    const calm = { ...p, windMs: 0 };
    p.whPerMi = segWh(calm, MI, 0, 0);
    p.flatRoadM = p.availWh / p.whPerMi * MI;
    // Steepest grade the motor can hold at walking-plus pace (~6 mph), as a fraction.
    const pushW = v.w * 1.3 * p.eta + (ebike ? RIDER_W : 0);
    p.maxGrade = Math.min(0.45, pushW / (p.massKg * G * 2.7));
    return p;
  }

  // Battery energy (Wh) to ride distM metres, climbing dh metres, heading `bearing` degrees.
  // Negative means the regen put energy back.
  function segWh(p, distM, dh, bearing) {
    if (distM <= 0) return 0;
    const head = p.windMs ? p.windMs * Math.cos((p.windFrom - bearing) * Math.PI / 180) : 0;
    const air = p.vms + head;
    const drag = p.crr * p.massKg * G + 0.5 * RHO * p.cda * air * Math.abs(air);
    const mech = Math.max(0, drag) * STOP_GO * distM + p.massKg * G * dh;
    // The rider's pedalling (e-bikes) covers part of the work, capped at RIDER_W.
    const pedal = p.share < 1 ? Math.min((1 - p.share) * mech, RIDER_W * distM / p.vms) : 0;
    const batt = mech >= 0 ? (mech - pedal) / p.eta : mech * p.regen;
    const idle = p.idleW * distM / p.vms;
    return (batt + idle) / 3600 * (p.calib || 1);
  }

  // Where the battery runs out along each straight ray from the start.
  // rays: [{ bearing, step (m), elev: [start, e1, e2, ...] }]
  function ring(p, rays) {
    const avail = p.availWh;
    const out = rays.map(r => {
      const n = r.elev.length - 1;
      const road = r.step * DETOUR;
      let o = 0, b = 0, one = null, round = null;
      for (let k = 1; k <= n; k++) {
        const dh = r.elev[k] - r.elev[k - 1];
        const so = segWh(p, road, dh, r.bearing);
        const sb = segWh(p, road, -dh, r.bearing + 180);
        if (one === null && o + so > avail) one = (k - 1 + frac(avail - o, so)) * r.step;
        if (round === null && o + so + b + sb > avail) round = (k - 1 + frac(avail - o - b, so + sb)) * r.step;
        o += so; b += sb;
        if (one !== null && round !== null) break;
      }
      const max = n * r.step;
      return { bearing: r.bearing, one: one ?? max, round: round ?? max, capped: one === null };
    });
    return summarize(out);
  }

  function frac(left, seg) {
    if (seg <= 0) return 1;
    return Math.min(1, Math.max(0, left / seg));
  }

  // No hill data: same reach in every direction.
  function flatRing(p, n = 24) {
    const one = p.flatRoadM / DETOUR;
    const out = [];
    for (let i = 0; i < n; i++) out.push({ bearing: i * 360 / n, one, round: one / 2, capped: false });
    return summarize(out, true);
  }

  function summarize(rays, flat = false) {
    const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const byOne = [...rays].sort((a, b) => a.one - b.one);
    return {
      rays, flat,
      oneRoadM: med(rays.map(r => r.one)) * DETOUR,
      roundRoadM: med(rays.map(r => r.round)) * DETOUR,
      worst: byOne[0], best: byOne[byOne.length - 1],
      capped: rays.some(r => r.capped),
    };
  }

  // Battery use along a planned route. pts: [{ lat, lon, d (m from start) }], el: metres.
  function trip(p, pts, el) {
    const n = pts.length;
    const cum = [0];
    const seg = [];
    let climb = 0, drop = 0;
    for (let i = 1; i < n; i++) {
      const dd = pts[i].d - pts[i - 1].d;
      const dh = el[i] - el[i - 1];
      const brg = bearing(pts[i - 1], pts[i]);
      seg.push({ dd, dh, brg });
      cum.push(cum[i - 1] + segWh(p, dd, dh, brg));
      if (dh > 0) climb += dh; else drop -= dh;
    }
    const outWh = cum[n - 1];
    const distM = pts[n - 1].d;

    // Steepest stretch over at least 120 m, each way.
    let up = 0, down = 0;
    for (let i = 0, j = 0; i < n; i++) {
      while (j < n - 1 && pts[j].d - pts[i].d < 120) j++;
      const run = pts[j].d - pts[i].d;
      if (run < 60) break;
      const g = (el[j] - el[i]) / run;
      if (g > up) up = g;
      if (-g > down) down = -g;
    }

    // Where the battery would run out going there.
    const startWh = p.whPerPct * p.battery;
    let deadIdx = -1;
    for (let i = 1; i < n; i++) if (cum[i] >= startWh) { deadIdx = i; break; }

    // Ride home the same way.
    let backWh = 0, backDeadM = null;
    let left = startWh - outWh;
    for (let i = n - 1; i >= 1; i--) {
      const s = seg[i - 1];
      const w = segWh(p, s.dd, -s.dh, s.brg + 180);
      if (backDeadM === null && left - w <= 0 && left > 0) backDeadM = pts[i - 1].d + s.dd * (1 - frac(left, w));
      left -= w;
      backWh += w;
    }
    if (startWh - outWh <= 0) backDeadM = distM;

    return {
      cum, outWh, backWh, climb, drop, distM, deadIdx, backDeadM,
      maxUp: up, maxDown: down,
      arrivePct: p.battery - outWh / p.whPerPct,
      homePct: p.battery - (outWh + backWh) / p.whPerPct,
      minutes: distM / p.vms / 60,
    };
  }

  // --- geography
  const R = 6371008.8, rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;

  function dest(o, brg, m) {
    const d = m / R, b = rad(brg), la = rad(o.lat), lo = rad(o.lon);
    const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    return { lat: deg(la2), lon: ((deg(lo2) + 540) % 360) - 180 };
  }

  function dist(a, b) {
    const dla = rad(b.lat - a.lat), dlo = rad(b.lon - a.lon);
    const h = Math.sin(dla / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dlo / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function bearing(a, b) {
    const la1 = rad(a.lat), la2 = rad(b.lat), dlo = rad(b.lon - a.lon);
    const y = Math.sin(dlo) * Math.cos(la2);
    const x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dlo);
    return (deg(Math.atan2(y, x)) + 360) % 360;
  }

  window.VYModel = { MODES, AGE, DETOUR, MI, isMoto, modeKey, modesFor, profile, segWh, ring, flatRing, trip, dest, dist, bearing };
})();
