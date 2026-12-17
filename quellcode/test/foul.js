// Übertreten-Prüfung: Schätzung der Fußspitze beim Absprung gegen die Simulationswahrheit
const { runScenario } = require('./scen.js');
const cams = (process.argv[2] || 'side').split(','), margins = (process.argv[3] || '-0.30,-0.12,-0.04,0.04,0.12,0.30').split(',').map(Number), seeds = (process.argv[4] || '1').split(',').map(Number);
const rows = [];
for (const cam of cams) for (const m of margins) for (const seed of seeds) {
  const takeoffX = m + 0.008;   // mit plant: Fußspitze = takeoffX - 0.008 relativ zur Linie x=0
  const o = runScenario('base', { camName: cam, seed, takeoffX, plant: true }, { foulDebug: !!process.env.DBG });
  const F = o.foul;
  const row = { cam, seed, truth: +(m * 100).toFixed(1), truthSim: o.truthToe != null ? +(o.truthToe * 100).toFixed(1) : null, status: o.status, state: F && F.state, margin: F && F.margin != null ? +(F.margin * 100).toFixed(1) : null, u95: F && F.u95 != null ? +(F.u95 * 100).toFixed(1) : null, n: F && F.n, q: F && F.q != null ? +F.q.toFixed(2) : null, slant: F && F.slant != null ? +F.slant.toFixed(2) : null, why: F && F.why };
  row.err = row.margin != null ? +(row.margin - row.truthSim).toFixed(1) : null;
  if (process.env.DBG && F) row.dbg = F.dbg; rows.push(row); console.log(JSON.stringify(row));
}
