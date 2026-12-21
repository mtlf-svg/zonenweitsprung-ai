/* ATHREON measurement core: Geometrie, Sprung-Tracking, Abdruck-Erkennung, Unsicherheit.
   Reines JavaScript ohne Abhängigkeiten. Läuft im Browser und in Node. */
(function (root) {
'use strict';
const ZW = root.ZW || (root.ZW = {});

/* ------------------------------------------------------------------ Utils */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function median(arr) {
  const n = arr.length; if (!n) return NaN;
  const a = Float64Array.from(arr).sort();
  return n & 1 ? a[(n - 1) >> 1] : 0.5 * (a[n / 2 - 1] + a[n / 2]);
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function gauss(rng) {
  let u = 0; while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}
function bilin(src, w, h, x, y) {
  x = clamp(x, 0, w - 1.001); y = clamp(y, 0, h - 1.001);
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, o = y0 * w + x0;
  return (src[o] * (1 - fx) + src[o + 1] * fx) * (1 - fy) + (src[o + w] * (1 - fx) + src[o + w + 1] * fx) * fy;
}

/* ---------------------------------------------------------- Lineare Algebra */
function solveLinear(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i, m = Math.abs(A[i][i]);
    for (let r = i + 1; r < n; r++) { const v = Math.abs(A[r][i]); if (v > m) { m = v; p = r; } }
    if (m < 1e-12) return null;
    if (p !== i) { const t = A[i]; A[i] = A[p]; A[p] = t; const tb = b[i]; b[i] = b[p]; b[p] = tb; }
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i]; if (f === 0) continue;
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / A[i][i];
  }
  return x;
}
function mul3(A, B) {
  const C = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
  }
  return C;
}
function inv3(M) {
  const [a, b, c, d, e, f, g, h, i] = M;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-18) return null;
  const id = 1 / det;
  return Float64Array.from([A * id, -(b * i - c * h) * id, (b * f - c * e) * id,
    B * id, (a * i - c * g) * id, -(a * f - c * d) * id,
    C * id, -(a * h - b * g) * id, (a * e - b * d) * id]);
}
function applyH(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w, w];
}
function normT(pts) {
  let cx = 0, cy = 0; const n = pts.length;
  for (const p of pts) { cx += p[0]; cy += p[1]; }
  cx /= n; cy /= n;
  let d = 0; for (const p of pts) d += Math.hypot(p[0] - cx, p[1] - cy);
  d /= n; const s = d > 0 ? Math.SQRT2 / d : 1;
  return Float64Array.from([s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1]);
}
/* Homographie src -> dst (Kleinste Quadrate, >= 4 Punkte, normalisiert). */
function fitHomography(src, dst) {
  const n = src.length; if (n < 4 || dst.length !== n) return null;
  const Ts = normT(src), Td = normT(dst);
  const S = src.map(p => [Ts[0] * p[0] + Ts[2], Ts[4] * p[1] + Ts[5]]);
  const D = dst.map(p => [Td[0] * p[0] + Td[2], Td[4] * p[1] + Td[5]]);
  const ATA = Array.from({ length: 8 }, () => new Array(8).fill(0));
  const ATb = new Array(8).fill(0);
  const acc = (row, rhs) => {
    for (let i = 0; i < 8; i++) { ATb[i] += row[i] * rhs; for (let j = 0; j < 8; j++) ATA[i][j] += row[i] * row[j]; }
  };
  for (let k = 0; k < n; k++) {
    const [x, y] = S[k], [u, v] = D[k];
    acc([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    acc([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  }
  const h = solveLinear(ATA, ATb); if (!h) return null;
  const Hn = Float64Array.from([h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1]);
  const Tdi = inv3(Td); if (!Tdi) return null;
  const H = mul3(Tdi, mul3(Hn, Ts));
  if (Math.abs(H[8]) > 1e-14) for (let i = 0; i < 9; i++) H[i] /= H[8];
  return H;
}

/* ------------------------------------------------------------ Kalibrierung */
/* imgPts: Bildpunkte in Pixeln (Analyseauflösung), worldPts: [X,Y] in Metern. */
function makeCalibration(imgPts, worldPts, w, h, extra) {
  const H = fitHomography(imgPts, worldPts); if (!H) return null;
  const Hi = inv3(H); if (!Hi) return null;
  { // Vorzeichen so wählen, dass die Kalibrierpunkte vor der Kamera liegen (w > 0)
    const w0 = Hi[6] * worldPts[0][0] + Hi[7] * worldPts[0][1] + Hi[8];
    if (w0 < 0) for (let i = 0; i < 9; i++) Hi[i] = -Hi[i];
  }
  const resid = imgPts.map((p, k) => {
    const q = applyH(Hi, worldPts[k][0], worldPts[k][1]);
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  });
  const n = resid.length;
  const rms = imgPts.length > 4 ? Math.sqrt(resid.reduce((s, r) => s + r * r, 0) / n) : 0;
  return Object.assign({
    H, Hi, imgPts: imgPts.map(p => p.slice()), worldPts: worldPts.map(p => p.slice()), w, h,
    residPx: resid, rmsPx: rms, overdetermined: n > 4, clickSigmaPx: 1.2, xLine: 0, cov8: null, sigSys: 0.35
  }, extra || {});
}
function imgToWorld(cal, x, y) { const q = applyH(cal.H, x, y); return [q[0], q[1]]; }
function worldToImg(cal, X, Y) { const q = applyH(cal.Hi, X, Y); return [q[0], q[1]]; }
/* Meter pro Pixel (X- und Y-Richtung der Welt je Bildachse) an einer Bildposition. */
function localScale(cal, x, y) {
  const a = imgToWorld(cal, x - 0.5, y), b = imgToWorld(cal, x + 0.5, y);
  const c = imgToWorld(cal, x, y - 0.5), d = imgToWorld(cal, x, y + 0.5);
  return { dXdx: b[0] - a[0], dYdx: b[1] - a[1], dXdy: d[0] - c[0], dYdy: d[1] - c[1] };
}
function cholesky(A) {
  const n = A.length, Lm = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let sum = A[i][j]; for (let k = 0; k < j; k++) sum -= Lm[i][k] * Lm[j][k];
    if (i === j) { if (sum <= 1e-12) sum = 1e-12; Lm[i][j] = Math.sqrt(sum); } else Lm[i][j] = sum / Lm[j][j];
  }
  return Lm;
}
/* Monte-Carlo: Streuung der Weltposition durch Unsicherheit der Kalibrierung.
   Mit cal.cov8 (aus der Linienanpassung, 8 Ecken-Koordinaten) plus systematischem Anteil cal.sigSys, sonst unabhängige Klickfehler. */
function mcUncertainty(cal, queries, sigmaPx, n, seed) {
  const rng = mulberry32(seed || 12345); n = n || 150;
  const sx = queries.map(() => []), sy = queries.map(() => []);
  let Lc = null;
  if (cal.cov8 && cal.imgPts.length === 4) {
    const sys = (cal.sigSys || 0.35) ** 2, C = cal.cov8.map((r, i) => r.map((v, j) => v + (i === j ? sys : 0)));
    Lc = cholesky(C);
  }
  for (let t = 0; t < n; t++) {
    let pts;
    if (Lc) {
      const z = []; for (let i = 0; i < 8; i++) z.push(gauss(rng));
      pts = cal.imgPts.map((p, k) => { let dx = 0, dy = 0; for (let j = 0; j <= 2 * k; j++) dx += Lc[2 * k][j] * z[j]; for (let j = 0; j <= 2 * k + 1; j++) dy += Lc[2 * k + 1][j] * z[j]; return [p[0] + dx, p[1] + dy]; });
    } else pts = cal.imgPts.map((p, k) => { const sg = Array.isArray(sigmaPx) ? sigmaPx[k] : sigmaPx; return [p[0] + gauss(rng) * sg, p[1] + gauss(rng) * sg]; });
    const H = fitHomography(pts, cal.worldPts); if (!H) continue;
    queries.forEach((q, k) => { const r = applyH(H, q[0], q[1]); sx[k].push(r[0]); sy[k].push(r[1]); });
  }
  const sd = a => { if (a.length < 5) return NaN; const m = a.reduce((s, v) => s + v, 0) / a.length; return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1)); };
  return queries.map((_, k) => ({ sx: sd(sx[k]), sy: sd(sy[k]) }));
}
/* Kennzahlen für die Kalibrierungsanzeige. */
function calibrationReport(cal) {
  const xs = cal.worldPts.map(p => p[0]), ys = cal.worldPts.map(p => p[1]);
  const xmin = Math.min(...xs), xmax = Math.max(...xs), ymid = 0.5 * (Math.min(...ys) + Math.max(...ys));
  const probes = [];
  for (const f of [0.25, 0.5, 0.75, 1.0]) probes.push([xmin + f * (xmax - xmin), ymid]);
  const imgQ = probes.map(p => worldToImg(cal, p[0], p[1]));
  const mc = mcUncertainty(cal, imgQ, cal.clickSigmaPx, 150, 7);
  const sc = localScale(cal, imgQ[1][0], imgQ[1][1]);
  return {
    rmsPx: cal.rmsPx, overdetermined: cal.overdetermined,
    cmPerPx: Math.hypot(sc.dXdx, sc.dYdx) * 100,
    u95: probes.map((p, k) => ({ X: p[0], u95cm: 2 * mc[k].sx * 100 }))
  };
}

/* ------------------------------------------------------ Bild-Grundoperationen */
function boxBlur(src, w, h, r, dst, tmp) {
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = 0;
    for (let k = -r; k <= r; k++) s += src[o + clamp(k, 0, w - 1)];
    for (let x = 0; x < w; x++) {
      tmp[o + x] = s * inv;
      s += src[o + clamp(x + r + 1, 0, w - 1)] - src[o + clamp(x - r, 0, w - 1)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += tmp[clamp(k, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = s * inv;
      s += tmp[clamp(y + r + 1, 0, h - 1) * w + x] - tmp[clamp(y - r, 0, h - 1) * w + x];
    }
  }
  return dst;
}
// Gleitender Median über gültige Zellen (Fenster (2r+1)^2): folgt Stufen und Rampen (Schattenränder), ohne daraus Rauigkeit zu machen
function medBase(src, valid, w, h, r, out) {
  const win = new Float32Array((2 * r + 1) * (2 * r + 1)), need = Math.ceil(0.5 * win.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w + x; if (!valid[o]) { out[o] = 0; continue; }
    let k = 0;
    for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) for (let i = Math.max(0, x - r), q = j * w + i; i <= Math.min(w - 1, x + r); i++, q++) if (valid[q]) win[k++] = src[q];
    if (k < need) { out[o] = src[o]; continue; }
    const sub = win.subarray(0, k); sub.sort(); out[o] = sub[k >> 1];
  }
  return out;
}
function erode3(m, w, h, out) {
  out.fill(0);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const o = y * w + x;
    if (m[o] && m[o - 1] && m[o + 1] && m[o - w] && m[o + w] && m[o - w - 1] && m[o - w + 1] && m[o + w - 1] && m[o + w + 1]) out[o] = 1;
  }
  return out;
}
function dilate3(m, w, h, out) {
  out.fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w + x;
    if (m[o]) {
      for (let dy = -1; dy <= 1; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) { const xx = x + dx; if (xx >= 0 && xx < w) out[yy * w + xx] = 1; } }
    }
  }
  return out;
}
function labelCC(mask, w, h, conn8) {
  const lab = new Int32Array(w * h), parent = [0]; let next = 1;
  const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) { if (a < b) parent[b] = a; else parent[a] = b; } };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w + x; if (!mask[o]) continue;
    let l = 0;
    const tryN = nl => { if (nl > 0) { if (l === 0) l = nl; else if (nl !== l) uni(l, nl); } };
    if (x > 0) tryN(lab[o - 1]);
    if (y > 0) { tryN(lab[o - w]); if (conn8) { if (x > 0) tryN(lab[o - w - 1]); if (x < w - 1) tryN(lab[o - w + 1]); } }
    if (l === 0) { l = next++; parent[l] = l; }
    lab[o] = l;
  }
  const map = new Int32Array(next); let cnt = 0;
  for (let a = 1; a < next; a++) if (find(a) === a) map[a] = ++cnt;
  for (let a = 1; a < next; a++) map[a] = map[find(a)];
  const area = new Int32Array(cnt + 1), x0 = new Int32Array(cnt + 1).fill(1 << 30), y0 = new Int32Array(cnt + 1).fill(1 << 30),
    x1 = new Int32Array(cnt + 1).fill(-1), y1 = new Int32Array(cnt + 1).fill(-1), sx = new Float64Array(cnt + 1), sy = new Float64Array(cnt + 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * w + x; const l = lab[o]; if (!l) continue;
    const c = map[l]; lab[o] = c; area[c]++; sx[c] += x; sy[c] += y;
    if (x < x0[c]) x0[c] = x; if (x > x1[c]) x1[c] = x; if (y < y0[c]) y0[c] = y; if (y > y1[c]) y1[c] = y;
  }
  return { labels: lab, count: cnt, area, x0, y0, x1, y1, sx, sy };
}

/* ------------------------------------------------- Patch-Tracking (Kamerawackler) */
function extractPatches(Y, w, h, pts, half) {
  half = half || 14;
  return pts.map(p => {
    const cx = Math.round(p[0]), cy = Math.round(p[1]), s = 2 * half + 1, out = new Float32Array(s * s);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      out[j * s + i] = Y[clamp(cy - half + j, 0, h - 1) * w + clamp(cx - half + i, 0, w - 1)];
    }
    return { cx, cy, half, data: out };
  });
}
function nccAt(tpl, half, Y, w, h, cx, cy) {
  const s = 2 * half + 1; let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0; const n = s * s;
  for (let j = 0; j < s; j++) {
    const yy = clamp(cy - half + j, 0, h - 1) * w;
    for (let i = 0; i < s; i++) {
      const a = tpl[j * s + i], b = Y[yy + clamp(cx - half + i, 0, w - 1)];
      sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b;
    }
  }
  const va = saa - sa * sa / n, vb = sbb - sb * sb / n;
  if (va < 1e-6 || vb < 1e-6) return -1;
  return (sab - sa * sb / n) / Math.sqrt(va * vb);
}
/* Verschiebung (dx,dy) jedes Patches im Bild Y finden. */
function trackPatches(patches, Y, w, h, search) {
  search = search || 12;
  return patches.map(pt => {
    const half = pt.half, s = 2 * half + 1;
    let mean = 0, v = 0; for (let k = 0; k < pt.data.length; k++) mean += pt.data[k]; mean /= pt.data.length;
    for (let k = 0; k < pt.data.length; k++) v += (pt.data[k] - mean) * (pt.data[k] - mean);
    if (Math.sqrt(v / pt.data.length) < 4) return { ok: false, reason: 'flat' };
    const S = 2 * search + 1, grid = new Float32Array(S * S); let best = -2, bi = 0, bj = 0;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const c = nccAt(pt.data, half, Y, w, h, pt.cx + i - search, pt.cy + j - search);
      grid[j * S + i] = c; if (c > best) { best = c; bi = i; bj = j; }
    }
    if (best < 0.75) return { ok: false, reason: 'ncc', ncc: best };
    let second = -2;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      if (Math.abs(i - bi) <= 2 && Math.abs(j - bj) <= 2) continue;
      if (grid[j * S + i] > second) second = grid[j * S + i];
    }
    if (second > best - 0.04) return { ok: false, reason: 'ambiguous', ncc: best };
    const sub = (m, c, p) => { const d = m - 2 * c + p; return Math.abs(d) < 1e-9 ? 0 : clamp(0.5 * (m - p) / d, -0.5, 0.5); };
    const g = (i, j) => grid[clamp(j, 0, S - 1) * S + clamp(i, 0, S - 1)];
    const fx = sub(g(bi - 1, bj), g(bi, bj), g(bi + 1, bj)), fy = sub(g(bi, bj - 1), g(bi, bj), g(bi, bj + 1));
    return { ok: true, dx: bi - search + fx, dy: bj - search + fy, ncc: best };
  });
}
function summarizeShift(res) {
  const ok = res.filter(r => r.ok);
  if (!ok.length) return { n: 0, dx: 0, dy: 0, spread: 0 };
  const dx = median(ok.map(r => r.dx)), dy = median(ok.map(r => r.dy));
  const spread = Math.max(...ok.map(r => Math.hypot(r.dx - dx, r.dy - dy)));
  return { n: ok.length, dx, dy, spread };
}

