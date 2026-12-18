/* Automatische Erkennung der markierten Sprungzone (Rechteck aus schmalen Linien) in einem Standbild.
   Ridge-Filter -> Hough-Linien -> Segmente -> Vierecke -> Plausibilitätsprüfung mit bekannter Zonengröße. */
(function (root) {
'use strict';
const ZW = root.ZW || (root.ZW = {});
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function downscaleLuma(rgba, w, h, ds) {
  const W = Math.floor(w / ds), H = Math.floor(h / ds), out = new Float32Array(W * H), n = ds * ds;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let j = 0; j < ds; j++) { let o = ((y * ds + j) * w + x * ds) * 4; for (let i = 0; i < ds; i++, o += 4) s += 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]; }
    out[y * W + x] = s / n;
  }
  return { Y: out, W, H };
}
function gaussBlur(src, W, H, sg) {
  const r = Math.ceil(3 * sg), k = []; let sum = 0; for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * sg * sg)); k.push(v); sum += v; }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 0; for (let i = -r; i <= r; i++) a += k[i + r] * src[y * W + clamp(x + i, 0, W - 1)]; tmp[y * W + x] = a; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let a = 0; for (let i = -r; i <= r; i++) a += k[i + r] * tmp[clamp(y + i, 0, H - 1) * W + x]; out[y * W + x] = a; }
  return out;
}
function bil(a, W, H, x, y) {
  x = clamp(x, 0, W - 1.001); y = clamp(y, 0, H - 1.001);
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, o = y0 * W + x0;
  return (a[o] * (1 - fx) + a[o + 1] * fx) * (1 - fy) + (a[o + W] * (1 - fx) + a[o + W + 1] * fx) * fy;
}

/* Ridge-Punkte (hell oder dunkel, schmal): { x, y, s, tx, ty } mit Linienrichtung (tx,ty). */
function ridgePoints(Y, W, H) {
  const G = gaussBlur(Y, W, H, 1.3), S = new Float32Array(W * H), NX = new Float32Array(W * H), NY = new Float32Array(W * H);
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const o = y * W + x, c = G[o];
    const a = G[o + 1] - 2 * c + G[o - 1], d = G[o + W] - 2 * c + G[o - W], b = 0.25 * (G[o + W + 1] - G[o + W - 1] - G[o - W + 1] + G[o - W - 1]);
    const m = 0.5 * (a + d), q = Math.sqrt(0.25 * (a - d) * (a - d) + b * b), l1 = m - q, l2 = m + q;
    let s, ev;
    if (-l1 >= l2) { s = -l1; ev = l1; } else { s = l2; ev = l2; }
    if (s < 1.2) continue;
    // Eigenvektor zu ev (Querrichtung)
    let nx = b, ny = ev - a; const nl = Math.hypot(nx, ny);
    if (nl < 1e-9) { nx = 1; ny = 0; } else { nx /= nl; ny /= nl; }
    S[o] = ev === l1 ? s : -s; NX[o] = nx; NY[o] = ny;
  }
  const pts = [];
  for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
    const o = y * W + x, sv = S[o]; if (!sv) continue;
    const s = Math.abs(sv), nx = NX[o], ny = NY[o];
    const sp = Math.abs(bil(S, W, H, x + nx, y + ny)) * (Math.sign(bil(S, W, H, x + nx, y + ny)) === Math.sign(sv) ? 1 : 0);
    const sm = Math.abs(bil(S, W, H, x - nx, y - ny)) * (Math.sign(bil(S, W, H, x - nx, y - ny)) === Math.sign(sv) ? 1 : 0);
    if (s < sp || s < sm) continue;
    // Symmetrietest (unterdrückt Stufenkanten): Mitte gegen beide Seiten
    const c = bil(Y, W, H, x, y), lo = 0.5 * (bil(Y, W, H, x - 2.6 * nx, y - 2.6 * ny) + bil(Y, W, H, x - 3.6 * nx, y - 3.6 * ny)), hi = 0.5 * (bil(Y, W, H, x + 2.6 * nx, y + 2.6 * ny) + bil(Y, W, H, x + 3.6 * nx, y + 3.6 * ny));
    const sym = sv > 0 ? Math.min(c - lo, c - hi) : Math.min(lo - c, hi - c);
    if (sym < 5) continue;
    pts.push({ x, y, s: Math.min(sym, 60), tx: -ny, ty: nx });
  }
  return pts;
}

