// Файлы проекта: видео, картинки, звук, модели
import { uid, sleep, clamp } from './util.js';
import { S, TYPES, srcTime, fileTime, rateAt, ev, changed, cameraView } from './model.js';
import { desk, idb, deskUrl, writeTo } from './platform.js';

const rt = new Map(), vids = new Map(); // rt: id файла → {url,img}, vids: id слоя → <video>
const KIND = [['video', /\.(mp4|mov|webm|mkv|avi|m4v|3gp|wmv|flv|mpg|mpeg|ts|mts)$/i], ['image', /\.(png|jpe?g|webp|gif|bmp|svg|avif)$/i], ['audio', /\.(mp3|wav|ogg|m4a|aac|flac|opus|wma)$/i], ['model', /\.(glb|gltf|obj)$/i], ['font', /\.(ttf|otf|woff2?)$/i]];
const kindOf = (name, type = '') => { for (const [k, r] of KIND) if (r.test(name)) return k; return /^(video|image|audio)/.exec(type)?.[1] || null; };
const probeV = (url, tag) => new Promise((ok, no) => { const v = document.createElement(tag); v.preload = 'metadata'; v.muted = true; v.onloadedmetadata = async () => { if (!Number.isFinite(v.duration)) { v.currentTime = 1e7; await new Promise(r => { v.ondurationchange = r; setTimeout(r, 3000); }); } ok({ w: v.videoWidth, h: v.videoHeight, dur: v.duration }); v.removeAttribute('src'); v.load(); }; v.onerror = () => no(Error('формат не читается')); setTimeout(() => no(Error('файл не отвечает')), 20000); v.src = url; });

