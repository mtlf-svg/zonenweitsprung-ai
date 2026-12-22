/* ATHREON interface. Core: core.js, zone.js, synth.js (Simulation). */
(function () {
'use strict';
const ZW = window.ZW, $ = id => document.getElementById(id), clamp = ZW.clamp;
const STORE = 'zwsm.v1';
const defaults = { L: 4, W: 1, takeoff: 'left', mode: 'first', res: 960, pip: true, pipSize: 1, pipPos: null, foul: true, zoneDepth: 0, zoneAuto: true, broker: '', api: '', acctKeep: true, dead: [], jumps: [] };
let cfg = Object.assign({}, defaults);
try { const j = JSON.parse(localStorage.getItem(STORE) || 'null'); if (j && typeof j === 'object') cfg = Object.assign({}, defaults, j); } catch (e) { /* kein Speicher */ }
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(cfg)); } catch (e) { /* ignorieren */ } };
const nf = (v, d) => (+v).toFixed(d === undefined ? 2 : d).replace('.', ',');
const fmtM = m => nf(m, 2) + ' m';
const num = s => parseFloat(String(s).replace(',', '.'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = () => new Promise(r => setTimeout(r, 0));
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  warn: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/></svg>',
  info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  ok: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  bad: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/></svg>'
};

/* ------------------------------------------------------------------ Hilfen */
function toast(msg, ms) {
  const root = $('toastRoot'); root.innerHTML = ''; const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; root.appendChild(t);
  clearTimeout(toast.t); toast.t = setTimeout(() => { root.innerHTML = ''; }, ms || 3600);
}
function modal(html, buttons) {
  return new Promise(res => {
    const root = $('modalRoot'), m = document.createElement('div'); m.className = 'modal';
    const box = document.createElement('div'); box.className = 'box'; box.setAttribute('role', 'dialog'); box.innerHTML = html;
    const row = document.createElement('div'); row.className = 'row'; row.style.marginTop = '14px'; row.style.justifyContent = 'flex-end';
    buttons.forEach(b => { const x = document.createElement('button'); x.className = 'btn' + (b.primary ? ' primary' : ' ghost'); x.textContent = b.label; x.type = 'button'; x.onclick = () => { root.innerHTML = ''; res(b.value); }; row.appendChild(x); });
    const close = v => { document.removeEventListener('keydown', onKey, true); root.innerHTML = ''; res(v); };
    const last = buttons.find(b => !b.primary) || buttons[0], onKey = ev => { if (ev.key === 'Escape') { ev.preventDefault(); close(last ? last.value : undefined); } };
    row.querySelectorAll('button').forEach((x, i) => { x.onclick = () => close(buttons[i].value); });
    document.addEventListener('keydown', onKey, true);
    m.addEventListener('click', ev => { if (ev.target === m) close(last ? last.value : undefined); });
    box.appendChild(row); m.appendChild(box); root.innerHTML = ''; root.appendChild(m); const f = row.querySelector('button'); if (f) f.focus();
  });
}
function setSeg(ids, activeId) { ids.forEach(i => $(i).setAttribute('aria-pressed', i === activeId ? 'true' : 'false')); }

/* ------------------------------------------------------------------ Zustand */
const S = {
  stage: 'idle', src: null, calib: null, cal: null, last: null /* letzte Kalibrierung für Wiederverwendung */, res: null, view: 'top',
  fix: false, cancel: false, busy: false, sim: false, manual: null, modeShown: null, saved: false, live: null, chk: null, drag: -1
};

/* ------------------------------------------------------------------ Tabs */
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
function showTab(n) {
  ['measure', 'jumps', 'check'].forEach(t => { $('tab-' + t).hidden = t !== n; });
  document.querySelectorAll('.tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === n ? 'true' : 'false'));
  if (n === 'jumps') renderJumps(); if (n === 'check') renderCheck();
  window.scrollTo(0, 0);
}

/* ------------------------------------------------------------------ Einstellungen */
function syncCfgUi() {
  $('cfgL').value = cfg.L; $('cfgW').value = cfg.W; $('inL').value = cfg.L; $('inW').value = cfg.W;
  setSeg(['modeFirst', 'modeNear'], cfg.mode === 'first' ? 'modeFirst' : 'modeNear');
  setSeg(['takeL', 'takeR'], cfg.takeoff === 'left' ? 'takeL' : 'takeR');
  document.querySelectorAll('[data-res]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.res === cfg.res ? 'true' : 'false'));
  $('cfgPip').checked = !!cfg.pip; $('cfgFoul').checked = cfg.foul !== false; $('cfgZone').value = cfg.zoneDepth || 0; $('cfgBroker').value = cfg.broker || ''; $('cfgZoneAuto').checked = cfg.zoneAuto !== false; $('cfgApi').value = cfg.api || '';
}
function readDims(a, b) {
  const L = num($(a).value), W = num($(b).value);
  if (isFinite(L) && L >= 1 && L <= 12) cfg.L = L; if (isFinite(W) && W >= 0.3 && W <= 6) cfg.W = W; persist(); syncCfgUi();
}
['cfgL', 'cfgW'].forEach(i => $(i).addEventListener('change', () => { readDims('cfgL', 'cfgW'); S.last = null; }));
['inL', 'inW'].forEach(i => $(i).addEventListener('change', () => { readDims('inL', 'inW'); if (S.calib) { S.calib.L = cfg.L; S.calib.W = cfg.W; S.last = null; refreshCalib(true); } }));
$('modeFirst').onclick = () => { cfg.mode = 'first'; persist(); syncCfgUi(); };
$('modeNear').onclick = () => { cfg.mode = 'nearest'; persist(); syncCfgUi(); };
document.querySelectorAll('[data-res]').forEach(b => b.addEventListener('click', () => { cfg.res = +b.dataset.res; persist(); syncCfgUi(); S.last = null; }));
$('takeL').onclick = () => setTakeoff('left'); $('takeR').onclick = () => setTakeoff('right');
function setTakeoff(side) {
  if (cfg.takeoff === side) return; cfg.takeoff = side; persist(); syncCfgUi();
  if (S.calib) { const c = S.calib.corners; S.calib.corners = [c[3], c[2], c[1], c[0]]; S.calib.cov = null; S.calib.snapped = false; refreshCalib(true); }
}

/* ------------------------------------------------------------------ Videoquelle */
const seekTo = (v, t) => new Promise(res => { let d = false; const f = () => { if (d) return; d = true; v.removeEventListener('seeked', f); res(); }; v.addEventListener('seeked', f); v.currentTime = t; setTimeout(f, 5000); });
function estimateFps(v) {
  return new Promise(res => {
    if (!('requestVideoFrameCallback' in v)) return res(30);
    const ts = []; let done = false;
    const fin = async () => {
      if (done) return; done = true; try { v.pause(); } catch (e) { /* */ }
      let fps = 30;
      if (ts.length >= 4) { const d = []; for (let i = 1; i < ts.length; i++) { const x = ts[i] - ts[i - 1]; if (x > 0) d.push(x); } d.sort((a, b) => a - b); const m = d[d.length >> 1]; if (m > 0) fps = Math.round(1 / m); }
      try { await seekTo(v, 0.0001); } catch (e) { /* */ } res(clamp(fps, 5, 240));
    };
    const cb = (n, meta) => { ts.push(meta.mediaTime); if (ts.length >= 14) fin(); else v.requestVideoFrameCallback(cb); };
    v.requestVideoFrameCallback(cb); setTimeout(fin, 2000); v.play().catch(fin);
  });
}
async function openVideoFile(file) {
  const url = URL.createObjectURL(file), v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  await new Promise((ok, err) => { v.onloadeddata = ok; v.onerror = () => err(new Error('Das Video kann auf diesem Gerät nicht gelesen werden.')); setTimeout(() => err(new Error('Das Video lädt nicht. Bitte erneut versuchen.')), 20000); });
  if (!isFinite(v.duration)) { try { v.currentTime = 1e7; await sleep(300); } catch (e) { /* */ } }
  const vw = v.videoWidth, vh = v.videoHeight; if (!vw || !vh) throw new Error('Das Video enthält kein Bild.');
  const k = Math.min(1, cfg.res / Math.max(vw, vh)), W = Math.round(vw * k / 2) * 2, H = Math.round(vh * k / 2) * 2;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d', { willReadFrequently: true });
  const native = await estimateFps(v), fps = native > 31 ? 30 : Math.max(10, native);
  const dur = v.duration, count = Math.max(1, Math.floor(dur * fps));
  return {
    kind: 'video', w: W, h: H, fps, native, count, name: file.name || 'Video', dur,
    async frame(i) { await seekTo(v, Math.min(dur - 0.001, (i + 0.5) / fps)); ctx.drawImage(v, 0, 0, W, H); return ctx.getImageData(0, 0, W, H).data; },
    async first() { await seekTo(v, Math.min(0.15, dur / 3)); ctx.drawImage(v, 0, 0, W, H); return ctx.getImageData(0, 0, W, H).data; },
    async restart() { /* Video bleibt offen */ }, dispose() { try { URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); } catch (e) { /* */ } }
  };
}
function makeSynthSource(preset) {
  const cfgS = Object.assign({ w: 960, h: 540, seed: 1 + Math.floor(Math.random() * 9000) }, preset.cfg || {});
  let sc = new ZW.SynthScene(cfgS), used = false;
  const src = {
    kind: 'synth', w: cfgS.w, h: cfgS.h, fps: sc.S.fps, native: sc.S.fps, count: sc.total, name: 'Simulation: ' + preset.name, truth: sc.truth, preset,
    async frame(i) { return sc.frame(i).slice(); }, async first() { return sc.frame(0).slice(); },
    handCorners(sigma) { const cal = sc.calibration(0, 1, false), rng = ZW.mulberry32(7); return cal.img.map(p => [p[0] + ZW.gauss(rng) * sigma, p[1] + ZW.gauss(rng) * sigma]); },
    async restart() { sc = new ZW.SynthScene(cfgS); }, dispose() { /* */ }
  };
  return src;
}
const DEMOS = [
  { name: 'Standard', cfg: { plant: true } }, { name: 'Übertreten', cfg: { plant: true, takeoffX: 0.16 } }, { name: 'Harter Schatten', cfg: { plant: true, shadowStrength: 0.6, sun: [0.8, -0.4] } },
  { name: 'Dunkler Sand', cfg: { plant: true, sand: ZW.SYNTH_SANDS.dunkel, imprintContrast: 0.12 } }, { name: 'Sandspritzer', cfg: { plant: true, spray: true } },
  { name: 'Landung mit Sitzen', cfg: { plant: true, post: 'sit' } }, { name: 'Kamera wackelt', cfg: { plant: true, shakePx: 0.5, shiftPx: [2.5, 1.5] } },
  { name: 'Schräge Kamera', cfg: { plant: true, camName: 'obliqueFront' } }, { name: 'Wenig Kontrast', cfg: { plant: true, imprintContrast: 0.07, noise: 4 } }
];
let demoIdx = 0;

/* ------------------------------------------------------------------ Bühne */
const cv = $('cv'), cx = cv.getContext('2d'), stageEl = $('stage');
const off = document.createElement('canvas'), offx = off.getContext('2d');
function setStage(name) {
  S.stage = name; $('idleCard').hidden = name !== 'idle'; $('flowCard').hidden = name === 'idle';
  $('guideCard').hidden = name !== 'idle' && window.innerWidth < 920;
  $('calPanel').hidden = name !== 'calib'; $('anPanel').hidden = name !== 'analyze';
  stageEl.classList.toggle('edit', name === 'calib');
  const order = { calib: 0, analyze: 1, result: 2 }, cur = order[name];
  document.querySelectorAll('#steps li').forEach((li, i) => { li.className = i === cur ? 'on' : i < cur ? 'done' : ''; });
  if (name === 'idle') { $('hud').innerHTML = ''; }
  if (name === 'idle' || name === 'result') { pipClose(); keepAwake(false); }
}
function putImage(rgba, w, h) {
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; stageEl.style.aspectRatio = w + ' / ' + h; }
  if (off.width !== w || off.height !== h) { off.width = w; off.height = h; }
  offx.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer ? rgba : rgba), w, h), 0, 0); cx.drawImage(off, 0, 0);
}
const px = () => (cv.width / Math.max(1, cv.clientWidth)); // Bildpunkte je CSS-Pixel
function hud(items) { $('hud').innerHTML = items.map(i => '<span class="chip ' + (i.c || '') + '">' + esc(i.t) + '</span>').join(''); pip.foot.textContent = items.map(i => i.t).join(' · '); }

/* ------------------------------------------------------------------ Video-Fenster (schwebend, verschiebbar, optional als eigenes Fenster) */
const pip = { el: $('pip'), cv: $('pipCv'), foot: $('pipFoot'), bar: $('pipBar'), g: $('pipCv').getContext('2d'), on: false, win: null, vid: null, drag: null, title: 'Video', live: false };
const PIP_W = [150, 240, 340];
const pipW = () => Math.round(Math.min(window.innerWidth - 24, PIP_W[clamp(cfg.pipSize | 0, 0, 2)] * (window.innerWidth >= 700 ? 1.2 : 1)));
const pipCanDetach = () => !!(window.documentPictureInPicture && window.documentPictureInPicture.requestWindow) ||
  !!(document.pictureInPictureEnabled && HTMLCanvasElement.prototype.captureStream && HTMLVideoElement.prototype.requestPictureInPicture);
function pipMove(x, y, save) {
  const el = pip.el, w = el.offsetWidth, h = el.offsetHeight, fw = Math.max(0, window.innerWidth - w), fh = Math.max(0, window.innerHeight - h);
  x = clamp(x, 0, fw); y = clamp(y, 0, fh);
  el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto';
  if (save) cfg.pipPos = { fx: fw ? x / fw : 1, fy: fh ? y / fh : 1 };
}
function pipPlace() {
  pip.el.style.setProperty('--pip-w', pipW() + 'px');
  const p = cfg.pipPos;
  if (p && isFinite(p.fx) && isFinite(p.fy)) pipMove(p.fx * Math.max(0, window.innerWidth - pip.el.offsetWidth), p.fy * Math.max(0, window.innerHeight - pip.el.offsetHeight), false);
  else { pip.el.style.left = pip.el.style.top = ''; pip.el.style.right = pip.el.style.bottom = ''; }
}
function pipOpen(title, live, force) {
  if (!cfg.pip && !force) return;
  pip.title = title; pip.live = !!live; pip.on = true;
  $('pipTitle').textContent = title; pip.el.classList.toggle('live', !!live);
  pip.el.hidden = !!(pip.win || pip.vid); pipPlace(); $('pipDock').hidden = !pipCanDetach(); $('btnPip').textContent = 'Video-Fenster schließen';
}
function pipRestoreNodes() { pip.el.append(pip.cv, pip.foot); }
function pipAttach() {
  if (pip.win) { const w = pip.win; pip.win = null; pipRestoreNodes(); try { w.close(); } catch (e) { /* */ } }
  if (pip.vid) { const v = pip.vid; pip.vid = null; try { v.srcObject = null; } catch (e) { /* */ } try { const r = document.exitPictureInPicture && document.pictureInPictureElement ? document.exitPictureInPicture() : null; if (r && r.catch) r.catch(() => { }); } catch (e) { /* */ } }
  if (pip.on) pip.el.hidden = false;
}
function pipClose() { pipAttach(); pip.on = false; pip.el.hidden = true; $('btnPip').textContent = 'Video-Fenster zeigen'; }
async function pipDetach() {
  if (pip.win || pip.vid) { pipAttach(); pipPlace(); return; }
  try {
    if (window.documentPictureInPicture && window.documentPictureInPicture.requestWindow) {
      const ww = Math.round(clamp(pip.el.offsetWidth * 1.4, 280, 520)), hh = Math.round(ww * pip.cv.height / Math.max(1, pip.cv.width)) + 34;
      const w = await window.documentPictureInPicture.requestWindow({ width: ww, height: hh });
      const d = w.document, st = d.createElement('style');
      st.textContent = 'html,body{margin:0;height:100%;background:#0b1514;color:#e8f0ee;font:13px/1.3 system-ui,sans-serif}body{display:flex;flex-direction:column}canvas{display:block;width:100%;height:auto;flex:none;background:#000}.pip-foot{padding:6px 10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}';
      d.head.appendChild(st); d.body.append(pip.cv, pip.foot); pip.win = w; pip.el.hidden = true;
      w.addEventListener('pagehide', () => { if (pip.win === w) { pip.win = null; pipRestoreNodes(); if (pip.on) pip.el.hidden = false; } });
    } else {
      const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = pip.cv.captureStream(30);
      await v.play(); await v.requestPictureInPicture(); pip.vid = v; pip.el.hidden = true;
      v.addEventListener('leavepictureinpicture', () => { if (pip.vid === v) { pip.vid = null; try { v.srcObject = null; } catch (e) { /* */ } if (pip.on) pip.el.hidden = false; } });
    }
  } catch (e) { toast('Dieser Browser kann das Video nicht als eigenes Fenster lösen. Das schwebende Fenster bleibt.', 5000); }
}
function pipMirror() {
  if (!pip.on || !cv.width) return;
  const w = Math.min(cv.width, (pip.win || pip.vid) ? 640 : 480), h = Math.round(w * cv.height / cv.width);
  if (pip.cv.width !== w || pip.cv.height !== h) { pip.cv.width = w; pip.cv.height = h; }
  pip.g.drawImage(cv, 0, 0, w, h);
}
pip.bar.addEventListener('pointerdown', ev => {
  if (ev.target.closest('button')) return;
  const r = pip.el.getBoundingClientRect(); pip.drag = { dx: ev.clientX - r.left, dy: ev.clientY - r.top, id: ev.pointerId };
  try { pip.bar.setPointerCapture(ev.pointerId); } catch (e) { /* */ } pip.bar.classList.add('grab'); ev.preventDefault();
});
pip.bar.addEventListener('pointermove', ev => { if (pip.drag && ev.pointerId === pip.drag.id) pipMove(ev.clientX - pip.drag.dx, ev.clientY - pip.drag.dy, true); });
const pipDragEnd = () => { if (!pip.drag) return; pip.drag = null; pip.bar.classList.remove('grab'); persist(); };
pip.bar.addEventListener('pointerup', pipDragEnd); pip.bar.addEventListener('pointercancel', pipDragEnd);
pip.bar.addEventListener('keydown', ev => {
  const d = ev.shiftKey ? 48 : 16, m = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[ev.key]; if (!m) return;
  ev.preventDefault(); const r = pip.el.getBoundingClientRect(); pipMove(r.left + m[0], r.top + m[1], true); persist();
});
$('pipClose').onclick = () => pipClose();
$('pipSize').onclick = () => { cfg.pipSize = (clamp(cfg.pipSize | 0, 0, 2) + 1) % 3; persist(); pipPlace(); };
$('pipDock').onclick = () => pipDetach();
$('btnPip').onclick = () => { if (pip.on) pipClose(); else if (S.stage === 'analyze' && S.src) pipOpen(pip.title, pip.live, true); };
$('cfgFoul').addEventListener('change', () => { cfg.foul = $('cfgFoul').checked; persist(); if (S.res) renderFoul(); });
$('cfgZone').addEventListener('change', () => { const z = num($('cfgZone').value); cfg.zoneDepth = isFinite(z) && z > 0 && z <= 300 ? z : 0; persist(); syncCfgUi(); });
$('cfgPip').addEventListener('change', () => { cfg.pip = $('cfgPip').checked; persist(); if (!cfg.pip && pip.on) pipClose(); });
window.addEventListener('resize', () => { if (pip.on && !pip.el.hidden) pipPlace(); });