function houghLines(pts, W, H) {
  const diag = Math.hypot(W, H), nRho = Math.ceil(2 * diag) + 2, nTh = 180, acc = new Float32Array(nRho * nTh);
  const cs = new Float32Array(nTh), sn = new Float32Array(nTh);
  for (let t = 0; t < nTh; t++) { cs[t] = Math.cos(t * Math.PI / nTh); sn[t] = Math.sin(t * Math.PI / nTh); }
  for (const p of pts) {
    // Normalenwinkel der Linie = Richtung quer: n = (ty? ...) -> theta der Normalen
    let th = Math.atan2(p.tx, -p.ty); // Normale (−ty, tx) -> Winkel
    th = ((th % Math.PI) + Math.PI) % Math.PI; const t0 = Math.round(th * nTh / Math.PI);
    for (let dt = -5; dt <= 5; dt++) {
      const t = (t0 + dt + nTh) % nTh, rho = p.x * cs[t] + p.y * sn[t], ri = Math.round(rho + diag);
      acc[ri * nTh + t] += p.s * (1 - Math.abs(dt) / 7);
    }
  }
  const peaks = [];
  for (let r = 2; r < nRho - 2; r++) for (let t = 0; t < nTh; t++) {
    const v = acc[r * nTh + t]; if (v < 160) continue;
    let ok = true;
    for (let dr = -4; dr <= 4 && ok; dr++) for (let dt = -4; dt <= 4; dt++) {
      if (!dr && !dt) continue; const rr = r + dr, tt = t + dt;
      if (rr < 0 || rr >= nRho) continue;
      const t2 = (tt + nTh) % nTh, v2 = acc[rr * nTh + t2];
      if (v2 > v || (v2 === v && (dr < 0 || (dr === 0 && dt < 0)))) { ok = false; break; }
    }
    if (ok) peaks.push({ rho: r - diag, th: t * Math.PI / nTh, v });
  }
  peaks.sort((a, b) => b.v - a.v);
  return peaks.slice(0, 60);
}

/* Längster zusammenhängender Abschnitt der Ridge-Punkte entlang einer Linie. */
function segmentOf(line, pts) {
  const cx = Math.cos(line.th), sx = Math.sin(line.th), dx = -sx, dy = cx; // Richtung
  const on = [];
  for (const p of pts) { const dist = p.x * cx + p.y * sx - line.rho; if (Math.abs(dist) < 1.6) on.push({ t: p.x * dx + p.y * dy, s: p.s, p }); }
  if (on.length < 6) return null;
  on.sort((a, b) => a.t - b.t);
  let best = null, start = 0, wsum = on[0].s;
  for (let i = 1; i <= on.length; i++) {
    if (i === on.length || on[i].t - on[i - 1].t > 9) {
      const len = on[i - 1].t - on[start].t;
      if (!best || wsum > best.wsum) best = { t0: on[start].t, t1: on[i - 1].t, len, wsum, n: i - start };
      start = i; wsum = i < on.length ? on[i].s : 0;
    } else wsum += on[i].s;
  }
  if (!best || best.len < 8) return null;
  const base = [line.rho * cx, line.rho * sx];
  return { line, a: [base[0] + dx * best.t0, base[1] + dy * best.t0], b: [base[0] + dx * best.t1, base[1] + dy * best.t1], d: [dx, dy], len: best.len, wsum: best.wsum, n: best.n };
}
function e0(ends) { return ends.map(e => e.map(p => p.map(v => Math.round(v)).join(':')).join('/')).join('|'); }
function inter(s1, s2) {
  const a = s1.line, b = s2.line, det = Math.cos(a.th) * Math.sin(b.th) - Math.sin(a.th) * Math.cos(b.th);
  if (Math.abs(det) < 0.15) return null;
  const x = (a.rho * Math.sin(b.th) - b.rho * Math.sin(a.th)) / det, y = (Math.cos(a.th) * b.rho - Math.cos(b.th) * a.rho) / det;
  return [x, y];
}
function distToSeg(p, s) {
  // Abstand des Punktes entlang der Linie vom Segmentende (0, wenn innerhalb)
  const t = (p[0] - s.a[0]) * s.d[0] + (p[1] - s.a[1]) * s.d[1], len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  const tt = (p[0] - s.a[0]) * (s.b[0] - s.a[0]) / len + (p[1] - s.a[1]) * (s.b[1] - s.a[1]) / len;
  return tt < 0 ? -tt : tt > len ? tt - len : 0;
}
function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
function polyArea(q) { let a = 0; for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4]; a += p[0] * r[1] - r[0] * p[1]; } return Math.abs(a) / 2; }
function isConvex(q) { let s = 0; for (let i = 0; i < 4; i++) { const c = cross(q[i], q[(i + 1) % 4], q[(i + 2) % 4]); if (Math.abs(c) < 1) return false; const sg = c > 0 ? 1 : -1; if (!s) s = sg; else if (s !== sg) return false; } return true; }