/* ------------------------------------------------------------ Sprung-Ereignisse */
/* Läuferspur als Gerade im Bild (Füße am Boden). Flugphase = Abhebung von dieser Geraden. */
function laneBaseline(xs, ys, personH) {
  const n = xs.length; if (n < 8) return null;
  let xmin = 1e9, xmax = -1e9; for (const x of xs) { if (x < xmin) xmin = x; if (x > xmax) xmax = x; }
  const span = xmax - xmin; if (span < 8) return null;
  const rng = mulberry32(7), tol = 0.04 * personH; let best = null;
  for (let it = 0; it < 240; it++) {
    const i = (rng() * n) | 0, j = (rng() * n) | 0; if (Math.abs(xs[i] - xs[j]) < 0.15 * span) continue;
    const b = (ys[j] - ys[i]) / (xs[j] - xs[i]), a = ys[i] - b * xs[i]; if (Math.abs(b) > 1.6) continue;
    let c = 0; for (let k = 0; k < n; k++) if (Math.abs(ys[k] - (a + b * xs[k])) < tol) c++;
    if (!best || c > best.c) best = { a, b, c };
  }
  if (!best) return null;
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let k = 0; k < n; k++) if (Math.abs(ys[k] - (best.a + best.b * xs[k])) < 1.5 * tol) { sw++; sx += xs[k]; sy += ys[k]; sxx += xs[k] * xs[k]; sxy += xs[k] * ys[k]; }
  const den = sw * sxx - sx * sx; if (sw < 6 || Math.abs(den) < 1e-9) return best;
  const bb = (sw * sxy - sx * sy) / den; return { a: (sy - bb * sx) / sw, b: bb, c: best.c };
}
function flightsFromElev(e, n, personH, peakFrac) {
  const thrOn = 0.07 * personH, thrPeak = (peakFrac || 0.14) * personH, list = [];
  for (let k = 0; k < n;) {
    if (e[k] > thrOn) {
      let j = k, peak = 0, pk = k;
      while (j < n && e[j] > thrOn) { if (e[j] > peak) { peak = e[j]; pk = j; } j++; }
      if (peak >= thrPeak && j - k >= 3) list.push({ s: k, e: j - 1, peak, pk });
      k = j;
    } else k++;
  }
  return list;
}
/* Zweites Merkmal: der Läufer kommt nach schneller Annäherung abrupt zum Stehen (Landung im Sand).
   Unabhängig von der Kamerahöhe, in der die Abhebung der Füße im Bild nur klein ist. */
function stopEvent(xb, idx, fps, personH) {
  const n = xb.length; if (n < 8) return null;
  const sp = new Float64Array(n), sm = new Float64Array(n);
  for (let k = 0; k < n; k++) { const a = Math.max(0, k - 2), b = Math.min(n - 1, k + 2); sp[k] = Math.abs(xb[b] - xb[a]) / Math.max(1, idx[b] - idx[a]); }
  for (let k = 0; k < n; k++) { const t = []; for (let j = Math.max(0, k - 2); j <= Math.min(n - 1, k + 2); j++) t.push(sp[j]); t.sort((x, y) => x - y); sm[k] = t[t.length >> 1]; }
  let kp = 0; for (let k = 1; k < n; k++) if (sm[k] > sm[kp]) kp = k;
  const vp = sm[kp]; if (vp < 0.6 * personH / fps) return null;
  const need = Math.max(3, Math.round(0.2 * fps));
  for (let k = kp; k < n; k++) {
    if (sm[k] >= 0.25 * vp) continue;
    let ok = true, last = Math.min(n, k + need); if (n - k < 2) ok = false;
    for (let j = k; j < last; j++) if (sm[j] > 0.35 * vp) { ok = false; break; }
    if (ok) return { k, kLand: Math.max(kp, k - 2), kp, vp };
  }
  return null;
}
/* tr: Liste {present,y1,footX,...} je Frame. Liefert Absprung/Scheitel/Landung als Track-Indizes. */
function detectEvents(tr, fps, personH) {
  const idx = []; for (let i = 0; i < tr.length; i++) if (tr[i].present) idx.push(i);
  const n = idx.length; if (n < 6) return null;
  const yb = new Float64Array(n), xb = new Float64Array(n);
  for (let k = 0; k < n; k++) { yb[k] = tr[idx[k]].y1; xb[k] = tr[idx[k]].footX; }
  const ys = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const a = yb[Math.max(0, k - 1)], b = yb[k], c = yb[Math.min(n - 1, k + 1)];
    ys[k] = a + b + c - Math.max(a, b, c) - Math.min(a, b, c);
  }
  // A: Abhebung gegenüber lokalem Maximum links und rechts
  const W = Math.max(6, Math.round(0.7 * fps)), eA = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let l = -1e9, r = -1e9;
    for (let j = Math.max(0, k - W); j <= k; j++) if (ys[j] > l) l = ys[j];
    for (let j = k; j <= Math.min(n - 1, k + W); j++) if (ys[j] > r) r = ys[j];
    eA[k] = Math.min(l, r) - ys[k];
  }
  // B: Abhebung gegenüber der Läuferspur (Gerade im Bild), unabhängig von Kamerarichtung
  const ln = laneBaseline(Array.from(xb), Array.from(ys), personH), eB = new Float64Array(n);
  if (ln) for (let k = 0; k < n; k++) eB[k] = (ln.a + ln.b * xb[k]) - ys[k];
  const landOf = (f, e) => { let kl = f.e + 1; for (let k = f.pk; k < n; k++) if (e[k] <= 0.035 * personH) { kl = k; break; } return Math.min(kl, n - 1); };
  const LA = flightsFromElev(eA, n, personH, 0.08).map(f => Object.assign(f, { which: 'A', kl: landOf(f, eA) }));
  const LB = ln ? flightsFromElev(eB, n, personH, 0.08).map(f => Object.assign(f, { which: 'B', kl: landOf(f, eB) })) : [];
  const all = LA.concat(LB), st = stopEvent(xb, idx, fps, personH), thrStrong = 0.14 * personH;
  // Flüge nach dem Stehenbleiben können nicht der Sprung sein (Aufstehen, Weggehen, Geisterbild des Abdrucks)
  const cand = st ? all.filter(f => f.s <= st.k) : all.filter(f => f.peak >= thrStrong);
  let pool = cand.filter(f => f.peak >= thrStrong), evidence = 'flight';
  if (!pool.length && st) { // nur schwache Abhebung: sie muss zum Stehenbleiben passen
    pool = cand.filter(f => f.kl >= st.kLand - Math.round(0.35 * fps) && f.kl <= st.kLand + Math.round(0.2 * fps));
  }
  let use = null, e = eA, which = 'A';
  if (pool.length) {
    const best = Math.max(...pool.map(f => f.peak));
    const strong = pool.filter(f => f.peak >= 0.5 * best).sort((a, b) => a.s - b.s);
    const f0 = strong[0], ov = strong.filter(f => f.s <= f0.e && f.e >= f0.s);
    const bA = ov.filter(f => f.which === 'A').sort((a, b) => b.peak - a.peak)[0], bB = ov.filter(f => f.which === 'B').sort((a, b) => b.peak - a.peak)[0];
    use = bA && bB ? (bB.peak > bA.peak * 1.15 ? bB : bA) : (bA || bB);
    which = use.which; e = which === 'B' ? eB : eA;
    if (use.peak < thrStrong) evidence = 'weakFlight';
  }
  const candsOut = all.map(f => ({ w: f.which, s: idx[f.s], e: idx[f.e], pk: idx[f.pk], peak: +f.peak.toFixed(1) }));
  const stopOut = st ? { iStop: idx[st.k], iLand: idx[st.kLand], vp: +st.vp.toFixed(2) } : null;
  if (!use) {
    if (!st) return { found: false, idx, elev: eA, cands: candsOut };
    // keine Flugphase erkennbar, aber schneller Lauf mit abruptem Stopp: nur Näherung
    const kl = st.kLand, ks = Math.max(0, kl - Math.round(0.5 * fps));
    return { found: true, evidence: 'stop', idx, elev: eA, which: 'S', cands: candsOut, stop: stopOut,
      iTakeoff: idx[ks], iApex: idx[Math.round((ks + kl) / 2)], iLanding: idx[kl], iStart: idx[0], peakElev: 0, flightFrames: kl - ks };
  }
  let kl = landOf(use, e);
  // Zwei unabhängige Landezeitpunkte (Ende der Abhebung, Stehenbleiben): der frühere zählt. Zu früh ist harmlos (Füße noch hinter dem Landepunkt),
  // zu spät führt zu späteren Fußspuren (Aufstehen, Weggehen) als vermeintlicher Landung.
  if (st && Math.abs(kl - st.kLand) <= Math.round(0.35 * fps)) kl = Math.min(kl, st.kLand);
  // Absprung: letzter Zeitpunkt vor dem Scheitel, an dem die Abhebung noch unter der halben Einschaltschwelle liegt
  let ks = use.s; while (ks > 0 && e[ks - 1] > 0.035 * personH) ks--;
  return {
    found: true, evidence, idx, elev: e, which, cands: candsOut, stop: stopOut,
    iTakeoff: idx[ks], iApex: idx[use.pk], iLanding: idx[kl], iStart: idx[0], peakElev: use.peak,
    flightFrames: kl - ks
  };
}

