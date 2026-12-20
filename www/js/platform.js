// Отличия платформ: Windows (Electron, window.desk), Android (window.AndroidApp), браузер
export const desk = window.desk || null, droid = window.AndroidApp || null;
export const isMobile = () => innerWidth < 820 || (innerHeight < 480 && matchMedia('(pointer:coarse)').matches);
let dbp; function db() { return dbp ||= new Promise((ok, no) => { const r = indexedDB.open('iskra', 1); r.onupgradeneeded = () => { r.result.createObjectStore('media'); r.result.createObjectStore('projects'); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
async function tx(store, mode, fn) { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => ok(q?.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); }
export const idb = { get: (s, k) => tx(s, 'readonly', o => o.get(k)), put: (s, k, v) => tx(s, 'readwrite', o => o.put(v, k)), del: (s, k) => tx(s, 'readwrite', o => o.delete(k)), all: s => tx(s, 'readonly', o => o.getAll()), keys: s => tx(s, 'readonly', o => o.getAllKeys()) };

// Выбор файлов. Возвращает [{name, file|path}]
export async function pickFiles(accept, multiple = true) {
  if (desk) return (await desk.open(accept, multiple)).map(p => ({ path: p, name: p.split(/[\\/]/).pop() }));
  return new Promise(ok => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.multiple = multiple; i.onchange = () => ok([...i.files].map(f => ({ file: f, name: f.name }))); i.oncancel = () => ok([]); i.style.display = 'none'; document.body.append(i); i.click(); setTimeout(() => i.remove(), 600000); });
}
export const deskUrl = p => 'app://iskra/__media?p=' + encodeURIComponent(p);

// Сохранение готового файла. Возвращает понятное человеку место
export async function saveBlob(blob, name) {
  if (desk) { const p = await desk.save(name); if (!p) return null; await writeTo(p, blob); return p; }
  if (droid) {
    const id = droid.begin(name, blob.type || 'application/octet-stream'); if (!id) throw Error('Телефон не дал сохранить файл');
    const st = 786432; for (let i = 0; i < blob.size; i += st) { const b = new Uint8Array(await blob.slice(i, i + st).arrayBuffer()); let s = ''; for (let j = 0; j < b.length; j += 8190) s += btoa(String.fromCharCode.apply(null, b.subarray(j, j + 8190))); if (!droid.chunk(id, s)) throw Error('Не хватило места на телефоне'); }
    return droid.end(id);
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); return 'Загрузки / ' + name;
}
export async function writeTo(p, blob) { const h = await desk.fopen(p); const st = 8 << 20; for (let i = 0; i < blob.size; i += st) await desk.fwrite(h, i, new Uint8Array(await blob.slice(i, i + st).arrayBuffer())); await desk.fclose(h); }
