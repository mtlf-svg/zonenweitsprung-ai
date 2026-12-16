// node test/mkvideo.js <out.webm|mp4> [camName] [seed] [crf]  -> kodiert eine synthetische Aufnahme, gibt Wahrheit aus
const ZW = require('../src/core.js'); require('../src/synth.js');
const { spawn } = require('child_process');
const out = process.argv[2], cam = process.argv[3] || 'side', seed = +(process.argv[4] || 5), crf = process.argv[5] || '30';
const W = 960, H = 540;
const sc = new ZW.SynthScene({ w: W, h: H, seed, camName: cam, rectL: 4, rectW: 1, fps: 30 });
const isMp4 = /mp4$/.test(out);
const args = ['-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', W + 'x' + H, '-r', '30', '-i', '-'].concat(isMp4 ? ['-c:v', 'libx264', '-crf', crf, '-pix_fmt', 'yuv420p', '-preset', 'veryfast'] : ['-c:v', 'libvpx', '-crf', crf, '-b:v', '3M', '-pix_fmt', 'yuv420p', '-deadline', 'realtime', '-cpu-used', '5'], [out]);
const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'ignore'] });
(async () => {
  for (let k = 0; k < sc.total; k++) { const f = sc.frame(k); if (!ff.stdin.write(Buffer.from(f.buffer, f.byteOffset, f.byteLength))) await new Promise(r => ff.stdin.once('drain', r)); }
  ff.stdin.end(); await new Promise(r => ff.on('close', r));
  console.log(JSON.stringify({ out, frames: sc.total, truthFirstM: sc.truth.firstX, cam }));
})();