/* Bildschirm wach halten (Live-Aufnahme und Auswertung) */
const wake = { lock: null, want: false };
async function keepAwake(on) {
  wake.want = on;
  try {
    if (on && !wake.lock && navigator.wakeLock) {
      const l = await navigator.wakeLock.request('screen');
      if (!wake.want) { await l.release(); return; }
      wake.lock = l; l.addEventListener('release', () => { if (wake.lock === l) wake.lock = null; });
    } else if (!on && wake.lock) { const l = wake.lock; wake.lock = null; await l.release(); }
  } catch (e) { /* nicht erlaubt: ignorieren */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wake.want && !wake.lock) keepAwake(true); });

/* ------------------------------------------------------------------ Kalibrierung */
function lumaOf(rgba, w, h) { const Y = new Float32Array(w * h); for (let i = 0, o = 0; i < Y.length; i++, o += 4) Y[i] = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2]; return Y; }
function defaultQuad(w, h, takeoff) {
  const x0 = 0.18 * w, x1 = 0.82 * w, yT = 0.42 * h, yB = 0.62 * h, q = [[x0, yB], [x0 + 0.03 * w, yT], [x1 - 0.03 * w, yT], [x1, yB]];
  return takeoff === 'right' ? [q[3], q[2], q[1], q[0]] : q;
}
async function beginCalibration(src) {
  S.src = src; S.manual = null; S.res = null; S.saved = false; S.chk = null; $('chkOut').textContent = '';
  pipClose(); setStage('calib'); $('flowCard').hidden = false; hud([{ t: 'Referenzbild wird gelesen' }]);
  const rgba = await src.first(), w = src.w, h = src.h, Y = lumaOf(rgba, w, h);
  putImage(rgba, w, h);
  const c = { moved: new Set(), rgba, w, h, Y, L: cfg.L, W: cfg.W, corners: defaultQuad(w, h, cfg.takeoff), cov: null, sigma: null, snapped: false, conf: 0, detected: false, report: null };
  S.calib = c;
  // Wiederverwendung der letzten Kalibrierung, wenn die Kamera unverändert steht
  if (S.last && S.last.w === w && S.last.h === h && S.last.L === cfg.L && S.last.W === cfg.W && S.last.takeoff === cfg.takeoff && src.kind !== 'synth') {
    const res = ZW.trackPatches(S.last.patches, Y, w, h, 30), sm = ZW.summarizeShift(res);
    if (sm.n >= 3 && sm.spread < 2.5 && Math.hypot(sm.dx, sm.dy) < 25) {
      c.corners = S.last.corners.map(p => [p[0] + sm.dx, p[1] + sm.dy]); c.cov = S.last.cov; c.sigma = S.last.sigma; c.snapped = S.last.snapped; c.reused = true;
      toast('Kalibrierung der letzten Aufnahme wird verwendet (Kamera unverändert).'); refreshCalib(false); return goAnalyze();
    }
  }
  await tick(); autoDetect();
}
function autoDetect(next) {
  const c = S.calib; if (!c) return;
  hud([{ t: 'Suche Zone …' }]);
  if (!next || !c.cands) { c.cands = null; c.candIdx = 0; try { const r = ZW.findZone(c.rgba, c.w, c.h, c.L, c.W, cfg.takeoff); if (r.ok) c.cands = r.cands; } catch (e) { c.cands = null; } }
  else c.candIdx = (c.candIdx + 1) % c.cands.length;
  const f = c.cands && c.cands[c.candIdx];
  if (f) {
    c.corners = f.corners.map(p => p.slice()); c.cov = f.q.cov; c.sigma = f.q.sigma; c.snapped = true; c.nSides = 4; c.detected = true; c.conf = f.conf;
  } else if (S.src && S.src.handCorners) {
    // Simulation: Ecken so setzen, wie ein Nutzer sie mit der Lupe von Hand setzen würde (Streuung 1,5 Bildpunkte)
    c.corners = S.src.handCorners(1.5); c.detected = false; c.conf = 0; c.snapped = false; c.cov = null; c.moved = new Set([0, 1, 2, 3]); c.simHand = true;
    refreshCalib(true); return;
  } else { c.corners = defaultQuad(c.w, c.h, cfg.takeoff); c.detected = false; c.conf = 0; c.snapped = false; c.cov = null; }
  refreshCalib(false);
}
function refreshCalib(doSnap) {
  const c = S.calib; if (!c) return;
  if (doSnap && $('snapTgl').checked) {
    const q = ZW.refineQuad(c.Y, c.w, c.h, c.corners, { tapSigma: c.detected ? 6 : 10 });
    if (q.okSides >= 3 && q.status.every(s => s === 'line')) { c.corners = q.corners; c.cov = q.cov; c.sigma = q.sigma; c.snapped = true; c.nSides = q.okSides; }
    else { c.snapped = false; c.cov = null; c.nSides = q.okSides; }
  } else if (doSnap) { c.snapped = false; c.cov = null; }
  const world = [[0, 0], [0, c.W], [c.L, c.W], [c.L, 0]];
  S.cal = ZW.makeCalibration(c.corners, world, c.w, c.h, { xLine: 0, clickSigmaPx: c.snapped ? 0.45 : 2.0, cov8: c.snapped ? c.cov : null, sigSys: 0.35 });
  c.report = S.cal ? ZW.calibrationReport(S.cal) : null;
  renderCalib();
}
function qualityOf(r) {
  if (!r) return { lvl: 'bad', t: 'Zone nicht berechenbar' };
  const worst = Math.max(...r.u95.map(x => x.u95cm));
  return worst <= 5 ? { lvl: 'good', t: 'Gut' } : worst <= 10 ? { lvl: 'warn', t: 'Mittel' } : { lvl: 'bad', t: 'Grob' };
}
function renderCalib() {
  const c = S.calib, r = c.report; if (!c) return;
  const q = qualityOf(r);
  let msg;
  if (c.reused) msg = 'Kalibrierung übernommen.';
  else if (c.snapped) msg = 'Zone erkannt und an den Linien eingerastet (' + (c.nSides || 4) + ' von 4 Seiten). Die rote Linie muss genau an der Kante des schwarzen Absprungbalkens liegen, sonst unten „links/rechts“ umstellen. Ziehe eine Ecke, falls etwas nicht stimmt.';
  else if (c.simHand) msg = 'Simulation: Die Ecken wurden so gesetzt, wie du sie mit der Lupe von Hand setzen würdest (Streuung etwa 1,5 Bildpunkte).';
  else if (c.detected) msg = 'Zone erkannt, aber die Linien sind nicht klar zu sehen. Ziehe die Ecken genau auf die Eckpunkte der Markierung.';
  else msg = 'Die Zone wurde nicht automatisch gefunden. Ziehe die vier Ecken auf die Eckpunkte deiner Markierung. Die Lupe zeigt dir die Stelle.';
  $('calMsg').textContent = msg;
  const bars = $('calBars'); bars.innerHTML = '';
  if (r) r.u95.forEach(u => {
    const lvl = u.u95cm <= 5 ? 'good' : u.u95cm <= 10 ? 'warn' : 'bad', col = 'var(--' + lvl + ')';
    const d = document.createElement('div'); d.className = 'b'; d.innerHTML = '<span>' + nf(u.X, 1) + ' m</span><div class="t"><i style="width:' + clamp(u.u95cm / 20, 0.04, 1) * 100 + '%;background:' + col + '"></i></div><span>± ' + Math.max(1, Math.round(u.u95cm)) + ' cm</span>'; bars.appendChild(d);
  });
  $('calNote').textContent = r ? ('Streuung durch die Perspektive allein, 95 %. Ein Bildpunkt entspricht etwa ' + nf(r.cmPerPx, 1) + ' cm.') : '';
  const chip = $('calChip'); chip.hidden = false; chip.className = 'chip ' + q.lvl; chip.innerHTML = '<i></i>Kalibrierung: ' + q.t;
  const confirmed = c.snapped || c.reused || (c.moved && c.moved.size >= 4);
  $('btnGo').disabled = !r || !confirmed;
  if (r && !confirmed) $('calMsg').textContent += ' Zum Starten alle vier Ecken auf die Markierung ziehen (noch ' + (4 - (c.moved ? c.moved.size : 0)) + ').';
  drawCalib();
}
function drawCalib() {
  const c = S.calib; if (!c) return;
  putImage(c.rgba, c.w, c.h);
  const k = px(), g = cx, cs = c.corners;
  g.lineJoin = 'round'; g.lineCap = 'round';
  // Zone
  g.beginPath(); cs.forEach((p, i) => (i ? g.lineTo(p[0] + 0.5, p[1] + 0.5) : g.moveTo(p[0] + 0.5, p[1] + 0.5))); g.closePath();
  g.fillStyle = 'rgba(242,194,48,.14)'; g.fill(); g.lineWidth = 2 * k; g.strokeStyle = '#f2c230'; g.stroke();
  // Absprunglinie (Seite 0)
  g.beginPath(); g.moveTo(cs[0][0] + 0.5, cs[0][1] + 0.5); g.lineTo(cs[1][0] + 0.5, cs[1][1] + 0.5); g.lineWidth = 4 * k; g.strokeStyle = '#ff5a4f'; g.stroke();
  // Meterstriche entlang der langen Seiten (aus der Kalibrierung)
  if (S.cal) {
    g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 1.5 * k;
    for (let X = 0.5; X < c.L - 0.01; X += 0.5) {
      const a = ZW.worldToImg(S.cal, X, 0), b = ZW.worldToImg(S.cal, X, c.W), whole = Math.abs(X - Math.round(X)) < 1e-6;
      g.beginPath(); g.moveTo(a[0] + 0.5, a[1] + 0.5); g.lineTo(b[0] + 0.5, b[1] + 0.5); g.globalAlpha = whole ? 0.9 : 0.4; g.stroke(); g.globalAlpha = 1;
    }
  }
  g.fillStyle = '#ff5a4f'; g.font = '600 ' + Math.round(13 * k) + 'px system-ui,sans-serif';
  const mid = [(cs[0][0] + cs[1][0]) / 2, (cs[0][1] + cs[1][1]) / 2]; g.textAlign = 'center'; g.fillText('Absprunglinie', mid[0], Math.min(c.h - 6 * k, Math.max(16 * k, Math.min(cs[0][1], cs[1][1]) - 10 * k)));
  // Griffe
  cs.forEach((p, i) => {
    g.beginPath(); g.arc(p[0] + 0.5, p[1] + 0.5, 11 * k, 0, 7); g.fillStyle = i === S.drag ? '#ffffff' : 'rgba(10,107,104,.9)'; g.fill(); g.lineWidth = 2.5 * k; g.strokeStyle = '#fff'; g.stroke();
    g.beginPath(); g.arc(p[0] + 0.5, p[1] + 0.5, 2 * k, 0, 7); g.fillStyle = i === S.drag ? '#0a6b68' : '#fff'; g.fill();
  });
  if (S.chk) { g.beginPath(); g.moveTo(S.chk.x - 12 * k, S.chk.y); g.lineTo(S.chk.x + 12 * k, S.chk.y); g.moveTo(S.chk.x, S.chk.y - 12 * k); g.lineTo(S.chk.x, S.chk.y + 12 * k); g.lineWidth = 3 * k; g.strokeStyle = '#4de3d8'; g.stroke(); }
  const q = qualityOf(c.report);
  hud([{ t: c.snapped ? 'Linien eingerastet' : 'Ecken von Hand', c: c.snapped ? 'good' : 'warn' }, { t: 'Zone ' + nf(c.L, 2) + ' × ' + nf(c.W, 2) + ' m' }, { t: 'Genauigkeit ' + q.t.toLowerCase(), c: q.lvl }]);
}
// Ziehen der Ecken mit Lupe
function evPos(e) { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width - 0.5, y: (e.clientY - r.top) * cv.height / r.height - 0.5, cx: e.clientX - r.left, cy: e.clientY - r.top, rw: r.width, rh: r.height }; }
function drawLoupe(p, x, y) {
  const L = $('loupe'), lx = L.getContext('2d'), c = S.calib, R = 14; L.style.display = 'block';
  lx.imageSmoothingEnabled = false; lx.fillStyle = '#000'; lx.fillRect(0, 0, 224, 224);
  lx.drawImage(off, Math.round(x) - R, Math.round(y) - R, 2 * R, 2 * R, 0, 0, 224, 224);
  lx.strokeStyle = 'rgba(255,90,79,.95)'; lx.lineWidth = 2; lx.beginPath(); lx.moveTo(112, 92); lx.lineTo(112, 132); lx.moveTo(92, 112); lx.lineTo(132, 112); lx.stroke();
  const above = p.cy > 140; L.style.left = clamp(p.cx - 56, 4, p.rw - 116) + 'px'; L.style.top = (above ? Math.max(4, p.cy - 150) : Math.min(p.rh - 116, p.cy + 46)) + 'px';
}
cv.addEventListener('pointerdown', e => {
  if (S.stage === 'calib') {
    const p = evPos(e), c = S.calib; if (!c) return;
    if (S.chkMode) {
      S.chk = { x: p.x, y: p.y }; S.chkMode = false; checkPoint(); drawCalib(); return;
    }
    let best = -1, bd = 1e9;
    c.corners.forEach((q, i) => { const d = Math.hypot((q[0] - p.x) / cv.width * p.rw, (q[1] - p.y) / cv.height * p.rh); if (d < bd) { bd = d; best = i; } });
    if (bd < 46) { S.drag = best; (c.moved || (c.moved = new Set())).add(best); cv.setPointerCapture(e.pointerId); e.preventDefault(); c.corners[best] = [p.x, p.y]; drawCalib(); drawLoupe(p, p.x, p.y); }
  }
});
cv.addEventListener('pointermove', e => {
  if (S.drag < 0) return; const p = evPos(e), c = S.calib; c.corners[S.drag] = [clamp(p.x, 2, c.w - 3), clamp(p.y, 2, c.h - 3)]; drawCalib(); drawLoupe(p, c.corners[S.drag][0], c.corners[S.drag][1]);
});
const endDrag = () => { if (S.drag < 0) return; S.drag = -1; $('loupe').style.display = 'none'; S.calib.snapped = false; S.calib.cov = null; refreshCalib(true); if (S.chk) checkPoint(); };
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
$('btnRedetect').onclick = () => { const c = S.calib; if (c.cands && c.cands.length > 1) { autoDetect(true); toast('Anderer Kandidat (' + (c.candIdx + 1) + ' von ' + c.cands.length + ').'); } else { c.corners = defaultQuad(c.w, c.h, cfg.takeoff); autoDetect(); } };
$('snapTgl').onchange = () => refreshCalib(true);
$('btnCheckPt').onclick = () => { S.chkMode = true; toast('Tippe jetzt die Marke im Bild an.'); };
$('inChk').addEventListener('input', () => checkPoint());
function checkPoint() {
  const out = $('chkOut'); if (!S.chk || !S.cal) { out.textContent = ''; return; }
  const w = ZW.imgToWorld(S.cal, S.chk.x, S.chk.y), soll = num($('inChk').value);
  if (!isFinite(soll)) { out.textContent = 'Gemessen: ' + fmtM(w[0]) + '. Trage den Maßband-Abstand ein, um die Abweichung zu sehen.'; return; }
  const d = (w[0] - soll) * 100; S.chkDev = d;
  out.innerHTML = 'Gemessen ' + fmtM(w[0]) + ', Maßband ' + fmtM(soll) + '. Abweichung <b>' + (d >= 0 ? '+' : '') + nf(d, 1) + ' cm</b> ' + (Math.abs(d) <= 3 ? '(passt)' : Math.abs(d) <= 6 ? '(grenzwertig, Marke oder Ecken genauer setzen)' : '(zu groß: Ecken, Zonenmaße oder Marke prüfen)');
}

