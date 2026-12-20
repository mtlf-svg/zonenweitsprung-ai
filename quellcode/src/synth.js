/* Synthetische Weitsprung-Szenen mit bekannter Wahrheit (für Tests und die Demo in der App). */
(function (root) {
'use strict';
const ZW = root.ZW || (root.ZW = {});
const { mulberry32, gauss } = ZW;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ss = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function ihash(i, j, s) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s | 0, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(ihash(i, j, s), ihash(i + 1, j, s), u), lerp(ihash(i, j + 1, s), ihash(i + 1, j + 1, s), u), v);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };

const CAMS = {
  side:       { pos: [2.5, -8.0, 1.4], target: [2.5, 0, 0.3], f: 620 },
  sideHigh:   { pos: [3.0, -7.0, 2.4], target: [2.5, 0, 0.2], f: 600 },
  obliqueFront: { pos: [-2.5, -6.5, 1.6], target: [2.5, 0, 0.3], f: 640 },
  obliqueBack: { pos: [-5.5, -4.5, 1.8], target: [2.5, 0, 0.2], f: 640 },
  far:        { pos: [2.5, -12.0, 1.6], target: [2.5, 0, 0.3], f: 900 },
  close:      { pos: [2.5, -5.2, 1.3], target: [2.5, 0, 0.3], f: 470 },
  sideLow:    { pos: [2.5, -8.0, 0.9], target: [2.5, 0, 0.3], f: 620 },
  sideOpp:    { pos: [2.5, 8.0, 1.4], target: [2.5, 0, 0.3], f: 620 },
  oppHigh:    { pos: [2.0, 7.0, 2.2], target: [2.5, 0, 0.2], f: 600 },
  lineLow:    { pos: [1.0, -6.0, 0.6], target: [1.0, 0, 0.35], f: 420 }
};
const SANDS = { hell: [214, 190, 150], dunkel: [150, 118, 86], rot: [196, 140, 100], weiss: [236, 226, 206], nass: [122, 98, 74] };