/* -------------------------------------------------------------- Abdruck-Suche */
function findImprint(p) {
  const res = p.res, nx = Math.ceil((p.x1 - p.x0) / res), ny = Math.ceil((p.y1 - p.y0) / res), n = nx * ny;
  const L = new Float32Array(n), Lb = new Float32Array(n), valid = new Uint8Array(n), Uc = p.Ud ? new Float32Array(n) : null; let occl = 0, nOut = 0, shadowSuppressed = 0;
  const Hi = p.Hi, w = p.w, h = p.h, dx = p.shift[0], dy = p.shift[1];
  for (let j = 0; j < ny; j++) {
    const Y = p.y0 + (j + 0.5) * res;
    for (let i = 0; i < nx; i++) {
      const X = p.x0 + (i + 0.5) * res, ww = Hi[6] * X + Hi[7] * Y + Hi[8];
      if (ww <= 1e-9) { nOut++; continue; }
      const px = (Hi[0] * X + Hi[1] * Y + Hi[2]) / ww, py = (Hi[3] * X + Hi[4] * Y + Hi[5]) / ww;
      const qx = px + dx, qy = py + dy;
      if (px < 2 || py < 2 || px > w - 3 || py > h - 3 || qx < 2 || qy < 2 || qx > w - 3 || qy > h - 3) { nOut++; continue; }
      const o = j * nx + i;
      if (p.excl && p.excl[((qy | 0) >> 1) * p.exW + ((qx | 0) >> 1)]) { occl++; continue; }
      Lb[o] = Math.log(bilin(p.Yb, w, h, px, py) + 10);
      L[o] = Math.log(bilin(p.Ya, w, h, qx, qy) + 10) - Lb[o];
      if (Uc) Uc[o] = bilin(p.Ud, w, h, qx, qy);
      // Bewegte Schatten verändern sich zwischen freien Nachher-Frames;
      // ein echter Sandabdruck bleibt im registrierten Bodenbereich dagegen stabil.
      if (p.temporal && L[o] < -0.015 && bilin(p.temporal, w, h, qx, qy) > (p.shadowMotionThr || 14)) {
        valid[o] = 0; shadowSuppressed++; continue;
      }
      valid[o] = 1;
    }
  }
  const r1 = Math.max(6, Math.round(0.45 / res)), tmpA = new Float32Array(n), tmpB = new Float32Array(n);
  const num = new Float32Array(n), den = new Float32Array(n), bn = new Float32Array(n), bd = new Float32Array(n), Ls = new Float32Array(n);
  const smooth = wt => {
    for (let o = 0; o < n; o++) { num[o] = L[o] * wt[o]; den[o] = wt[o]; }
    boxBlur(num, nx, ny, r1, bn, tmpA); boxBlur(den, nx, ny, r1, bd, tmpB);
    for (let o = 0; o < n; o++) Ls[o] = bd[o] > 1e-3 ? bn[o] / bd[o] : 0;
  };
  const wt = new Float32Array(n);
  for (let o = 0; o < n; o++) wt[o] = valid[o];
  smooth(wt);
  const D = new Float32Array(n), vals = [];
  for (let o = 0; o < n; o++) if (valid[o]) { D[o] = Math.abs(L[o] - Ls[o]); if ((o & 3) === 0) vals.push(D[o]); }
  if (vals.length < 200) return { ok: false, reason: 'novalid', nx, ny };
  const s1 = 1.4826 * median(vals);
  const cut1 = Math.max(3.5 * s1, 0.02);
  for (let o = 0; o < n; o++) wt[o] = valid[o] && D[o] < cut1 ? 1 : 0;
  smooth(wt);
  vals.length = 0;
  for (let o = 0; o < n; o++) if (valid[o]) { D[o] = Math.abs(L[o] - Ls[o]); }
  // leichte Glättung des Differenzbildes (3x3)
  boxBlur(D, nx, ny, 1, bn, tmpA);
  for (let o = 0; o < n; o++) if (valid[o]) { D[o] = bn[o]; if ((o & 3) === 0) vals.push(D[o]); }
  const sigma = 1.4826 * median(vals);
  const thr = Math.max(p.kSigma * sigma, p.minAbs);
  let mask = new Uint8Array(n);
  for (let o = 0; o < n; o++) mask[o] = valid[o] && D[o] > thr ? 1 : 0;
  const m2 = new Uint8Array(n); erode3(mask, nx, ny, m2); dilate3(m2, nx, ny, mask);
  // Sandstruktur-Karten: Hochpass (Kantenlänge ca. 7 Zellen) des Log-Verhältnisses nachher/vorher (Hf) und des Vorher-Bildes (HfB).
  const bn2 = new Float32Array(n), bd2 = new Float32Array(n), bb2 = new Float32Array(n), t2 = new Float32Array(n), Hf = new Float32Array(n), HfB = new Float32Array(n); let refS = 0, texCellsRemoved = 0;
  {
    const hn = new Float32Array(n), hd = new Float32Array(n), hb = new Float32Array(n);
    for (let o = 0; o < n; o++) { hn[o] = valid[o] ? L[o] : 0; hd[o] = valid[o]; hb[o] = valid[o] ? Lb[o] : 0; }
    boxBlur(hn, nx, ny, 3, bn2, t2); boxBlur(hd, nx, ny, 3, bd2, t2); boxBlur(hb, nx, ny, 3, bb2, t2);
    const dm = new Uint8Array(n), dm2 = new Uint8Array(n); dilate3(mask, nx, ny, dm); dilate3(dm, nx, ny, dm2); const refv = [];
    const mL = new Float32Array(n), mB = new Float32Array(n); medBase(L, valid, nx, ny, 3, mL); medBase(Lb, valid, nx, ny, 3, mB);
    for (let o = 0; o < n; o++) if (valid[o] && bd2[o] > 0.3) { Hf[o] = L[o] - mL[o]; HfB[o] = Lb[o] - mB[o]; if (!dm2[o] && (o & 3) === 0) refv.push(Math.abs(Hf[o])); }
    refS = refv.length > 200 ? 1.4826 * median(refv) : 0;
    // Zellen-Ebene: Wo die Sandstruktur im Vorher-Bild klar sichtbar ist, aber nachher fast unverändert (nur abgedunkelt) bleibt,
    // ist es Schatten, auch wenn er am Abdruck klebt. Diese Zellen verlassen die Maske. Ränder (Halbschatten) bleiben, werden aber
    // durch das Öffnen als dünne Streifen entfernt.
    if (!p.noTexCells && refS > 0) {
      const q1 = new Float32Array(n), q2 = new Float32Array(n), a1 = new Float32Array(n), a2 = new Float32Array(n), rm = new Uint8Array(n), thr2 = 6.25 * refS * refS;
      for (let o = 0; o < n; o++) if (valid[o] && bd2[o] > 0.3) { q1[o] = Hf[o] * Hf[o]; q2[o] = HfB[o] * HfB[o]; }
      boxBlur(q1, nx, ny, 4, a1, t2); boxBlur(q2, nx, ny, 4, a2, t2);
      for (let o = 0; o < n; o++) if (mask[o] && a2[o] > thr2 && a1[o] < 0.25 * a2[o]) { rm[o] = 1; texCellsRemoved++; }
      if (texCellsRemoved) { for (let o = 0; o < n; o++) if (rm[o]) mask[o] = 0; const m3 = new Uint8Array(n); erode3(mask, nx, ny, m3); dilate3(m3, nx, ny, mask); }
    }
  }
  const cc = labelCC(mask, nx, ny, true), cellCm2 = (res * 100) * (res * 100), comps = [];
  const colCounts = [];
  for (let c = 1; c <= cc.count; c++) {
    const area = cc.area[c] * cellCm2; if (area < p.minAreaCm2) continue;
    comps.push({ id: c, cells: cc.area[c], areaCm2: area, ix0: cc.x0[c], ix1: cc.x1[c], iy0: cc.y0[c], iy1: cc.y1[c],
      cx: p.x0 + (cc.sx[c] / cc.area[c] + 0.5) * res, cy: p.y0 + (cc.sy[c] / cc.area[c] + 0.5) * res });
  }
  // Form-Plausibilitätsprüfung (aus deinen GitHub-Änderungen übernommen): Ein Fußabdruck ist ein begrenzter, kompakter
  // Bodenkontakt. Große, flächige oder extrem langgezogene Flächen (Schattenkanten) werden als "ungewöhnlich geformt" markiert.
  // finish() lässt sie weg, solange ein normal geformter Kandidat zu den Füßen aus dem Video passt. Sonst bleiben sie im Rennen
  // (z. B. großer Abdruck einer Sitzlandung), damit die echte Landung nicht verloren geht.
  let shadowShapeSuppressed = 0;
  if (!p.noShapeFilter) for (let k = comps.length - 1; k >= 0; k--) {
    const c = comps[k];
    const spanX = (c.ix1 - c.ix0 + 1) * res * 100;
    const spanY = (c.iy1 - c.iy0 + 1) * res * 100;
    const longSide = Math.max(spanX, spanY), shortSide = Math.max(1, Math.min(spanX, spanY));
    const aspect = longSide / shortSide;
    const footprintLike = c.areaCm2 <= 700 && longSide <= 65 && shortSide >= 3 && aspect <= 5.5;
    if (!footprintLike) { c.shapeOdd = true; shadowShapeSuppressed++; }
  }
  // Sandstruktur je Fläche (Karten Hf, HfB und Referenz refS stehen weiter oben): Ein Abdruck verschiebt Körner, die Textur ändert
  // sich; ein Schatten dunkelt nur ab (Textur bleibt, höchstens schwächer). Dient als Beleg, nicht als alleiniges Urteil.
  {
    const e1 = new Uint8Array(n), e2 = new Uint8Array(n), e3 = new Uint8Array(n); erode3(mask, nx, ny, e1); erode3(e1, nx, ny, e2); erode3(e2, nx, ny, e3); // nur tiefes Inneres, Ränder (Halbschatten, Kanten) zählen nicht
    for (const c of comps) {
      const av = [], avB = []; let sAB = 0, sAA = 0, sBB = 0;
      for (let j = Math.max(c.iy0, 1); j <= Math.min(c.iy1, ny - 2); j++) for (let i = Math.max(c.ix0, 1); i <= Math.min(c.ix1, nx - 2); i++) {
        const o = j * nx + i; if (cc.labels[o] !== c.id || !e3[o] || !valid[o] || bd2[o] <= 0.3) continue;
        av.push(Math.abs(Hf[o])); avB.push(Math.abs(HfB[o])); { const ha = Hf[o] + HfB[o]; sAB += ha * HfB[o]; sAA += ha * ha; sBB += HfB[o] * HfB[o]; }
      }
      c.texN = av.length; c.texR = av.length >= 25 && refS > 0 ? 1.4826 * median(av) / refS : null;
      c.rho = av.length >= 60 && sAA > 0 && sBB > 0 ? sAB / Math.sqrt(sAA * sBB) : null; // Vorher/Nachher-Textur gleich (Schatten) oder neu gemischt (Abdruck)?
      c.texB = avB.length >= 25 ? 1.4826 * median(avB) : null; c.texVis = c.texB != null && refS > 0 ? c.texB / refS : null; c.texRel = c.texB ? 1.4826 * median(av) / c.texB : null;
      // Prüfbar nur, wenn die Sandstruktur im Vorher-Bild klar über dem Rauschen liegt (sonst unscharf/verwackelt/zu fern: kein Urteil).
      // glatt = beide Merkmale sprechen für reine Abdunkelung (Rauigkeit klein UND im Verhältnis zur Sandstruktur klein); darf verworfen werden.
      // verdächtig = nur ein Merkmal spricht dafür; führt nie zum Verwerfen, nur zur Warnung.
      c.texOk = c.texVis != null && c.texVis >= 2.5 && c.texN >= 100 && c.texR != null && c.texRel != null && c.rho != null;
      c.smooth = c.texOk && c.texR < 2.2 && c.texRel < 0.5;
      c.suspect = c.texOk && c.texVis >= 3 && !c.smooth && (c.texRel < 0.6 || c.rho > 0.8);
    }
  }
  for (const c of comps) {
    const cols = new Int32Array(nx); let sumD = 0, sumU = 0, sumL = 0;
    for (let j = c.iy0; j <= c.iy1; j++) for (let i = c.ix0; i <= c.ix1; i++) {
      const o = j * nx + i; if (cc.labels[o] === c.id) { cols[i]++; sumD += D[o]; sumL += L[o]; if (Uc) sumU += Uc[o]; }
    }
    c.uMean = Uc ? sumU / c.cells : 0; c.lMean = sumL / c.cells;
    let acc = 0, ic = c.ix0; const lim = Math.max(1, 0.015 * c.cells);
    for (let i = c.ix0; i <= c.ix1; i++) { acc += cols[i]; if (acc >= lim) { ic = i; break; } }
    c.minX = p.x0 + ic * res; c.maxX = p.x0 + (c.ix1 + 1) * res;
    c.minY = p.y0 + c.iy0 * res; c.maxY = p.y0 + (c.iy1 + 1) * res;
    // Y an der nahen Kante
    let sy = 0, sn = 0;
    for (let j = c.iy0; j <= c.iy1; j++) for (let i = ic; i <= Math.min(c.ix1, ic + 3); i++) { if (cc.labels[j * nx + i] === c.id) { sy += j; sn++; } }
    c.yAtMin = p.y0 + ((sn ? sy / sn : (c.iy0 + c.iy1) / 2) + 0.5) * res;
    c.snr = (sumD / c.cells) / Math.max(sigma, 1e-4);
    c.contrast = sumD / c.cells;
  }
  /* Schattenflächen: sehr große, stark abgedunkelte Flächen, auffallend dunkler als die übrigen Flächen, oder bläulich abgedunkelte Flächen
     (Schatten im Himmelslicht wird bläulicher, ein Sandabdruck dagegen nie). Ein Abdruck wird nur bei Flächen ab Fußgröße so bewertet. */
  for (const c of comps) {
    const others = comps.filter(o => o !== c && o.areaCm2 < 1500).map(o => o.contrast).sort((a, b) => a - b), medO = others.length ? others[others.length >> 1] : 0;
    const big = c.areaCm2 > 2200 && c.contrast > 0.22 && c.lMean < 0;
    const dark = c.areaCm2 > 600 && c.contrast > 0.30 && c.lMean < 0 && medO > 0 && c.contrast > 2 * medO;
    const blue = Uc && c.areaCm2 > 600 && c.contrast > 0.18 && c.lMean < -0.15 && c.uMean > 0.07;
    c.shadowLike = !!(big || dark || blue); c.shadowWhy = big ? 'gross' : dark ? 'dunkel' : blue ? 'blau' : '';
  }
  return { ok: true, nx, ny, x0: p.x0, y0: p.y0, res, mask, labels: cc.labels, comps, sigma, thr, validFrac: vals.length * 4 / n, occludedCells: occl, outCells: nOut, nCells: n, texCellsRemoved, shadowSuppressed, shadowShapeSuppressed };
}

/* ------------------------------------------------ Eckpunkt-Verfeinerung (Unterpixel) */
/* Sucht um (x0,y0) die stärkste Ecke (Harris) und verfeinert sie wie cornerSubPix. Y: Luminanz, w*h. */
function refineCorner(Y, w, h, x0, y0, opt) {
  opt = opt || {};
  const R = opt.search || Math.max(8, Math.round(w / 60)), win = opt.win || Math.max(5, Math.round(w / 100));
  const half = R + win + 3, xa = Math.max(2, Math.round(x0) - half), xb = Math.min(w - 3, Math.round(x0) + half);
  const ya = Math.max(2, Math.round(y0) - half), yb = Math.min(h - 3, Math.round(y0) + half);
  if (xb - xa < 8 || yb - ya < 8) return { ok: false, x: x0, y: y0, quality: 0 };
  const gw = xb - xa + 1, gh = yb - ya + 1, gx = new Float32Array(gw * gh), gy = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const x = xa + i, y = ya + j, o = y * w + x;
    gx[j * gw + i] = (Y[o + 1] - Y[o - 1]) * 0.5; gy[j * gw + i] = (Y[o + w] - Y[o - w]) * 0.5;
  }
  // Harris mit 5x5-Summe
  let best = -1, bx = Math.round(x0), by = Math.round(y0);
  for (let y = Math.round(y0) - R; y <= Math.round(y0) + R; y++) for (let x = Math.round(x0) - R; x <= Math.round(x0) + R; x++) {
    if (Math.hypot(x - x0, y - y0) > R) continue;
    let a = 0, b = 0, c = 0;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const ii = x + i - xa, jj = y + j - ya; if (ii < 0 || jj < 0 || ii >= gw || jj >= gh) continue;
      const u = gx[jj * gw + ii], v = gy[jj * gw + ii]; a += u * u; b += u * v; c += v * v;
    }
    const tr = a + c, det = a * c - b * b, hr = det - 0.04 * tr * tr;
    // Bevorzugt Nähe zum Antippen
    const wgt = 1 / (1 + 0.02 * ((x - x0) ** 2 + (y - y0) ** 2) / (R * R) * 25);
    const sc = hr * wgt;
    if (sc > best) { best = sc; bx = x; by = y; }
  }
  let qx = bx, qy = by, sig = win * 0.6, qual = 0, moved = 0;
  for (let it = 0; it < 40; it++) {
    let A = 0, B = 0, C = 0, bx_ = 0, by_ = 0, ws = 0;
    for (let j = -win; j <= win; j++) for (let i = -win; i <= win; i++) {
      const px = qx + i, py = qy + j; if (px < 2 || py < 2 || px > w - 3 || py > h - 3) continue;
      const gxv = (bilin(Y, w, h, px + 1, py) - bilin(Y, w, h, px - 1, py)) * 0.5;
      const gyv = (bilin(Y, w, h, px, py + 1) - bilin(Y, w, h, px, py - 1)) * 0.5;
      const wt = Math.exp(-(i * i + j * j) / (2 * sig * sig));
      const a = gxv * gxv * wt, b = gxv * gyv * wt, c = gyv * gyv * wt;
      A += a; B += b; C += c; bx_ += a * px + b * py; by_ += b * px + c * py; ws += wt;
    }
    const det = A * C - B * B; if (ws === 0 || Math.abs(det) < 1e-9) break;
    const nx = (C * bx_ - B * by_) / det, ny = (A * by_ - B * bx_) / det;
    const tr = A + C, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det)); qual = (tr / 2 - disc) / ws; // kleiner Eigenwert je Gewicht
    const dx = nx - qx, dy = ny - qy; qx = nx; qy = ny;
    if (Math.hypot(qx - bx, qy - by) > win + 2) { qx = bx; qy = by; break; }
    if (dx * dx + dy * dy < 1e-5) break;
  }
  moved = Math.hypot(qx - x0, qy - y0);
  return { ok: qual > 4 && moved <= R + win, x: qx, y: qy, quality: qual, moved };
}

/* ------------------------------------------------------ Linien-Verfeinerung (Viereck) */
/* Linienpunkte entlang P0->P1: je Querschnitt der Ort der schmalen Markierung (hell/dunkel).
   Linienmaß = Mitte gegen beide Seiten (min), dadurch zählen Stufenkanten (Sand/Rasen) nicht. */