/* ------------------------------------------------------------------ Analyse */
const PHASES = ['bg', 'jump', 'land', 'sand'];
function setPhase(p) { const i = PHASES.indexOf(p); document.querySelectorAll('#anPhase span').forEach(s => { const j = PHASES.indexOf(s.dataset.p); s.className = j < i ? 'done' : j === i ? 'on' : ''; }); }
$('btnGo').onclick = () => goAnalyze();
$('btnCancel1').onclick = () => resetAll(); $('btnCancel2').onclick = () => { S.cancel = true; };
async function goAnalyze() {
  if (S.busy) return; const c = S.calib, src = S.src; if (!c || !src || !S.cal) return;
  S.busy = true; S.cancel = false; S.manual = null; S.fix = false;
  // Kalibrierung für spätere Aufnahmen merken (bei unveränderter Kamera)
  const calUsed = S.cal; S.last = { w: c.w, h: c.h, L: c.L, W: c.W, takeoff: cfg.takeoff, corners: c.corners.map(p => p.slice()), cov: c.cov, sigma: c.sigma, snapped: c.snapped, patches: ZW.extractPatches(c.Y, c.w, c.h, c.corners, 14) };
  setStage('analyze'); setPhase('bg'); $('anBar').style.width = '0%'; $('anMsg').textContent = 'Das Video wird auf diesem Gerät ausgewertet. Es wird nichts hochgeladen.';
  $('btnStopLive').hidden = src.kind !== 'live';
  keepAwake(true); pipOpen(src.kind === 'live' ? 'Live-Bild' : src.kind === 'synth' ? 'Simulation' : 'Video', src.kind === 'live');
  const t0 = performance.now();
  try {
    const an = new ZW.Analyzer(calUsed, { fps: src.fps, mode: cfg.mode, nBg: Math.max(5, Math.round(src.fps * 0.3)), ring: Math.max(10, Math.round(src.fps * 0.6)), refPatches: S.last.patches, refSearch: 30, maxSec: 40, zoneDepth: (cfg.zoneDepth || 0) / 100 });
    let k = 0, lastDraw = 0, state = null;
    const total = src.count;
    while (k < total) {
      if (S.cancel) break;
      const rgba = await src.frame(k); if (src.kind === 'live') an.o.fps = src.fps;
      state = an.addFrame(rgba, src.w, src.h); k++;
      if (k - lastDraw >= (pip.on ? 1 : 3) || k === 1) {
        lastDraw = k; putImage(rgba, src.w, src.h); drawAnalysisOverlay(state, calUsed); pipMirror();
        $('anBar').style.width = (src.kind === 'live' ? Math.min(95, (k / (src.fps * 12)) * 100) : (k / total) * 100) + '%';
        setPhase(!an.ready ? 'bg' : state.landed ? 'sand' : state.jumped ? 'land' : 'jump');
        $('anMsg').textContent = !an.ready ? 'Referenzbild der leeren Grube wird aufgenommen.' : state.landed ? 'Landung erkannt. Warte, bis die Grube frei ist.' : state.jumped ? 'Sprung erkannt. Verfolge den Springer bis zur Landung.' : 'Warte auf den Sprung.';
        await tick();
      }
      if (an.ready && k > src.fps && an.stopReady()) break;
    }
    if (S.cancel) { S.busy = false; toast('Abgebrochen.'); return resetAll(); }
    setPhase('sand'); $('anBar').style.width = '100%'; $('anMsg').textContent = 'Sandabdruck wird ausgewertet …'; await tick(); await tick();
    const res = an.finish(); res.msTotal = performance.now() - t0; res.frames = k; res.msPerFrame = res.msTotal / Math.max(1, k); res.srcName = src.name; res.imgW = src.w; res.imgH = src.h; res.wallEnd = Date.now(); if (src._w0 && res.events && res.events.tTakeoff != null) res.wallTake = src._w0 + 1000 * res.events.tTakeoff;
    if (src.kind === 'live') stopLive();
    S.res = res; S.busy = false; showResult(res);
  } catch (err) {
    S.busy = false; console.error(err); toast('Die Auswertung ist fehlgeschlagen: ' + (err && err.message ? err.message : err), 6000); if (src.kind === 'live') stopLive(); setStage('idle');
  }
}
function drawAnalysisOverlay(st, cal) {
  const g = cx, k = px();
  if (cal) { g.beginPath(); cal.imgPts.forEach((p, i) => (i ? g.lineTo(p[0] + 0.5, p[1] + 0.5) : g.moveTo(p[0] + 0.5, p[1] + 0.5))); g.closePath(); g.lineWidth = 1.5 * k; g.strokeStyle = 'rgba(242,194,48,.8)'; g.stroke(); }
  if (st && st.bbox) { const b = st.bbox; g.lineWidth = 2 * k; g.strokeStyle = st.landed ? '#4de3d8' : st.jumped ? '#ff9f43' : '#ffffff'; g.strokeRect(b[0] * 2, b[1] * 2, (b[2] - b[0] + 1) * 2, (b[3] - b[1] + 1) * 2); }
  hud([{ t: st && st.landed ? 'Landung erkannt' : st && st.jumped ? 'Sprung erkannt' : 'Bereit', c: st && st.jumped ? 'good' : '' }, { t: st && st.present ? 'Springer verfolgt' : 'Kein Springer im Bild' }]);
}
function resetAll() {
  S.busy = false; S.cancel = false; if (S.src) { S.src.dispose && S.src.dispose(); } S.src = null; S.calib = null; S.res = null; S.drag = -1; $('loupe').style.display = 'none';
  $('resCard').hidden = true; setStage('idle'); stopLive();
}

