// Schatten-Studie: Springer-Schatten (Richtung, Stärke, Farbton, Verbleib) gegen Weite und Übertreten
const { runScenario } = require('./scen.js');
const cases = JSON.parse(process.argv[2]);
const out = [];
for (const c of cases) {
  const r = runScenario('base', c.cfg, c.o || {});
  const f = r.foul || {};
  out.push({ id: c.id, status: r.status, grade: r.grade, err: r.errCm, u95: r.u95, ncont: r.ncont, foul: f.state, fm: f.margin == null ? null : +(f.margin * 100).toFixed(1), fu: f.u95 == null ? null : +(f.u95 * 100).toFixed(1), truthM: +(r.truthToe * 100).toFixed(1), notes: (r.notes || []).slice(0, 3).join(' | ').slice(0, 140) });
}
console.log(JSON.stringify(out));