function ridgePeaks(Y, w, h, P0, P1, o) {
  const L = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), d = [(P1[0] - P0[0]) / L, (P1[1] - P0[1]) / L], nn = [-d[1], d[0]];
  const t0 = 0.08 * L, t1 = 0.92 * L, spacing = Math.max(1.5, L / 160), nS = Math.max(6, Math.floor((t1 - t0) / spacing));
  const widths = o.widths || [1.2, 2.4, 4.5], S = o.S, st = o.st, pol = o.pol || 0, center = o.center || (() => 0), centroid = !!o.centroid;
  const maxW = widths[widths.length - 1], padS = Math.ceil((maxW * 3.2) / st) + 2;
  const M = Math.round(2 * S / st) + 1, tot = M + 2 * padS, prof = new Float32Array(tot), cum = new Float64Array(tot + 1);
  const rP = new Float32Array(M), rN = new Float32Array(M), wP = new Uint8Array(M), wN = new Uint8Array(M), out = [];
  for (let k = 0; k < nS; k++) {
    const t = t0 + (t1 - t0) * k / (nS - 1), c = center(t), bx = P0[0] + d[0] * t, by = P0[1] + d[1] * t;
    for (let m = 0; m < tot; m++) {
      const sOff = c - S + (m - padS) * st; let v = 0;
      for (let q = -1; q <= 1; q++) v += bilin(Y, w, h, bx + nn[0] * sOff + d[0] * q, by + nn[1] * sOff + d[1] * q);
      prof[m] = v / 3; cum[m + 1] = cum[m] + prof[m];
    }
    const mean = (i0, i1) => (cum[i1 + 1] - cum[i0]) / (i1 - i0 + 1);
    for (let m = 0; m < M; m++) {
      const mc = m + padS; let bP = 0, bN = 0, iP = 0, iN = 0;
      for (let wi = 0; wi < widths.length; wi++) {
        const wd = widths[wi], hc = Math.max(1, Math.round(wd / (2 * st))), g0 = Math.round(wd * 0.9 / st) + hc, g1 = g0 + Math.max(2, Math.round(wd * 1.3 / st));
        if (mc - g1 < 0 || mc + g1 >= tot) continue;
        const cc = mean(mc - hc, mc + hc), lo = mean(mc - g1, mc - g0), hi = mean(mc + g0, mc + g1);
        const rp = Math.min(cc - lo, cc - hi), rn = Math.min(lo - cc, hi - cc);
        if (rp > bP) { bP = rp; iP = wi; } if (rn > bN) { bN = rn; iN = wi; }
      }
      rP[m] = bP; rN[m] = bN; wP[m] = iP; wN[m] = iN;
    }
    let bi = -1, bv = 0, sg = 0;
    for (let m = 1; m < M - 1; m++) {
      if (pol >= 0 && rP[m] > bv && rP[m] >= rP[m - 1] && rP[m] >= rP[m + 1]) { bv = rP[m]; bi = m; sg = 1; }
      if (pol <= 0 && rN[m] > bv && rN[m] >= rN[m - 1] && rN[m] >= rN[m + 1]) { bv = rN[m]; bi = m; sg = -1; }
    }
    if (bi < 1 || bv < (o.minStr || 4)) continue;
    const rr = sg > 0 ? rP : rN, m0 = rr[bi - 1], m1 = rr[bi], m2 = rr[bi + 1], den = m0 - 2 * m1 + m2;
    let pos = bi + (Math.abs(den) < 1e-9 ? 0 : clamp(0.5 * (m0 - m2) / den, -0.5, 0.5));
    if (centroid) {
      // Linienmitte = Mitte zwischen steigender und fallender Kante (robust neben Stufenkanten, z. B. Laufbahn/Sand)
      const wd = widths[sg > 0 ? wP[bi] : wN[bi]], mc = bi + padS, R = Math.max(4, Math.round(Math.max(wd * 1.3, 2.0) / st));
      const sm = Math.max(1, Math.round(0.6 / st)), lo = mc - R - sm - 1, hi = mc + R + sm + 1;
      if (lo >= 1 && hi < tot - 1) {
        const sv = i => { let a = 0, n = 0; for (let j = -sm; j <= sm; j++) { a += prof[i + j]; n++; } return a / n; };
        const dv = i => (sv(i + 1) - sv(i - 1)) / (2 * st);
        let iL = -1, vL = 0, iR = -1, vR = 0;
        for (let i = mc - R; i <= mc; i++) { const v = sg * dv(i); if (v > vL) { vL = v; iL = i; } }
        for (let i = mc; i <= mc + R; i++) { const v = -sg * dv(i); if (v > vR) { vR = v; iR = i; } }
        if (iL > 0 && iR > iL && vL > 1.2 && vR > 1.2) {
          const refine = (i, sgn) => { const m0 = sgn * dv(i - 1), m1 = sgn * dv(i), m2 = sgn * dv(i + 1), dn = m0 - 2 * m1 + m2; return i + (Math.abs(dn) < 1e-9 ? 0 : clamp(0.5 * (m0 - m2) / dn, -0.5, 0.5)); };
          const eL = refine(iL, sg), eR = refine(iR, -sg);
          if (eR - eL < 1.6 * wd / st + 3) pos = 0.5 * (eL + eR) - padS;
        }
      }
    }
    const s = c - S + pos * st;
    out.push({ t, s, str: bv, sg, x: bx + nn[0] * s, y: by + nn[1] * s });
  }
  return out;
}
function lsqLine(pts, wf) {
  let sw = 0, st = 0, ss = 0, stt = 0, sts = 0;
  for (const p of pts) { const wt = wf(p); sw += wt; st += wt * p.t; ss += wt * p.s; stt += wt * p.t * p.t; sts += wt * p.t * p.s; }
  const den = sw * stt - st * st; if (Math.abs(den) < 1e-9) return null;
  const b = (sw * sts - st * ss) / den; return { a: (ss - b * st) / sw, b };
}
/* Grobe Linie einer Seite (RANSAC über beide Polaritäten). */
function fitSideLine(Y, w, h, P0, P1, opt) {
  opt = opt || {};
  const L = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]); if (L < 8) return { ok: false };
  const d = [(P1[0] - P0[0]) / L, (P1[1] - P0[1]) / L], nn = [-d[1], d[0]];
  const S1 = opt.search || Math.max(10, Math.round(0.02 * w));
  const tapErr = opt.tapErr || 10, bmax = Math.min(1.5, 2 * tapErr / L + 0.04);
  const ransac = pk => {
    const rng = mulberry32(4242); let best = null;
    for (let it = 0; it < 160; it++) {
      const i = (rng() * pk.length) | 0, j = (rng() * pk.length) | 0; if (Math.abs(pk[i].t - pk[j].t) < 0.15 * L) continue;
      const b = (pk[j].s - pk[i].s) / (pk[j].t - pk[i].t), a = pk[i].s - b * pk[i].t; let sc = 0;
      if (Math.abs(b) > bmax || Math.abs(a) > S1 || Math.abs(a + b * L) > S1) continue;
      for (const p of pk) if (Math.abs(p.s - (a + b * p.t)) < 1.0) sc += Math.min(p.str, 60);
      if (!best || sc > best.sc) best = { a, b, sc };
    }
    return best;
  };
  let best = null, pol = 0, pk = [];
  for (const pp of [1, -1]) {
    const cand = ridgePeaks(Y, w, h, P0, P1, { S: S1, st: 0.5, pol: pp, widths: opt.widths }); if (cand.length < 6) continue;
    const bs = ransac(cand); if (bs && (!best || bs.sc > best.sc)) { best = bs; pol = pp; pk = cand; }
  }
  if (!best) return { ok: false };
  let ln = { a: best.a, b: best.b };
  { const inl = pk.filter(p => Math.abs(p.s - (ln.a + ln.b * p.t)) < 1.2); const f = inl.length >= 4 ? lsqLine(inl, () => 1) : null; if (f) ln = f; }
  const nS = Math.max(6, Math.floor((0.84 * L) / Math.max(1.5, L / 160)));
  let p2 = pk;
  for (let pass = 0; pass < 2; pass++) {
    p2 = ridgePeaks(Y, w, h, P0, P1, { S: pass ? 1.8 : 3, st: 0.2, pol, widths: opt.widths, center: t => ln.a + ln.b * t, centroid: true });
    if (p2.length < 6) break;
    let cur = ln;
    for (let it = 0; it < 6; it++) {
      const ar = p2.map(p => Math.abs(p.s - (cur.a + cur.b * p.t))).sort((x, y) => x - y), sc = Math.max(0.25, 4.685 * 1.4826 * ar[ar.length >> 1]);
      const f = lsqLine(p2, p => { const u = (p.s - (cur.a + cur.b * p.t)) / sc; return Math.abs(u) < 1 ? (1 - u * u) * (1 - u * u) : 0; });
      if (!f) break; cur = f;
    }
    ln = cur;
  }
  const res = p2.map(p => p.s - (ln.a + ln.b * p.t)), good = p2.filter((p, i) => Math.abs(res[i]) < 0.7);
  const rms = Math.sqrt(good.reduce((a, p) => a + (p.s - (ln.a + ln.b * p.t)) ** 2, 0) / Math.max(1, good.length));
  return { ok: good.length >= 0.55 * nS && good.length >= 6, a: ln.a, b: ln.b, rms, inl: good.length, n: nS, inlFrac: good.length / nS, strength: good.reduce((a, p) => a + p.str, 0) / Math.max(1, good.length), d, nn, P0, L, pol, pts: good.map(p => [p.x, p.y]) };
}
function sideToImgLine(sd) { const q0 = [sd.P0[0] + sd.nn[0] * sd.a, sd.P0[1] + sd.nn[1] * sd.a], q1 = [sd.P0[0] + sd.d[0] * sd.L + sd.nn[0] * (sd.a + sd.b * sd.L), sd.P0[1] + sd.d[1] * sd.L + sd.nn[1] * (sd.a + sd.b * sd.L)]; return [q0, q1]; }
function intersectLines(l1, l2) {
  const hh = (p, q) => [p[1] - q[1], q[0] - p[0], p[0] * q[1] - p[1] * q[0]];
  const a = hh(l1[0], l1[1]), b = hh(l2[0], l2[1]);
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(z) < 1e-12) return null; return [x / z, y / z];
}
function solveSym(A, b) { return solveLinear(A.map(r => r.slice()), b.slice()); }
function invSym(A) {
  const n = A.length, out = [];
  for (let j = 0; j < n; j++) { const e = new Array(n).fill(0); e[j] = 1; const c = solveLinear(A.map(r => r.slice()), e); if (!c) return null; out.push(c); }
  return out; // Spalten; symmetrisch
}
/* Viereck (Ecken c0..c3 im Kreis) direkt an Linienpunkte anpassen. sidePts[i]: Punkte der Seite c_i->c_{i+1}. */
function gnQuad(init, sidePts, tapSigma, lineSigma, iters) {
  let th = []; for (const c of init) th.push(c[0], c[1]);
  const prior = init.slice(), n = 4;
  const dist = (th, i, p) => {
    const ax = th[2 * i], ay = th[2 * i + 1], bx = th[2 * ((i + 1) % n)], by = th[2 * ((i + 1) % n) + 1], ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey) || 1e-9;
    return ((p[0] - ax) * ey - (p[1] - ay) * ex) / l;
  };
  let rho = lineSigma; const wScale = () => 1 / (rho * rho), wPrior = 1 / (tapSigma * tapSigma);
  const evalAll = (t) => { const r = []; for (let i = 0; i < n; i++) for (const p of sidePts[i]) r.push(dist(t, i, p)); return r; };
  let H = null;
  for (let it = 0; it < (iters || 12); it++) {
    // robuste Gewichte (Tukey) aus aktuellen Residuen
    const r0 = evalAll(th), ar = r0.map(Math.abs).sort((a, b) => a - b), sc = Math.max(0.3, 4.685 * 1.4826 * (ar[ar.length >> 1] || 0.2));
    const wt = r0.map(v => { const u = v / sc; return Math.abs(u) < 1 ? (1 - u * u) * (1 - u * u) : 0; });
    const A = Array.from({ length: 8 }, () => new Array(8).fill(0)), g = new Array(8).fill(0);
    let k = 0; const eps = 1e-3;
    for (let i = 0; i < n; i++) {
      // Nur die 4 beteiligten Parameter einer Seite ändern die Distanz (Ecke i und i+1)
      const idx = [2 * i, 2 * i + 1, 2 * ((i + 1) % n), 2 * ((i + 1) % n) + 1];
      for (const p of sidePts[i]) {
        const wk = wt[k] * wScale(), r = r0[k]; k++; if (wk === 0) continue;
        const J = idx.map(j => { const t2 = th.slice(); t2[j] += eps; return (dist(t2, i, p) - r) / eps; });
        for (let a = 0; a < 4; a++) { g[idx[a]] += wk * J[a] * r; for (let b = 0; b < 4; b++) A[idx[a]][idx[b]] += wk * J[a] * J[b]; }
      }
    }
    for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) { const j = 2 * i + c, r = th[j] - prior[i][c]; A[j][j] += wPrior; g[j] += wPrior * r; }
    const dlt = solveSym(A, g.map(v => -v)); if (!dlt) break;
    let mx = 0; for (let j = 0; j < 8; j++) { th[j] += dlt[j]; mx = Math.max(mx, Math.abs(dlt[j])); }
    H = A; if (mx < 1e-4) break;
  }
  // Endwerte: Residuen und Kovarianz
  const r = evalAll(th), ar = r.map(Math.abs).sort((a, b) => a - b), medAbs = ar.length ? ar[ar.length >> 1] : 0;
  const inl = r.filter(v => Math.abs(v) < 0.8), rms = Math.sqrt(inl.reduce((a, v) => a + v * v, 0) / Math.max(1, inl.length));
  return { corners: [0, 1, 2, 3].map(i => [th[2 * i], th[2 * i + 1]]), rms, medAbs, nPts: r.length, nInl: inl.length, info: H };
}
/* Vier angetippte Ecken (im Kreis) -> verfeinerte Ecken, Kovarianz, Qualität. */
function refineQuad(Y, w, h, taps, opt) {
  opt = opt || {}; const n = 4, tapSigma = opt.tapSigma || 8, lineSigma = opt.lineSigma || 0.25;
  const sides = []; for (let i = 0; i < n; i++) sides.push(fitSideLine(Y, w, h, taps[i], taps[(i + 1) % n], opt));
  const okSides = sides.filter(s => s.ok).length;
  // Startecken: Linienschnitte, sonst Tipp
  const lines = sides.map(sd => sd.ok ? sideToImgLine(sd) : null);
  let init = taps.map((t, i) => {
    const A = lines[(i + n - 1) % n], B = lines[i];
    if (A && B) { const c = intersectLines(A, B); if (c && Math.hypot(c[0] - t[0], c[1] - t[1]) < 0.08 * w) return c; }
    return t.slice();
  });
  let sidePts = sides.map(sd => sd.ok ? sd.pts : []);
  let fit = gnQuad(init, sidePts, tapSigma, lineSigma, 15);
  // zweiter Durchgang: Linienpunkte neu entlang der angepassten Seiten suchen
  for (let pass = 0; pass < 2 && okSides >= 2; pass++) {
    const c = fit.corners, pts2 = [];
    for (let i = 0; i < n; i++) {
      if (!sides[i].ok) { pts2.push([]); continue; }
      const P0 = c[i], P1 = c[(i + 1) % n];
      const pk = ridgePeaks(Y, w, h, P0, P1, { S: 2.2, st: 0.2, pol: sides[i].pol, widths: opt.widths, centroid: true });
      pts2.push(pk.map(p => [p.x, p.y]));
    }
    fit = gnQuad(c, pts2, tapSigma, lineSigma, 15); sidePts = pts2;
  }
  // Kovarianz der 8 Ecken-Parameter (stat.) aus der Informationsmatrix, skaliert mit der tatsächlichen Streuung
  const infoInv = fit.info ? invSym(fit.info) : null;
  const sc = Math.max(1, (Math.max(fit.rms, lineSigma) / lineSigma) ** 2);
  const cov = infoInv ? infoInv.map(r => r.map(v => v * sc)) : null;
  const sig = [0, 1, 2, 3].map(i => cov ? Math.sqrt(Math.max(0, 0.5 * (cov[2 * i][2 * i] + cov[2 * i + 1][2 * i + 1]))) : null);
  const status = fit.corners.map((c, i) => sig[i] !== null && sig[i] < 1.2 && okSides >= 3 ? 'line' : 'tap');
  return { corners: fit.corners, cov, sigma: sig, status, sides, okSides, rms: fit.rms, nPts: fit.nPts, nInl: fit.nInl, allLines: okSides === 4 && status.every(s => s === 'line'), lineSigma };
}