export const media = {
  async url(id) {
    let r = rt.get(id); if (r?.url) return r.url; const m = S.proj.media[id]; if (!m) throw Error('Нет файла');
    let url; if (m.path && desk) url = deskUrl(m.path); else { const b = await idb.get('media', id); if (!b) throw Error('Файл «' + m.name + '» не найден'); url = URL.createObjectURL(b); }
    rt.set(id, r = { ...(rt.get(id) || {}), url }); return url;
  },
  async arrayBuffer(id) { return (await fetch(await this.url(id))).arrayBuffer(); },
  async add({ path, file, name }) {
    const kind = kindOf(name, file?.type); if (!kind) throw Error('«' + name + '»: такой файл не поддерживается');
    const m = { id: uid('m'), name, kind }; let url;
    if (path) { m.path = path; url = deskUrl(path); } else url = URL.createObjectURL(file);
    const probe = async () => {
      if (kind === 'video') { const p = await probeV(url, 'video'); if (!p.w) throw Error('нет картинки'); Object.assign(m, p); }
      else if (kind === 'audio') Object.assign(m, { dur: (await probeV(url, 'audio')).dur });
      else if (kind === 'image') { const i = await loadImg(url); Object.assign(m, { w: i.naturalWidth || 800, h: i.naturalHeight || 800 }); }
    };
    try { await probe(); } catch (e) { if (!path || kind === 'image') throw Error('«' + name + '»: ' + e.message); m.path = await desk.convert(path, kind); url = deskUrl(m.path); await probe(); }
    if (!path) await idb.put('media', m.id, file);
    S.proj.media[m.id] = m; rt.set(m.id, { url }); return m;
  },
  async replace(id, f) { const m = await this.add(f), o = S.proj.media[id]; if (m.kind !== o.kind) { delete S.proj.media[m.id]; throw Error('Нужен файл того же типа'); } const nid = m.id; for (const c of Object.values(S.proj.comps)) for (const l of c.layers) if (l.media === id) l.media = nid; m.folder = o.folder; delete S.proj.media[id]; return m; },
  // Сохранить созданный программой файл (чистый фон, звук) и добавить в проект
  async addBlob(blob, name) { if (desk) return this.add({ path: await desk.dataFile(name, new Uint8Array(await blob.arrayBuffer())), name }); return this.add({ file: new File([blob], name, { type: blob.type }), name }); },
  image(id) { let r = rt.get(id) || {}; if (r.img) return r.img.complete && r.img.naturalWidth ? r.img : null; if (r.load) return null; r.load = 1; rt.set(id, r); this.url(id).then(u => loadImg(u)).then(i => { const x = rt.get(id); x.img = i; changed('view'); }).catch(e => { console.warn(e.message); }); return null; },
  frame(l) { const v = vids.get(l.id); return v && v.readyState >= 2 && v.videoWidth ? v : null; },
  el(l) {
    let v = vids.get(l.id); if (v && v.mid === l.media) return v;
    if (!v) { v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; vids.set(l.id, v); v.addEventListener('seeked', () => changed('view')); v.addEventListener('loadeddata', () => changed('view')); }
    v.mid = l.media; this.url(l.media).then(u => { v.src = u; }).catch(e => { v.err = e.message; }); return v;
  },
  active(comp, t, out = [], depth = 0, pre = 0) {
    for (const l of comp.layers) { if (!l.on && !l.matte) { if (!comp.layers.some(x => x.matte?.id === l.id)) continue; } if (t < l.in - pre || t >= l.out) continue; const st = srcTime(l, Math.max(t, l.in), comp); if (l.type === 'video') { const m = S.proj.media[l.media]; if (m) out.push({ l, st: clamp(fileTime(m, st), 0, Math.max(0, m.dur - .04)), sp: rateAt(l, t, comp) * (m.rate || 1), soon: t < l.in }); } else if (l.type === 'comp' && depth < 6 && S.proj.comps[l.comp]) this.active(S.proj.comps[l.comp], st, out, depth + 1, pre); }
    return out;
  },
  sync(comp, t, playing) {
    const a = this.active(comp, t, [], 0, playing ? 1 : 0), ids = new Set(a.map(x => x.l.id));
    for (const [id, v] of vids) if (!ids.has(id) && !v.paused) v.pause();
    for (const { l, st, sp, soon } of a) {
      const v = this.el(l); if (v.readyState < 1) continue;
      if (playing && !soon && sp > .05 && sp <= 8) { v.playbackRate = clamp(sp, .0625, 8); const d = Math.abs(v.currentTime - st); if (d > .22 && !v.seeking) v.currentTime = st; if (v.paused) v.play().catch(() => { }); }
      else { if (!v.paused) v.pause(); if (Math.abs(v.currentTime - st) > .004 && !v.seeking) v.currentTime = st + .001; }
    }
    if (vids.size > 10) for (const [id, v] of vids) if (!ids.has(id) && vids.size > 8) { v.removeAttribute('src'); v.load(); vids.delete(id); }
  },
  // Точная перемотка всех видео (для экспорта и анализа)
  async seek(comp, t) { await Promise.all(this.active(comp, t).map(({ l, st }) => this.seekEl(this.el(l), st))); },
  async seekEl(v, st) {
    for (let i = 0; i < 400 && v.readyState < 2; i++) { if (v.err || v.error) return; await sleep(25); }
    if (Math.abs(v.currentTime - st) < .0035 && !v.seeking) return;
    await new Promise(r => { let done = 0; const f = () => { if (!done) { done = 1; v.removeEventListener('seeked', f); r(); } }; v.addEventListener('seeked', f); v.pause(); v.currentTime = st + .001; setTimeout(f, 4000); });
  },
  async ready(comp) { // дождаться картинок
    const ids = new Set(); const walk = (c, d) => c.layers.forEach(l => { if (l.type === 'image') ids.add(l.media); if (l.rem?.plate) ids.add(l.rem.plate); if (l.type === 'comp' && d < 6 && S.proj.comps[l.comp]) walk(S.proj.comps[l.comp], d + 1); }); walk(comp, 0);
    for (const id of ids) for (let i = 0; i < 200 && !this.image(id) && S.proj.media[id]; i++) await sleep(25);
  },
  // Отдельный <video> для анализа, чтобы не мешать просмотру
  async scanner(id) { const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = await this.url(id); for (let i = 0; i < 400 && v.readyState < 2; i++) await sleep(25); return v; },
  reset() { for (const v of vids.values()) { v.pause(); v.removeAttribute('src'); v.load(); } vids.clear(); for (const r of rt.values()) if (r.url?.startsWith('blob:')) URL.revokeObjectURL(r.url); rt.clear(); },
};
function loadImg(u) { return new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(Error('картинка не читается')); i.src = u; }); }