/* Brennweitenschätzung aus der Zonen-Homographie (Bildmitte = Hauptpunkt, quadratische Pixel).
   Gibt zwei unabhängige Schätzungen von f; ihre Übereinstimmung prüft die angegebenen Maße L x W. */
function focalCheck(quad, L, Wd, w, h) {
  const world = [[0, 0], [0, Wd], [L, Wd], [L, 0]], cx = w / 2, cy = h / 2;
  const img = quad.map(p => [p[0] - cx, p[1] - cy]);
  const H = ZW.fitHomography(world, img); if (!H) return null; // Welt -> Bild (zentriert)
  const h1 = [H[0], H[3], H[6]], h2 = [H[1], H[4], H[7]];
  const d12 = h1[2] * h2[2];
  const f2a = Math.abs(d12) > 1e-9 * (Math.hypot(h1[0], h1[1]) * Math.hypot(h2[0], h2[1])) ? -(h1[0] * h2[0] + h1[1] * h2[1]) / d12 : NaN;
  const den = h2[2] * h2[2] - h1[2] * h1[2];
  const f2b = Math.abs(den) > 1e-12 ? ((h1[0] * h1[0] + h1[1] * h1[1]) - (h2[0] * h2[0] + h2[1] * h2[1])) / den : NaN;
  return { f2a, f2b, fa: f2a > 0 ? Math.sqrt(f2a) : NaN, fb: f2b > 0 ? Math.sqrt(f2b) : NaN };
}

function strengthAlong(SM, W, H, A, B) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(6, Math.floor(len / 2)); let sum = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = Math.round(A[0] + (B[0] - A[0]) * t), y = Math.round(A[1] + (B[1] - A[1]) * t); let m = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && SM[yy * W + xx] > m) m = SM[yy * W + xx]; }
    sum += m;
  }
  return Math.min(1, sum / n / 30);
}
function coverage(Mask, W, H, A, B) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(6, Math.floor(len / 2)); let hit = 0;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, x = A[0] + (B[0] - A[0]) * t, y = A[1] + (B[1] - A[1]) * t; let ok = false;
    for (let dy = -2; dy <= 2 && !ok; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = Math.round(x) + dx, yy = Math.round(y) + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && Mask[yy * W + xx]) { ok = true; break; } }
    if (ok) hit++;
  }
  return hit / n;
}

/* Bewertet alle vier Kanten ausgewogen. Eine sehr gute lange Kante darf eine fehlende kurze Kante nicht verdecken. */
function quadEdgeQuality(cov, str) {
  const edge = cov.map((v, i) => Math.max(0, Math.min(1, v)) * Math.max(0, Math.min(1, str[i])));
  const mean = edge.reduce((a, b) => a + b, 0) / 4;
  const weakest = Math.min(...edge);
  return 0.7 * mean + 0.3 * weakest;
}

