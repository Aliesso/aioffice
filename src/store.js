/** Söhbətlər və fayllar yalnız istifadəçinin öz brauzerində (IndexedDB) saxlanır. */
export async function openStore() {
  const db = await new Promise((ok, no) => {
    const r = indexedDB.open('aioffice', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const run = (mode, fn) => new Promise((ok, no) => { const t = db.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); });
  return { get: k => run('readonly', s => s.get(k)), set: (k, v) => run('readwrite', s => s.put(v, k)) };
}
/** Gizli pəncərə kimi IndexedDB olmayan hallarda: yalnız tab açıq qalanda yaşayır. */
export function memoryStore() { const m = new Map(); return { get: async k => structuredClone(m.get(k)), set: async (k, v) => { m.set(k, structuredClone(v)); } }; }