class SynthScene {
  constructor(cfg) {
    const S = this.S = Object.assign({
      w: 640, h: 360, fps: 30, seed: 1, camName: 'side', cam: null, sand: SANDS.hell,
      rectL: 4.0, rectW: 1.0, rectY0: -0.5, tape: [240, 240, 235],
      sun: [0.5, -0.7], shadowStrength: 0.38, shadowTint: null, stayX: 5.4, imprintContrast: 0.16,
      noise: 2.2, blur: 0.5, shutter: 1 / 500, lightDrift: 0.02, shiftPx: [0, 0], shakePx: 0,
      leadSec: 1.2, tailSec: 4.2, post: 'stand', spray: false,
      vx: 5.2, vz: 2.5, plant: false, takeoffX: -0.2, laneY: 0.0, shirt: [205, 45, 45], shorts: [35, 45, 115], extraRefs: 0, skid: 0.08
    }, cfg || {});
    S.cam = Object.assign({}, CAMS[S.camName] || CAMS.side, cfg && cfg.cam || {});
    this.rng = mulberry32(S.seed * 7919 + 13);
    this._camera(); this._groundPrecompute(); this._plan();
    this.total = Math.round((S.leadSec + 1.0 + this.plan.tL - this.plan.tT + S.tailSec) * S.fps);
    this._alloc();
  }
  _camera() {
    const C = this.S.cam, w = this.S.w, h = this.S.h;
    const fwd = norm(sub(C.target, C.pos)), right = norm(cross(fwd, [0, 0, 1])), down = cross(fwd, right);
    this.cam = { pos: C.pos, fwd, right, down, f: C.f * w / 640, cx: w / 2, cy: h / 2 };
  }
  project(P) {
    const c = this.cam, d = sub(P, c.pos), zc = dot(d, c.fwd);
    return [c.cx + c.f * dot(d, c.right) / zc, c.cy + c.f * dot(d, c.down) / zc, zc];
  }
  _groundPrecompute() {
    const { w, h, sand, rectL, rectW, rectY0 } = this.S, c = this.cam, n = w * h;
    this.wx = new Float32Array(n); this.wy = new Float32Array(n); this.wt = new Float32Array(n); this.isGround = new Uint8Array(n);
    this.base = new Float32Array(n * 3);
    const sc = this.S.sand, rng = mulberry32(this.S.seed * 31 + 5), seedSand = this.S.seed * 17 + 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = y * w + x, u = (x + 0.5 - c.cx) / c.f, v = (y + 0.5 - c.cy) / c.f;
      const d = [c.fwd[0] + u * c.right[0] + v * c.down[0], c.fwd[1] + u * c.right[1] + v * c.down[1], c.fwd[2] + u * c.right[2] + v * c.down[2]];
      let r, g, b;
      if (d[2] > -1e-3) {
        const k = clamp(y / (h * 0.5), 0, 1); r = 150 + 40 * k; g = 180 + 30 * k; b = 225 + 10 * k;
      } else {
        const t = -c.pos[2] / d[2], X = c.pos[0] + t * d[0], Y = c.pos[1] + t * d[1];
        this.wx[o] = X; this.wy[o] = Y; this.wt[o] = t; this.isGround[o] = 1;
        const foot = Math.max(0.004, 1.2 * t / c.f / Math.max(0.12, -d[2] / Math.hypot(d[0], d[1], d[2])));
        const inPit = X >= 0 && X <= 8.0 && Y >= -1.7 && Y <= 1.7;
        let tex;
        if (inPit) {
          tex = 1 + 0.035 * (vnoise(X * 2, Y * 2, seedSand) - 0.5) * 2 + 0.03 * (vnoise(X * 9, Y * 9, seedSand + 1) - 0.5) * 2 + 0.05 * (ihash(Math.floor(X * 100), Math.floor(Y * 100), seedSand + 2) - 0.5) * 2;
          r = sc[0] * tex; g = sc[1] * tex; b = sc[2] * tex;
        } else if (X < 0 && Math.abs(Y) < 1.7 && X > -14) {
          tex = 1 + 0.05 * (vnoise(X * 5, Y * 5, 5) - 0.5) * 2 + 0.03 * (ihash(Math.floor(X * 60), Math.floor(Y * 60), 9) - 0.5);
          r = 150 * tex; g = 78 * tex; b = 68 * tex;
        } else {
          tex = 1 + 0.12 * (vnoise(X * 3, Y * 3, 21) - 0.5) * 2 + 0.06 * (ihash(Math.floor(X * 40), Math.floor(Y * 40), 33) - 0.5) * 2;
          r = 92 * tex; g = 124 * tex; b = 70 * tex;
        }
        // Klebeband-Rechteck
        const hw = 0.022, y1 = rectY0, y2 = rectY0 + rectW;
        const edge = (dd) => clamp(0.5 + (hw - Math.abs(dd)) / foot, 0, 1);
        let cov = 0;
        if (Y >= y1 - hw && Y <= y2 + hw) { cov = Math.max(cov, edge(X - 0), edge(X - rectL)); }
        if (X >= -hw && X <= rectL + hw) { cov = Math.max(cov, edge(Y - y1), edge(Y - y2)); }
        // Extra-Referenzmarken (Kegel) auf halber Länge
        if (this.S.extraRefs) {
          for (const q of [[rectL / 2, y1], [rectL / 2, y2]]) {
            const dd = Math.hypot(X - q[0], Y - q[1]); cov = Math.max(cov, clamp(0.5 + (0.05 - dd) / foot, 0, 1));
          }
        }
        if (cov > 0) { const tp = this.S.tape; r = lerp(r, tp[0], cov); g = lerp(g, tp[1], cov); b = lerp(b, tp[2], cov); }
      }
      this.base[o * 3] = r; this.base[o * 3 + 1] = g; this.base[o * 3 + 2] = b;
    }
  }
  _alloc() {
    const n = this.S.w * this.S.h;
    this.ground = new Float32Array(this.base); this.baked = 0;
    this.fr = new Float32Array(n * 3);
    this.layR = new Float32Array(n); this.layG = new Float32Array(n); this.layB = new Float32Array(n); this.layA = new Float32Array(n);
    this.accR = new Float32Array(n); this.accG = new Float32Array(n); this.accB = new Float32Array(n); this.accA = new Float32Array(n);
    this.out = new Uint8ClampedArray(n * 4); this.tmp = new Float32Array(n * 3);
    this.noiseRng = mulberry32(this.S.seed * 101 + 7);
  }

  /* ---------------- Bewegungsplan ---------------- */
  _plan() {
    const S = this.S, rng = this.rng, g = 9.81;
    const P = this.plan = {};
    const thetaT = 0.9, omega = 2 * Math.PI * 2.5;
    let { vx, vz } = S;
    const tT = P.tT = S.leadSec + 1.0, xT = S.takeoffX + 0.2, zT = 0.93 + 0.04 * Math.cos(2 * thetaT);
    P.thetaT = thetaT; P.omega = omega; P.xT = xT; P.zT = zT;
    // Absprungfuß steht in der letzten Standphase fest am Boden (nur mit plant: true)
    P.tTouch = tT - (Math.PI / 2 + thetaT) / omega; P.plantX = xT - S.vx * (tT - P.tTouch) + 0.30;
    const legDrop = e => 0.92 - 0.34 * e, reach = e => 0.05 + 0.62 * e;
    const solve = (vxx) => {
      const Tf = (vz + Math.sqrt(vz * vz + 2 * g * (zT - 0.58))) / g;
      let tau = 0.15, hit = null;
      for (; tau < 1.4; tau += 0.0005) {
        const e = Math.pow(clamp(tau / Tf, 0, 1), 1.5), z = zT + vz * tau - 0.5 * g * tau * tau - legDrop(e);
        if (z <= 0) { hit = tau; break; }
      }
      return { tau: hit, Tf };
    };
    let sol = solve(vx);
    for (let it = 0; it < 12; it++) {
      const e = Math.pow(clamp(sol.tau / sol.Tf, 0, 1), 1.5), xh = xT + vx * sol.tau + reach(e);
      if (xh - 0.045 > S.rectL - 0.15) vx *= 0.93; else break;
    }
    P.vx = vx; P.vz = vz; P.Tf = sol.Tf; P.tauL = sol.tau; P.tL = tT + sol.tau;
    const e = Math.pow(clamp(sol.tau / sol.Tf, 0, 1), 1.5);
    P.xcL = xT + vx * sol.tau; P.zcL = zT + vz * sol.tau - 0.5 * g * sol.tau * sol.tau;
    const yL = S.laneY;
    P.feet = [{ y: yL + 0.10, off: 0.0 }, { y: yL - 0.10, off: -0.06 }].map(f => ({ y: f.y, xh: P.xcL + reach(e) + f.off }));
    P.legDrop = legDrop; P.reach = reach;
    P.imprints = []; // {t,x0,y0,len,wid,depth}
    P.walkStart = S.post === 'sit' ? 2.0 : 1.0;
    const skid = S.skid;
    for (const f of P.feet) P.imprints.push({ t: P.tL, x0: f.xh - 0.045, y0: f.y, len: 0.27 + skid + 0.045, wid: 0.115, depth: 1.0 });
    P.firstX = Math.min(...P.feet.map(f => f.xh - 0.045));
    P.nearestX = P.firstX;
    P.xs = (P.feet[0].xh + P.feet[1].xh) / 2 + 0.12;
    if (S.post === 'sit') {
      const back = P.sitBack = 0.12 + 0.18 * rng();
      P.xSeat = Math.min(...P.feet.map(f => f.xh)) - back;
      P.imprints.push({ t: P.tL + 0.35, x0: P.xSeat - 0.17, y0: yL, len: 0.30, wid: 0.32, depth: 0.9 });
      P.imprints.push({ t: P.tL + 0.30, x0: P.xSeat - 0.16, y0: yL + 0.27, len: 0.13, wid: 0.08, depth: 1.0 });
      P.imprints.push({ t: P.tL + 0.30, x0: P.xSeat - 0.16, y0: yL - 0.27, len: 0.13, wid: 0.08, depth: 1.0 });
      P.nearestX = P.xSeat - 0.17;
    }
    // Schritte beim Weggehen (liegen jenseits der Landung)
    P.plants = [];
    const nPl = S.post === 'stay' ? Math.max(2, Math.floor((S.stayX - P.xs) / 0.6)) : 14; P.stayXe = P.xs + 0.6 * nPl;
    for (let k = 0; k < nPl; k++) {
      const tp = P.tL + P.walkStart + 0.2 + 0.5 * k, xp = P.xs + 0.6 * (k + 1), fi = k % 2;
      P.plants.push({ t: tp, x: xp, f: fi, y: P.feet[fi].y });
      P.imprints.push({ t: tp, x0: xp - 0.05, y0: P.feet[fi].y, len: 0.30, wid: 0.11, depth: 0.6 });
    }
    if (S.spray) {
      const sr = mulberry32(S.seed * 55 + 1); P.particles = [];
      for (let k = 0; k < 90; k++) {
        const sp = 0.8 + 3.2 * sr(), ang = (sr() - 0.5) * 0.9, vzp = 0.8 + 2.4 * sr();
        P.particles.push({ x: P.feet[sr() < 0.5 ? 0 : 1].xh + 0.05, y: yL + (sr() - 0.5) * 0.3, vx: sp * Math.cos(ang), vy: sp * Math.sin(ang) * 0.5, vz: vzp, r: 0.006 + 0.012 * sr(), t0: P.tL + 0.01 });
      }
      for (const p of P.particles) {
        const T = 2 * p.vz / g, tx = p.x + p.vx * T, ty = p.y + p.vy * T;
        if (tx > P.firstX + 0.25) P.imprints.push({ t: P.tL + T, x0: tx - p.r, y0: ty, len: 2 * p.r + 0.006, wid: 2 * p.r + 0.006, depth: 0.5 });
      }
    }
    P.imprints.sort((a, b) => a.t - b.t);
    // Fußtrajektorien beim Gehen: Plant-Keys je Fuß
    P.footKeys = [0, 1].map(fi => [{ t: P.tL, x: P.feet[fi].xh, y: P.feet[fi].y }].concat(P.plants.filter(p => p.f === fi).map(p => ({ t: p.t, x: p.x, y: p.y }))));
    this.truth = { firstX: P.firstX, nearestX: P.nearestX, landingY: yL, tLanding: P.tL, post: S.post, vx: P.vx, toeX: S.plant ? P.plantX + 0.31 : P.xT - 0.30 * Math.sin(P.thetaT) + 0.31 };
  }
  _pose(t) {
    const S = this.S, P = this.plan, g = 9.81, J = {};
    let com, feet = [null, null], lean, armMode;
    const thr = P.thetaT, om = P.omega;
    if (t <= P.tT) {
      const th = thr + om * (t - P.tT);
      com = [P.xT - P.vx * (P.tT - t), S.laneY, 0.93 + 0.04 * Math.cos(2 * th)];
      for (let k = 0; k < 2; k++) {
        const ph = th + (k ? Math.PI : 0), off = -0.30 * Math.sin(ph), zf = 0.20 * Math.max(0, -Math.cos(ph));
        feet[k] = { x: com[0] + off, y: S.laneY + (k ? -0.10 : 0.10), z: zf, pitch: 0.2 * (zf > 0.01 ? 1 : 0) };
        if (S.plant && k === 0 && t >= P.tTouch) feet[0] = { x: P.plantX, y: S.laneY + 0.10, z: 0, pitch: 0 };
      }
      lean = 0.12; J.armPhase = th; armMode = 'run';
    } else if (t < P.tL) {
      const tau = t - P.tT, Tf = P.Tf, e = Math.pow(clamp(tau / Tf, 0, 1), 1.5), s = ss(tau / 0.25);
      com = [P.xT + P.vx * tau, S.laneY, P.zT + P.vz * tau - 0.5 * g * tau * tau];
      const th0 = P.thetaT;
      for (let k = 0; k < 2; k++) {
        const ph = th0 + (k ? Math.PI : 0);
        const s0 = { x: P.xT + (-0.30 * Math.sin(ph)), z: 0.20 * Math.max(0, -Math.cos(ph)) };
        const tx = com[0] + P.reach(e) + (k ? -0.06 : 0), tz = com[2] - P.legDrop(e) + (k ? 0.01 : 0);
        if (S.plant && k === 0) {
          const sz = ss(tau / 0.10), bx = P.plantX + P.vx * Math.max(0, tau - 0.02);
          feet[k] = { x: lerp(bx, tx, s), y: S.laneY + 0.10, z: Math.max(0, lerp(0, tz, sz)), pitch: lerp(0, 0.4, e) };
        } else feet[k] = { x: lerp(s0.x + P.vx * tau, tx, s), y: S.laneY + (k ? -0.10 : 0.10), z: Math.max(0, lerp(s0.z, tz, s)), pitch: lerp(0.2, 0.4, e) };
      }
      lean = lerp(0.12, 0.55, ss(tau / Tf)); armMode = 'fly'; J.flightE = e;
    } else {
      const tl = t - P.tL, W = P.walkStart;
      feet = [0, 1].map(fi => {
        const keys = P.footKeys[fi]; let x = keys[0].x, z = 0, y = keys[0].y;
        for (let m = 1; m < keys.length; m++) {
          const a = keys[m - 1], b = keys[m], sw = 0.45;
          if (t >= b.t - sw && t < b.t) { const s = (t - (b.t - sw)) / sw; x = lerp(a.x, b.x, ss(s)); z = 0.12 * Math.sin(Math.PI * s); y = lerp(a.y, b.y, s); break; }
          if (t >= b.t) { x = b.x; y = b.y; z = 0; }
        }
        let skid = 0, pitch = 0;
        if (t < keys[1].t - 0.45) { skid = S.skid * (1 - Math.exp(-tl / 0.05)); x += skid; pitch = 0.4 * Math.exp(-tl / 0.06); }
        return { x, y, z, pitch };
      });
      let cx, cz;
      if (S.post === 'sit') {
        const a = ss(tl / 0.35), b = ss((tl - 1.2) / 0.8);
        cx = lerp(lerp(P.xcL, P.xSeat, a), P.xs, b); cz = lerp(lerp(0.58, 0.28, a), 0.93, b);
        lean = lerp(lerp(0.55, -0.35, a), 0.05, b); armMode = tl < 1.2 ? 'back' : 'down';
      } else {
        const a = ss(tl / 0.35);
        cx = lerp(P.xcL, P.xs, a);
        cz = tl < 0.3 ? 0.58 - 0.13 * Math.sin(Math.PI * tl / 0.3) : 0.58 + 0.35 * ss((tl - 0.3) / 0.7);
        lean = lerp(0.55, 0.05, ss((tl - 0.1) / 0.8)); armMode = tl < 0.5 ? 'land' : 'down';
      }
      if (tl > W) cx = S.post === 'stay' ? Math.min(P.xs + 1.2 * (tl - W), P.stayXe) : P.xs + 1.2 * (tl - W);
      com = [cx, S.laneY, cz];
    }
    return { com, feet, lean, armMode, J, t };
  }
  _parts(pose) {
    const S = this.S, com = pose.com, parts = [], shirt = S.shirt, shorts = S.shorts, skin = [224, 172, 140], shoe = [238, 238, 238];
    const lean = pose.lean, hip = com;
    const torso = [Math.sin(lean) * 0.52, 0, Math.cos(lean) * 0.52];
    const sh = [hip[0] + torso[0], hip[1], hip[2] + torso[2]];
    const head = [sh[0] + Math.sin(lean) * 0.2, sh[1], sh[2] + Math.cos(lean) * 0.2];
    parts.push({ a: [hip[0], hip[1], hip[2] + 0.02], b: sh, r: 0.16, c: shirt });
    parts.push({ a: head, b: head, r: 0.105, c: skin });
    // Beine (2-Segment-IK in der X-Z-Ebene)
    for (let k = 0; k < 2; k++) {
      const f = pose.feet[k], hy = hip[1] + (k ? -0.09 : 0.09);
      const H = [hip[0], hy, hip[2]], F = [f.x + 0.045, f.y, f.z + 0.075];
      const dx = F[0] - H[0], dz = F[2] - H[2], d = Math.min(Math.hypot(dx, dz), 0.885), L1 = 0.45, L2 = 0.45;
      const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), hgt = Math.sqrt(Math.max(L1 * L1 - a * a, 0));
      const ux = dx / Math.hypot(dx, dz), uz = dz / Math.hypot(dx, dz);
      let kx = H[0] + ux * a - uz * hgt * -1, kz = H[2] + uz * a + ux * hgt * -1; // Knie nach vorne
      kx = H[0] + ux * a + (-uz) * -hgt * -1; kz = H[2] + uz * a + (ux) * -hgt * -1;
      // Knie-Richtung: senkrecht zum Bein, nach +x bevorzugt
      const px = -uz, pz = ux, sgn = px >= 0 ? 1 : -1;
      const K = [H[0] + ux * a + sgn * px * hgt, hy + (F[1] - hy) * 0.5, H[2] + uz * a + sgn * pz * hgt];
      const Fe = [H[0] + ux * d, F[1], H[2] + uz * d];
      parts.push({ a: H, b: K, r: 0.085, c: shorts });
      parts.push({ a: K, b: Fe, r: 0.060, c: skin });
      const toe = [f.x + 0.26 * Math.cos(f.pitch), f.y, f.z + 0.045 + 0.26 * Math.sin(f.pitch)];
      parts.push({ a: [f.x + 0.03, f.y, f.z + 0.05], b: toe, r: 0.05, c: shoe });
    }
    // Arme
    const am = pose.armMode, th = pose.J.armPhase || 0;
    for (let k = 0; k < 2; k++) {
      const sy = sh[1] + (k ? -0.19 : 0.19);
      let hx, hz;
      if (am === 'run') { hx = 0.30 * Math.sin(th + (k ? 0 : Math.PI)); hz = -0.35 + 0.1 * Math.cos(th); }
      else if (am === 'fly') { hx = 0.40; hz = 0.1 - 0.35 * (pose.J.flightE || 0); }
      else if (am === 'land') { hx = 0.50; hz = -0.25; }
      else if (am === 'back') { hx = -0.45; hz = -0.40; }
      else { hx = 0.0; hz = -0.55; }
      const S0 = [sh[0], sy, sh[2] - 0.04], Hd = [sh[0] + hx, sy + (k ? -0.04 : 0.04), sh[2] + hz];
      const El = [(S0[0] + Hd[0]) / 2 - 0.06, S0[1] + (Hd[1] - S0[1]) * 0.5, (S0[2] + Hd[2]) / 2 - 0.04];
      parts.push({ a: S0, b: El, r: 0.05, c: shirt });
      parts.push({ a: El, b: Hd, r: 0.04, c: skin });
    }
    return parts;
  }

  /* ---------------- Rendering ---------------- */
  _bake(t) {
    const P = this.plan, S = this.S, w = S.w, h = S.h;
    while (this.baked < P.imprints.length && P.imprints[this.baked].t <= t) { this._applyImprint(P.imprints[this.baked]); this.baked++; }
  }
  _applyImprint(im) {
    const S = this.S, w = S.w, h = S.h, a = S.imprintContrast * im.depth, seed = S.seed * 13 + 1;
    const pad = 0.05, corners = [[im.x0 - pad, im.y0 - im.wid / 2 - pad], [im.x0 + im.len + pad, im.y0 - im.wid / 2 - pad], [im.x0 - pad, im.y0 + im.wid / 2 + pad], [im.x0 + im.len + pad, im.y0 + im.wid / 2 + pad]].map(c => this.project([c[0], c[1], 0]));
    const x0 = Math.max(0, Math.floor(Math.min(...corners.map(c => c[0])) - 2)), x1 = Math.min(w - 1, Math.ceil(Math.max(...corners.map(c => c[0])) + 2));
    const y0 = Math.max(0, Math.floor(Math.min(...corners.map(c => c[1])) - 2)), y1 = Math.min(h - 1, Math.ceil(Math.max(...corners.map(c => c[1])) + 2));
    const ew = 0.02, G = this.ground;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const o = y * w + x; if (!this.isGround[o]) continue;
      const X = this.wx[o], Y = this.wy[o];
      const m = clamp((X - im.x0) / ew, 0, 1) * clamp((im.x0 + im.len - X) / ew, 0, 1) * clamp((im.wid / 2 - Math.abs(Y - im.y0)) / ew, 0, 1);
      const ridge = Math.exp(-Math.pow((X - (im.x0 - 0.012)) / 0.011, 2)) * (Math.abs(Y - im.y0) < im.wid / 2 + 0.01 ? 1 : 0) * 0.045 * im.depth;
      if (m <= 0 && ridge < 0.002) continue;
      const gn = ihash(Math.floor(X * 100), Math.floor(Y * 100), seed) - 0.5;
      const shade = 1 - a * m * (0.75 + 0.5 * (ihash(Math.floor(X * 50), Math.floor(Y * 50), seed + 1) - 0.5)) + ridge + 0.6 * a * m * gn * 0.5;
      G[o * 3] *= shade; G[o * 3 + 1] *= shade; G[o * 3 + 2] *= shade * (1 - 0.01 * m);
    }
  }
  _drawParts(parts, layer, bb) {
    const { w, h } = this.S, c = this.cam;
    const prj = parts.map(p => {
      const A = this.project(p.a), B = this.project(p.b);
      return { A, B, ra: c.f * p.r / A[2], rb: c.f * p.r / B[2], c: p.c, z: (A[2] + B[2]) / 2 };
    }).sort((u, v) => v.z - u.z);
    let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
    for (const q of prj) {
      minx = Math.min(minx, q.A[0] - q.ra, q.B[0] - q.rb); maxx = Math.max(maxx, q.A[0] + q.ra, q.B[0] + q.rb);
      miny = Math.min(miny, q.A[1] - q.ra, q.B[1] - q.rb); maxy = Math.max(maxy, q.A[1] + q.ra, q.B[1] + q.rb);
    }
    const x0 = clamp(Math.floor(minx) - 2, 0, w - 1), x1 = clamp(Math.ceil(maxx) + 2, 0, w - 1), y0 = clamp(Math.floor(miny) - 2, 0, h - 1), y1 = clamp(Math.ceil(maxy) + 2, 0, h - 1);
    bb.x0 = x0; bb.x1 = x1; bb.y0 = y0; bb.y1 = y1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const o = y * w + x; layer.R[o] = 0; layer.G[o] = 0; layer.B[o] = 0; layer.A[o] = 0; }
    for (const q of prj) {
      const ax = q.A[0], ay = q.A[1], bx = q.B[0], by = q.B[1], vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
      const qx0 = clamp(Math.floor(Math.min(ax - q.ra, bx - q.rb)) - 1, 0, w - 1), qx1 = clamp(Math.ceil(Math.max(ax + q.ra, bx + q.rb)) + 1, 0, w - 1);
      const qy0 = clamp(Math.floor(Math.min(ay - q.ra, by - q.rb)) - 1, 0, h - 1), qy1 = clamp(Math.ceil(Math.max(ay + q.ra, by + q.rb)) + 1, 0, h - 1);
      for (let y = qy0; y <= qy1; y++) for (let x = qx0; x <= qx1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        const t = L2 > 1e-9 ? clamp((px * vx + py * vy) / L2, 0, 1) : 0;
        const d = Math.hypot(px - t * vx, py - t * vy), r = q.ra + t * (q.rb - q.ra);
        const cov = clamp(r - d + 0.5, 0, 1); if (cov <= 0) continue;
        const sh = 1 - 0.22 * Math.pow(clamp(d / Math.max(r, 0.5), 0, 1), 2), o = y * w + x;
        layer.R[o] = layer.R[o] * (1 - cov) + q.c[0] * sh * cov; layer.G[o] = layer.G[o] * (1 - cov) + q.c[1] * sh * cov; layer.B[o] = layer.B[o] * (1 - cov) + q.c[2] * sh * cov;
        layer.A[o] = 1 - (1 - layer.A[o]) * (1 - cov);
      }
    }
  }
  _shadows(parts, fr) {
    const S = this.S, w = S.w, h = S.h, st = S.shadowStrength; if (st <= 0) return;
    const caps = parts.map(p => ({ a: [p.a[0] + p.a[2] * S.sun[0], p.a[1] + p.a[2] * S.sun[1]], b: [p.b[0] + p.b[2] * S.sun[0], p.b[1] + p.b[2] * S.sun[1]], r: p.r * 0.95 + 0.02 }));
    let xa = 1e9, xb = -1e9, ya = 1e9, yb = -1e9;
    for (const c of caps) { xa = Math.min(xa, c.a[0] - c.r, c.b[0] - c.r); xb = Math.max(xb, c.a[0] + c.r, c.b[0] + c.r); ya = Math.min(ya, c.a[1] - c.r, c.b[1] - c.r); yb = Math.max(yb, c.a[1] + c.r, c.b[1] + c.r); }
    const cs = [[xa, ya], [xb, ya], [xa, yb], [xb, yb]].map(c => this.project([c[0], c[1], 0]));
    const x0 = clamp(Math.floor(Math.min(...cs.map(c => c[0]))) - 2, 0, w - 1), x1 = clamp(Math.ceil(Math.max(...cs.map(c => c[0]))) + 2, 0, w - 1);
    const y0 = clamp(Math.floor(Math.min(...cs.map(c => c[1]))) - 2, 0, h - 1), y1 = clamp(Math.ceil(Math.max(...cs.map(c => c[1]))) + 2, 0, h - 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const o = y * w + x; if (!this.isGround[o]) continue;
      const X = this.wx[o], Y = this.wy[o]; let cov = 0;
      for (const c of caps) {
        const vx = c.b[0] - c.a[0], vy = c.b[1] - c.a[1], L2 = vx * vx + vy * vy, px = X - c.a[0], py = Y - c.a[1];
        const t = L2 > 1e-9 ? clamp((px * vx + py * vy) / L2, 0, 1) : 0, d = Math.hypot(px - t * vx, py - t * vy);
        const v = clamp((c.r + 0.02 - d) / 0.04, 0, 1); if (v > cov) cov = v;
      }
      if (cov > 0) { const k = st * cov, tn = S.shadowTint; if (tn) { fr[o * 3] *= 1 - k * tn[0]; fr[o * 3 + 1] *= 1 - k * tn[1]; fr[o * 3 + 2] *= 1 - k * tn[2]; } else { const f = 1 - k; fr[o * 3] *= f; fr[o * 3 + 1] *= f; fr[o * 3 + 2] *= f * 1.01; } }
    }
  }
  frame(k) {
    const S = this.S, w = S.w, h = S.h, n = w * h, t = k / S.fps, fr = this.fr;
    this._bake(t);
    fr.set(this.ground);
    const pose0 = this._pose(t), presentX = pose0.com[0];
    const vis = presentX > -3.5 && presentX < 10;
    if (vis) {
      const m = Math.max(1, Math.min(3, Math.round(S.shutter * S.fps * 6)));
      const bb = { x0: 0, x1: 0, y0: 0, y1: 0 }, lay = { R: this.layR, G: this.layG, B: this.layB, A: this.layA };
      let ux0 = 1e9, uy0 = 1e9, ux1 = -1, uy1 = -1;
      const bbs = [];
      for (let s = 0; s < m; s++) {
        const ts = t + (m === 1 ? 0 : (s / (m - 1) - 0.5) * S.shutter);
        const pose = this._pose(ts), parts = this._parts(pose);
        if (s === 0 || m === 1) this._shadows(this._parts(pose0), fr);
        this._drawParts(parts, lay, bb);
        for (let y = bb.y0; y <= bb.y1; y++) for (let x = bb.x0; x <= bb.x1; x++) {
          const o = y * w + x;
          if (s === 0 || !bbs.length) { /* clear handled below */ }
        }
        bbs.push({ x0: bb.x0, x1: bb.x1, y0: bb.y0, y1: bb.y1, R: Float32Array.from(this._grab(lay.R, bb)), G: Float32Array.from(this._grab(lay.G, bb)), B: Float32Array.from(this._grab(lay.B, bb)), A: Float32Array.from(this._grab(lay.A, bb)) });
      }
      for (const b of bbs) {
        const bw = b.x1 - b.x0 + 1; let i = 0;
        for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++, i++) {
          const a = b.A[i] / m; if (a <= 0) continue; const o = y * w + x;
          fr[o * 3] = fr[o * 3] * (1 - a) + b.R[i] / m; fr[o * 3 + 1] = fr[o * 3 + 1] * (1 - a) + b.G[i] / m; fr[o * 3 + 2] = fr[o * 3 + 2] * (1 - a) + b.B[i] / m;
          // Korrektur: R/G/B sind bereits mit alpha gewichtet gespeichert
        }
      }
    }
    // Sand-Partikel
    const P = this.plan;
    if (S.spray && P.particles && t > P.tL && t < P.tL + 1.4) {
      for (const p of P.particles) {
        const tt = t - p.t0, z = p.vz * tt - 0.5 * 9.81 * tt * tt; if (z < 0) continue;
        const q = this.project([p.x + p.vx * tt, p.y + p.vy * tt, z]), r = Math.max(0.8, this.cam.f * p.r * 1.6 / q[2]);
        const x0 = Math.floor(q[0] - r - 1), x1 = Math.ceil(q[0] + r + 1), y0 = Math.floor(q[1] - r - 1), y1 = Math.ceil(q[1] + r + 1);
        for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
          const a = clamp(r - Math.hypot(x + 0.5 - q[0], y + 0.5 - q[1]) + 0.5, 0, 1) * 0.85, o = y * w + x;
          fr[o * 3] = fr[o * 3] * (1 - a) + S.sand[0] * 1.05 * a; fr[o * 3 + 1] = fr[o * 3 + 1] * (1 - a) + S.sand[1] * 1.05 * a; fr[o * 3 + 2] = fr[o * 3 + 2] * (1 - a) + S.sand[2] * 1.05 * a;
        }
      }
    }
    // leichte Unschärfe
    if (S.blur > 0) {
      const a = 0.22 * S.blur, tmp = this.tmp;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 3, l = x > 0 ? o - 3 : o, r = x < w - 1 ? o + 3 : o;
        tmp[o] = fr[o] * (1 - 2 * a) + a * (fr[l] + fr[r]); tmp[o + 1] = fr[o + 1] * (1 - 2 * a) + a * (fr[l + 1] + fr[r + 1]); tmp[o + 2] = fr[o + 2] * (1 - 2 * a) + a * (fr[l + 2] + fr[r + 2]);
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 3, u = y > 0 ? o - w * 3 : o, d = y < h - 1 ? o + w * 3 : o;
        fr[o] = tmp[o] * (1 - 2 * a) + a * (tmp[u] + tmp[d]); fr[o + 1] = tmp[o + 1] * (1 - 2 * a) + a * (tmp[u + 1] + tmp[d + 1]); fr[o + 2] = tmp[o + 2] * (1 - 2 * a) + a * (tmp[u + 2] + tmp[d + 2]);
      }
    }
    // Belichtung + Rauschen + Verschiebung
    const gain = 1 + S.lightDrift * Math.sin(2 * Math.PI * t / 7.3 + S.seed) + 0.004 * gauss(this.noiseRng);
    const nr = this.noiseRng, sd = S.noise / 0.577, out = this.out;
    let sx = S.shiftPx[0], sy = S.shiftPx[1];
    if (S.shakePx) { sx += S.shakePx * gauss(nr); sy += S.shakePx * gauss(nr); }
    const shifted = Math.abs(sx) > 1e-3 || Math.abs(sy) > 1e-3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = y * w + x, q = o * 4;
      let r, g, b;
      if (!shifted) { r = fr[o * 3]; g = fr[o * 3 + 1]; b = fr[o * 3 + 2]; }
      else {
        const px = clamp(x - sx, 0, w - 1.001), py = clamp(y - sy, 0, h - 1.001), x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, a = (y0 * w + x0) * 3;
        const f = (c) => (fr[a + c] * (1 - fx) + fr[a + 3 + c] * fx) * (1 - fy) + (fr[a + w * 3 + c] * (1 - fx) + fr[a + w * 3 + 3 + c] * fx) * fy;
        r = f(0); g = f(1); b = f(2);
      }
      const nz = () => (nr() + nr() + nr() + nr() - 2) * sd;
      out[q] = r * gain + nz(); out[q + 1] = g * gain + nz(); out[q + 2] = b * gain + nz(); out[q + 3] = 255;
    }
    return out;
  }
  _grab(arr, bb) {
    const w = this.S.w, res = [];
    for (let y = bb.y0; y <= bb.y1; y++) for (let x = bb.x0; x <= bb.x1; x++) res.push(arr[y * w + x]);
    return res;
  }
  /* Kalibrierpunkte (Wahrheit): Ecken des Klebeband-Rechtecks im Bild, Reihenfolge P1..P4. */
  calibration(clickSigmaPx, seed, withExtra) {
    const S = this.S, rng = mulberry32((seed || 1) * 977 + 3), y1 = S.rectY0, y2 = S.rectY0 + S.rectW;
    const world = [[0, y1], [0, y2], [S.rectL, y2], [S.rectL, y1]];
    if (withExtra) world.push([S.rectL / 2, y1], [S.rectL / 2, y2]);
    const img = world.map(p => { const q = this.project([p[0], p[1], 0]); return [q[0] - 0.5 + gauss(rng) * (clickSigmaPx || 0), q[1] - 0.5 + gauss(rng) * (clickSigmaPx || 0)]; });
    return { world, img };
  }
}
ZW.SynthScene = SynthScene; ZW.SYNTH_CAMS = CAMS; ZW.SYNTH_SANDS = SANDS;
if (typeof module !== 'undefined' && module.exports) module.exports = ZW;
})(typeof window !== 'undefined' ? window : globalThis);