/* ---------------------------------------------------------------- Analyzer */
class Analyzer {
  constructor(cal, opts) {
    this.cal0 = cal; this.cal = cal;
    this.o = Object.assign({ fps: 30, nBg: 8, ring: 18, mode: 'first', refPatches: null, maxSec: 45 }, opts || {});
    this.n = 0; this.w = 0; this.h = 0; this.ready = false;
    this.bgBuf = []; this.track = []; this.ring = []; this.near = []; this.notes = [];
    this.live = { landed: false, quiet: 0, jumped: false };
  }
  _alloc(w, h) {
    this.w = w; this.h = h; this.tw = w >> 1; this.th = h >> 1;
    const t = this.tw * this.th;
    this.F = { Y: new Float32Array(t), Cr: new Float32Array(t), Cb: new Float32Array(t) };
    this.mask = new Uint8Array(t); this.m2 = new Uint8Array(t); this.m3 = new Uint8Array(t);
    this.minArea = Math.max(60, Math.round(0.0016 * t));
  }
  _feat(rgba, F) {
    const w = this.w, tw = this.tw, th = this.th;
    for (let y = 0; y < th; y++) {
      const i0 = 2 * y * w * 4, i1 = (2 * y + 1) * w * 4;
      for (let x = 0; x < tw; x++) {
        const a = i0 + 8 * x, b = i1 + 8 * x;
        const r = (rgba[a] + rgba[a + 4] + rgba[b] + rgba[b + 4]) * 0.25;
        const g = (rgba[a + 1] + rgba[a + 5] + rgba[b + 1] + rgba[b + 5]) * 0.25;
        const bl = (rgba[a + 2] + rgba[a + 6] + rgba[b + 2] + rgba[b + 6]) * 0.25;
        const Y = 0.299 * r + 0.587 * g + 0.114 * bl, o = y * tw + x;
        F.Y[o] = Y; F.Cr[o] = r - Y; F.Cb[o] = bl - Y;
      }
    }
  }
  _lumaFull(rgba, out) {
    const n = this.w * this.h;
    for (let i = 0, o = 0; i < n; i++, o += 4) out[i] = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
    return out;
  }
  _makeBg() {
    const K = this.bgBuf.length, w = this.w, h = this.h, N = w * h;
    const bg = new Uint8ClampedArray(N * 4), v = new Float64Array(K);
    for (let p = 0; p < N; p++) {
      for (let c = 0; c < 3; c++) {
        for (let k = 0; k < K; k++) {
          const x = this.bgBuf[k][p * 4 + c]; let j = k - 1;
          while (j >= 0 && v[j] > x) { v[j + 1] = v[j]; j--; }
          v[j + 1] = x;
        }
        bg[p * 4 + c] = K & 1 ? v[(K - 1) >> 1] : 0.5 * (v[K / 2 - 1] + v[K / 2]);
      }
      bg[p * 4 + 3] = 255;
    }
    this.bgRGBA = bg;
    this.bgF = { Y: new Float32Array(this.tw * this.th), Cr: new Float32Array(this.tw * this.th), Cb: new Float32Array(this.tw * this.th) };
    this._feat(bg, this.bgF);
    // zeitliches Rauschen
    const t = this.tw * this.th, sY = [], sC = [], Fk = this.bgBuf.map(f => { const F = { Y: new Float32Array(t), Cr: new Float32Array(t), Cb: new Float32Array(t) }; this._feat(f, F); return F; });
    for (let o = 0; o < t; o += 5) {
      let m = 0, mc = 0; for (let k = 0; k < K; k++) { m += Fk[k].Y[o]; mc += Fk[k].Cr[o]; }
      m /= K; mc /= K; let vv = 0, vc = 0;
      for (let k = 0; k < K; k++) { vv += (Fk[k].Y[o] - m) ** 2; vc += (Fk[k].Cr[o] - mc) ** 2; }
      sY.push(Math.sqrt(vv / K)); sC.push(Math.sqrt(vc / K));
    }
    this.noiseY = median(sY); this.noiseC = median(sC);
    this.thrY = Math.max(14, 5 * this.noiseY); this.thrC = Math.max(13, 5 * this.noiseC);
    // Bewegung im Referenzbild?
    let moving = 0;
    for (const F of Fk) {
      this.F = F; this._fg(F, this.mask, true);
      let c = 0; for (let o = 0; o < t; o++) c += this.mask[o]; if (c / t > 0.012) moving++;
    }
    this.F = { Y: new Float32Array(t), Cr: new Float32Array(t), Cb: new Float32Array(t) };
    this.bgMoving = moving;
    if (moving >= 2) this.notes.push({ level: 'warn', text: 'Im Referenzbild (Anfang der Aufnahme) war schon Bewegung. Aufnahme mit leerer Grube beginnen.' });
    this.bgY = this._lumaFull(bg, new Float32Array(N));
    this.bgBuf = null;
    this._adjustCal(); this._groundMask(); if (this.o.noTintShadow) this.gOK = null;
    this.ready = true;
  }
  _adjustCal() {
    const cal = this.cal0, o = this.o;
    this.camShift = { n: 0, dx: 0, dy: 0, spread: 0, tracked: false };
    if (!o.refPatches || !o.refPatches.length) { this.cal = cal; return; }
    const res = trackPatches(o.refPatches, this.bgY, this.w, this.h, o.refSearch || 14);
    const s = summarizeShift(res); this.camShift = Object.assign(s, { tracked: true, total: res.length });
    if (s.n >= 2 && (Math.abs(s.dx) > 0.4 || Math.abs(s.dy) > 0.4)) {
      const pts = cal.imgPts.map((p, k) => res[k] && res[k].ok ? [p[0] + res[k].dx, p[1] + res[k].dy] : [p[0] + s.dx, p[1] + s.dy]);
      const c2 = makeCalibration(pts, cal.worldPts, cal.w, cal.h, { clickSigmaPx: cal.clickSigmaPx, xLine: cal.xLine, cov8: cal.cov8, sigSys: cal.sigSys });
      if (c2) this.cal = c2;
    } else this.cal = cal;
    if (s.n === 0) this.notes.push({ level: 'info', text: 'Kamera-Verschiebung gegenüber der Kalibrierung konnte nicht geprüft werden (keine Referenzpunkte sichtbar).' });
    else if (Math.hypot(s.dx, s.dy) > 3) this.notes.push({ level: 'warn', text: 'Die Kamera hat sich seit der Kalibrierung um ca. ' + Math.hypot(s.dx, s.dy).toFixed(0) + ' Pixel bewegt. Es wurde korrigiert; bei großer Verschiebung bitte neu kalibrieren.' });
  }
  /* Bildpunkte, die auf dem Boden rund um Spur und Grube liegen (Rückprojektion auf die Bodenebene). Nur dort kann ein Schatten liegen:
     Körperteile über etwa 0,5 m Höhe landen bei der Rückprojektion weit außerhalb der Spur und gelten nie als Schatten. */
  _groundMask() {
    const cal = this.cal, tw = this.tw, th = this.th, H = cal.H, g = this.gOK = new Uint8Array(tw * th);
    const xs = cal.worldPts.map(p => p[0]), ys = cal.worldPts.map(p => p[1]);
    const X0 = Math.min(...xs) - 6, X1 = Math.max(...xs) + 6, Y0 = Math.min(...ys) - 2.6, Y1 = Math.max(...ys) + 2.6;
    const c = applyH(H, cal.imgPts.reduce((a, p) => a + p[0], 0) / 4, cal.imgPts.reduce((a, p) => a + p[1], 0) / 4);
    const wc = H[6] * (cal.imgPts.reduce((a, p) => a + p[0], 0) / 4) + H[7] * (cal.imgPts.reduce((a, p) => a + p[1], 0) / 4) + H[8];
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const px = 2 * x + 1, py = 2 * y + 1, w = H[6] * px + H[7] * py + H[8];
      if (w * wc <= 0 || Math.abs(w) < 1e-9) continue;
      const X = (H[0] * px + H[1] * py + H[2]) / w, Y = (H[3] * px + H[4] * py + H[5]) / w;
      if (X >= X0 && X <= X1 && Y >= Y0 && Y <= Y1) g[y * tw + x] = 1;
    }
  }
  _fg(F, mask, noMorph) {
    const bg = this.bgF, tw = this.tw, th = this.th, t = tw * th;
    const ratios = [];
    for (let y = 3; y < th; y += 7) for (let x = 3; x < tw; x += 7) { const o = y * tw + x; if (bg.Y[o] > 30) ratios.push(F.Y[o] / bg.Y[o]); }
    const g = clamp(ratios.length ? median(ratios) : 1, 0.6, 1.6), ig = 1 / g;
    const tY = this.thrY, tC = this.thrC;
    if (!this._tc) { this._tc = new Uint8Array(t); this._tv = new Float32Array(t); }
    const tc = this._tc, tv = this._tv, hist = new Int32Array(40); let nCand = 0; tc.fill(0);
    for (let o = 0; o < t; o++) {
      const by = bg.Y[o], dY = F.Y[o] * ig - by;
      const dCr = F.Cr[o] * ig - bg.Cr[o], dCb = F.Cb[o] * ig - bg.Cb[o];
      const dC = Math.sqrt(dCr * dCr + dCb * dCb);
      let fg = Math.abs(dY) > tY || dC > tC;
      if (fg && dY < 0) {
        // Schatten: dunkler, aber gleiche Farbart (normiert auf Helligkeit). Die erlaubte Farbverschiebung wächst mit der Abdunkelung
        // (bei kräftigen Farben, z. B. roter Anlauf, ändert sich die Farbe in absoluten Werten stärker).
        const ratio = (F.Y[o] * ig) / Math.max(by, 1);
        if (ratio > 0.3 && ratio < 0.97) {
          const yy = Math.max(F.Y[o] * ig, 1), bc = Math.hypot(bg.Cr[o], bg.Cb[o]);
          const cn = Math.hypot(F.Cr[o] * ig / yy - bg.Cr[o] / Math.max(by, 1), F.Cb[o] * ig / yy - bg.Cb[o] / Math.max(by, 1));
          if (cn < 0.07 && dC < tC * 2.2 + 1.15 * (1 - ratio) * bc) fg = false;
          else if (ratio < 0.9 && this.gOK && this.gOK[o]) {
            // Schatten im Himmelslicht wird bläulicher (Farbton verschiebt sich zu Blau, nie zu Rot). Nur auf dem Boden, und nur dann,
            // wenn die Kandidaten dieses Bildes einen gemeinsamen Farbton haben (siehe unten); graue Kleidung hat keinen.
            const Rb = by + bg.Cr[o], Bb = by + bg.Cb[o], Gb = (by - 0.299 * Rb - 0.114 * Bb) / 0.587;
            const Rf = F.Y[o] * ig + F.Cr[o] * ig, Bf = F.Y[o] * ig + F.Cb[o] * ig, Gf = (F.Y[o] * ig - 0.299 * Rf - 0.114 * Bf) / 0.587;
            if (Rb > 25 && Gb > 25 && Bb > 25 && Rf > 6 && Gf > 6 && Bf > 6) {
              const rR = Rf / Rb, rG = Gf / Gb, rB = Bf / Bb;
              if (rR < 1.03 && rG < 1.03 && rB < 1.05) {
                const u = Math.log(rB / rR), v = Math.log(rG / rR);
                if (u > -0.05 && u < 0.9 * (1 - ratio) + 0.05 && v > -0.06 && v < u + 0.05) {
                  const cv = u / (1 - ratio), bi = clamp(Math.floor((cv + 0.2) / 0.04), 0, 39);
                  tc[o] = 1; tv[o] = cv; hist[bi]++; nCand++;
                }
              }
            }
          }
        }
      }
      mask[o] = fg ? 1 : 0;
    }
    // Bläulicher Schatten nur anerkennen, wenn die Kandidaten dieses Bildes einen gemeinsamen Farbton haben: Ein Schatten hat über
    // seine ganze Fläche dasselbe Verhältnis (bläuliche Verschiebung zu Abdunkelung), Kleidung und Haut streuen breit.
    if (nCand >= 60) {
      let best = 0, bi = 0;
      for (let i = 0; i + 4 < 40; i++) { const sm = hist[i] + hist[i + 1] + hist[i + 2] + hist[i + 3] + hist[i + 4]; if (sm > best) { best = sm; bi = i; } }
      if (best >= 60 && best >= 0.6 * nCand) {
        const c0 = (bi + 2.5) * 0.04 - 0.2;
        if (!this._tk) this._tk = new Uint8Array(t);
        const tk = this._tk; tk.fill(0);
        for (let o = 0; o < t; o++) if (tc[o] && Math.abs(tv[o] - c0) <= 0.13) tk[o] = 1;
        // Ein Schatten liegt neben dem Körper und berührt ihn nur an den Füßen. Eine Fläche, die ringsum an Körperpunkte grenzt
        // (z. B. graue Hose über dem Boden), ist keiner und bleibt Vordergrund.
        const cc = labelCC(tk, tw, th, true), nB = new Int32Array(cc.count + 1), nG = new Int32Array(cc.count + 1);
        for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
          const o = y * tw + x, l = cc.labels[o]; if (!l) continue;
          const nb = [x > 0 ? o - 1 : -1, x < tw - 1 ? o + 1 : -1, y > 0 ? o - tw : -1, y < th - 1 ? o + tw : -1];
          for (const q of nb) { if (q < 0 || tk[q]) continue; if (mask[q]) nB[l]++; else nG[l]++; }
        }
        if (this.o.tintStats) for (let l = 1; l <= cc.count; l++) if (cc.area[l] >= 15) this.o.tintStats.push(['comp', this.n, cc.area[l], +(nB[l] / (nB[l] + nG[l] + 1)).toFixed(2)]);
        let nFg = 0; for (let o = 0; o < t; o++) nFg += mask[o];
        // Schattenfläche: wenig Kontakt zum Körper, oder groß im Vergleich zum Vordergrund (ein Schatten ist eine Fläche, Kleidung ein kleiner Streifen)
        const isSh = l => nB[l] <= 0.6 * (nB[l] + nG[l] + 1) || (cc.area[l] >= 0.15 * nFg && nB[l] <= 0.8 * (nB[l] + nG[l] + 1));
        for (let o = 0; o < t; o++) { const l = cc.labels[o]; if (l && isSh(l)) mask[o] = 0; }
        this.tintFrames = (this.tintFrames || 0) + 1;
      }
    }
    if (noMorph) return g;
    erode3(mask, tw, th, this.m2); dilate3(this.m2, tw, th, this.m3);
    dilate3(this.m3, tw, th, this.m2); erode3(this.m2, tw, th, mask);
    return g;
  }
  _compInfo(mask) {
    const tw = this.tw, th = this.th, cc = labelCC(mask, tw, th, true), out = [];
    for (let c = 1; c <= cc.count; c++) if (cc.area[c] >= this.minArea) {
      out.push({ id: c, area: cc.area[c], x0: cc.x0[c], y0: cc.y0[c], x1: cc.x1[c], y1: cc.y1[c], cx: cc.sx[c] / cc.area[c], cy: cc.sy[c] / cc.area[c] });
    }
    out.sort((a, b) => b.area - a.area);
    return { cc, comps: out };
  }
  _footX(cc, c) {
    const tw = this.tw, hgt = c.y1 - c.y0 + 1, rows = Math.max(2, Math.round(0.07 * hgt));
    let sm = 0, n = 0, lo = 1e9, hi = -1e9;
    for (let y = Math.max(c.y0, c.y1 - rows + 1); y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (cc.labels[y * tw + x] === c.id) { sm += x; n++; if (x < lo) lo = x; if (x > hi) hi = x; }
    // Bodenkontakt-Band: nur die untersten Zeilen (Sohle), ohne das erhobene Schwungbein
    const rows2 = Math.max(2, Math.round(0.03 * hgt)); let tlo = 1e9, thi = -1e9;
    for (let y = Math.max(c.y0, c.y1 - rows2 + 1); y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (cc.labels[y * tw + x] === c.id) { if (x < tlo) tlo = x; if (x > thi) thi = x; }
    return n ? { mean: sm / n, lo, hi, toeLo: tlo, toeHi: thi } : { mean: (c.x0 + c.x1) / 2, lo: c.x0, hi: c.x1, toeLo: c.x0, toeHi: c.x1 };
  }
  addFrame(rgba, w, h) {
    if (!this.w) this._alloc(w, h);
    this.n++;
    if (!this.ready) {
      this.bgBuf.push(rgba.slice());
      if (this.bgBuf.length >= this.o.nBg) this._makeBg();
      return { phase: 'bg', n: this.n };
    }
    const i = this.track.length;
    this._feat(rgba, this.F);
    this._fg(this.F, this.mask);
    const { cc, comps } = this._compInfo(this.mask);
    const t = { i, present: false, comps: comps.slice(0, 4).map(c => ({ area: c.area, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 })) };
    if (comps.length) {
      const m = comps[0];
      const ft = this._footX(cc, m);
      Object.assign(t, { present: true, area: m.area, x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1, footX: ft.mean, footLo: ft.lo, footHi: ft.hi, toeLo: ft.toeLo, toeHi: ft.toeHi });
      if (comps.length > 1 && comps[1].area > 0.4 * m.area) t.multi = true;
    }
    this.track.push(t);
    // Kleinbilder (1/3) von Bildern, in denen die Fußspitze nahe an der Absprunglinie ist (für das Absprungbild)
    if (t.present && this.cal && t.toeHi != null) {
      const cal0 = this.cal, xl = cal0.xLine || 0, yb = 2 * (t.y1 + 1);
      const xa = imgToWorld(cal0, 2 * t.toeLo, yb)[0], xb2 = imgToWorld(cal0, 2 * (t.toeHi + 1), yb)[0], xm = Math.max(xa, xb2);
      if (xm > xl - 1.6 && xm < xl + 0.7) {
        const w3 = Math.floor(w / 3), h3 = Math.floor(h / 3), d3 = new Uint8ClampedArray(w3 * h3 * 4);
        for (let y = 0; y < h3; y++) for (let x = 0; x < w3; x++) {
          const o3 = (y * w3 + x) * 4; let r = 0, g = 0, b = 0;
          for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) { const a = ((3 * y + dy) * w + 3 * x + dx) * 4; r += rgba[a]; g += rgba[a + 1]; b += rgba[a + 2]; }
          d3[o3] = r / 9; d3[o3 + 1] = g / 9; d3[o3 + 2] = b / 9; d3[o3 + 3] = 255;
        }
        this.near.push({ i, w: w3, h: h3, data: d3 }); if (this.near.length > 48) this.near.shift();
      }
    }
    // Ringpuffer der letzten Frames
    const slot = this.ring.length < this.o.ring ? null : this.ring.shift();
    const e = slot || { rgba: new Uint8ClampedArray(rgba.length), mask: new Uint8Array(this.mask.length) };
    e.rgba.set(rgba); e.mask.set(this.mask); e.i = i; e.comps = t.comps;
    this.ring.push(e);
    return this._liveUpdate(t);
  }
  _inRoi(tc, personH) {
    // steht der Springer (Fußpunkt) im Bereich der Grube?
    const cal = this.cal, xs = cal.worldPts.map(p => p[0]), ys = cal.worldPts.map(p => p[1]);
    const X0 = Math.min(...xs) - 0.4 + (cal.xLine || 0), X1 = Math.max(...xs) + 1.0, Y0 = Math.min(...ys) - 0.4, Y1 = Math.max(...ys) + 0.4;
    const q = imgToWorld(cal, (tc.x0 + tc.x1) + 1, 2 * tc.y1 + 1); // Mitte unten, in Analysepixeln
    return q[0] >= X0 && q[0] <= X1 && q[1] >= Y0 && q[1] <= Y1;
  }
  _liveUpdate(t) {
    const lv = this.live, n = this.track.length;
    const pres = this.track.filter(x => x.present);
    if (!lv.landed && n % 3 === 0 && pres.length >= 10) {
      const hts = pres.map(x => x.y1 - x.y0 + 1), ph = median(hts);
      const ev = detectEvents(this.track, this.o.fps, ph);
      if (ev && ev.found) {
        lv.jumped = true;
        if (n - 1 - ev.iLanding >= 2) { lv.landed = true; lv.landIdx = ev.iLanding; }
      }
    }
    if (lv.landed) {
      const ph = median(pres.map(x => x.y1 - x.y0 + 1));
      const tall = t.comps.some(c => (c.y1 - c.y0 + 1) >= 0.45 * ph && this._inRoi(c, ph));
      lv.quiet = tall ? 0 : lv.quiet + 1;
    }
    return { phase: lv.landed ? 'after' : lv.jumped ? 'jump' : 'wait', present: t.present, bbox: t.present ? [t.x0, t.y0, t.x1, t.y1] : null,
      jumped: lv.jumped, landed: lv.landed, quiet: lv.quiet, n: this.n };
  }
  stopReady() {
    const lv = this.live;
    if (lv.landed && lv.quiet >= Math.ceil(1.0 * this.o.fps) && this.n - (lv.landIdx || 0) >= Math.ceil(1.3 * this.o.fps)) return true;
    return this.n >= this.o.maxSec * this.o.fps;
  }

  /* ------------------------------------------------------------- Auswertung */
  finish() {
    const o = this.o, res = { ok: false, status: 'error', grade: 'none', notes: this.notes.slice(), fps: o.fps };
    const note = (level, text) => res.notes.push({ level, text });
    if (!this.ready) { note('error', 'Zu wenige Bilder für die Auswertung.'); return res; }
    const cal = this.cal, tr = this.track, w = this.w, h = this.h;
    res.cal = cal; res.camShift = this.camShift;
    const present = tr.filter(t => t.present);
    if (present.length < 6) { res.status = 'nojump'; note('error', 'Es wurde kein Springer erkannt. Kamera so ausrichten, dass der gesamte Anlauf und die Grube im Bild sind.'); return res; }
    const personH = median(present.map(t => t.y1 - t.y0 + 1));
    const ev = detectEvents(tr, o.fps, personH);
    res.events = ev && ev.found ? { iStart: ev.iStart, iTakeoff: ev.iTakeoff, iApex: ev.iApex, iLanding: ev.iLanding, tStart: (ev.iStart + o.nBg) / o.fps, tTakeoff: (ev.iTakeoff + o.nBg) / o.fps, tLanding: (ev.iLanding + o.nBg) / o.fps, flightFrames: ev.flightFrames } : null;
    res.evRaw = ev && ev.found ? { stop: ev.stop, cands: ev.cands, evidence: ev.evidence } : null;
    res.trace = { yb: tr.map(t => t.present ? t.y1 : null), elev: ev ? Array.from(ev.elev) : [], idx: ev ? ev.idx : [] };
    if (!ev || !ev.found) { res.status = 'nojump'; note('error', 'Es wurde kein Sprung erkannt (keine Flugphase im Video). Bitte den Absprung und die Landung vollständig filmen.'); return res; }
    if (present.filter(t => t.multi).length > 0.15 * present.length) note('warn', 'Mehrere Personen im Bild. Die Zuordnung zum Springer kann falsch sein.');
    if (o.fps < 20) note('warn', 'Niedrige Bildrate (' + o.fps.toFixed(0) + ' Bilder/s). Der Landeaugenblick ist ungenau; der Sandabdruck bestimmt das Ergebnis.');

    // --- Fußposition bei der Landung (grobe Schätzung, Bereich der Fußpunkte)
    const tl = tr[Math.min(tr.length - 1, ev.iLanding + 2)] && tr[Math.min(tr.length - 1, ev.iLanding + 2)].present ? tr[Math.min(tr.length - 1, ev.iLanding + 2)] : tr[ev.iLanding];
    const footImg = [2 * tl.footX + 1, 2 * tl.y1 + 1];
    const E = imgToWorld(cal, footImg[0], footImg[1]);
    const eA = imgToWorld(cal, 2 * tl.footLo + 1, 2 * tl.y1 + 1), eB = imgToWorld(cal, 2 * tl.footHi + 1, 2 * tl.y1 + 1);
    const Elo = Math.min(eA[0], eB[0], E[0]), Ehi = Math.max(eA[0], eB[0], E[0]);
    res.footEstimate = { X: E[0], Y: E[1], Xlo: Elo, Xhi: Ehi, px: footImg };

    // --- Nachher-Frames wählen
    const minAfter = ev.iLanding + Math.ceil(0.25 * o.fps);
    const ring = this.ring.filter(r => r.i >= minAfter);
    if (!ring.length) { res.status = 'unreliable'; note('error', 'Die Aufnahme endet zu kurz nach der Landung. Bitte erst stoppen, wenn der Springer die Grube verlassen hat.'); return res; }
    const free = ring.map(r => !r.comps.some(c => (c.y1 - c.y0 + 1) >= 0.45 * personH && this._inRoi(c, personH)));
    let sel = [];
    for (let k = ring.length - 1; k >= 0; k--) { if (free[k]) { sel.unshift(ring[k]); if (sel.length >= 7) break; } else if (sel.length) break; }
    let personInPit = false;
    if (sel.length === 0) { sel = ring.slice(-4); personInPit = true; note('warn', 'Der Springer war am Ende der Aufnahme noch in der Grube. Der Abdruck kann verdeckt sein. Aufnahme länger laufen lassen.'); }
    else if (sel.length < 3) note('info', 'Nur wenige freie Bilder nach dem Sprung ausgewertet.');
    res.afterFrames = sel.length;

    // Medianbild (Luminanz) der Nachher-Frames + Ausschlussmaske (stehende Personen)
    const N = w * h, Ya = new Float32Array(N), temporal = new Float32Array(N), vals = new Float32Array(sel.length);
    const lumas = sel.map(r => this._lumaFull(r.rgba, new Float32Array(N)));
    for (let p = 0; p < N; p++) {
      for (let k = 0; k < sel.length; k++) vals[k] = lumas[k][p];
      const s = Float32Array.from(vals).sort();
      Ya[p] = s[sel.length >> 1];
      // Robuste zeitliche Streuung (Interquartilsabstand): reagiert auf wandernde
      // Schatten, aber deutlich weniger auf einzelne verrauschte Videoframes.
      if (sel.length >= 3) temporal[p] = s[Math.floor(0.75 * (sel.length - 1))] - s[Math.floor(0.25 * (sel.length - 1))];
    }
    const tw = this.tw, th = this.th, excl = new Uint8Array(tw * th); let exAny = false;
    for (const r of sel) {
      const { cc, comps } = this._compInfo(r.mask);
      for (const c of comps) if ((c.y1 - c.y0 + 1) >= 0.45 * personH) {
        exAny = true;
        for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (cc.labels[y * tw + x] === c.id) excl[y * tw + x] = 1;
      }
    }
    if (exAny) { const e2 = new Uint8Array(excl.length), e3 = new Uint8Array(excl.length); dilate3(excl, tw, th, e2); dilate3(e2, tw, th, e3); dilate3(e3, tw, th, excl); }
    const afterRGBA = sel[sel.length - 1].rgba;
    // Blauverschiebung (log B/R) nachher gegen vorher, geglättet: Schatten im Himmelslicht wird bläulicher, ein Sandabdruck nicht.
    const Ud = new Float32Array(N);
    {
      const bgc = this.bgRGBA, nS = sel.length;
      for (let p = 0, o = 0; p < N; p++, o += 4) {
        let rS = 0, bS = 0; for (let k = 0; k < nS; k++) { rS += sel[k].rgba[o]; bS += sel[k].rgba[o + 2]; }
        Ud[p] = Math.log((bS / nS + 8) / (rS / nS + 8)) - Math.log((bgc[o + 2] + 8) / (bgc[o] + 8));
      }
      const tmpU = new Float32Array(N), outU = new Float32Array(N); boxBlur(Ud, w, h, 2, outU, tmpU); Ud.set(outU);
    }

    // Registrierung vorher/nachher
    let shift = [0, 0], shiftOk = false, camSpread = 0;
    {
      const patches = extractPatches(this.bgY, w, h, cal.imgPts, 14);
      const tp = trackPatches(patches, Ya, w, h, 10), s = summarizeShift(tp);
      if (s.n >= 2) { shift = [s.dx, s.dy]; shiftOk = true; camSpread = s.spread; }
      if (Math.hypot(shift[0], shift[1]) > 2.5) note('warn', 'Die Kamera hat sich während der Aufnahme bewegt (' + Math.hypot(shift[0], shift[1]).toFixed(1) + ' Pixel). Bitte ein Stativ oder eine feste Auflage nutzen.');
    }
    res.shift = shift;

    // --- Abdruck suchen (Weltraster, 1 cm)
    const xs = cal.worldPts.map(p => p[0]), ys = cal.worldPts.map(p => p[1]), xLine = cal.xLine || 0;
    const gx0 = xLine - 0.3, gx1 = Math.max(...xs) + 1.0, gy0 = Math.min(...ys) - 0.5, gy1 = Math.max(...ys) + 0.5;
    let rr = 0.01; while ((gx1 - gx0) / rr * (gy1 - gy0) / rr > 650000) rr *= 1.5;
    const imp = findImprint({ Yb: this.bgY, Ya, Ud, temporal, shadowMotionThr: 14, noShapeFilter: !!this.o.noShapeFilter, noTexCells: !!this.o.noTexCells, w, h, excl, exW: tw, Hi: cal.Hi, shift, x0: gx0, x1: gx1, y0: gy0, y1: gy1, res: rr,
      kSigma: o.kSigma || 5, minAbs: o.minAbs || 0.03, minAreaCm2: o.minAreaCm2 || 30 });
    res.afterRGBA = afterRGBA; res.beforeRGBA = this.bgRGBA;
    if (!imp.ok) { res.status = 'unreliable'; note('error', 'Der Sandbereich ist im Bild nicht sichtbar. Die Grube muss vollständig im Bild liegen.'); return res; }
    res.imprint = { nx: imp.nx, ny: imp.ny, x0: imp.x0, y0: imp.y0, res: imp.res, mask: imp.mask, labels: imp.labels, sigma: imp.sigma, thr: imp.thr };
    res.texCellsRemoved = imp.texCellsRemoved || 0;
    const comps = imp.comps.filter(c => c.cx > xLine + 0.05 && !c.shadowLike);
    const shadowDropped = imp.comps.filter(c => c.cx > xLine + 0.05 && c.shadowLike);
    res.shadowDropped = shadowDropped.map(c => ({ minX: c.minX, maxX: c.maxX, areaCm2: c.areaCm2, contrast: c.contrast, why: c.shadowWhy }));
    if (shadowDropped.length) note('info', 'Eine große, dunkle Fläche im Sand (' + shadowDropped.map(c => (c.areaCm2 / 1e4).toFixed(1) + ' m²').join(', ') + ') wurde als Schatten gewertet und nicht als Abdruck.');
    res.imgW = w; res.imgH = h; res.evidence = ev.evidence;
    res.contacts = comps.map(c => ({ id: c.id, minX: c.minX, maxX: c.maxX, minY: c.minY, maxY: c.maxY, yAtMin: c.yAtMin, cx: c.cx, cy: c.cy, areaCm2: c.areaCm2, snr: c.snr, texR: c.texR, texN: c.texN, texVis: c.texVis, texRel: c.texRel, rho: c.rho, texOk: !!c.texOk, suspect: !!c.suspect, smooth: !!c.smooth, shadowLike: c.shadowLike || false }));
    if (!comps.length) { res.status = 'noimprint'; note('error', 'Es wurde kein Abdruck im Sand gefunden. Möglicherweise ist der Kontrast zu gering oder die Landung nicht im Bild.'); return res; }

    // --- Landung zuordnen: Gruppe der Kontakte, die zu den Füßen im Video passen
    const dist = c => {
      const dx = Math.max(c.minX - Ehi, 0, Elo - c.maxX), dy = Math.max(c.minY - E[1], 0, E[1] - c.maxY);
      return Math.hypot(dx, dy);
    };
    const fLo = Elo - 0.05, fHi = Ehi + 0.05, fLen = Math.max(0.15, fHi - fLo);
    const ovl = c => Math.max(0, Math.min(c.maxX, fHi) - Math.max(c.minX, fLo));
    const fits = c => ovl(c) >= 0.5 * Math.min(c.maxX - c.minX, fLen) && Math.abs(c.cy - E[1]) < 1.6;
    if (comps.some(c => c.smooth) && comps.some(c => !c.smooth && fits(c))) {
      const sm = comps.filter(c => c.smooth); res.smoothDropped = sm.length;
      for (let k = comps.length - 1; k >= 0; k--) if (comps[k].smooth) comps.splice(k, 1);
      const big = sm.filter(c => c.areaCm2 >= 1000); if (big.length) note('info', 'Eine glatte Fläche ohne Sandstruktur (' + big.map(c => (c.areaCm2 / 1e4).toFixed(2) + ' m²').join(', ') + ') wurde als Schatten gewertet und nicht als Abdruck.');
    }
    if (comps.some(c => c.shapeOdd)) {
      if (comps.some(c => !c.shapeOdd && fits(c))) { let n = 0; for (let k = comps.length - 1; k >= 0; k--) if (comps[k].shapeOdd) { comps.splice(k, 1); n++; } res.shapeDropped = n; }
    }
    let grp = comps.filter(c => ovl(c) >= 0.5 * Math.min(c.maxX - c.minX, fLen) && Math.abs(c.cy - E[1]) < 1.6);
    let farFromFoot = false;
    if (!grp.length) {
      farFromFoot = true;
      const byD = comps.slice().sort((a, b) => dist(a) - dist(b)); grp = [byD[0]];
    }
    const first = grp.reduce((m, c) => (c.minX < m.minX ? c : m), grp[0]);
    const behind = comps.filter(c => c.minX <= Ehi + 0.30 && c.maxX >= Elo - 1.2 && Math.abs(c.cy - E[1]) < 1.2);
    const nearest = (behind.length ? behind : grp).reduce((m, c) => (c.minX < m.minX ? c : m), first);
    const cand = grp;
    const chosen = o.mode === 'nearest' ? nearest : first;
    res.chosen = { first: first.minX, nearest: nearest.minX, firstY: first.yAtMin, nearestY: nearest.yAtMin, area: chosen.areaCm2 };
    res.chosenId = chosen.id;
    const Xc = chosen.minX, Yc = chosen.yAtMin;
    const dM = Xc - xLine;
    res.landing = { X: Xc, Y: Yc, px: worldToImg(cal, Xc, Yc) };
    res.takeoff = { X: xLine, Y: Yc, px: worldToImg(cal, xLine, Yc) };
    res.distanceM = dM; res.mode = o.mode;
    res.firstM = first.minX - xLine; res.nearestM = nearest.minX - xLine;
    res.otherContacts = comps.filter(c => c !== chosen).map(c => ({ X: c.minX, Y: c.yAtMin }));

    // --- Richtung: läuft der Springer in Richtung wachsender X?
    {
      const kRun = Math.max(0, Math.min(tr.length - 1, ev.iTakeoff - Math.round(0.4 * o.fps)));
      let tRun = tr[kRun]; if (!tRun || !tRun.present) tRun = present[0];
      const Er = imgToWorld(cal, 2 * tRun.footX + 1, 2 * tRun.y1 + 1);
      res.runX = Er[0];
      res.dirMismatch = E[0] < Er[0] - 0.4;
    }

    // --- Unsicherheit
    const lp = res.landing.px, sc = localScale(cal, lp[0], lp[1]);
    const mc = mcUncertainty(cal, [lp], cal.clickSigmaPx, 200, 99)[0];
    const edgePx = 1.5, sEdge = Math.hypot(sc.dXdx * edgePx, sc.dXdy * edgePx);
    const sRes = cal.overdetermined ? cal.rmsPx * Math.hypot(sc.dXdx, sc.dXdy) : 0;
    const sCam = shiftOk ? 0.35 * Math.hypot(sc.dXdx, sc.dXdy) + 0.15 * Math.hypot(shift[0] * sc.dXdx, shift[1] * sc.dXdy) : 1.5 * Math.hypot(sc.dXdx, sc.dXdy);
    const sContrast = chosen.snr < 3.5 ? 0.05 : chosen.snr < 5 ? 0.02 : 0.008;
    const sSampling = 0.01 + 0.004 * Math.max(0, rr * 100 - 1);
    // Plausibilität: Abweichung zwischen Abdruck und Füßen im Video bzw. zum nächsten Abdruck geht in die Unsicherheit ein
    const dFoot0 = farFromFoot ? dist(chosen) : Math.max(0, Elo - Xc, Xc - Ehi);
    const chLen = chosen.maxX - chosen.minX;
    let sPlaus = 0.5 * Math.max(0, dFoot0 - 0.25);
    if (chosen.areaCm2 < 120) sPlaus = Math.max(sPlaus, 0.04 + (120 - chosen.areaCm2) / 120 * 0.06); // nur Bruchstück erkannt: Rand kann weiter vorn liegen
    if (chLen > 0.9) sPlaus = Math.max(sPlaus, 0.2 * (chLen - 0.9) + 0.05);
    if (o.mode !== 'nearest' && first.minX - nearest.minX > 0.5) sPlaus = Math.max(sPlaus, 0.15);
    if (shadowDropped.some(c => c.minX < chosen.minX - 0.1)) { sPlaus = Math.max(sPlaus, 0.06); note('warn', 'Die dunkle Fläche lag vor dem gewählten Abdruck. Sie wurde als Schatten gewertet; bitte im Ergebnisbild prüfen, dass dort kein Abdruck war.'); }
    if (chosen.smooth) sPlaus = Math.max(sPlaus, 0.08);
    if (o.mode !== 'nearest' && chosen.areaCm2 > 700) sPlaus = Math.max(sPlaus, 0.12); // Fläche größer als zwei Füße: vermutlich Gesäß oder Hände, nicht der erste Bodenkontakt
    const parts = { geometrie: mc.sx, kante: sEdge, referenz: sRes, kamera: sCam, kontrast: sContrast, raster: sSampling, plausibilitaet: sPlaus };
    let var_ = 0; for (const k in parts) var_ += parts[k] * parts[k];
    let u95 = 2 * Math.sqrt(var_);
    res.uncertainty = { parts, u95, scaleCmPx: Math.hypot(sc.dXdx, sc.dYdx) * 100, cmPerPxX: Math.abs(sc.dXdx) * 100 };

    // --- Übertreten: vorderste Fußspitze beim letzten Bodenkontakt gegenüber der Absprunglinie
    {
      const F = res.foul = { state: 'unknown', margin: null, u95: null, toeX: null, n: 0, frame: null, rear: null, why: '' };
      const pos = ev.idx ? ev.idx.indexOf(ev.iTakeoff) : -1, thr = 0.035 * personH, seq = [];
      if (ev.evidence === 'stop' || pos < 1) F.why = 'Der Absprung war im Bild nicht sicher zu erkennen.';
      else if (res.dirMismatch) F.why = 'Die Laufrichtung passt nicht zur Absprungseite.';
      else {
        // vorderste Bodenpunkte je Bild rund um den erkannten Absprung (die Zeitangabe kann um einige Bilder abweichen)
        const k0 = Math.max(0, pos - Math.ceil(0.45 * o.fps)), k1 = Math.min(ev.idx.length - 1, pos + Math.ceil(0.2 * o.fps));
        for (let k = k0; k <= k1; k++) {
          const t = tr[ev.idx[k]]; if (!t || !t.present || t.toeHi == null) { seq.push(null); continue; }
          const yb = 2 * (t.y1 + 1), pa = [2 * t.toeLo, yb], pb = [2 * (t.toeHi + 1), yb], a = imgToWorld(cal, pa[0], pa[1]), b = imgToWorld(cal, pb[0], pb[1]);
          const useB = b[0] >= a[0];
          seq.push({ k, i: ev.idx[k], X: useB ? b[0] : a[0], px: useB ? pb : pa });
        }
        // Standphase: Bilder, in denen die Fußspitze fest an derselben Stelle bleibt. Nach dem Abheben läuft sie sofort nach vorn.
        // Die jüngste solche Phase vor dem Abheben ist der Absprung.
        const valid = seq.filter(Boolean);
        let run = [];
        if (valid.length >= 2) {
          const sc0 = localScale(cal, valid[0].px[0], valid[0].px[1]), tolS = Math.max(0.03, 3 * 2 * Math.abs(sc0.dXdx)), minLen = Math.max(3, Math.round(0.08 * o.fps));
          const runs = []; let j = 0;
          while (j < valid.length) {
            const cur = [valid[j]]; let m = j + 1;
            for (; m < valid.length; m++) { const md = median(cur.map(q => q.X).concat(valid[m].X)); if (Math.abs(valid[m].X - md) <= tolS && Math.abs(cur[0].X - md) <= tolS && valid[m].k === cur[cur.length - 1].k + 1) cur.push(valid[m]); else break; }
            if (cur.length >= minLen) runs.push(cur);
            j = Math.max(m, j + 1);
          }
          if (o.foulDebug) F.dbg = { pos, k0, k1, runs: runs.map(r => [r[0].k, r[r.length - 1].k, +(median(r.map(q => q.X)) * 100).toFixed(0)]), seq: valid.map(q => [q.k, +(q.X * 100).toFixed(0)]), tolS };
          // Kandidaten: Phasen, die spätestens kurz nach dem erkannten Abheben beginnen (später entstehen im Flug nur Scheinphasen)
          const cand = runs.filter(r => r[0].k <= pos + Math.max(1, Math.ceil(0.04 * o.fps)) && r[r.length - 1].k >= pos - Math.ceil(0.2 * o.fps));
          const last = cand[cand.length - 1];
          if (last) {
            // nach dem Standfuß muss die Fußspitze deutlich nach vorn davonlaufen (sonst war es kein Abheben)
            const nxt = valid.find(q => q.k === last[last.length - 1].k + 1);
            if (nxt && nxt.X - median(last.map(q => q.X)) > 1.5 * tolS) run = last; else F.why = 'Das Abheben des Standfußes war im Bild nicht eindeutig.';
          }
        }
        const xsT = run.map(q => q.X), frs = run;
        if (xsT.length < 2) F.why = F.why || 'Der Standfuß war im Bild nicht klar zu erkennen.';
        else {
          const toeX = median(xsT), spread = Math.max(...xsT) - Math.min(...xsT);
          const rep = frs.slice().sort((p, q) => Math.abs(p.X - toeX) - Math.abs(q.X - toeX))[0];
          const scT = localScale(cal, rep.px[0], rep.px[1]), mcT = mcUncertainty(cal, [rep.px], cal.clickSigmaPx, 200, 77)[0];
          const slantT = Math.abs(scT.dYdx) / Math.max(1e-9, Math.abs(scT.dYdy)), sPar = slantT > 0.03 ? 0.75 * slantT : 0;
          const sGeo = mcT.sx, sEdgeT = Math.hypot(scT.dXdx * 1.5, scT.dXdy * 1.5), sModel = o.foulModelSigma == null ? 0.035 : o.foulModelSigma;
          const sCamT = shiftOk ? 0.35 * Math.hypot(scT.dXdx, scT.dXdy) : 1.5 * Math.hypot(scT.dXdx, scT.dXdy);
          const u = 2 * Math.sqrt(sGeo * sGeo + sEdgeT * sEdgeT + sModel * sModel + sCamT * sCamT + sPar * sPar + (spread / 2) * (spread / 2));
          const bias = o.foulBias == null ? 0.02 : o.foulBias, tol = o.foulTol || 0;
          const margin = toeX - bias - xLine - tol;
          F.toeX = toeX - bias; F.margin = margin; F.u95 = u; F.n = xsT.length; F.frame = frs[frs.length - 1].i; F.px = rep.px; F.spread = spread; F.lineX = xLine; F.q = Math.abs(scT.dXdy) / Math.max(1e-9, Math.abs(scT.dXdx)); F.slant = Math.abs(scT.dYdx) / Math.max(1e-9, Math.abs(scT.dYdy));
          F.state = margin - u > 0 ? 'foul' : margin + u < 0 ? 'clear' : 'unclear';
          F.lean = margin > 0 ? 'over' : 'before';
          if (slantT > 0.08) { F.state = 'unknown'; F.why = 'Die Kamera steht zu schräg zur Sprungrichtung für eine sichere Übertreten-Prüfung. Bitte seitlich aufstellen.'; }
          else if (margin > 0.6 || margin < -2.0) { F.state = 'unknown'; F.why = 'Die erkannte Fußposition ist unplausibel (zu weit von der Linie entfernt).'; }
          else if (u > 0.30) { F.state = 'unknown'; F.why = 'Die Fußposition ließ sich im Bild nicht genau genug bestimmen (Unsicherheit über 30 cm).'; }
          if (o.zoneDepth > 0) F.rear = (toeX - bias) < xLine - o.zoneDepth - u ? true : (toeX - bias) > xLine - o.zoneDepth + u ? false : null;
          const fi = frs[frs.length - 1].i, nr = this.near.find(q => q.i === fi) || this.near.slice().sort((p, q) => Math.abs(p.i - fi) - Math.abs(q.i - fi))[0];
          if (nr && Math.abs(nr.i - fi) <= 2) res.takeoffShot = { w: nr.w, h: nr.h, data: nr.data, scale: 1 / 3, i: nr.i };
        }
      }
    }

    // --- Plausibilität & Güte
    let level = u95 <= 0.05 ? 3 : u95 <= 0.10 ? 2 : 1; // 3 gut, 2 mittel, 1 unsicher
    const down = (to, text) => { level = Math.min(level, to); note('warn', text); };
    if (dM < 0.2) down(1, 'Der Abdruck liegt direkt an der Absprunglinie (' + (dM * 100).toFixed(0) + ' cm). Bitte Kalibrierung und Absprunglinie prüfen.');
    const dFoot = Math.max(0, Elo - Xc, Xc - Ehi);
    res.footDelta = dFoot;
    if (ev.evidence === 'stop') down(1, 'Die Flugphase war im Bild kaum zu erkennen (Kamera zu hoch oder zu weit weg). Der Landezeitpunkt wurde nur am abrupten Stehenbleiben des Springers festgemacht.');
    else if (ev.evidence === 'weakFlight') { level = Math.min(level, 2); note('info', 'Die Flugphase war im Bild nur schwach zu erkennen. Der Landezeitpunkt stützt sich zusätzlich auf das Stehenbleiben des Springers.'); }
    const ver = chosen.smooth ? 'glatt' : chosen.suspect ? 'verdaechtig' : chosen.texN < 100 || chosen.texR == null ? 'zuklein' : !chosen.texOk ? 'nichtpruefbar' : (chosen.texRel >= 0.8 && chosen.texR >= 3 && chosen.rho < 0.75) ? 'struktur' : 'schwach';
    res.imprintCheck = { texR: chosen.texR == null ? null : +chosen.texR.toFixed(2), texRel: chosen.texRel == null ? null : +chosen.texRel.toFixed(2), rho: chosen.rho == null ? null : +chosen.rho.toFixed(2), texVis: chosen.texVis == null ? null : +chosen.texVis.toFixed(1), texN: chosen.texN, smooth: !!chosen.smooth, smoothDropped: res.smoothDropped || 0, verdict: ver };
    if (ver === 'verdaechtig') down(2, 'Die Fläche ähnelt in ihrer Sandstruktur dem Boden vorher (wie bei einem Schatten, der nur abdunkelt). Bitte im Ergebnisbild prüfen, dass dort wirklich ein Abdruck ist.');
    if (ver === 'nichtpruefbar' && chosen.areaCm2 >= 100) note('info', 'Abdruck-Prüfung nicht möglich: Die Sandstruktur ist im Video zu unscharf, zu verrauscht oder zu weit weg. Schatten und Abdruck lassen sich so nur grob unterscheiden.');
    if (ver === 'struktur') note('info', 'Abdruck-Prüfung: Die Fläche zeigt Sandstruktur (Prüfwert ' + chosen.texR.toFixed(1) + '). Das spricht für einen echten Abdruck und gegen einen Schatten. Eine Garantie ist es nicht.');
    if (chosen.smooth) down(1, 'Die Fläche zeigt keine Sandstruktur (zu glatt, wie bei einem Schatten). Bitte im Ergebnisbild prüfen, dass dort wirklich ein Abdruck ist.');
    if (chosen.areaCm2 < 60) down(1, 'Vom Abdruck wurde nur ein kleines Stück erkannt (' + chosen.areaCm2.toFixed(0) + ' cm²). Die wahre Kante kann weiter vorn liegen.');
    else if (chosen.areaCm2 < 120) down(2, 'Der erkannte Abdruck ist klein (' + chosen.areaCm2.toFixed(0) + ' cm²). Rand eventuell unvollständig.');
    if (o.mode !== 'nearest' && chosen.areaCm2 > 700) down(1, 'Die Abdruckfläche ist sehr groß (' + chosen.areaCm2.toFixed(0) + ' cm²), vermutlich Gesäß oder Hände. Der erste Bodenkontakt ist dann nicht eindeutig; nach Regelwerk zählt der nächste Abdruck (Einstellung „Nächster Abdruck“).');
    if (chLen > 0.9) down(1, 'Der erkannte Abdruck ist ungewöhnlich lang (' + (chLen * 100).toFixed(0) + ' cm), vermutlich mit Störungen verbunden (z. B. Schatten oder Fußspuren).');
    if (farFromFoot) down(1, 'Der gefundene Abdruck liegt weit von der Fußposition aus dem Video entfernt. Der Landepunkt ist nicht eindeutig.');
    else if (dFoot > 0.5) down(1, 'Abdruck und Fußposition im Video unterscheiden sich um ' + (dFoot * 100).toFixed(0) + ' cm.');
    else if (dFoot > 0.3) down(2, 'Abdruck und Fußposition im Video unterscheiden sich um ' + (dFoot * 100).toFixed(0) + ' cm.');
    if (res.dirMismatch) down(1, 'Der Springer läuft in Bildrichtung auf die Absprunglinie zu, nicht davon weg. Vermutlich ist die Absprungseite vertauscht (Schalter „Absprungseite tauschen“).');
    if (personInPit) level = Math.min(level, 1);
    if (Math.abs(first.minX - nearest.minX) > 0.04) {
      note('warn', 'Es gibt einen näheren Abdruck (' + ((first.minX - nearest.minX) * 100).toFixed(0) + ' cm näher an der Absprunglinie als der erste Bodenkontakt), z. B. durch Hände oder Fallen nach hinten. Nach Regelwerk zählt meist der nächste Abdruck.');
      level = Math.min(level, (first.minX - nearest.minX) > 0.5 ? 1 : 2);
    }
    if (cand.length > 1) { const o2 = cand.filter(c => c !== first).reduce((m, c) => Math.min(m, Math.abs(c.minX - first.minX)), 9); if (o2 > 0.02 && o2 < 0.15) { /* mehrere Kontakte gleichzeitig: nächster zählt, gilt als normal */ } }
    if (chosen.snr < 3.5) down(1, 'Der Abdruck hebt sich nur schwach vom Sand ab. Bei Gegenlicht, nassem Sand oder starkem Schatten ist die Erkennung unsicher.');
    if (imp.occludedCells / imp.nCells > 0.02) { level = Math.min(level, 2); note('info', 'Ein Teil des Sandes war verdeckt.'); }
    if (cal.overdetermined && cal.rmsPx > 2.5) down(2, 'Die Referenzpunkte passen nur auf ca. ' + cal.rmsPx.toFixed(1) + ' Pixel zusammen. Kalibrierpunkte prüfen.');
    if (Math.abs(sc.dXdx) * 100 > 4) down(2, 'Grobe Auflösung (' + (Math.abs(sc.dXdx) * 100).toFixed(1) + ' cm pro Bildpunkt) am Landepunkt. Kamera näher an die Grube oder seitlicher aufstellen.');
    if (this.bgMoving >= 2) level = Math.min(level, 2);
    res.grade = level === 3 ? 'gut' : level === 2 ? 'mittel' : 'unsicher';
    res.ok = true; res.status = 'ok';
    res.grid = { x0: gx0, x1: gx1, y0: gy0, y1: gy1, res: rr };
    res.excl = exAny; res.shiftOk = shiftOk;
    return res;
  }
}

