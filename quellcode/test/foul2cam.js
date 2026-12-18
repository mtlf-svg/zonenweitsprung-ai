// Zwei Kameras: Übertreten-Schätzung einzeln und zusammengeführt gegen die Simulationswahrheit
// node test/foul2cam.js camA,camB margins seeds
const { runScenario } = require('./scen.js'); const ZW = require('../src/core.js');
const [a, b] = (process.argv[2] || 'side,sideOpp').split(','), margins = (process.argv[3] || '-0.30,-0.12,-0.04,0.04,0.12,0.30').split(',').map(Number), seeds = (process.argv[4] || '1').split(',').map(Number);
const cls = (m, u) => m - u > 0 ? 'foul' : m + u < 0 ? 'clear' : 'unclear';
for (const m of margins) for (const seed of seeds) {
  const takeoffX = m + 0.008, runs = [a, b].map(cam => runScenario('base', { camName: cam, seed, takeoffX, plant: true }, {}));
  const Fs = runs.map(r => r.foul), truth = runs[0].truthToe * 100;
  const fz = ZW.fuseFoul(Fs);
  const e = F => F && F.margin != null && F.state !== 'unknown' ? +(F.margin * 100 - truth).toFixed(1) : null;
  console.log(JSON.stringify({ pair: a + '+' + b, seed, truth: +truth.toFixed(1), A: Fs[0] && Fs[0].state, eA: e(Fs[0]), uA: Fs[0] && Fs[0].u95 != null ? +(Fs[0].u95 * 100).toFixed(1) : null,
    B: Fs[1] && Fs[1].state, eB: e(Fs[1]), uB: Fs[1] && Fs[1].u95 != null ? +(Fs[1].u95 * 100).toFixed(1) : null,
    fused: fz.state, eF: fz.margin != null ? +(fz.margin * 100 - truth).toFixed(1) : null, uF: fz.u95 != null ? +(fz.u95 * 100).toFixed(1) : null, conflict: fz.conflict, n: fz.n }));
}