/* ------------------------------------------------------------------ Ergebnis */
const GRADE = {
  gut: { cls: 'good', t: 'Zuverlässig', d: 'Kontrast, Zone und Abdruck sind eindeutig. Erwartet wird eine Abweichung von höchstens etwa ± 5 cm.' },
  mittel: { cls: 'warn', t: 'Mit Vorbehalt', d: 'Das Ergebnis ist brauchbar. Bei einer Wertung bitte mit dem Maßband gegenprüfen.' },
  unsicher: { cls: 'bad', t: 'Unsicher, bitte nachmessen', d: 'Die App kann den Landepunkt nicht sicher bestimmen. Der Wert ist gerundet und nur ein Anhaltspunkt.' }
};
function currentValue() {
  const v = ownValue(); if (!v || v.manual || !S.fuse) return v;
  return Object.assign({}, v, { dist: S.fuse.m, u95: S.fuse.u95, grade: S.fuse.grade, fused: S.fuse });
}
function ownValue() {
  const r = S.res; if (!r || !r.ok) return null;
  if (S.manual) return { dist: S.manual.X, u95: S.manual.u95, grade: S.manual.grade, Y: S.manual.Y, X: S.manual.X, manual: true };
  const mode = S.modeShown || r.mode, dist = mode === 'nearest' ? r.nearestM : r.firstM;
  const Xl = (mode === 'nearest' ? r.chosen.nearest : r.chosen.first), Yl = mode === 'nearest' ? r.chosen.nearestY : r.chosen.firstY;
  return { dist, u95: r.uncertainty.u95, grade: r.grade, X: Xl, Y: Yl, manual: false, mode };
}
function showResult(res) {
  S.modeShown = res.mode || cfg.mode; S.manual = null; S.foulManual = null; S.fuseOff = false; S.view = 'top'; S.fix = false; setStage('result'); setSeg(['vwTop', 'vwOrig'], 'vwTop');
  $('resCard').hidden = false; $('resSim').hidden = S.src.kind !== 'synth'; renderResult();
  $('flowCard').hidden = true; // Bühne ausblenden, Ergebnis steht im Mittelpunkt
  $('steps').parentElement.hidden = true;
  setTimeout(() => $('resCard').scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  linkShare();
}
function renderResult() {
  updateFuse(); const r = S.res, v = currentValue(); $('flowCard').hidden = true;
  const ver = $('resVerdict'), dist = $('resDist'), u = $('resU'), notes = $('resNotes');
  notes.innerHTML = ''; $('btnFlip').hidden = !r.dirMismatch || (S.src && S.src.kind === 'live');
  const addNote = (lvl, text) => { const li = document.createElement('li'); li.className = lvl; li.innerHTML = (lvl === 'info' ? ICON.info : ICON.warn) + '<span>' + esc(text) + '</span>'; notes.appendChild(li); };
  r.notes.forEach(n => addNote(n.level, n.text)); S.fuseList = S.fuseAll ? S.fuseAll.list : null; fuseNotes(addNote);
  renderFoul();
  if (!r.ok && !r.afterRGBA) {
    dist.innerHTML = '<span style="font-size:.42em">Keine Messung</span>'; u.textContent = ''; ver.className = 'verdict bad'; ver.innerHTML = ICON.bad + '<div><b>Die Aufnahme konnte nicht ausgewertet werden</b><span>Bitte die Hinweise unten beachten und den Sprung erneut aufnehmen.</span></div>';
    $('ruler').hidden = true; $('stage2').hidden = true; $('cv2Hint').textContent = ''; $('btnFix').hidden = true; $('btnMode').hidden = true; $('resKv').innerHTML = ''; $('btnSave').disabled = true; return;
  }
  $('ruler').hidden = false; $('stage2').hidden = false; $('btnSave').disabled = !r.ok && !S.manual; $('btnFix').hidden = false;
  if (!v) { // kein automatischer Wert, aber Bild vorhanden: nur manuell
    dist.innerHTML = '<span style="font-size:.42em">Kein Abdruck erkannt</span>'; u.textContent = 'Setze den Landepunkt von Hand im Bild.'; ver.className = 'verdict bad'; ver.innerHTML = ICON.bad + '<div><b>Landepunkt nicht gefunden</b><span>Tippe unten auf „Landepunkt korrigieren“ und dann auf den Abdruck.</span></div>';
    $('btnMode').hidden = true; drawRuler(null); drawResultView(); fillKv(); return;
  }
  const g = v.manual && v.grade ? v.grade : v.grade, G = GRADE[g] || GRADE.unsicher, f = ZW.formatResult(v.dist, v.u95, g);
  dist.innerHTML = (f.approx ? '<small>ca.</small>' : '') + '<span>' + nf(f.cm / 100, 2) + '</span><small>m</small>'; u.textContent = f.uText + ' (95 %)' + (v.manual ? ', Landepunkt von Hand gesetzt' : '') + (v.fused ? ', gemeinsam aus ' + v.fused.n + ' Kameras' : '');
  ver.className = 'verdict ' + G.cls; ver.innerHTML = (g === 'gut' ? ICON.ok : ICON.bad) + '<div><b>' + G.t + '</b><span>' + esc(G.d) + '</span></div>';
  const both = r.firstM !== undefined && Math.abs(r.firstM - r.nearestM) > 0.04;
  $('btnFuse').hidden = !S.fuseAll || S.fuseAll.n < 2 || v.manual; $('btnFuse').textContent = S.fuse ? 'Nur diese Kamera zeigen' : 'Gemeinsame Weite zeigen';
  $('btnMode').hidden = !both || v.manual; if (both) $('btnMode').textContent = (S.modeShown === 'nearest' ? 'Erster Bodenkontakt zeigen (' + fmtM(r.firstM) + ')' : 'Nächster Abdruck zeigen (' + fmtM(r.nearestM) + ')');
  drawRuler(v); drawResultView(); fillKv(); updateRefOut();
}
/* Übertreten: Urteil, Absprungbild, Entscheidung der Lehrkraft */
const cmAbs = x => nf(Math.abs(x) * 100, 0);
function foulText(F) {
  const cm = cmAbs; let cls, title, text;
  if (F.state === 'clear') { cls = 'good'; title = 'Kein Übertreten erkannt'; text = 'Die Fußspitze stand beim Absprung etwa ' + cm(F.margin) + ' cm vor der Linie (± ' + cm(F.u95) + ' cm).'; }
  else if (F.state === 'foul') { cls = 'bad'; title = 'Übertreten wahrscheinlich'; text = 'Die Fußspitze stand beim Absprung etwa ' + cm(F.margin) + ' cm jenseits der Linie (± ' + cm(F.u95) + ' cm). Der Versuch ist vermutlich ungültig. Bitte das Absprungbild prüfen.'; }
  else if (F.state === 'unclear') { cls = 'warn'; title = 'Übertreten nicht sicher zu beurteilen'; text = 'Die Fußspitze stand etwa ' + cm(F.margin) + ' cm ' + (F.margin > 0 ? 'jenseits' : 'vor') + ' der Linie, bei einer Unsicherheit von ± ' + cm(F.u95) + ' cm. Bitte das Absprungbild prüfen.'; }
  else { cls = 'neutral'; title = 'Übertreten nicht prüfbar'; text = (F.why || 'Der Absprung war im Bild nicht sicher zu erkennen.') + ' Bitte selbst beurteilen.'; }
  return { cls, title, text };
}
function renderFoul() {
  const box = $('foulBox'), r = S.res, F = r && r.foul;
  if (cfg.foul === false || !F) { box.hidden = true; return; }
  box.hidden = false;
  const ft = foulText(F), cls = ft.cls, title = ft.title; let text = ft.text;
  if (F.rear === true) text += ' Der Absprung lag vermutlich vor der Absprungzone (' + nf(cfg.zoneDepth, 0) + ' cm tief).';
  const ver = $('foulVerdict'); ver.className = 'verdict ' + cls; ver.innerHTML = (cls === 'good' ? ICON.ok : cls === 'neutral' ? ICON.info : ICON.bad) + '<div><b>' + esc(title) + '</b><span>' + esc(text) + '</span></div>';
  drawFoulShot(); syncFoulManual(); renderPeer();
}
function syncFoulManual() { $('foulOk').setAttribute('aria-pressed', S.foulManual === 'ok' ? 'true' : 'false'); $('foulBad').setAttribute('aria-pressed', S.foulManual === 'bad' ? 'true' : 'false'); }
$('foulOk').onclick = () => { S.foulManual = S.foulManual === 'ok' ? null : 'ok'; syncFoulManual(); };
$('foulBad').onclick = () => { S.foulManual = S.foulManual === 'bad' ? null : 'bad'; syncFoulManual(); };
/* Absprungbild mit Linie, Unsicherheit und Fußspitze auf ein Canvas zeichnen (auch für das Senden an das zweite Handy) */
function paintFoulShot(c, r, W) {
  const F = r && r.foul, sh = r && r.takeoffShot;
  if (!sh || !F || F.px == null || F.state === 'unknown') return false;
  W = W || 640; const H = Math.round(W * sh.h / sh.w); c.width = W; c.height = H;
  const g = c.getContext('2d'), k = W / sh.w * sh.scale, tmp = document.createElement('canvas'); tmp.width = sh.w; tmp.height = sh.h;
  tmp.getContext('2d').putImageData(new ImageData(sh.data, sh.w, sh.h), 0, 0); g.imageSmoothingEnabled = true; g.drawImage(tmp, 0, 0, W, H);
  const cal = r.cal, xl = F.lineX || 0, Y0 = -0.4, Y1 = cal.worldPts[1][1] + 0.4, P = (X, Y) => { const q = ZW.worldToImg(cal, X, Y); return [q[0] * k, q[1] * k]; };
  const u = F.u95 || 0, a = P(xl - u, Y0), b = P(xl - u, Y1), c2 = P(xl + u, Y1), d = P(xl + u, Y0);
  g.fillStyle = 'rgba(192,53,47,.22)'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(c2[0], c2[1]); g.lineTo(d[0], d[1]); g.closePath(); g.fill();
  const l0 = P(xl, Y0), l1 = P(xl, Y1); g.strokeStyle = '#ff5a52'; g.lineWidth = 3; g.beginPath(); g.moveTo(l0[0], l0[1]); g.lineTo(l1[0], l1[1]); g.stroke();
  const t = [F.px[0] * k, F.px[1] * k]; g.fillStyle = '#f2c230'; g.strokeStyle = '#161205'; g.lineWidth = 2; g.beginPath(); g.arc(t[0], t[1], 6, 0, 7); g.fill(); g.stroke();
  g.font = '600 15px Barlow, system-ui, sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3; g.textAlign = 'left'; g.strokeText('Fußspitze', t[0] + 10, t[1] - 8); g.fillText('Fußspitze', t[0] + 10, t[1] - 8);
  return true;
}
function drawFoulShot() {
  const c = $('foulCv'), hint = $('foulHint');
  if (!paintFoulShot(c, S.res)) { c.hidden = true; hint.textContent = ''; return; }
  c.hidden = false; hint.textContent = 'Bild beim letzten Bodenkontakt. Rote Linie: Absprunglinie, helle Fläche: Unsicherheit. Gelber Punkt: erkannte Fußspitze.';
}
function fillKv() {
  const r = S.res, kv = $('resKv'), rows = [];
  if (r.ok) {
    rows.push(['Erster Bodenkontakt', fmtM(r.firstM)], ['Nächster Abdruck', fmtM(r.nearestM)], ['Unsicherheit gesamt (95 %)', '± ' + nf(r.uncertainty.u95 * 100, 1) + ' cm']);
    const p = r.uncertainty.parts; rows.push(['… Perspektive', nf(2 * p.geometrie * 100, 1) + ' cm'], ['… Abdruckkante', nf(2 * p.kante * 100, 1) + ' cm'], ['… Kamerabewegung', nf(2 * p.kamera * 100, 1) + ' cm'], ['… Kontrast', nf(2 * p.kontrast * 100, 1) + ' cm'], ['Auflösung am Landepunkt', nf(r.uncertainty.cmPerPxX, 1) + ' cm je Bildpunkt']);
  }
  if (r.events) rows.push(['Flugzeit', nf((r.events.tLanding - r.events.tTakeoff), 2) + ' s']);
  rows.push(['Bildrate der Auswertung', nf(r.fps, 0) + ' Bilder/s'], ['Ausgewertete Bilder', String(r.frames)], ['Rechenzeit', nf(r.msTotal / 1000, 1) + ' s (' + nf(r.msPerFrame, 0) + ' ms je Bild)'], ['Bildgröße', r.imgW + ' × ' + r.imgH]);
  kv.innerHTML = rows.map(x => '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>').join('');
}
function drawRuler(v) {
  const c = $('ruler'), g = c.getContext('2d'), W = c.width, H = c.height, css = getComputedStyle(document.documentElement);
  const tapeC = css.getPropertyValue('--tape').trim() || '#f2c230', ink = '#161205', red = '#c0352f';
  g.clearRect(0, 0, W, H); const maxM = v ? Math.max(2, Math.ceil(v.dist + 0.6)) : 4, x0 = 24, x1 = W - 24, sx = X => x0 + (x1 - x0) * X / maxM;
  g.fillStyle = tapeC; g.fillRect(0, 34, W, 100);
  g.fillStyle = ink; g.textBaseline = 'alphabetic';
  for (let cm = 0; cm <= maxM * 100; cm += 5) {
    const X = cm / 100, x = sx(X), m = cm % 100 === 0, h5 = cm % 50 === 0, h10 = cm % 10 === 0;
    const len = m ? 46 : h5 ? 34 : h10 ? 24 : 13; g.fillRect(x - (m ? 1.5 : 0.75), 34, m ? 3 : 1.5, len);
    if (m) { g.font = '700 30px "Barlow Condensed", Arial Narrow, sans-serif'; g.textAlign = 'center'; g.fillText(String(cm / 100), x, 112); }
  }
  g.font = '600 20px Barlow, system-ui, sans-serif'; g.textAlign = 'right'; g.fillText('m', W - 6, 128);
  if (v) {
    const f = ZW.formatResult(v.dist, v.u95, v.grade), xv = sx(f.cm / 100), xa = sx(Math.max(0, v.dist - v.u95)), xb = sx(v.dist + v.u95);
    g.fillStyle = 'rgba(192,53,47,.28)'; g.fillRect(xa, 34, Math.max(3, xb - xa), 100);
    g.fillStyle = red; g.fillRect(xv - 2.5, 14, 5, 128); g.beginPath(); g.moveTo(xv - 12, 0); g.lineTo(xv + 12, 0); g.lineTo(xv, 18); g.closePath(); g.fill();
  }
  g.fillStyle = red; g.fillRect(sx(0) - 2.5, 28, 5, 112);
  g.fillStyle = ink; g.font = '600 18px Barlow, system-ui, sans-serif'; g.textAlign = 'left'; g.fillText('Absprunglinie', sx(0) + 8, 156);
}

/* Draufsicht / Originalbild */
const cv2 = $('cv2'), c2 = cv2.getContext('2d');
let topCache = null;
function drawResultView() {
  const r = S.res, v = currentValue(); if (!r.afterRGBA) return;
  const cal = r.cal, w = r.imgW, h = r.imgH;
  if (S.view === 'orig') { drawOriginal(r, v); return; }
  const gd = r.grid || { x0: -0.3, x1: cal.worldPts[2][0] + 1, y0: -0.5, y1: cal.worldPts[1][1] + 0.5, res: 0.01 };
  if (!topCache || topCache.r !== r) { topCache = { r, td: ZW.renderTopDown(cal, r.afterRGBA, w, h, r.shift, gd) }; }
  const td = topCache.td, res = gd.res, X0 = 0, X1 = Math.min(gd.x1, Math.max(((v ? v.X : cal.worldPts[2][0] / 2) + 1.1), 2.2)), sx0 = Math.max(0, Math.round((X0 - gd.x0) / res)), sx1 = Math.min(td.w, Math.round((X1 - gd.x0) / res));
  const cw = sx1 - sx0, chh = td.h; cv2.width = cw; cv2.height = chh; $('stage2').style.aspectRatio = cw + ' / ' + chh;
  const tmp = document.createElement('canvas'); tmp.width = td.w; tmp.height = td.h; tmp.getContext('2d').putImageData(new ImageData(td.data, td.w, td.h), 0, 0);
  c2.imageSmoothingEnabled = true; c2.drawImage(tmp, sx0, 0, cw, chh, 0, 0, cw, chh);
  const imp = r.imprint, X2px = X => (X - gd.x0) / res - sx0, Y2px = Y => (Y - gd.y0) / res;
  if (imp && r.contacts) { // Abdruckflächen
    const ov = document.createElement('canvas'); ov.width = imp.nx; ov.height = imp.ny; const ox = ov.getContext('2d'), id = ox.createImageData(imp.nx, imp.ny), chosenId = r.chosenId;
    for (let o = 0; o < imp.labels.length; o++) { const l = imp.labels[o]; if (!l) continue; const hit = l === chosenId, p = o * 4; id.data[p] = hit ? 77 : 255; id.data[p + 1] = hit ? 227 : 176; id.data[p + 2] = hit ? 216 : 60; id.data[p + 3] = hit ? 120 : 90; }
    ox.putImageData(id, 0, 0); c2.drawImage(ov, sx0, 0, cw, chh, 0, 0, cw, chh);
  }
  const k = cw / Math.max(1, cv2.clientWidth), px1 = 1.6 * k;
  // Zone
  c2.strokeStyle = 'rgba(242,194,48,.9)'; c2.lineWidth = px1; const wp = cal.worldPts; c2.beginPath(); [wp[0], wp[1], wp[2], wp[3]].forEach((p, i) => (i ? c2.lineTo(X2px(p[0]), Y2px(p[1])) : c2.moveTo(X2px(p[0]), Y2px(p[1])))); c2.closePath(); c2.stroke();
  // Absprunglinie
  c2.strokeStyle = '#ff5a4f'; c2.lineWidth = 3 * k; c2.beginPath(); c2.moveTo(X2px(0), 0); c2.lineTo(X2px(0), chh); c2.stroke();
  // Teilstriche
  c2.fillStyle = '#fff'; c2.font = '600 ' + Math.round(12 * k) + 'px system-ui,sans-serif'; c2.textAlign = 'center'; c2.strokeStyle = 'rgba(255,255,255,.75)'; c2.lineWidth = 1 * k;
  for (let X = 0.5; X * res * 100 < 1e9 && X <= gd.x1; X += 0.5) { const xx = X2px(X); if (xx < 0 || xx > cw) continue; const whole = Math.abs(X - Math.round(X)) < 1e-6; c2.beginPath(); c2.moveTo(xx, chh); c2.lineTo(xx, chh - (whole ? 10 : 5) * k); c2.stroke(); if (whole) c2.fillText(nf(X, 0) + ' m', xx, chh - 14 * k); }
  if (v) {
    const lx = X2px(v.X), ly = clamp(Y2px(v.Y === undefined ? (cal.worldPts[1][1] / 2) : v.Y), 8 * k, chh - 8 * k);
    c2.fillStyle = 'rgba(77,227,216,.22)'; c2.fillRect(X2px(v.X - v.u95), 0, Math.max(2, X2px(v.X + v.u95) - X2px(v.X - v.u95)), chh);
    c2.strokeStyle = '#4de3d8'; c2.lineWidth = 2.5 * k; c2.beginPath(); c2.moveTo(lx, 0); c2.lineTo(lx, chh); c2.stroke();
    c2.strokeStyle = '#fff'; c2.lineWidth = 2.5 * k; c2.beginPath(); c2.moveTo(X2px(0), ly); c2.lineTo(lx, ly); c2.stroke();
    c2.beginPath(); c2.arc(lx, ly, 7 * k, 0, 7); c2.fillStyle = '#4de3d8'; c2.fill(); c2.lineWidth = 2.5 * k; c2.strokeStyle = '#fff'; c2.stroke();
    const f = ZW.formatResult(v.dist, v.u95, v.grade), label = (f.approx ? 'ca. ' : '') + nf(f.cm / 100, 2) + ' m'; c2.font = '700 ' + Math.round(16 * k) + 'px system-ui,sans-serif'; const tw = c2.measureText(label).width + 14 * k, tx = clamp((X2px(0) + lx) / 2, tw / 2 + 4, cw - tw / 2 - 4), ty = ly > chh / 2 ? ly - 18 * k : ly + 22 * k;
    c2.fillStyle = 'rgba(8,16,15,.82)'; c2.fillRect(tx - tw / 2, ty - 16 * k, tw, 22 * k); c2.fillStyle = '#fff'; c2.textAlign = 'center'; c2.fillText(label, tx, ty);
  }
  (r.otherContacts || []).forEach(o => { const xx = X2px(o.X), yy = Y2px(o.Y); if (xx < 0 || xx > cw) return; c2.strokeStyle = '#ffb03c'; c2.lineWidth = 2 * k; c2.beginPath(); c2.moveTo(xx - 5 * k, yy - 5 * k); c2.lineTo(xx + 5 * k, yy + 5 * k); c2.moveTo(xx + 5 * k, yy - 5 * k); c2.lineTo(xx - 5 * k, yy + 5 * k); c2.stroke(); });
  topCache.geo = { sx0, res, gd, cw, chh };
  $('cv2Hint').textContent = S.fix ? 'Tippe auf die der Absprunglinie nächste Kante des Abdrucks.' : 'Türkis: gewerteter Abdruck. Orange: weitere Abdrücke. Rot: Absprunglinie. Das türkise Band zeigt die Unsicherheit.';
}
function drawOriginal(r, v) {
  const w = r.imgW, h = r.imgH; cv2.width = w; cv2.height = h; $('stage2').style.aspectRatio = w + ' / ' + h; topCache = topCache || {};
  const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.afterRGBA), w, h), 0, 0); c2.drawImage(tmp, 0, 0);
  const cal = r.cal, k = w / Math.max(1, cv2.clientWidth); c2.lineWidth = 2 * k;
  const wp = cal.worldPts; c2.strokeStyle = 'rgba(242,194,48,.9)'; c2.beginPath(); cal.imgPts.forEach((p, i) => (i ? c2.lineTo(p[0] + r.shift[0] + 0.5, p[1] + r.shift[1] + 0.5) : c2.moveTo(p[0] + r.shift[0] + 0.5, p[1] + r.shift[1] + 0.5))); c2.closePath(); c2.stroke();
  const P = (X, Y) => { const q = ZW.worldToImg(cal, X, Y); return [q[0] + r.shift[0] + 0.5, q[1] + r.shift[1] + 0.5]; };
  const a = P(0, wp[0][1]), b = P(0, wp[1][1]); c2.strokeStyle = '#ff5a4f'; c2.lineWidth = 4 * k; c2.beginPath(); c2.moveTo(a[0], a[1]); c2.lineTo(b[0], b[1]); c2.stroke();
  if (v) { const y0 = wp[0][1], y1 = wp[1][1], p0 = P(v.X, y0), p1 = P(v.X, y1), pm = P(v.X, v.Y === undefined ? (y0 + y1) / 2 : v.Y), t0 = P(0, v.Y === undefined ? (y0 + y1) / 2 : v.Y);
    c2.strokeStyle = '#4de3d8'; c2.lineWidth = 3 * k; c2.beginPath(); c2.moveTo(p0[0], p0[1]); c2.lineTo(p1[0], p1[1]); c2.stroke(); c2.strokeStyle = '#fff'; c2.beginPath(); c2.moveTo(t0[0], t0[1]); c2.lineTo(pm[0], pm[1]); c2.stroke();
    c2.beginPath(); c2.arc(pm[0], pm[1], 6 * k, 0, 7); c2.fillStyle = '#4de3d8'; c2.fill(); c2.strokeStyle = '#fff'; c2.lineWidth = 2 * k; c2.stroke(); }
  $('cv2Hint').textContent = 'Originalbild nach der Landung mit eingezeichneter Zone, Absprunglinie und Landepunkt.';
}
$('vwTop').onclick = () => { S.view = 'top'; setSeg(['vwTop', 'vwOrig'], 'vwTop'); drawResultView(); };
$('vwOrig').onclick = () => { S.view = 'orig'; S.fix = false; setSeg(['vwTop', 'vwOrig'], 'vwOrig'); drawResultView(); };
$('btnFuse').onclick = () => { S.fuseOff = !S.fuseOff; renderResult(); };
$('btnMode').onclick = () => { S.modeShown = S.modeShown === 'nearest' ? 'first' : 'nearest'; S.manual = null; renderResult(); };
$('btnFix').onclick = () => { if (S.view !== 'top') { S.view = 'top'; setSeg(['vwTop', 'vwOrig'], 'vwTop'); } S.fix = !S.fix; $('btnFix').textContent = S.fix ? 'Korrigieren beenden' : 'Landepunkt korrigieren'; drawResultView(); };
cv2.addEventListener('pointerdown', e => {
  if (!S.fix || S.view !== 'top' || !topCache || !topCache.geo) return;
  const r = S.res, g = topCache.geo, b = cv2.getBoundingClientRect(), x = (e.clientX - b.left) * cv2.width / b.width, y = (e.clientY - b.top) * cv2.height / b.height;
  const X = g.gd.x0 + (x + g.sx0) * g.res, Y = g.gd.y0 + y * g.res, p = r.uncertainty ? r.uncertainty.parts : { geometrie: 0.03, kamera: 0.01, referenz: 0 };
  const u95 = 2 * Math.hypot(p.geometrie, p.kamera, p.referenz || 0, 0.015, 0.012);
  S.manual = { X, Y, u95, grade: u95 <= 0.10 ? 'mittel' : 'unsicher' }; S.fix = false; $('btnFix').textContent = 'Landepunkt korrigieren'; renderResult(); toast('Landepunkt von Hand gesetzt.');
});
$('btnFlip').onclick = async () => {
  cfg.takeoff = cfg.takeoff === 'left' ? 'right' : 'left'; persist(); syncCfgUi();
  const c = S.calib; if (!c) return; c.corners = [c.corners[3], c.corners[2], c.corners[1], c.corners[0]]; c.cov = null; c.snapped = false; S.last = null;
  if (S.src && S.src.restart) { await S.src.restart(); } $('resCard').hidden = true; $('flowCard').hidden = false; $('steps').parentElement.hidden = false; setStage('calib'); refreshCalib(true); toast('Absprunglinie getauscht. Prüfe die Zone und starte die Auswertung neu.');
};
function updateRefOut() {
  const v = currentValue(), ref = num($('inRef').value), out = $('refOut'); if (!v || !isFinite(ref)) { out.textContent = ''; return; }
  const d = (v.dist - ref) * 100; out.innerHTML = 'Abweichung zum Maßband: <b>' + (d >= 0 ? '+' : '') + nf(d, 1) + ' cm</b> ' + (Math.abs(d) <= 5 ? '(innerhalb ± 5 cm)' : '(außerhalb ± 5 cm)');
}
$('inRef').addEventListener('input', updateRefOut);
$('btnAgain').onclick = () => { resetAll(); window.scrollTo(0, 0); };
$('btnSave').onclick = () => {
  const v = currentValue(); if (!v || S.saved) { if (S.saved) toast('Dieser Sprung ist schon gespeichert.'); return; }
  const ref = num($('inRef').value), f = ZW.formatResult(v.dist, v.u95, v.grade);
  const j = { id: ZW.acctNewId(), t: Date.now(), m: f.cm / 100, u: Math.round(v.u95 * 1000) / 10, g: v.grade, mode: v.manual ? 'manuell' : (S.modeShown || 'first'), ref: isFinite(ref) ? ref : null, name: $('inName').value.trim(), sim: S.src && S.src.kind === 'synth', truth: S.src && S.src.truth ? (S.modeShown === 'nearest' ? S.src.truth.firstX : S.src.truth.firstX) : null };
  const F = S.res && S.res.foul; if (cfg.foul !== false && F) { j.foul = F.state; if (F.margin != null && F.state !== 'unknown') j.foulM = Math.round(F.margin * 100); } if (S.foulManual) j.foulDec = S.foulManual;
  const pr = LK.link && LK.link.state === 'open' && cfg.foul !== false && F ? peerFor(S.res) : null;
  if (pr) { const pf = pr.p.foul; if (pf) j.foul2 = pf.state; if (pr.p.dist) j.dist2 = Math.round(pr.p.dist.m * 100) / 100; const fz = ZW.fuseFoul([F, pf]); if (fz.n) { j.foul = fz.conflict ? 'unclear' : fz.state; j.foulM = Math.round(fz.margin * 100); } }
  cfg.jumps.unshift(j); cfg.jumps = cfg.jumps.slice(0, 300); persist(); acSoon(); S.saved = true; updateCount(); toast('Sprung gespeichert.'); $('inRef').value = ''; $('inName').value = '';
};
function updateCount() { $('jumpCount').textContent = cfg.jumps.length ? '(' + cfg.jumps.length + ')' : ''; }