/* ----------------------------------------------------------- Ausgabeformatierung */
function formatResult(distM, u95M, grade) {
  const cm = distM * 100, u = u95M * 100;
  let step = 1, approx = false;
  if (grade === 'unsicher') { step = 10; approx = true; } else if (grade === 'mittel') step = 5; else if (u > 3.5) step = 5;
  const r = Math.round(cm / step) * step;
  const m = (r / 100).toFixed(2).replace('.', ',');
  return { cm: r, text: (approx ? 'ca. ' : '') + m + ' m', approx, uText: '± ' + Math.max(1, Math.round(u)) + ' cm' };
}

/* ------------------------------------------------------------ Draufsicht-Entzerrung */
function renderTopDown(cal, rgba, w, h, offset, grid) {
  const res = grid.res, nx = Math.ceil((grid.x1 - grid.x0) / res), ny = Math.ceil((grid.y1 - grid.y0) / res);
  const out = new Uint8ClampedArray(nx * ny * 4), Hi = cal.Hi, dx = offset ? offset[0] : 0, dy = offset ? offset[1] : 0;
  for (let j = 0; j < ny; j++) {
    const Y = grid.y0 + (j + 0.5) * res;
    for (let i = 0; i < nx; i++) {
      const X = grid.x0 + (i + 0.5) * res, ww = Hi[6] * X + Hi[7] * Y + Hi[8], o = (j * nx + i) * 4;
      out[o + 3] = 255;
      if (ww <= 1e-9) continue;
      const px = (Hi[0] * X + Hi[1] * Y + Hi[2]) / ww + dx, py = (Hi[3] * X + Hi[4] * Y + Hi[5]) / ww + dy;
      if (px < 0 || py < 0 || px > w - 1.01 || py > h - 1.01) continue;
      const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, a = (y0 * w + x0) * 4;
      for (let c = 0; c < 3; c++) {
        out[o + c] = (rgba[a + c] * (1 - fx) + rgba[a + 4 + c] * fx) * (1 - fy) + (rgba[a + w * 4 + c] * (1 - fx) + rgba[a + w * 4 + 4 + c] * fx) * fy;
      }
    }
  }
  return { data: out, w: nx, h: ny };
}


