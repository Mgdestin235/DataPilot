// Mini-wrapper IndexedDB (clé/valeur) pour conserver les projets dans le navigateur de l'utilisateur.
const DB = "datapilot";
const STORE = "kv";

function ouvrir(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function idbGet<T>(cle: string): Promise<T | undefined> {
  try {
    const db = await ouvrir();
    return await new Promise((res, rej) => { const q = db.transaction(STORE).objectStore(STORE).get(cle); q.onsuccess = () => res(q.result as T); q.onerror = () => rej(q.error); });
  } catch { return undefined; }
}
export async function idbSet(cle: string, val: unknown): Promise<boolean> {
  try {
    const db = await ouvrir();
    return await new Promise((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(val, cle); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); });
  } catch { return false; }
}
export async function idbDel(cle: string) {
  try {
    const db = await ouvrir();
    await new Promise<void>((res, rej) => { const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).delete(cle); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
  } catch {}
}