/* ------------------------------------------------------------------ Sprungliste & Validierung */
function renderJumps() {
  const box = $('jumpList');
  if (!cfg.jumps.length) { box.innerHTML = '<div class="empty">Noch keine Sprünge gespeichert.<br>Miss einen Sprung und tippe auf „Sprung speichern“.</div>'; return; }
  const rows = cfg.jumps.map((j, i) => {
    const d = j.ref !== null && j.ref !== undefined ? (j.m - j.ref) * 100 : null, cls = j.g === 'gut' ? 'good' : j.g === 'mittel' ? 'warn' : 'bad';
    const dt = new Date(j.t), ds = dt.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ' ' + dt.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    return '<tr><td class="num">' + (cfg.jumps.length - i) + '</td><td>' + esc(j.name || ds) + (j.sim ? ' <span class="sim">Sim</span>' : '') + (j.foulDec === 'bad' ? '<div class="fl"><span class="chip bad">Übertreten</span></div>' : j.foulDec === 'ok' ? '' : j.foul === 'foul' ? '<div class="fl"><span class="chip warn">Übertreten?</span></div>' : '') + '</td><td class="num"><b>' + nf(j.m, 2) + ' m</b></td><td class="num">± ' + nf(j.u, 0) + '</td><td><span class="chip ' + cls + '">' + (j.g === 'gut' ? 'zuverlässig' : j.g) + '</span></td><td class="num">' + (j.ref != null ? nf(j.ref, 2) + ' m' : '–') + '</td><td class="num">' + (d !== null ? (d >= 0 ? '+' : '') + nf(d, 1) + ' cm' : '–') + '</td><td><button class="btn sm ghost" data-del="' + i + '" aria-label="Sprung löschen">×</button></td></tr>';
  }).join('');
  box.innerHTML = '<div class="tablewrap"><table><thead><tr><th class="num">Nr.</th><th>Name</th><th class="num">Weite</th><th class="num">± cm</th><th>Güte</th><th class="num">Maßband</th><th class="num">Diff.</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  box.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { acDead(cfg.jumps.splice(+b.dataset.del, 1)[0]); persist(); updateCount(); renderJumps(); acSoon(); }));
}
$('btnClear').onclick = async () => { if (!cfg.jumps.length) return; const ok = await modal('<h2 style="margin:0 0 6px">Liste leeren?</h2><p class="muted">Alle ' + cfg.jumps.length + ' gespeicherten Sprünge werden gelöscht.</p>', [{ label: 'Abbrechen', value: false }, { label: 'Löschen', value: true, primary: true }]); if (ok) { cfg.jumps.forEach(acDead); cfg.jumps = []; persist(); updateCount(); renderJumps(); acSoon(); } };
$('btnCsv').onclick = async () => {
  const head = 'Nr;Datum;Name;Weite_m;Unsicherheit_cm;Güte;Wertung;Massband_m;Abweichung_cm;Simulation;Uebertreten_Auto;Fussspitze_zur_Linie_cm;Uebertreten_Entscheidung;Uebertreten_Kamera2;Weite_Kamera2_m';
  const lines = cfg.jumps.slice().reverse().map((j, i) => [i + 1, new Date(j.t).toISOString().slice(0, 16).replace('T', ' '), (j.name || '').replace(/;/g, ','), nf(j.m, 2), nf(j.u, 0), j.g, j.mode, j.ref != null ? nf(j.ref, 2) : '', j.ref != null ? nf((j.m - j.ref) * 100, 1) : '', j.sim ? 'ja' : '', j.foul === 'foul' ? 'wahrscheinlich' : j.foul === 'clear' ? 'nein' : j.foul === 'unclear' ? 'unsicher' : j.foul === 'unknown' ? 'nicht pruefbar' : '', j.foulM != null ? j.foulM : '', j.foulDec === 'bad' ? 'Uebertreten' : j.foulDec === 'ok' ? 'gueltig' : '', j.foul2 === 'foul' ? 'wahrscheinlich' : j.foul2 === 'clear' ? 'nein' : j.foul2 === 'unclear' ? 'unsicher' : j.foul2 === 'unknown' ? 'nicht pruefbar' : '', j.dist2 != null ? nf(j.dist2, 2) : ''].join(';'));
  const text = [head].concat(lines).join('\n');
  await modal('<h2 style="margin:0 0 8px">Sprungliste</h2><textarea id="csvTa" readonly>' + esc(text) + '</textarea>', [{ label: 'Schließen', value: 0 }, { label: 'Kopieren', value: 1, primary: true }]).then(async v => { if (v) { try { await navigator.clipboard.writeText(text); toast('Kopiert.'); } catch (e) { toast('Kopieren nicht möglich. Text im Feld markieren und kopieren.'); } } });
};
function renderCheck() {
  const real = cfg.jumps.filter(j => !j.sim && j.ref != null), sim = cfg.jumps.filter(j => j.sim), box = $('valStats'), plot = $('valPlot');
  if (!real.length) { box.innerHTML = '<div class="empty">Noch keine Vergleichswerte.<br>Trage beim Ergebnis den Maßband-Wert ein und speichere den Sprung.' + (sim.length ? '<br><span class="small">' + sim.length + ' simulierte Sprünge zählen hier nicht.</span>' : '') + '</div>'; plot.innerHTML = ''; return; }
  const d = real.map(j => (j.m - j.ref) * 100), n = d.length, mean = d.reduce((a, b) => a + b, 0) / n, sd = n > 1 ? Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0, mae = d.reduce((a, b) => a + Math.abs(b), 0) / n, mx = Math.max(...d.map(Math.abs)), in5 = d.filter(x => Math.abs(x) <= 5).length;
  box.innerHTML = '<div class="stat"><div><b>' + n + '</b><span>Vergleiche</span></div><div><b>' + nf(mae, 1) + '</b><span>Mittel |Diff.| cm</span></div><div><b>' + (mean >= 0 ? '+' : '') + nf(mean, 1) + '</b><span>Mittel Diff. cm</span></div><div><b>' + nf(sd, 1) + '</b><span>Streuung cm</span></div><div><b>' + in5 + ' / ' + n + '</b><span>innerhalb ± 5 cm</span></div><div><b>' + nf(mx, 1) + '</b><span>Größte Diff. cm</span></div></div>' + (n < 10 ? '<p class="small muted" style="margin-top:10px">Mit weniger als 10 Vergleichen sind Mittelwert und Streuung noch wenig aussagekräftig.</p>' : '');
  const W = 560, H = 150, pad = 28, lim = Math.max(10, Math.ceil(mx / 5) * 5), sx = v => pad + (W - 2 * pad) * (v + lim) / (2 * lim);
  let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto" role="img" aria-label="Abweichungen vom Maßband in cm"><rect x="' + sx(-5) + '" y="14" width="' + (sx(5) - sx(-5)) + '" height="80" fill="var(--good-soft)"/>';
  for (let v = -lim; v <= lim; v += 5) svg += '<line x1="' + sx(v) + '" y1="94" x2="' + sx(v) + '" y2="' + (v % 10 === 0 ? 102 : 98) + '" stroke="var(--muted)"/>' + (v % 10 === 0 ? '<text x="' + sx(v) + '" y="118" font-size="12" text-anchor="middle" fill="var(--muted)">' + (v > 0 ? '+' : '') + v + '</text>' : '');
  svg += '<line x1="' + sx(0) + '" y1="14" x2="' + sx(0) + '" y2="94" stroke="var(--ink)" stroke-width="1.5"/><line x1="' + pad + '" y1="94" x2="' + (W - pad) + '" y2="94" stroke="var(--muted)"/>';
  const sorted = d.map((v, i) => ({ v, g: real[i].g })).sort((a, b) => a.v - b.v), rows = {};
  sorted.forEach(o => { const key = Math.round(o.v * 2) / 2, c = rows[key] = (rows[key] || 0) + 1; const col = o.g === 'gut' ? 'var(--good)' : o.g === 'mittel' ? 'var(--warn)' : 'var(--bad)'; svg += '<circle cx="' + sx(clamp(o.v, -lim, lim)) + '" cy="' + (88 - (c - 1) * 13) + '" r="5.5" fill="' + col + '" stroke="var(--surface)" stroke-width="1.5"/>'; });
  svg += '<text x="' + W / 2 + '" y="142" font-size="12" text-anchor="middle" fill="var(--muted)">Abweichung (App minus Maßband) in cm. Grünes Band: ± 5 cm.</text></svg>'; plot.innerHTML = svg;
}

/* ------------------------------------------------------------------ Eingaben starten */
async function startWithFile(file) {
  if (!file || S.busy) return;
  try {
    resetAll(); $('flowCard').hidden = false; setStage('calib'); $('steps').parentElement.hidden = false; $('calPanel').hidden = true; hud([{ t: 'Video wird geöffnet …' }]); cv.width = 640; cv.height = 360; cx.fillStyle = '#0b1211'; cx.fillRect(0, 0, 640, 360);
    const src = await openVideoFile(file); S.sim = false; await beginCalibration(src);
  } catch (e) { console.error(e); toast(e.message || 'Das Video konnte nicht geöffnet werden.', 6000); resetAll(); }
}
$('btnMeasure').onclick = () => { $('fileRec').value = ''; $('fileRec').click(); };
$('btnPick').onclick = () => { $('filePick').value = ''; $('filePick').click(); };
$('fileRec').addEventListener('change', e => startWithFile(e.target.files && e.target.files[0]));
$('filePick').addEventListener('change', e => startWithFile(e.target.files && e.target.files[0]));
$('btnDemo').onclick = async () => {
  if (S.busy) return; const preset = DEMOS[demoIdx++ % DEMOS.length];
  try { resetAll(); $('steps').parentElement.hidden = false; const src = makeSynthSource(preset); S.sim = true; S.last = null; await beginCalibrationSim(src, preset); } catch (e) { console.error(e); toast('Demo fehlgeschlagen: ' + e.message, 5000); resetAll(); }
};
async function beginCalibrationSim(src, preset) {
  // Demo: Kalibrierung wie in der App, aber mit den Zonenmaßen der Simulation
  const sceneL = src.truth ? 4 : cfg.L; cfg.L = 4; cfg.W = 1; cfg.takeoff = 'left'; syncCfgUi();
  hud([{ t: 'Simulation: ' + preset.name }]); await beginCalibration(src);
}

/* ------------------------------------------------------------------ Live-Kamera (nur wo der Browser sie freigibt) */
function stopLive() { if (S.live) { try { S.live.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* */ } cancelAnimationFrame(S.live.raf); S.live = null; } }
// Live-Kamera nicht verfügbar: Grund nennen und gleich den Weg über die Kamera-App anbieten
async function liveBlocked(why) {
  let embedded = false; try { embedded = window.self !== window.top; } catch (e) { embedded = true; }
  const txt = why === 'none' ? 'Auf diesem Gerät wurde keine Kamera gefunden.'
    : embedded ? 'In dieser eingebetteten Ansicht sperrt der Browser den Zugriff auf die Kamera. Das lässt sich in der App nicht einschalten. Für das Live-Bild muss die Seite als eigene Webseite über https geöffnet werden.'
    : why === 'api' ? 'Dieser Browser gibt die Kamera nur bei einer sicheren Adresse (https) frei. Die Datei direkt vom Gerät zu öffnen genügt dafür nicht.'
    : 'Der Zugriff auf die Kamera wurde nicht erlaubt. Erlaube ihn in den Einstellungen des Browsers für diese Seite und tippe dann erneut auf „Live-Kamera“.';
  const go = await modal('<h3 style="margin:0 0 8px">Live-Bild nicht möglich</h3><p style="margin:0 0 8px">' + esc(txt) + '</p><p style="margin:0">Du kannst trotzdem sofort messen: Die Kamera-App nimmt den Sprung auf, die Auswertung startet danach direkt hier.</p>',
    [{ label: 'Schließen', value: false }, { label: 'Mit Kamera-App aufnehmen', value: true, primary: true }]);
  if (go) { $('fileRec').value = ''; $('fileRec').click(); }
}
async function startLive() {
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) return liveBlocked('api');
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }); }
  catch (e) { return liveBlocked(e && e.name === 'NotFoundError' ? 'none' : 'denied'); }
  resetAll(); keepAwake(true); const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = stream; await v.play().catch(() => { });
  await new Promise(r => { if (v.videoWidth) r(); else v.onloadedmetadata = r; });
  const k = Math.min(1, cfg.res / Math.max(v.videoWidth, v.videoHeight)), W = Math.round(v.videoWidth * k / 2) * 2, H = Math.round(v.videoHeight * k / 2) * 2;
  const can = document.createElement('canvas'); can.width = W; can.height = H; const g = can.getContext('2d', { willReadFrequently: true });
  S.live = { stream, v, can, g, W, H, raf: 0 };
  $('flowCard').hidden = false; $('steps').parentElement.hidden = false; setStage('calib'); $('calPanel').hidden = true; $('idleCard').hidden = true;
  // Vorschau mit automatischer Zonenerkennung
  let lastDet = 0, quad = null, conf = 0, stable = 0, vfail = false;
  const loop = ts => {
    if (!S.live || S.stage !== 'calib' || S.calib) return;
    g.drawImage(v, 0, 0, W, H); const id = g.getImageData(0, 0, W, H); putImage(id.data, W, H);
    if (ts - lastDet > 1200) {
      lastDet = ts; let nq = null, nc = 0;
      try { const r = ZW.detectZone(id.data, W, H, cfg.L, cfg.W); if (r.ok && r.cands[0].conf >= 0.35) { nq = ZW.orientQuad(r.cands[0].corners, cfg.takeoff); nc = r.cands[0].conf; } } catch (e) { nq = null; }
      // Stabil, wenn das Viereck bei mehreren Messungen hintereinander fast an derselben Stelle liegt
      if (nq && quad && nq.every((p, i) => Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1]) <= 0.012 * W)) stable++; else stable = nq ? 1 : 0;
      quad = nq; conf = nc;
      if (stable < 3) vfail = false;
      // Übernommen wird nur, wenn die geprüfte Zonensuche (Linien einrasten) dieselbe Zone bestätigt. Das wird einmal je ruhiger Phase versucht.
      if (cfg.zoneAuto !== false && stable === 3 && conf >= 0.5 && !S.live.frozen) {
        let v = null; try { v = ZW.findZone(id.data, W, H, cfg.L, cfg.W, cfg.takeoff); } catch (e) { v = null; }
        if (v && v.ok) { toast('Zone erkannt und übernommen.'); return freeze(); }
        vfail = true;
      }
    }
    if (quad) { cx.beginPath(); quad.forEach((p, i) => (i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1]))); cx.closePath(); cx.lineWidth = 3 * px(); cx.strokeStyle = stable >= 2 ? '#3ecf8e' : '#f2c230'; cx.stroke(); }
    const auto = cfg.zoneAuto !== false;
    hud([quad ? vfail ? { t: 'Zone gefunden, aber die Linien sind nicht sauber genug. Näher herangehen oder „Zone übernehmen“ und von Hand setzen.', c: 'warn' } : { t: auto ? (stable >= 2 ? 'Zone erkannt: Kamera ruhig halten …' : 'Zone gefunden, wird geprüft …') : 'Zone erkannt', c: 'good' } : { t: 'Zone suchen: Alle vier Ecken der Markierung sollen im Bild sein, etwas Abstand halten', c: 'warn' }]);
    S.live.raf = requestAnimationFrame(loop);
  };
  S.live.raf = requestAnimationFrame(loop);
  const btn = document.createElement('button'); btn.className = 'btn primary'; btn.id = 'btnFreeze'; btn.type = 'button'; btn.textContent = 'Zone übernehmen'; btn.style.marginTop = '12px'; btn.style.width = '100%';
  const cancel = document.createElement('button'); cancel.className = 'btn ghost'; cancel.type = 'button'; cancel.textContent = 'Abbrechen'; cancel.style.marginTop = '8px'; cancel.style.width = '100%';
  const holder = document.createElement('div'); holder.id = 'liveBtns'; holder.appendChild(btn); holder.appendChild(cancel); stageEl.parentElement.appendChild(holder);
  cancel.onclick = () => { holder.remove(); resetAll(); };
  const freeze = async () => {
    S.live.frozen = true; holder.remove(); cancelAnimationFrame(S.live.raf); g.drawImage(v, 0, 0, W, H); const first = g.getImageData(0, 0, W, H).data;
    const src = { kind: 'live', w: W, h: H, fps: 20, native: 20, count: Infinity, name: 'Live-Kamera', _t: 0, _n: 0, _t0: 0,
      async first() { return first; },
      async frame() { const now = performance.now(); if (this._n === 0) { this._t0 = now; this._w0 = Date.now(); } const target = this._t0 + this._n * 50; if (target > now) await sleep(target - now); this._n++; g.drawImage(v, 0, 0, W, H); const el = (performance.now() - this._t0) / 1000; if (this._n > 10) this.fps = clamp(this._n / el, 6, 30); return g.getImageData(0, 0, W, H).data; },
      async restart() { }, dispose() { } };
    $('btnStopLive').onclick = () => { S.stopLive = true; src.count = src._n + 1; };
    await beginCalibration(src);
  };
  btn.onclick = freeze;
}
$('btnLive').onclick = () => startLive();

