// Speicher: Vercel Blob (privat) oder Arbeitsspeicher (nur für Tests, ZW_STORE=mem).
// Schnittstelle: get(key) -> {o, tag} | null ; set(key, obj, tag?) ; del(key)
// set ohne tag legt nur NEU an (Fehler 'conflict', wenn es schon existiert); set mit tag überschreibt nur, wenn tag noch stimmt.
export function makeStore() {
  return process.env.ZW_STORE === 'mem' ? memStore() : blobStore();
}
const conflict = () => Object.assign(new Error('conflict'), { code: 'conflict' });
export function memStore() {
  const m = globalThis.__zwmem || (globalThis.__zwmem = new Map());
  return {
    async get(k) { const v = m.get(k); return v ? { o: JSON.parse(v.s), tag: String(v.n) } : null; },
    async set(k, o, tag) {
      const cur = m.get(k);
      if (tag === undefined ? !!cur : !cur || String(cur.n) !== tag) throw conflict();
      m.set(k, { s: JSON.stringify(o), n: (cur ? cur.n : 0) + 1 });
    },
    async del(k) { m.delete(k); },
  };
}
export function blobStore() {
  let lib;
  const mod = async () => lib || (lib = await import('@vercel/blob'));
  return {
    async get(k) {
      const { get } = await mod();
      const r = await get(k, { access: 'private', useCache: false });
      if (!r || r.statusCode !== 200 || !r.stream) return null;
      return { o: JSON.parse(await new Response(r.stream).text()), tag: r.blob.etag };
    },
    async set(k, o, tag) {
      const { put } = await mod();
      const opt = { access: 'private', addRandomSuffix: false, contentType: 'application/json' };
      if (tag === undefined) opt.allowOverwrite = false; else { opt.allowOverwrite = true; opt.ifMatch = tag; }
      try { await put(k, JSON.stringify(o), opt); }
      catch (e) { if (/precondition|already exists|exist/i.test(String(e && (e.name + ' ' + e.message)))) throw conflict(); throw e; }
    },
    async del(k) { const { del } = await mod(); await del(k); },
  };
}
