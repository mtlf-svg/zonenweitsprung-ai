// Zufällige Szenarien: node test/mc.js <index> [w]
const ZW = require('../src/core.js'); require('../src/synth.js');
const { runScenario } = require('./scen.js');
function gen(i) {
  const r = ZW.mulberry32(1000 + i * 7919), u = (a, b) => a + (b - a) * r(), pick = a => a[Math.floor(r() * a.length)];
  const rectL = 5;
  for (let tries = 0; tries < 200; tries++) {
    const pos = [u(-0.5, 5.5), -u(4.5, 10.5), u(1.1, 2.6)], target = [u(1.8, 3.2), 0, 0.3], f = u(480, 760);
    const cfg = {
      cam: { pos, target, f }, rectL, rectW: pick([1.0, 1.0, 1.5]), seed: 100 + i,
      sand: pick([[214, 190, 150], [150, 118, 86], [196, 140, 100], [236, 226, 206], [122, 98, 74], [205, 175, 120]]).map(v => v * u(0.9, 1.08)),
      sun: [u(-0.9, 0.9), -u(0.2, 0.9)], shadowStrength: pick([0, 0.25, 0.4, 0.6]), imprintContrast: u(0.07, 0.2),
      noise: u(1.5, 5.5), blur: u(0.2, 1.6), shutter: pick([1 / 500, 1 / 250, 1 / 125]), lightDrift: u(0, 0.06),
      shiftPx: r() < 0.3 ? [u(-3, 3), u(-2, 2)] : [0, 0], shakePx: r() < 0.3 ? u(0.2, 0.7) : 0, fps: pick([20, 24, 30, 30, 30, 60]),
      spray: r() < 0.4, post: r() < 0.3 ? 'sit' : 'stand', vx: u(3.8, 6.8), vz: u(2.0, 3.0), laneY: u(-0.25, 0.25), skid: u(0, 0.15),
      shirt: pick([[205, 45, 45], [40, 90, 200], [240, 240, 240], [30, 30, 30], [230, 200, 40]]),
      tape: pick([[240, 240, 235], [240, 240, 235], [250, 220, 60], [255, 140, 40]])
    };
    const sc = new ZW.SynthScene(Object.assign({ w: 64, h: 36 }, cfg)); // nur Geometrie prüfen
    const q = sc.calibration(0, 1, false).img.concat([sc.project([sc.truth ? sc.truth.firstX : 3, 0, 0])]);
    const wFull = 960, hFull = 540, sx = wFull / 64;
    const ok = q.every(p => p[0] * sx > 0.06 * wFull && p[0] * sx < 0.94 * wFull && p[1] * sx > 0.08 * hFull && p[1] * sx < 0.92 * hFull);
    const ph = sc.project([2, 0, 1.8]); // Person sichtbar
    if (ok && sc.truth.firstX > 1.8) { cfg.__tries = tries; return cfg; }
    r(); r();
  }
  return null;
}
const i = +process.argv[2]; const cfg = gen(i);
if (!cfg) { console.log(JSON.stringify({ name: 'mc' + i, status: 'skipped', grade: '-' })); process.exit(0); }
const o = runScenario('mc' + i, cfg, {});
o.cam = { pos: cfg.cam.pos.map(v => +v.toFixed(1)), f: Math.round(cfg.cam.f) }; o.sand = cfg.sand.map(Math.round); o.sh = cfg.shadowStrength; o.post = cfg.post; o.fps = cfg.fps;
console.log(JSON.stringify(o));