/* ------------------------------------------------------------------ Zweites Handy (zweite Kamera) */
const LK = { link: null, inbox: [], dlg: null, view: 'pick', role: 'main', code: '', msg: '', msgCls: '', wasOpen: false };
const ROOM_KEY = 'zw-room', ROOM_TTL = 12 * 3600e3;
const peerName = () => (LK.link && LK.link.peer && LK.link.peer.name) || 'Zweites Handy';
const peerCount = () => (LK.link ? LK.link.peerList.length : 0);
const peerNames = () => (LK.link && LK.link.peerList.length ? LK.link.peerList.map(p => p.name || 'Handy').join(' und ') : 'Zweites Handy');
function setLkMsg(t, c) { LK.msg = t || ''; LK.msgCls = c || ''; renderLkDialog(); }
function roomSave(code, role) { try { localStorage.setItem(ROOM_KEY, JSON.stringify({ code, role, t: Date.now() })); } catch (e) { /* ohne Speicher */ } }
function roomForget() { try { localStorage.removeItem(ROOM_KEY); } catch (e) { /* */ } }
function roomSaved() { try { const o = JSON.parse(localStorage.getItem(ROOM_KEY) || 'null'); if (o && ZW.relayParse(o.code) && Date.now() - o.t < ROOM_TTL) return o; } catch (e) { /* */ } return null; }
const BROKER_OK = /^wss:\/\/\S+$|^ws:\/\/(127\.0\.0\.1|localhost)[:/]\S*$/;
function brokerList() { const b = String(cfg.broker || '').trim(); return BROKER_OK.test(b) ? [b] : null; }
/* Raum betreten. role: 'main' (hat den Code erzeugt), 'join' (hat Link oder Code bekommen), 'auto' (nach dem Neuladen). */
async function joinRoom(code, role) {
  if (LK.link) LK.link.close(true);
  const o = { name: ZW.deviceName() }, bl = brokerList(); if (bl) o.brokers = bl;
  const l = LK.link = new ZW.Relay(o); LK.inbox = []; LK.wasOpen = false; LK.code = code; LK.role = role; LK.msg = ''; LK.msgCls = '';
  l.onState((st, info) => { if (l === LK.link) onLinkState(st, info); });
  l.onMessage(m => { if (l === LK.link) onLinkMsg(m); });
  roomSave(code, role); linkChip(); renderLkDialog();
  try { await l.join(code); if (l === LK.link && S.res) linkShare(); }
  catch (e) { if (l === LK.link) setLkMsg((e && e.message) || 'Die Verbindung ist fehlgeschlagen.', 'bad'); }
}
function onLinkState(st, info) {
  if (info && info.status) { renderLkDialog(); return; }
  if (info && info.busy && !LK.wasOpen) { LK.msg = 'In diesem Raum sind schon zwei Handys. Bitte am Hauptgerät einen neuen Code erstellen.'; LK.msgCls = 'bad'; }
  if (st === 'open' && info && info.hello && info.first === false) { LK.addView = false; toast('Weitere Kamera verbunden.'); if (S.res) linkShare(); }
  if (st === 'open' && !LK.wasOpen) {
    LK.wasOpen = true; LK.msg = ''; LK.msgCls = ''; toast('Zweite Kamera verbunden.');
    if (LK.role !== 'main' && LK.dlg) LK.dlg.close();
    if (S.res) linkShare();
  } else if (st === 'lost') toast('Verbindung zur zweiten Kamera unterbrochen.', 5000);
  else if (st === 'waiting' && info && info.gone) { LK.wasOpen = false; toast('Das zweite Handy hat die Verbindung verlassen.', 5000); }
  linkChip(); renderLkDialog(); if (S.stage === 'result') renderPeer();
}
const CHIP = { open: ['good', () => (peerCount() > 1 ? peerCount() + ' Handys verbunden' : peerName() + ' verbunden')], waiting: ['', () => 'Wartet auf zweites Handy'], connecting: ['', () => 'Verbinde …'], lost: ['warn', () => 'Verbindung unterbrochen'], failed: ['bad', () => 'Kein Vermittler erreichbar'] };
function linkChip() {
  const c = $('linkChip'), l = LK.link, st = l ? l.state : 'idle', b = $('btnLink'), ci = CHIP[st];
  c.hidden = !ci; b.textContent = st === 'open' ? (peerCount() > 1 ? 'Weitere Kameras: ' + peerCount() + ' verbunden' : 'Zweite Kamera: ' + peerName() + ' verbunden') : 'Zweites Handy verbinden';
  if (!ci) return;
  c.className = ('chip linkchip ' + ci[0]).trim(); c.textContent = ci[1]();
}
/* Daten vom anderen Handy sind nicht vertrauenswürdig: nur erwartete Felder und Typen übernehmen */
function cleanPeer(m) {
  const fin = x => typeof x === 'number' && isFinite(x), p = { id: String(m.id).slice(0, 24), from: String(m.from || '').slice(0, 24), name: String(m.name || 'Handy').slice(0, 24), wallEnd: fin(m.wallEnd) ? m.wallEnd : null, wallTake: fin(m.wallTake) ? m.wallTake : null, dist: null, foul: null, img: null, rx: Date.now() };
  if (m.dist && fin(m.dist.m) && fin(m.dist.u95) && m.dist.u95 > 0) p.dist = { m: m.dist.m, u95: m.dist.u95, grade: ['gut', 'mittel', 'unsicher'].includes(m.dist.grade) ? m.dist.grade : 'unsicher' };
  if (m.foul && ['clear', 'foul', 'unclear', 'unknown'].includes(m.foul.state)) p.foul = { state: m.foul.state, margin: fin(m.foul.margin) ? m.foul.margin : null, u95: fin(m.foul.u95) ? m.foul.u95 : null, why: String(m.foul.why || '').slice(0, 200) };
  if (p.foul && p.foul.state !== 'unknown' && (p.foul.margin == null || p.foul.u95 == null)) p.foul.state = 'unknown';
  if (typeof m.img === 'string' && m.img.length < 250000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(m.img)) p.img = m.img;
  return p;
}
function onLinkMsg(m) {
  if (!m || m.k !== 'res' || m.id == null) return;
  const p = cleanPeer(m), i = LK.inbox.findIndex(x => x.id === p.id && x.from === p.from);
  if (i >= 0) LK.inbox[i] = p; else LK.inbox.push(p);
  if (LK.inbox.length > 30) LK.inbox.shift();
  if (S.stage === 'result' && S.res) { const mine = LK.inbox[i >= 0 ? i : LK.inbox.length - 1]; renderResult(); if (hitFor(S.res, p.from) && hitFor(S.res, p.from).p === mine) toast('Ergebnis von ' + p.name + ' ist da.'); }
}
/* eigenes Ergebnis an die anderen Handys schicken (immer der eigene Wert, nie die gemeinsame Weite, sonst würde doppelt gezählt) */
function linkShare() {
  const l = LK.link; if (!l || !S.res || !['open', 'waiting', 'lost'].includes(l.state)) return;
  const r = S.res, v = ownValue(), F = r.foul, msg = { k: 'res', id: String(r.wallEnd || Date.now()), wallEnd: r.wallEnd || Date.now(), wallTake: r.wallTake || null, name: ZW.deviceName(), dist: v ? { m: v.dist, u95: v.u95, grade: v.grade } : null, foul: null, img: null };
  if (cfg.foul !== false && F) {
    msg.foul = { state: F.state, margin: F.margin == null ? null : F.margin, u95: F.u95 == null ? null : F.u95, why: F.why || '' };
    try { const c = document.createElement('canvas'); if (paintFoulShot(c, r, 480)) msg.img = c.toDataURL('image/jpeg', 0.78); } catch (e) { /* ohne Bild */ }
  }
  l.send(msg);
}
/* Welches Ergebnis eines anderen Handys gehört zu diesem Sprung? Beide Absprungzeiten (Uhren abgeglichen), sonst die Zeit der Auswertung. */
function hitFor(r, from) {
  const l = LK.link; if (!l || !r) return null; let best = null, bs = Infinity, exact = false;
  for (const p of LK.inbox) {
    if (from && p.from !== from) continue;
    let d, ex = false;
    if (r.wallTake && p.wallTake) { d = Math.abs(r.wallTake - l.toLocal(p.wallTake, p.from)); ex = true; if (d > 4000) continue; }
    else if (r.wallEnd && p.wallEnd) { d = Math.abs(r.wallEnd - l.toLocal(p.wallEnd, p.from)); if (d > 60000) continue; } else continue;
    const sc = ex ? d : 1e5 + d; if (sc < bs) { bs = sc; best = p; exact = ex; }
  }
  return best ? { p: best, exact } : null;
}
const peerFor = r => hitFor(r, null);
/* alle verbundenen anderen Handys mit ihrem Ergebnis zu diesem Sprung (hit ist null, solange es fehlt) */
function peersFor(r) { const l = LK.link; return l ? l.peerList.map(dev => ({ dev, hit: hitFor(r, dev.id) })) : []; }
const ORD = ['Zweite', 'Dritte'];
/* Weiten aller Kameras zusammenführen, wenn sie zusammenpassen */
function updateFuse() {
  const r = S.res, own = r && r.ok ? ownValue() : null; S.fuseAll = null; S.fuse = null; S.fuseNames = [];
  if (!own || own.manual || !LK.link) return;
  const list = [{ m: own.dist, u95: own.u95, grade: own.grade }]; S.fuseNames = ['Diese Kamera'];
  for (const { dev, hit } of peersFor(r)) if (hit && hit.p.dist) { list.push({ m: hit.p.dist.m, u95: hit.p.dist.u95, grade: hit.p.dist.grade }); S.fuseNames.push(dev.name || hit.p.name); }
  if (list.length < 2) return;
  const f = ZW.fuseDist(list); S.fuseAll = f; if (f && f.n >= 2 && !S.fuseOff) S.fuse = f;
}
function fuseNotes(addNote) {
  const f = S.fuseAll; if (!f || !f.dropped.length) return;
  for (const i of f.dropped) { const d = Math.abs(S.fuseList ? S.fuseList[i] - f.m : 0); addNote('warn', 'Die Weite von ' + S.fuseNames[i] + ' weicht um ' + nf(d * 100, 0) + ' cm ab und wurde nicht verwendet. Bitte mit dem Maßband nachprüfen.'); }
}
const sgnCm = x => (x > 0 ? '+' : x < 0 ? '−' : '') + cmAbs(x) + ' cm';
function fusedText(F, pfs, names) {
  const list = [F].concat(pfs), fz = ZW.fuseFoul(list), all = ['Diese Kamera'].concat(names);
  if (!fz.n) return { cls: 'neutral', title: 'Übertreten nicht prüfbar', text: 'Keine der Kameras konnte den Absprung sicher beurteilen. Bitte selbst beurteilen.' };
  const who = fz.n === list.length ? (list.length === 2 ? 'Beide Kameras zusammen' : 'Alle drei Kameras zusammen') : fz.n === 1 ? (fz.used[0] === 0 ? 'Nur diese Kamera konnte es beurteilen' : 'Nur ' + all[fz.used[0]] + ' konnte es beurteilen') : fz.n + ' von ' + list.length + ' Kameras zusammen', u = cmAbs(fz.u95);
  if (fz.conflict) return { cls: 'warn', title: 'Die Kameras widersprechen sich', text: fz.used.map(i => all[i] + ': ' + sgnCm(list[i].margin)).join(', ') + ' zur Linie (plus heißt jenseits). Bitte alle Absprungbilder ansehen und selbst entscheiden.' };
  if (fz.state === 'clear') return { cls: 'good', title: 'Kein Übertreten erkannt', text: who + ': Die Fußspitze stand etwa ' + cmAbs(fz.margin) + ' cm vor der Linie (± ' + u + ' cm).' };
  if (fz.state === 'foul') return { cls: 'bad', title: 'Übertreten wahrscheinlich', text: who + ': Die Fußspitze stand etwa ' + cmAbs(fz.margin) + ' cm jenseits der Linie (± ' + u + ' cm). Bitte die Absprungbilder prüfen.' };
  return { cls: 'warn', title: 'Übertreten nicht sicher zu beurteilen', text: who + ': Die Fußspitze stand etwa ' + cmAbs(fz.margin) + ' cm ' + (fz.margin > 0 ? 'jenseits' : 'vor') + ' der Linie, bei einer Unsicherheit von ± ' + u + ' cm. Bitte die Absprungbilder prüfen.' };
}
const verdictHtml = t => (t.cls === 'good' ? ICON.ok : t.cls === 'neutral' ? ICON.info : ICON.bad) + '<div><b>' + esc(t.title) + '</b><span>' + esc(t.text) + '</span></div>';
function renderPeer() {
  const box = $('peerBox'), fused = $('fusedVerdict'), own = $('ownLabel'), r = S.res, F = r && r.foul, l = LK.link;
  const linked = l && (l.state === 'open' || l.state === 'lost') && l.peerList.length && cfg.foul !== false && F;
  if (!linked) { box.hidden = true; fused.hidden = true; own.hidden = true; box.innerHTML = ''; return; }
  const devs = peersFor(r), v = currentValue(); own.hidden = false; own.textContent = 'Diese Kamera (dieses Gerät)'; box.hidden = false; box.innerHTML = '';
  const pfs = [], names = []; let anyHit = false;
  devs.forEach(({ dev, hit }, k) => {
    const sfx = k ? String(k + 1) : '', name = dev.name || 'Handy';
    box.insertAdjacentHTML('beforeend', '<p class="small" id="peerTitle' + sfx + '" style="margin:16px 0 0;font-weight:600"></p><div class="verdict" id="peerVerdict' + sfx + '" style="margin-top:8px"></div><img class="foulcv" id="peerImg' + sfx + '" alt="Absprungbild" hidden><p class="small muted" id="peerNote' + sfx + '" style="margin:6px 0 0"></p>');
    const title = $('peerTitle' + sfx), pv = $('peerVerdict' + sfx), img = $('peerImg' + sfx), note = $('peerNote' + sfx);
    title.textContent = ORD[k] + ' Kamera (' + name + ')';
    if (!hit) { pv.className = 'verdict neutral'; pv.innerHTML = ICON.info + '<div><b>Wartet auf das Ergebnis</b><span>Sobald dieses Handy den Sprung ausgewertet hat, erscheint hier sein Urteil.</span></div>'; return; }
    anyHit = true; const p = hit.p, pf = p.foul; pfs.push(pf); names.push(name);
    if (pf) { const t = foulText(pf); pv.className = 'verdict ' + t.cls; pv.innerHTML = verdictHtml(t); }
    else { pv.className = 'verdict neutral'; pv.innerHTML = ICON.info + '<div><b>Keine Übertreten-Prüfung</b><span>Dieses Handy hat dazu nichts geliefert.</span></div>'; }
    if (p.img) { img.src = p.img; img.hidden = false; }
    let nt = ''; if (p.dist && v) { const d = (p.dist.m - ownValue().dist) * 100; nt = 'Weite dieser Kamera: ' + nf(p.dist.m, 2) + ' m (' + (Math.abs(d) < 0.5 ? 'gleich wie' : (d >= 0 ? '+' : '−') + nf(Math.abs(d), 0) + ' cm zu') + ' deiner Kamera). '; }
    if (!hit.exact) nt += 'Zugeordnet nach der Uhrzeit der Auswertung (' + new Date(l.toLocal(p.wallEnd, p.from)).toLocaleTimeString('de-DE') + '). Bitte prüfen, dass es derselbe Sprung ist.';
    note.textContent = nt.trim();
  });
  if (!anyHit) { fused.hidden = true; return; }
  const ft = fusedText(F, pfs, names); fused.className = 'verdict ' + ft.cls; fused.innerHTML = verdictHtml(ft); fused.hidden = false;
}

/* ----- Verbinden: Dialog (Auswahl, Beitreten, Raum, Verbunden) */
const IN_CLAUDE = (() => { try { return /claude\.(ai|com)|claudeusercontent/.test(location.hostname); } catch (e) { return false; } })();
const LK_HTML = '<h3>Zweites Handy verbinden</h3>'
  + '<div id="lkArt" hidden><p>Hier im Claude-Fenster ist die Verbindung nicht möglich. Das Fenster erlaubt keine Verbindung ins Internet und keine Kamera.</p><p>Bitte die App direkt öffnen, auf <b>beiden</b> Handys:</p><p><a id="lkArtLink" class="btn primary" target="_blank" rel="noopener" style="display:block;text-align:center;text-decoration:none"></a></p></div>'
  + '<div id="lkPick"><p class="small" style="margin-top:0">Welches Handy ist das hier?</p>'
  + '<button type="button" class="btn primary" id="lkMain" style="width:100%;min-height:52px">Hauptkamera: Code anzeigen</button>'
  + '<button type="button" class="btn" id="lkSecond" style="width:100%;min-height:52px;margin-top:8px">Weitere Kamera: Code eingeben</button>'
  + '<p class="small muted" style="margin:12px 0 0">Am einfachsten: Auf der Hauptkamera erscheint ein QR-Code. Die zweite Kamera scannt ihn mit der normalen Kamera-App des Handys, mehr ist nicht nötig. Beide Handys brauchen Internet, es muss nicht dasselbe Netz sein.</p></div>'
  + '<div id="lkJoinView" hidden><p class="small" style="margin-top:0">Code von der Hauptkamera eintippen. Groß- und Kleinschreibung ist egal.</p>'
  + '<div class="row" style="align-items:center"><input class="lkurl" id="lkIn" aria-label="Code von der Hauptkamera" placeholder="XXXX-XXXX" maxlength="60" autocomplete="off" autocapitalize="characters" spellcheck="false" style="font-size:20px;letter-spacing:.08em"><button type="button" class="btn primary" id="lkJoin">Beitreten</button></div>'
  + '<div class="row" style="margin-top:10px"><button type="button" class="btn sm ghost" id="lkBack">Zurück</button></div></div>'
  + '<div id="lkRoom" hidden><p class="small" id="lkHow" style="margin-top:0"></p>'
  + '<div class="lkcode" id="lkCode" aria-live="polite"></div>'
  + '<canvas class="qr" id="lkQr" role="img" aria-label="QR-Code zum Verbinden" hidden></canvas>'
  + '<div class="row" style="align-items:center"><input class="lkurl" id="lkUrl" readonly aria-label="Link zum Verbinden"><button type="button" class="btn sm" id="lkCopy">Link kopieren</button><button type="button" class="btn sm" id="lkShare" hidden>Teilen</button></div>'
  + '<p id="lkStat" class="small" style="margin:10px 0 0;font-weight:600"></p>'
  + '<div class="row" style="margin-top:8px"><button type="button" class="btn sm primary" id="lkRetry" hidden>Erneut versuchen</button><button type="button" class="btn sm" id="lkNew">Neuer Code</button><button type="button" class="btn sm ghost" id="lkLeave">Abbrechen</button></div></div>'
  + '<div id="lkDone" hidden><p><b id="lkWho"></b> <span id="lkWhoV">ist verbunden</span>. Die Handys tauschen jetzt ihre Ergebnisse aus. Mit bis zu drei Handys wird die Weite genauer. Es geht kein Video über den Vermittler, nur kleine Ergebnisse, und alles ist mit dem Code verschlüsselt.</p>'
  + '<p class="small" style="font-weight:600;margin-bottom:4px">So steht die zweite Kamera gut</p><ul class="small" style="margin:0 0 10px;padding-left:20px;display:grid;gap:4px"><li>Quer zur Sprungrichtung, in etwa auf Höhe der Absprunglinie und der Zone, am besten auf der anderen Seite der Bahn als das erste Handy.</li><li>Fest montiert (Stativ, Klammer), nicht von Hand gehalten.</li><li>Auf jedem Handy die Zone eigens markieren und „Absprunglinie liegt links/rechts“ passend zum eigenen Bild wählen.</li><li>Auf beiden Handys die Live-Kamera starten, bevor der Springer losläuft. Beide Handys im Vordergrund lassen.</li></ul>'
  + '<div class="row"><button type="button" class="btn sm primary" id="lkAdd">Drittes Handy hinzufügen</button><button type="button" class="btn sm" id="lkHang">Verbindung trennen</button></div></div>'
  + '<p id="lkMsg" class="small lkmsg" role="status"></p>'
  + '<details id="lkDet" style="margin-top:8px" hidden><summary class="small" style="cursor:pointer">Verbindungsdetails</summary><div id="lkBr" class="small" style="display:grid;gap:2px;margin-top:6px"></div></details>'
  + '<div class="row" style="justify-content:flex-end;margin-top:6px"><button type="button" class="btn" id="lkClose">Schließen</button></div>';