/* Hauptfunktion. rgba: w*h*4. L,Wd: Zonenlänge/-breite in m. Liefert Kandidaten (beste zuerst). */
function detectZone(rgba, w, h, L, Wd, opt) {
  opt = opt || {};
  const ds = Math.max(1, Math.round(w / 700)), D = downscaleLuma(rgba, w, h, ds), W = D.W, H = D.H;
  const pts = ridgePoints(D.Y, W, H);
  if (pts.length < 40) return { ok: false, reason: 'keine Linien', cands: [] };
  const Mask = new Uint8Array(W * H), SM = new Float32Array(W * H); for (const p of pts) { Mask[p.y * W + p.x] = 1; SM[p.y * W + p.x] = p.s; }
  const lines = houghLines(pts, W, H), segs = [];
  for (const ln of lines) { const sg = segmentOf(ln, pts); if (sg) segs.push(sg); }
  // doppelte Segmente (fast gleiche Linie) zusammenführen: bereits durch NMS weitgehend vermieden
  const n = segs.length, corner = Array.from({ length: n }, () => new Array(n).fill(null));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const X = inter(segs[i], segs[j]); if (!X || X[0] < -0.2 * W || X[0] > 1.2 * W || X[1] < -0.2 * H || X[1] > 1.2 * H) continue;
    const di = distToSeg(X, segs[i]), dj = distToSeg(X, segs[j]);
    if (di <= Math.max(14, 0.18 * segs[i].len) && dj <= Math.max(14, 0.18 * segs[j].len)) corner[i][j] = corner[j][i] = X;
  }
  const cands = [], seen = new Set(); let rej = null;
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { if (b === a || !corner[a][b]) continue;
    for (let c = 0; c < n; c++) { if (c === a || c === b || !corner[b][c]) continue;
      for (let d = 0; d < n; d++) { if (d === a || d === b || d === c || !corner[c][d] || !corner[d][a]) continue;
        const key = [a, b, c, d].slice().sort().join(','); const q = [corner[a][b], corner[b][c], corner[c][d], corner[d][a]];
        if (!isConvex(q)) continue;
        const area = polyArea(q); if (area < 0.0025 * W * H) continue;
        const cov = [coverage(Mask, W, H, q[0], q[1]), coverage(Mask, W, H, q[1], q[2]), coverage(Mask, W, H, q[2], q[3]), coverage(Mask, W, H, q[3], q[0])];
        const mc = Math.min(...cov); if (!rej || mc > rej.mc) rej = { mc, cov, q, area };
        if (mc < 0.55) continue;
        const sl = [0, 1, 2, 3].map(i => Math.hypot(q[(i + 1) % 4][0] - q[i][0], q[(i + 1) % 4][1] - q[i][1]));
        const str = [0, 1, 2, 3].map(i => strengthAlong(SM, W, H, q[i], q[(i + 1) % 4]));
        const edgeQ = quadEdgeQuality(cov, str);
        const score = edgeQ * sl.reduce((a, b) => a + b, 0);
        cands.push({ q, cov, sl, area, score, edgeQ, key });
      } } }
  // Ergänzung: zwei lange, fast parallele Segmente; kurze Seiten dazwischen sind oft zu klein für die Liniensuche.
  // Fehlt eine kurze Seite, wird sie als Verbindung der Segmentenden angenommen (die Verfeinerung rastet sie später ein).
  const along = (sg, ref) => { const dot = sg.d[0] * ref.d[0] + sg.d[1] * ref.d[1]; return dot >= 0 ? { a: sg.a, b: sg.b } : { a: sg.b, b: sg.a }; };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const si = segs[i], sj = segs[j];
    if (si.len < 0.2 * W || sj.len < 0.2 * W) continue;
    if (Math.abs(si.d[0] * sj.d[1] - si.d[1] * sj.d[0]) > 0.2) continue;
    const ai = along(si, si), aj = along(sj, si), d = si.d;
    const tOf = (P, O) => (P[0] - O[0]) * d[0] + (P[1] - O[1]) * d[1];
    const O = ai.a, nrm = [-d[1], d[0]];
    const sep = Math.abs((aj.a[0] - O[0]) * nrm[0] + (aj.a[1] - O[1]) * nrm[1]);
    if (sep < 5 || sep > 0.45 * Math.max(si.len, sj.len)) continue;
    const pt = (sg, a, t) => { const t0 = tOf(a.a, O); return [a.a[0] + d[0] * (t - t0), a.a[1] + d[1] * (t - t0)]; };
    const t0 = Math.max(tOf(ai.a, O), tOf(aj.a, O)), t1 = Math.min(tOf(ai.b, O), tOf(aj.b, O));
    if (t1 - t0 < 0.2 * W) continue;
    const ends = [0, 1].map(e => {
      for (let k = 0; k < n; k++) { if (k === i || k === j) continue; const ci = corner[i][k], cj = corner[j][k]; if (!ci || !cj || segs[k].len > 0.5 * Math.max(si.len, sj.len)) continue;
        const tc = tOf(ci, O); if ((e === 0 && tc < t0 + 0.25 * (t1 - t0)) || (e === 1 && tc > t1 - 0.25 * (t1 - t0))) return [ci, cj]; }
      return [pt(si, ai, e ? t1 : t0), pt(sj, aj, e ? t1 : t0)];
    });
    const q = [ends[0][0], ends[1][0], ends[1][1], ends[0][1]]; // entlang Segment i, zurück entlang j
    if (!isConvex(q)) continue;
    const area = polyArea(q); if (area < 0.0025 * W * H) continue;
    const cov = [coverage(Mask, W, H, q[0], q[1]), coverage(Mask, W, H, q[1], q[2]), coverage(Mask, W, H, q[2], q[3]), coverage(Mask, W, H, q[3], q[0])];
    const sorted = cov.slice().sort((x, y) => x - y);
    if (sorted[1] < 0.55 || sorted[0] < 0.2) continue;
    const sl = [0, 1, 2, 3].map(k => Math.hypot(q[(k + 1) % 4][0] - q[k][0], q[(k + 1) % 4][1] - q[k][1]));
    const str = [0, 1, 2, 3].map(k => strengthAlong(SM, W, H, q[k], q[(k + 1) % 4]));
    const edgeQ = quadEdgeQuality(cov, str);
    cands.push({ q, cov, sl, area, score: 0.8 * edgeQ * sl.reduce((a, b) => a + b, 0), edgeQ, key: 'v' + i + ',' + j + ',' + e0(ends) });
  }
  // gleiche Vierecke (andere Startpunkte) entfernen
  cands.sort((x, y) => y.score - x.score);
  const uniq = [];
  for (const c of cands) { if (!uniq.some(u => u.key === c.key && Math.abs(u.area - c.area) < 1)) uniq.push(c); if (uniq.length >= 12) break; }
  // Plausibilität: Brennweite und Maße; bestimmt auch, welches Seitenpaar die lange Seite ist
  const out = [];
  for (const c of uniq) {
    let best = null;
    for (let g = 0; g < 2; g++) {
      // g=0: Seiten 0 und 2 sind die kurzen (Breite), 1 und 3 lang; g=1: umgekehrt
      const q = g === 0 ? c.q : [c.q[1], c.q[2], c.q[3], c.q[0]];
      const full = q.map(p => [p[0] * ds, p[1] * ds]);
      const fc = focalCheck(full, L, Wd, w, h);
      let pen = 0, fOk = true;
      if (fc) {
        const fs = [fc.fa, fc.fb].filter(v => isFinite(v));
        if (fs.length === 2) { const r = Math.max(fs[0], fs[1]) / Math.min(fs[0], fs[1]); pen += Math.max(0, r - 1.25) * 1.5; }
        for (const f of fs) { if (f < 0.35 * w || f > 4 * w) { pen += 1.5; fOk = false; } }
        if (!fs.length) pen += 0.3; // frontal, keine Prüfung möglich
      } else pen += 2;
      const sc = 1 - Math.min(1, pen);
      if (!best || sc > best.sc) best = { sc, g, full, fc, fOk };
    }
    const meanCov = c.cov.reduce((a, b) => a + b, 0) / 4;
    const minCov = Math.min(...c.cov);
    // Vier gleichmäßig erkennbare Seiten sind wertvoller als ein hoher Gesamtdurchschnitt.
    const edgeBalance = 0.65 * meanCov + 0.35 * minCov;
    const conf = Math.max(0, Math.min(1, 0.42 * edgeBalance + 0.58 * best.sc) * (best.fOk ? 1 : 0.5));
    out.push({ corners: best.full, group: best.g, cov: c.cov, minCov, edgeQ: c.edgeQ || 0, conf, score: c.score * (0.4 + 0.6 * best.sc), focal: best.fc, fPx: best.fc ? [best.fc.fa, best.fc.fb] : null, areaFrac: c.area / (W * H) });
  }
  out.sort((x, y) => y.score - x.score);
  return { ok: out.length > 0, cands: out, rej, segs: segs.map(g => ({ a: g.a, b: g.b, len: g.len, wsum: g.wsum })), nLines: lines.length, nSegs: segs.length, nPts: pts.length, ds };
}