/* ------------------------------------------- Zwei Kameras: Übertreten-Urteile zusammenführen */
// Jede Kamera liefert ein eigenes Urteil {state, margin, u95} (Meter). Gleichgewichtet nach Genauigkeit, mit Aufschlag für gemeinsame Fehlerquellen.
function fuseFoul(list) {
  const use = (list || []).filter(F => F && F.state !== 'unknown' && F.margin != null && F.u95 > 0);
  if (!use.length) return { state: 'unknown', margin: null, u95: null, n: 0, conflict: false, used: [] };
  const used = use.map(F => list.indexOf(F));
  let sw = 0, sm = 0; for (const F of use) { const s = F.u95 / 2, w = 1 / (s * s); sw += w; sm += w * F.margin; }
  let m = sm / sw, u = use.length > 1 ? 2 * (1 / Math.sqrt(sw)) * 1.15 : use[0].u95, conflict = false;
  if (use.length > 1) {
    const d = Math.max(...use.map(F => F.margin)) - Math.min(...use.map(F => F.margin)), lim = Math.hypot(...use.map(F => F.u95));
    if (d > lim) { conflict = true; u = Math.max(u, d); }
  }
  const state = conflict ? 'unclear' : m - u > 0 ? 'foul' : m + u < 0 ? 'clear' : 'unclear';
  return { state, margin: m, u95: u, n: use.length, conflict, used };
}