function openLinkDialog() {
  const root = $('modalRoot'); root.innerHTML = '';
  const m = document.createElement('div'), box = document.createElement('div'); m.className = 'modal';
  box.className = 'box linkbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Zweites Handy verbinden'); box.innerHTML = LK_HTML; m.appendChild(box); root.appendChild(m);
  const onKey = ev => { if (ev.key === 'Escape') { ev.preventDefault(); dlg.close(); } };
  const dlg = LK.dlg = { box, close() { document.removeEventListener('keydown', onKey, true); if (m.parentNode === root) root.innerHTML = ''; if (LK.dlg === dlg) LK.dlg = null; } };
  document.addEventListener('keydown', onKey, true); m.addEventListener('click', ev => { if (ev.target === m) dlg.close(); });
  const q = id => box.querySelector('#' + id);
  const base = ZW.relayUrl('').split('#')[0]; q('lkArtLink').href = base; q('lkArtLink').textContent = 'App öffnen: ' + base.replace(/^https?:\/\//, '');
  q('lkMain').onclick = () => { LK.view = 'room'; joinRoom(ZW.relayNewCode(), 'main'); };
  q('lkSecond').onclick = () => { LK.view = 'join'; renderLkDialog(); setTimeout(() => { try { q('lkIn').focus(); } catch (e) { /* */ } }, 50); };
  q('lkBack').onclick = () => { LK.view = 'pick'; setLkMsg(''); };
  q('lkCopy').onclick = async () => { const el = q('lkUrl'); try { await navigator.clipboard.writeText(el.value); toast('Link kopiert.'); } catch (e) { el.focus(); el.select(); toast('Link markiert. Jetzt kopieren.'); } };
  q('lkShare').hidden = typeof navigator.share !== 'function'; q('lkShare').onclick = () => { navigator.share({ title: 'Zonenweitsprung AI', text: 'Zweite Kamera verbinden (Code ' + ZW.relayFormat(LK.code) + ')', url: q('lkUrl').value }).catch(() => { }); };
  const go = () => { const c = ZW.relayParse(q('lkIn').value); if (!c) return setLkMsg('Der Code hat 8 Zeichen, zum Beispiel KC9Z-BC9D. Er enthält keine 0, O, 1, I oder L.', 'bad'); LK.view = 'room'; joinRoom(c, 'join'); };
  q('lkJoin').onclick = go; q('lkIn').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); go(); } });
  q('lkIn').addEventListener('input', () => { if (/[#=]/.test(q('lkIn').value) && ZW.relayParse(q('lkIn').value)) go(); });
  q('lkNew').onclick = () => joinRoom(ZW.relayNewCode(), 'main');
  q('lkRetry').onclick = () => joinRoom(LK.code, LK.role);
  q('lkLeave').onclick = () => { if (peerCount() > 0) { LK.addView = false; renderLkDialog(); return; } if (LK.link) LK.link.close(); roomForget(); LK.code = ''; LK.view = 'pick'; setLkMsg(''); linkChip(); };
  q('lkAdd').onclick = () => { LK.addView = true; renderLkDialog(); };
  q('lkHang').onclick = () => { if (LK.link) LK.link.close(); roomForget(); LK.inbox = []; LK.code = ''; LK.view = 'pick'; linkChip(); renderPeer(); dlg.close(); toast('Verbindung getrennt.'); };
  q('lkClose').onclick = () => dlg.close();
  LK.view = LK.link && LK.code ? 'room' : 'pick'; renderLkDialog();
}
function renderLkDialog() {
  const d = LK.dlg; if (!d) return; const q = id => d.box.querySelector('#' + id), l = LK.link, st = l ? l.state : 'idle', has = !!(l && LK.code && st !== 'idle' && st !== 'closed'), done = has && st === 'open' && !(LK.addView && peerCount() < 2);
  if (IN_CLAUDE) { for (const id of ['lkPick', 'lkJoinView', 'lkRoom', 'lkDone', 'lkDet']) q(id).hidden = true; q('lkArt').hidden = false; return; }
  const view = has ? 'room' : (LK.view === 'join' ? 'join' : 'pick');
  q('lkPick').hidden = view !== 'pick'; q('lkJoinView').hidden = view !== 'join'; q('lkRoom').hidden = view !== 'room' || done; q('lkDone').hidden = !done; q('lkWho').textContent = peerNames(); q('lkWhoV').textContent = peerCount() > 1 ? 'sind verbunden' : 'ist verbunden'; q('lkAdd').hidden = peerCount() >= 2 || LK.role !== 'main';
  if (view === 'room') {
    q('lkCode').textContent = ZW.relayFormat(LK.code); const url = ZW.relayUrl(LK.code), main = LK.role === 'main';
    if (q('lkUrl').value !== url) { q('lkUrl').value = url; try { ZW.qrDraw(q('lkQr'), url, { ecl: 'L', px: 7 }); q('lkQr').dataset.ok = '1'; } catch (e) { q('lkQr').dataset.ok = ''; } }
    q('lkQr').hidden = !q('lkQr').dataset.ok || !main;
    q('lkHow').textContent = main ? 'Zweite Kamera: Seite öffnen und diesen QR-Code mit der Kamera-App scannen. Oder den Link schicken. Oder den Code eintippen („Weitere Kamera: Code eingeben“). Bis zu drei Handys gehen in einen Raum. Das geht in jedem Netz, auch mit Mobilfunk.' : 'Dieses Handy ist dem Raum beigetreten. Sobald die Hauptkamera da ist, verbinden sich beide von selbst.';
    const sts = l && l.status ? Object.entries(l.status) : [], okN = sts.filter(e => e[1].s === 'ok').length;
    let txt = { connecting: 'Verbinde mit dem Vermittler …', waiting: main ? 'Warte auf das zweite Handy …' : 'Warte auf die Hauptkamera …', lost: 'Verbindung unterbrochen. Neuer Versuch läuft …', failed: 'Keine Verbindung zum Vermittler.' }[st] || '';
    if (st === 'waiting' && sts.length > okN) txt += ' (' + okN + ' von ' + sts.length + ' Vermittlern erreicht. Finden sich die Handys nicht, sperrt eines der Netze einen anderen Vermittler.)';
    q('lkStat').textContent = txt; q('lkRetry').hidden = st !== 'failed'; q('lkNew').hidden = peerCount() > 0; q('lkLeave').textContent = peerCount() > 0 ? 'Zurück' : 'Abbrechen';
    const br = q('lkBr'); br.textContent = ''; for (const [u, x] of sts) { const r = document.createElement('div'); r.textContent = (x.s === 'ok' ? '✓ ' : x.s === 'fail' ? '✗ ' : '… ') + ZW.relayLabel(u) + (x.s === 'fail' && x.err ? ': ' + x.err : ''); br.appendChild(r); }
    q('lkDet').hidden = !sts.length;
  } else q('lkDet').hidden = true;
  const m = q('lkMsg'); m.textContent = LK.msg; m.className = 'small lkmsg ' + (LK.msgCls || '');
}
function handleLinkHash() {
  const h = location.hash || '', strip = () => { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* */ } };
  if (/zr=/.test(h)) { const c = ZW.relayParse(h); strip(); openLinkDialog(); LK.view = 'room'; if (c) joinRoom(c, 'join'); else setLkMsg('Dieser Link enthält keinen gültigen Code. Bitte am Hauptgerät einen neuen erstellen.', 'bad'); return; }
  if (ZW.linkParse(h)) { strip(); toast('Dieser Link gehört zur alten Verbindungsart. Bitte am Hauptgerät „Zweites Handy verbinden“ neu starten.', 8000); return; }
  const s = roomSaved(); if (s) joinRoom(s.code, s.role === 'join' ? 'join' : s.role === 'main' ? 'main' : 'auto');
}
/* ------------------------------------------------------------------ Konto (Login): verschlüsselte Sprungliste auf dem Server */
const ACCT_KEY = 'zw-acct', API_DEFAULT = 'https://zonenweitsprung-konto.vercel.app/api/acct';
const AC = { a: new ZW.Acct({ api: '' }), st: 'out', msg: '', busy: false, pending: false, timer: 0, dlg: null, view: 'login', info: null, infoFor: '' };
const acApi = () => String(cfg.api || API_DEFAULT || '').trim();
function acStore(on) { try { const s = AC.a.session(); localStorage.removeItem(ACCT_KEY); sessionStorage.removeItem(ACCT_KEY); if (on && s) (cfg.acctKeep !== false ? localStorage : sessionStorage).setItem(ACCT_KEY, JSON.stringify(s)); } catch (e) { /* ohne Speicher */ } }
function acRestore() { try { const raw = localStorage.getItem(ACCT_KEY) || sessionStorage.getItem(ACCT_KEY); if (raw) { AC.a.api = acApi(); if (AC.a.restore(JSON.parse(raw))) AC.st = 'ok'; } } catch (e) { /* kaputter Eintrag */ } }
function acDead(j) { if (j && j.id) cfg.dead = (cfg.dead || []).filter(d => d.id !== j.id).concat([{ id: j.id, t: Date.now() }]); }
function acErr(e) {
  const c = e && e.code;
  if (c === 'login') return 'Name oder Passwort stimmt nicht.';
  if (c === 'locked') return 'Zu viele Versuche. Bitte in ' + ((e.data && e.data.retry) || 60) + ' Sekunden nochmal probieren.';
  if (c === 'exists') return 'Dieser Name ist schon vergeben. Nimm einen anderen.';
  if (c === 'invite') return 'Der Einladungscode stimmt nicht.';
  if (c === 'idtoken') return 'Der Server hat die Anmeldung bei Google oder Apple nicht akzeptiert. Bitte nochmal versuchen.';
  if (c === 'rate') return 'Von diesem Netz wurden gerade zu viele Konten angelegt. Bitte später nochmal probieren.';
  if (c === 'provider') return 'Diese Anmeldeart ist auf dem Server nicht eingerichtet.';
  if (c === 'origin') return 'Der Server erlaubt diese Webseite nicht.';
  if (c === 'big') return 'Die Liste ist zu groß für das Konto.';
  return (e && e.message) || 'Das hat nicht geklappt.';
}
async function acSync(why) {
  if (!AC.a.active) return;
  if (AC.busy) { AC.pending = true; return; }
  AC.busy = true; AC.st = 'busy'; acUi();
  try {
    ZW.acctEnsureIds(cfg.jumps);
    const m = await AC.a.sync({ jumps: cfg.jumps, dead: cfg.dead || [] });
    const fin = ZW.acctMerge({ jumps: cfg.jumps, dead: cfg.dead || [] }, m, Date.now()); // in der Zwischenzeit gespeicherte Sprünge nicht verlieren
    const changed = fin.jumps.length !== m.jumps.length || fin.dead.length !== m.dead.length;
    cfg.jumps = fin.jumps; cfg.dead = fin.dead; persist(); updateCount(); if (!$('tab-jumps').hidden) renderJumps();
    AC.st = 'ok'; AC.msg = ''; if (changed) AC.pending = true;
  } catch (e) {
    if (e.code === 'offline') { AC.st = 'offline'; AC.msg = 'Kein Netz zum Konto-Server. Die Liste bleibt auf dem Gerät und wird später abgeglichen.'; }
    else if (e.code === 'login') { const soc = AC.a.social; AC.a.forget(); acStore(false); AC.st = 'out'; AC.view = 'login'; AC.msg = soc ? 'Abgemeldet: Die Sitzung ist abgelaufen oder das Konto wurde gelöscht. Bitte neu anmelden.' : 'Abgemeldet: Name oder Passwort passen nicht mehr. Wurde das Passwort an einem anderen Gerät geändert? Bitte neu anmelden.'; }
    else { AC.st = 'error'; AC.msg = acErr(e); }
    if (why === 'user') toast(AC.msg);
  } finally { AC.busy = false; acUi(true); if (AC.pending && AC.a.active && AC.st === 'ok') { AC.pending = false; acSoon(); } else AC.pending = false; }
}
function acSoon() { if (!AC.a.active) return; clearTimeout(AC.timer); AC.timer = setTimeout(() => acSync('auto'), 1500); if (AC.busy) AC.pending = true; }
function acTime(t) { return t ? new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : ''; }
function acUi(full) {
  const on = AC.a.active, c = $('acctChip'), l = $('acctLine'), has = !!acApi(), nm = (AC.a.name || '').length > 22 ? AC.a.name.slice(0, 21) + '…' : (AC.a.name || '');
  c.hidden = !has && !on;
  c.className = ('chip linkchip ' + (!on ? '' : AC.st === 'ok' ? 'good' : AC.st === 'offline' ? 'warn' : AC.st === 'error' ? 'bad' : '')).trim();
  c.textContent = !on ? 'Anmelden' : AC.st === 'busy' ? nm + ' · gleicht ab …' : AC.st === 'offline' ? nm + ' · offline' : AC.st === 'error' ? nm + ' · Fehler' : nm;
  if (!on && !has) { l.innerHTML = ''; }
  else if (!on) { l.innerHTML = '<span>Nicht angemeldet: Die Liste liegt nur auf diesem Gerät.</span> <button class="btn sm" id="acLineBtn" type="button">Anmelden</button>' + (AC.msg ? '<div class="small" style="color:var(--bad);flex-basis:100%">' + esc(AC.msg) + '</div>' : ''); const b = $('acLineBtn'); if (b) b.onclick = () => openAcDialog(); }
  else { l.innerHTML = '<span>Angemeldet als <b>' + esc(AC.a.name) + '</b>. Die Liste wird verschlüsselt auf dem Server gesichert' + (AC.a.last ? ' (zuletzt ' + acTime(AC.a.last) + ' Uhr)' : '') + '.</span> <button class="btn sm" id="acLineBtn" type="button">Jetzt abgleichen</button>' + (AC.msg && AC.st !== 'ok' ? '<div class="small" style="color:var(--bad);flex-basis:100%">' + esc(AC.msg) + '</div>' : ''); const b = $('acLineBtn'); if (b) b.onclick = () => { acSync('user'); }; }
  if (AC.dlg) { if (full && AC.shown !== (on ? 'in' : 'out')) renderAcDialog(); else { const s = AC.dlg.box.querySelector('#acStat'); if (s) s.textContent = acStatText(); } }
}
function acStatText() { return AC.st === 'busy' ? 'Gleicht ab …' : AC.st === 'offline' ? 'Offline. ' + AC.msg : AC.st === 'error' ? AC.msg : AC.a.last ? 'Zuletzt abgeglichen um ' + acTime(AC.a.last) + ' Uhr.' : 'Verbunden.'; }
const AC_WARN = '<div class="verdict warn" style="margin:8px 0"><div><b>Passwort gut aufschreiben</b><span>Die Daten werden im Browser verschlüsselt. Der Server kann sie nicht lesen, und es gibt kein „Passwort vergessen“. Geht das Passwort verloren, sind die Daten im Konto nicht mehr lesbar.</span></div></div>';
function acSocHtml() {
  const p = (AC.info && AC.info.providers) || {}; if (!p.google && !p.apple) return '';
  return '<div id="acSoc"><p class="small muted" style="margin:0 0 6px">Schnell anmelden, ohne Passwort. Das Konto entsteht beim ersten Mal von selbst.</p>'
    + '<label class="toggle small" style="min-height:36px"><input type="checkbox" id="acSocAck"> Ich habe verstanden: Bei Google oder Apple kann der Server meine Liste lesen. Bei Name und Passwort nicht.</label>'
    + '<div id="acSocBtns" hidden><div style="display:flex;flex-direction:column;gap:8px;align-items:flex-start;margin:6px 0">' + (p.google ? '<div id="acGoogle" style="min-height:44px"></div>' : '')
    + (p.apple ? '<div id="appleid-signin" class="signin-button" data-color="black" data-border="true" data-type="sign in" data-width="260" data-height="44" style="min-height:44px;width:260px"></div>' : '') + '</div></div>'
    + '<div class="small muted" style="text-align:center;margin:8px 0">oder mit Name und Passwort</div></div>';
}
const acLoad = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = () => no(new Error('Das Anmelde-Skript von Google oder Apple konnte nicht geladen werden. Netz oder Werbeblocker prüfen.')); document.head.appendChild(s); });
const acNonce = () => { const u = crypto.getRandomValues(new Uint8Array(18)); let s = ''; u.forEach(x => { s += String.fromCharCode(x); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
async function acOidc(prov, token, nonce) {
  const box = AC.dlg && AC.dlg.box, msg = t => { const m = box && box.querySelector('#acMsg'); if (m) { m.textContent = t || ''; m.style.color = t ? 'var(--bad)' : ''; } };
  const k = box && box.querySelector('#acKeep'); if (k) cfg.acctKeep = k.checked; AC.a.api = acApi(); msg('Anmelden …');
  try { await AC.a.loginOidc(prov, token, nonce); persist(); acStore(true); AC.st = 'ok'; AC.msg = ''; AC.view = 'login'; acUi(true); await acSync('user'); toast('Angemeldet.'); }
  catch (e) { msg(acErr(e)); }
}
async function acSocInit(box) {
  const p = (AC.info && AC.info.providers) || {}, msg = t => { const m = box.querySelector('#acMsg'); if (m) { m.textContent = t || ''; m.style.color = t ? 'var(--bad)' : ''; } };
  try {
    if (p.google) {
      if (!AC.gDone) { await acLoad('https://accounts.google.com/gsi/client'); AC.gNonce = acNonce(); google.accounts.id.initialize({ client_id: p.google, nonce: AC.gNonce, callback: r => acOidc('google', r && r.credential, AC.gNonce), ux_mode: 'popup', auto_select: false }); AC.gDone = true; }
      const g = box.querySelector('#acGoogle'); if (g && !g.firstChild) google.accounts.id.renderButton(g, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', shape: 'rectangular', logo_alignment: 'left', locale: 'de', width: 260 });
    }
    if (p.apple) {
      if (!AC.aDone) {
        await acLoad('https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/de_DE/appleid.auth.js'); AC.aNonce = acNonce();
        document.addEventListener('AppleIDSignInOnSuccess', ev => { const t = ev.detail && ev.detail.authorization && ev.detail.authorization.id_token; if (t) acOidc('apple', t, AC.aNonce); });
        document.addEventListener('AppleIDSignInOnFailure', ev => { const er = ev.detail && ev.detail.error; if (er && er !== 'popup_closed_by_user') { const m = AC.dlg && AC.dlg.box.querySelector('#acMsg'); if (m) { m.textContent = 'Die Anmeldung bei Apple hat nicht geklappt (' + er + ').'; m.style.color = 'var(--bad)'; } } });
        AppleID.auth.init({ clientId: p.apple, scope: 'email', redirectURI: location.origin + location.pathname, state: 'zw', nonce: AC.aNonce, usePopup: true }); AC.aDone = true;
      }
      if (AppleID.auth.renderButton) AppleID.auth.renderButton();
    }
  } catch (e) { msg(e && e.message); }
}
function acHtml() {
  if (IN_CLAUDE) return '<h3>Konto</h3><p class="small">In der Vorschau in Claude ist der Login gesperrt. Öffne die App auf ihrer eigenen Webseite:</p><p><a id="acArtLink" target="_blank" rel="noopener"></a></p><div class="row" style="justify-content:flex-end"><button class="btn" id="acClose" type="button">Schließen</button></div>';
  if (AC.a.active) {
    return '<h3>Konto</h3><p class="small" style="margin:0 0 6px">Angemeldet' + (AC.a.social ? ' mit ' + (AC.a.prov === 'apple' ? 'Apple' : 'Google') : '') + ' als <b>' + esc(AC.a.name) + '</b></p><p class="small muted" id="acStat" style="margin:0 0 10px">' + esc(acStatText()) + '</p>'
      + (AC.a.social ? '<p class="small muted">Die Liste liegt auf dem Server und ist auf jedem Gerät da, auf dem du dich anmeldest. Der Server legt sie verschlüsselt ab, kann sie aber selbst lesen. Mit Schülernamen ist ein Konto mit Name und Passwort sicherer.</p>' : '<p class="small muted">Die Liste liegt verschlüsselt auf dem Server und ist auf jedem Gerät da, auf dem du dich anmeldest. Der Server sieht keine Namen und keine Weiten.</p>')
      + '<div class="row stretch" style="margin:8px 0"><button class="btn primary" id="acSync" type="button">Jetzt abgleichen</button><button class="btn" id="acOut" type="button">Abmelden</button></div>'
      + '<label class="toggle small" style="min-height:36px"><input type="checkbox" id="acWipe"> Beim Abmelden die Liste auf diesem Gerät löschen</label>'
      + '<details style="margin-top:10px"><summary>Passwort ändern</summary><form id="acPwForm" autocomplete="off"><div class="field"><label for="acOld">Jetziges Passwort</label><input id="acOld" type="password" autocomplete="current-password"></div><div class="field" style="margin-top:6px"><label for="acNew">Neues Passwort (mindestens 8 Zeichen)</label><input id="acNew" type="password" autocomplete="new-password"></div><div class="row" style="margin-top:8px"><button class="btn" type="submit" id="acPwGo">Passwort ändern</button></div></form></details>'
      + '<details style="margin-top:6px"><summary>Konto löschen</summary><form id="acDelForm" autocomplete="off"><p class="small muted">Löscht das Konto und alle Daten auf dem Server für immer. Die Liste auf diesem Gerät bleibt.</p><div class="field"><label for="acDelPw">Passwort zur Bestätigung</label><input id="acDelPw" type="password" autocomplete="current-password"></div><div class="row" style="margin-top:8px"><button class="btn" type="submit" id="acDelGo" style="color:var(--bad)">Konto endgültig löschen</button></div></form></details>'
      + '<p class="small" id="acMsg" role="status" style="margin:10px 0 0"></p><div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn ghost" id="acClose" type="button">Schließen</button></div>';
  }
  const reg = AC.view === 'register', need = reg && AC.info && AC.info.invite;
  return '<h3>Konto</h3>' + acSocHtml() + '<div class="row" style="margin:0 0 10px"><button class="btn sm' + (reg ? '' : ' primary') + '" id="acTabIn" type="button">Anmelden</button><button class="btn sm' + (reg ? ' primary' : '') + '" id="acTabReg" type="button">Neues Konto</button></div>'
    + '<p class="small muted" style="margin:0 0 8px">' + (reg ? 'Ein Konto speichert deine Sprungliste sicher auf einem Server, damit sie auf jedem Gerät da ist.' : 'Melde dich an, um deine gespeicherte Liste zu laden.') + '</p>'
    + '<form id="acForm" autocomplete="on"><div class="field"><label for="acName">Name</label><input id="acName" name="username" type="text" autocomplete="username" autocapitalize="off" spellcheck="false" placeholder="z. B. mueller-sport"></div>'
    + '<div class="field" style="margin-top:6px"><label for="acPw">Passwort' + (reg ? ' (mindestens 8 Zeichen)' : '') + '</label><input id="acPw" name="password" type="password" autocomplete="' + (reg ? 'new-password' : 'current-password') + '"></div>'
    + (reg ? '<div class="field" style="margin-top:6px"><label for="acPw2">Passwort wiederholen</label><input id="acPw2" type="password" autocomplete="new-password"></div>' : '')
    + (need ? '<div class="field" style="margin-top:6px"><label for="acInv">Einladungscode</label><input id="acInv" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"></div>' : '')
    + (reg ? AC_WARN + '<label class="toggle small" style="min-height:36px"><input type="checkbox" id="acAck"> Ich habe das verstanden</label>' : '')
    + '<label class="toggle small" style="min-height:36px"><input type="checkbox" id="acKeep"' + (cfg.acctKeep !== false ? ' checked' : '') + '> Auf diesem Gerät angemeldet bleiben</label>'
    + '<p class="small" id="acMsg" role="status" style="margin:6px 0 0;min-height:1.3em"></p>'
    + '<div class="row" style="justify-content:flex-end;margin-top:10px"><button class="btn ghost" id="acClose" type="button">Abbrechen</button><button class="btn primary" id="acGo" type="submit">' + (reg ? 'Konto anlegen' : 'Anmelden') + '</button></div></form>';
}
function renderAcDialog() {
  if (!AC.dlg) return; AC.shown = AC.a.active ? 'in' : 'out'; const box = AC.dlg.box, q = id => box.querySelector('#' + id); box.innerHTML = acHtml();
  const msg = (t, bad) => { const m = q('acMsg'); if (m) { m.textContent = t || ''; m.style.color = bad ? 'var(--bad)' : ''; } };
  if (q('acClose')) q('acClose').onclick = () => AC.dlg.close();
  if (IN_CLAUDE) { const a = q('acArtLink'), base = ZW.relayUrl('').split('#')[0]; a.href = base; a.textContent = base.replace(/^https?:\/\//, ''); return; }
  if (AC.a.active) {
    q('acSync').onclick = () => acSync('user');
    q('acOut').onclick = () => { const wipe = q('acWipe').checked; AC.a.forget(); acStore(false); clearTimeout(AC.timer); AC.st = 'out'; AC.msg = ''; if (wipe) { cfg.jumps = []; cfg.dead = []; persist(); updateCount(); renderJumps(); } AC.view = 'login'; acUi(true); toast(wipe ? 'Abgemeldet. Die Liste auf diesem Gerät ist gelöscht.' : 'Abgemeldet. Die Liste bleibt auf diesem Gerät.'); };
    if (AC.a.social) { const pf = q('acPwForm'); if (pf && pf.closest('details')) pf.closest('details').remove(); const dp = q('acDelPw'); if (dp && dp.closest('.field')) dp.closest('.field').outerHTML = '<label class="toggle small" style="min-height:36px"><input type="checkbox" id="acDelOk"> Ja, wirklich löschen</label>'; }
    if (q('acPwForm')) q('acPwForm').onsubmit = async ev => { ev.preventDefault(); const old = q('acOld').value, nw = q('acNew').value; q('acPwGo').disabled = true; msg('Schlüssel wird berechnet …');
      try { const d = await ZW.acctDerive(AC.a.user, old); if (d.auth !== AC.a.auth) throw Object.assign(new Error('Das jetzige Passwort stimmt nicht.'), { code: 'x' }); await acSync('user'); await AC.a.changePassword(nw); acStore(true); msg('Passwort geändert. Auf anderen Geräten musst du dich neu anmelden.'); q('acOld').value = q('acNew').value = ''; }
      catch (e) { msg(acErr(e), true); } finally { q('acPwGo').disabled = false; } };
    q('acDelForm').onsubmit = async ev => { ev.preventDefault(); q('acDelGo').disabled = true; msg(AC.a.social ? 'Lösche …' : 'Prüfe Passwort …');
      try { if (AC.a.social) { if (!q('acDelOk').checked) throw Object.assign(new Error('Bitte den Haken setzen.'), { code: 'x' }); } else { const d = await ZW.acctDerive(AC.a.user, q('acDelPw').value); if (d.auth !== AC.a.auth) throw Object.assign(new Error('Das Passwort stimmt nicht.'), { code: 'x' }); } await AC.a.remove(); acStore(false); AC.st = 'out'; AC.view = 'login'; acUi(true); toast('Konto gelöscht.'); }
      catch (e) { msg(acErr(e), true); q('acDelGo').disabled = false; } };
    return;
  }
  { const ack = q('acSocAck'); if (ack) ack.onchange = () => { q('acSocBtns').hidden = !ack.checked; if (ack.checked) acSocInit(box); }; }
  q('acTabIn').onclick = () => { AC.view = 'login'; renderAcDialog(); };
  q('acTabReg').onclick = () => { AC.view = 'register'; renderAcDialog(); acInfo(); };
  q('acForm').onsubmit = async ev => {
    ev.preventDefault(); const reg = AC.view === 'register', name = q('acName').value, pw = q('acPw').value;
    if (!name.trim() || !pw) return msg('Bitte Name und Passwort eingeben.', true);
    if (reg) { if (pw !== q('acPw2').value) return msg('Die beiden Passwörter sind nicht gleich.', true); if (!q('acAck').checked) return msg('Bitte bestätige, dass du das Passwort aufschreibst.', true); }
    q('acGo').disabled = true; msg('Schlüssel wird berechnet … (kann ein paar Sekunden dauern)'); cfg.acctKeep = q('acKeep').checked; AC.a.api = acApi();
    try {
      if (reg) await AC.a.register(name, pw, q('acInv') ? q('acInv').value : ''); else await AC.a.login(name, pw);
      persist(); acStore(true); AC.st = 'ok'; AC.msg = ''; AC.view = 'login'; acUi(true); await acSync('user'); toast(reg ? 'Konto angelegt. Deine Liste ist gesichert.' : 'Angemeldet.');
    } catch (e) { msg(acErr(e), true); q('acGo').disabled = false; }
  };
  setTimeout(() => { try { q('acName').focus(); } catch (e) { /* */ } }, 50);
}
async function acInfo() { const api = acApi(); if (!api || AC.infoFor === api) return; try { AC.a.api = api; AC.info = await AC.a.info(); AC.infoFor = api; if (AC.dlg && !AC.a.active && (AC.view === 'register' || Object.keys((AC.info && AC.info.providers) || {}).length)) { const keep = { n: ($('acName') || {}).value, p: ($('acPw') || {}).value }; renderAcDialog(); if ($('acName')) { $('acName').value = keep.n || ''; $('acPw').value = keep.p || ''; } } } catch (e) { /* wird beim Anmelden gemeldet */ } }
function openAcDialog() {
  const root = $('modalRoot'); root.innerHTML = '';
  const m = document.createElement('div'), box = document.createElement('div'); m.className = 'modal';
  box.className = 'box linkbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Konto'); m.appendChild(box); root.appendChild(m);
  const onKey = ev => { if (ev.key === 'Escape') { ev.preventDefault(); dlg.close(); } };
  const dlg = AC.dlg = { box, close() { document.removeEventListener('keydown', onKey, true); if (m.parentNode === root) root.innerHTML = ''; if (AC.dlg === dlg) AC.dlg = null; } };
  document.addEventListener('keydown', onKey, true); m.addEventListener('click', ev => { if (ev.target === m) dlg.close(); });
  renderAcDialog(); if (!AC.a.active) acInfo();
}
$('acctChip').onclick = () => openAcDialog();
window.addEventListener('online', () => acSoon());
document.addEventListener('visibilitychange', () => { if (!document.hidden && AC.a.active) acSoon(); });
setInterval(() => { if (!document.hidden && AC.a.active && !AC.busy) acSync('timer'); }, 5 * 60e3);
$('btnLink').onclick = () => openLinkDialog();
$('linkChip').onclick = () => openLinkDialog();
$('cfgZoneAuto').addEventListener('change', () => { cfg.zoneAuto = $('cfgZoneAuto').checked; persist(); });
$('cfgApi').addEventListener('change', () => { const v = $('cfgApi').value.trim().replace(/\/+$/, ''); if (v && !/^https:\/\/\S+$|^http:\/\/(127\.0\.0\.1|localhost)[:/]\S*$/.test(v)) { toast('Die Adresse muss mit https:// beginnen.'); $('cfgApi').value = cfg.api || ''; return; } cfg.api = v; persist(); AC.a.api = acApi(); AC.info = null; AC.infoFor = ''; acUi(); toast(v ? 'Eigener Konto-Server gespeichert.' : 'Standard-Konto-Server wird benutzt.'); });
$('cfgBroker').addEventListener('change', () => { const v = $('cfgBroker').value.trim(); if (v && !BROKER_OK.test(v)) { toast('Die Adresse muss mit wss:// beginnen.'); $('cfgBroker').value = cfg.broker || ''; return; } cfg.broker = v; persist(); toast(v ? 'Eigener Vermittler gespeichert. Gilt ab der nächsten Verbindung.' : 'Standard-Vermittler.'); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && LK.link && LK.link.poke) LK.link.poke(); });

/* ------------------------------------------------------------------ Testlauf auf dem Gerät */
$('btnSelf').onclick = async () => {
  if (S.busy) return; const out = $('selfOut'); out.textContent = 'Läuft …'; $('btnSelf').disabled = true; S.busy = true;
  try {
    const rows = [];
    for (const preset of [DEMOS[0], DEMOS[1], DEMOS[4]]) {
      const src = makeSynthSource(preset), t0 = performance.now(), first = await src.first(), w = src.w, h = src.h, Y = lumaOf(first, w, h);
      const world = [[0, 0], [0, 1], [4, 1], [4, 0]], truthCal = src.sceneCal || null;
      // Ecken aus der Szene (grob angetippt), dann wie in der App einrasten lassen
      const sc = new ZW.SynthScene(Object.assign({ w, h, seed: 7 }, preset.cfg)), cp = sc.calibration(0, 1, false), r0 = ZW.mulberry32(5);
      const taps = cp.img.map(p => [p[0] + ZW.gauss(r0) * 4, p[1] + ZW.gauss(r0) * 4]), q = ZW.refineQuad(Y, w, h, taps);
      const snapped = q.okSides >= 3 && q.status.every(s => s === 'line'), pts = snapped ? q.corners : taps;
      const cal = ZW.makeCalibration(pts, cp.world, w, h, { xLine: 0, clickSigmaPx: snapped ? 0.45 : 2, cov8: snapped ? q.cov : null, sigSys: 0.35 });
      const scene = new ZW.SynthScene(Object.assign({ w, h, seed: 7 }, preset.cfg)), fps = scene.S.fps;
      const an = new ZW.Analyzer(cal, { fps, nBg: Math.max(5, Math.round(fps * 0.3)), ring: Math.max(10, Math.round(fps * 0.6)), refPatches: ZW.extractPatches(Y, w, h, cal.imgPts, 14) });
      let nfr = 0; for (let i = 0; i < scene.total; i++) { an.addFrame(scene.frame(i), w, h); nfr++; if (i % 6 === 0) await tick(); }
      const res = an.finish(), sec = (performance.now() - t0) / 1000;
      rows.push({ name: preset.name, ok: res.ok, d: res.ok ? res.distanceM : null, truth: scene.truth.firstX, grade: res.grade, u: res.ok ? res.uncertainty.u95 * 100 : null, sec, nfr });
    }
    out.innerHTML = '<div class="tablewrap"><table><thead><tr><th>Fall</th><th class="num">Messung</th><th class="num">Wahr</th><th class="num">Diff.</th><th>Güte</th></tr></thead><tbody>' + rows.map(r => '<tr><td>' + esc(r.name) + '</td><td class="num">' + (r.ok ? nf(r.d, 2) + ' m' : '–') + '</td><td class="num">' + nf(r.truth, 2) + ' m</td><td class="num">' + (r.ok ? ((r.d - r.truth) * 100 >= 0 ? '+' : '') + nf((r.d - r.truth) * 100, 1) + ' cm' : '–') + '</td><td>' + esc(r.grade) + '</td></tr>').join('') + '</tbody></table></div><p class="small muted" style="margin-top:8px">Simulierte Videos mit 640 × 360 Bildpunkten. Rechenzeit gesamt ' + nf(rows.reduce((a, r) => a + r.sec, 0), 1) + ' s für ' + rows.reduce((a, r) => a + r.nfr, 0) + ' Bilder, also ' + nf(1000 * rows.reduce((a, r) => a + r.sec, 0) / rows.reduce((a, r) => a + r.nfr, 0), 0) + ' ms je Bild einschließlich Erzeugung der Szene.</p>';
    window.__selfTest = rows;
  } catch (e) { console.error(e); out.textContent = 'Testlauf fehlgeschlagen: ' + e.message; }
  S.busy = false; $('btnSelf').disabled = false;
};

/* ------------------------------------------------------------------ Start */
function init() {
  syncCfgUi(); ZW.acctEnsureIds(cfg.jumps); updateCount(); setStage('idle'); acRestore(); acUi(); if (AC.a.active) acSync('start');
  $('liveNote').textContent = 'Das Live-Bild braucht eine eigene Webseite mit https. In eingebetteten Ansichten (etwa in der Claude-App) ist die Kamera gesperrt. Dann nimmt „Sprung messen“ mit der Kamera-App auf und wertet danach sofort aus.';
  window.addEventListener('resize', () => { if (S.stage === 'calib' && S.calib) drawCalib(); });
  window.__app = { S, cfg, ZW, AC, acSoon, acSync, persist, renderJumps, startWithFile, makeSynthSource, DEMOS, goAnalyze, refreshCalib, LK, peerFor, fusedText };
  handleLinkHash();
}
init();
})();