/* Ecken so ordnen, dass Seite 0 (c0->c1) eine kurze Seite am Absprungende ist: X=0.
   takeoff: 'left' oder 'right' (Bildseite der Absprunglinie). Seite c1->c2 hat y2, c3->c0 hat y1 (nur Benennung). */
function orientQuad(corners, takeoff) {
  const c = corners.slice();
  // Seite 0 muss mittig am gewünschten Ende liegen
  const mx = i => 0.5 * (c[i][0] + c[(i + 1) % 4][0]);
  const want = takeoff === 'right' ? (mx(0) >= mx(2)) : (mx(0) <= mx(2));
  const q = want ? c : [c[2], c[3], c[0], c[1]];
  // c0 = nahe Ecke (größeres Bild-y) am Absprungende, c1 = ferne Ecke
  if (q[0][1] < q[1][1]) return [q[1], q[0], q[3], q[2]];
  return q;
}

/* Zonensuche mit Überprüfung: Jeder Kandidat wird an den Linien eingerastet (refineQuad). Nur Vierecke, bei denen alle vier
   Seiten sauber als Linie passen und die sich beim Einrasten kaum verschieben, gelten als gefunden. */
function findZone(rgba, w, h, L, Wd, takeoff, maxCand) {
  const det = detectZone(rgba, w, h, L, Wd);
  const Y = new Float32Array(w * h); for (let i = 0, o = 0; i < Y.length; i++, o += 4) Y[i] = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
  const res = [];
  for (const c of det.cands.slice(0, maxCand || 8)) {
    if (c.conf < 0.4) continue;
    const quad = orientQuad(c.corners, takeoff || 'left');
    let q; try { q = ZW.refineQuad(Y, w, h, quad, { tapSigma: 6 }); } catch (e) { continue; }
    if (!q || !q.allLines) continue;
    const shift = Math.max(...q.corners.map((p, k) => Math.hypot(p[0] - quad[k][0], p[1] - quad[k][1])));
    if (shift > 0.012 * w) continue;
    const fc = focalCheck(q.corners, L, Wd, w, h), fs = fc ? [fc.fa, fc.fb].filter(v => isFinite(v)) : [];
    const ratio = fs.length === 2 ? Math.max(fs[0], fs[1]) / Math.min(fs[0], fs[1]) : 1.2;
    res.push({ corners: q.corners, q, conf: c.conf, shift, nInl: q.nInl, rms: q.rms, focalRatio: ratio, detected: quad });
  }
  // Kontinuierliche Rangfolge: Konfidenz, Brennweiten-Konsistenz und tatsächliche Linienunterstützung.
  // So entscheidet nicht ein einzelner harter Grenzwert über die Reihenfolge.
  const maxInl = Math.max(1, ...res.map(x => Number.isFinite(x.nInl) ? x.nInl : 0));
  for (const x of res) {
    const focalQuality = Number.isFinite(x.focalRatio) ? 1 / Math.max(1, x.focalRatio) : 0.65;
    const supportQuality = Math.min(1, (Number.isFinite(x.nInl) ? x.nInl : 0) / maxInl);
    const shiftQuality = 1 / (1 + x.shift / Math.max(1, 0.004 * w));
    x.rankScore = 0.55 * x.conf + 0.2 * focalQuality + 0.15 * supportQuality + 0.1 * shiftQuality;
  }
  res.sort((a, b) => b.rankScore - a.rankScore);
  return { ok: res.length > 0, cands: res, nDetected: det.cands.length };
}
Object.assign(ZW, { detectZone, orientQuad, focalCheck, findZone });
if (typeof module !== 'undefined' && module.exports) module.exports = ZW;
})(typeof window !== 'undefined' ? window : globalThis);