/* ------------------------------------------- Mehrere Kameras: Weiten zusammenführen */
// list: [{m (Meter), u95 (Meter), grade?}], Eintrag 0 ist diese Kamera. Kameras teilen Fehlerquellen (gleiche Zone, gleiche Abdruckwahl):
// rho = angenommene Korrelation der Fehler. Es wird nur zusammengeführt, was zusammenpasst; Ausreißer bleiben draußen und werden gemeldet.
function fuseDist(list, rho) {
  rho = rho == null ? 0.3 : rho;
  const L = (list || []).map((x, i) => (x && isFinite(x.m) && x.u95 > 0 ? Object.assign({ i }, x) : null)).filter(Boolean);
  if (!L.length) return null;
  const fits = (a, b) => Math.abs(a.m - b.m) <= Math.hypot(a.u95, b.u95) * Math.sqrt(1 - rho) + 0.02;
  let best = null;
  for (let mask = 1; mask < (1 << L.length); mask++) {
    const sub = L.filter((_, k) => mask & (1 << k)); let okAll = true;
    for (let a = 0; a < sub.length && okAll; a++) for (let b = a + 1; b < sub.length; b++) if (!fits(sub[a], sub[b])) { okAll = false; break; }
    if (!okAll) continue;
    const spread = Math.max(...sub.map(x => x.m)) - Math.min(...sub.map(x => x.m)), own = sub.some(x => x.i === 0) ? 1 : 0;
    if (!best || sub.length > best.sub.length || (sub.length === best.sub.length && (own > best.own || (own === best.own && spread < best.spread)))) best = { sub, spread, own };
  }
  const sub = best.sub, dropped = L.filter(x => !sub.includes(x)).map(x => x.i);
  const sg = sub.map(x => x.u95 / 1.96), w = sg.map(s => 1 / (s * s)), sw = w.reduce((a, b) => a + b, 0), m = sub.reduce((a, x, k) => a + w[k] * x.m, 0) / sw;
  let v = 0; for (let a = 0; a < sub.length; a++) for (let b = 0; b < sub.length; b++) v += w[a] * w[b] * sg[a] * sg[b] * (a === b ? 1 : rho);
  const u95 = sub.length > 1 ? 1.96 * Math.sqrt(v) / sw : sub[0].u95, lv = g => (g === 'gut' ? 3 : g === 'mittel' ? 2 : 1);
  let level = u95 <= 0.05 ? 3 : u95 <= 0.10 ? 2 : 1;
  if (sub.length > 1) { const bestLv = Math.max(...sub.map(x => lv(x.grade || 'unsicher'))); level = Math.min(level, Math.min(3, bestLv + 1)); if (sub.some(x => lv(x.grade || 'unsicher') === 1)) level = Math.min(level, 2); }
  return { m, u95, n: sub.length, used: sub.map(x => x.i), dropped, conflict: dropped.length > 0, list: list.map(x => (x && isFinite(x.m) ? x.m : NaN)), grade: level === 3 ? 'gut' : level === 2 ? 'mittel' : 'unsicher', spread: best.spread };
}

Object.assign(ZW, { clamp, median, mulberry32, gauss, bilin, fitHomography, applyH, inv3, mul3, makeCalibration, imgToWorld, worldToImg, localScale,
  mcUncertainty, calibrationReport, boxBlur, erode3, dilate3, labelCC, extractPatches, trackPatches, summarizeShift, detectEvents, findImprint,
  Analyzer, formatResult, renderTopDown, cholesky, laneBaseline, refineCorner, fitSideLine, refineQuad, fuseFoul, fuseDist });
if (typeof module !== 'undefined' && module.exports) module.exports = ZW;
})(typeof window !== 'undefined' ? window : globalThis);
