// Готовые действия: добавление, слежение, автоэдит, шаблоны
import { uid, clamp, hash, M } from './util.js';
import { S, TYPES, newLayer, addLayer, newFx, P, keysFrom, ev, srcTime, splitLayer, layerMVP, toComp, newComp, setKey, worldMatrix, selLayer } from './model.js';
import { VFX } from './effects.js';
import { media } from './media.js';
import { audio } from './audio.js';
import { ai } from './ai.js';
import { desk } from './platform.js';
import { TEMPLATES, STYLES } from './kino.js';
export { TEMPLATES, STYLES };

export function layerFromMedia(m, o = {}) {
  const c = S.comp; if (m.kind === 'model') return newLayer('model', { media: m.id, name: m.name, p: { size: Math.round(Math.min(c.w, c.h) * .5) }, ...o });
  const l = newLayer(m.kind, { media: m.id, name: m.name, dur: m.dur || 5, ...o });
  if (m.w) { const k = m.kind === 'video' ? Math.max(c.w / m.w, c.h / m.h) : Math.min(c.w / m.w, c.h / m.h) * (m.w > c.w * .5 || m.h > c.h * .5 ? 1 : .6); l.p.sx.v = l.p.sy.v = +(k * 100).toFixed(2); } return l;
}
export function addMediaLayer(m) { const l = layerFromMedia(m), c = S.comp; if (m.dur) { l.out = l.in + m.dur; if (!c.layers.length) c.dur = Math.max(1, m.dur); else if (l.out > c.dur) c.dur = l.out; } return addLayer(l, m.kind === 'audio' ? c.layers.length : 0); }
// Друг за другом: для склейки
export function addSequence(ms, trans = 1) { let t = S.comp.layers.filter(l => l.type === 'video' || l.type === 'image').reduce((a, l) => Math.max(a, l.out), 0); for (const m of ms) { const d = m.dur || 3, ov = t > 0 && trans ? Math.min(.5, d / 3) : 0; t -= ov; const l = layerFromMedia(m, { in: t, out: t + d }); l.start = t; if (ov) { l.ain = { type: trans, dur: ov }; if (l.p.fin) l.p.fin = P(ov); } addLayer(l, 0); if (l.out > S.comp.dur || ms.at(-1) === m) S.comp.dur = Math.max(l.out, 1); t += d; } }
export function addVfx(id) { const g = VFX[id], c = S.comp, big = g.full, s = Math.min(c.w, c.h), l = newLayer('vfx', { gen: id, name: g.name, blend: g.blend || 0, dur: g.dur || c.dur, p: big ? { w: c.w, h: c.h } : { w: s, h: s } }); if (g.dur) l.out = l.in + g.dur; return addLayer(l); }

export function bake(l, track, { scale = true, rot = true, name = 'Слежение' } = {}) { // данные слежения → пустышка с ключами
  const c = S.comp, m = S.proj.media[l.media], n = newLayer('null', { name, in: l.in, out: l.out }), K = { x: [], y: [], s: [], r: [] }, s0 = track[0].s;
  for (const o of track) { const mv = layerMVP(l, o.t, c, null), [x, y] = toComp(mv, c, (o.x - .5) * m.w, (o.y - .5) * m.h), t = o.t - n.start; K.x.push([t, +x.toFixed(2)]); K.y.push([t, +y.toFixed(2)]); if (o.s) { K.s.push([t, +(o.s / s0 * 100).toFixed(2)]); K.r.push([t, +(o.r).toFixed(2)]); } }
  n.p.x = keysFrom(K.x, 'lin'); n.p.y = keysFrom(K.y, 'lin'); if (scale && K.s.length) { n.p.sx = keysFrom(K.s, 'lin'); n.p.sy = keysFrom(K.s, 'lin'); } if (rot && K.r.length) n.p.rz = keysFrom(K.r, 'lin'); addLayer(n, c.layers.indexOf(l)); return n;
}
export function attach(l, n, atCenter) { l.parent = n.id; if (atCenter) { l.p.x = P(0); l.p.y = P(0); } else { const w = M.mul(M.inv(worldMatrix(n, S.t, S.comp)), worldMatrix({ ...l, parent: null }, S.t, S.comp)), o = M.ap(w, ev(l.p.ax, S.t), ev(l.p.ay, S.t)); l.p.x = P(o[0]); l.p.y = P(o[1]); } }

export function blurBackground(l) { const top = JSON.parse(JSON.stringify(l)); top.id = uid('l'); top.name = 'Человек'; top.cut = { who: 'person', inv: false }; top.mute = true; S.comp.layers.splice(S.comp.layers.indexOf(l), 0, top); l.fx.push(newFx('blur', { r: 28, edge: 1 })); l.name = 'Фон размытый'; }
export function cutPauses(l, sil) { const c = S.comp; let cur = l, removed = 0; for (const [a, b] of sil) { const sp = cur.p.speed.v / 100, t1 = cur.in + (a - cur.off) / sp, t2 = cur.in + (b - cur.off) / sp; if (t2 <= cur.in || t1 >= cur.out) continue; let mid = cur; if (t1 > cur.in + .05) { mid = splitLayer(cur, t1, c); if (!mid) continue; } const rest = splitLayer(mid, Math.min(t2, mid.out - .03), c); const d = mid.out - mid.in; c.layers.splice(c.layers.indexOf(mid), 1); if (!rest) break; for (const x of [rest]) { x.in -= d; x.out -= d; x.start -= d; } cur = rest; removed += d; } return removed; }
export function freeze(l, t, d = 1) { const c = S.comp, r = splitLayer(l, t, c); if (!r) return; const f = JSON.parse(JSON.stringify(r)); f.id = uid('l'); f.name = 'Стоп-кадр'; f.out = t + d; f.p.speed = P(0); f.mute = true; c.layers.splice(c.layers.indexOf(r), 0, f); r.in += d; r.out += d; r.start += d; c.dur = Math.max(c.dur, r.out); }
export function reverse(l) { const a = srcTime(l, l.in), b = srcTime(l, l.out); l.off = Math.max(0, b - .02); l.p.speed = P(-(l.p.speed.v || 100)); return a; }
export function setSpeed(l, sp) { const len = (l.out - l.in) * Math.abs(l.p.speed.v || 100) / 100; l.p.speed = P(sp); l.out = l.in + len / Math.max(.01, Math.abs(sp) / 100); S.comp.dur = Math.max(S.comp.dur, l.out); }
export const RAMPS = { 'Рывок': [[0, 250], [.45, 250], [.5, 30], [.75, 30], [.8, 250], [1, 250]], 'Замедлить в середине': [[0, 100], [.35, 100], [.45, 25], [.65, 25], [.75, 100], [1, 100]], 'Быстро → медленно': [[0, 350], [.5, 200], [1, 25]], 'Медленно → быстро': [[0, 25], [.5, 120], [1, 350]] };
export function ramp(l, name) { const d = l.out - l.in, o = l.in - l.start; l.p.speed = keysFrom(RAMPS[name].map(([u, v]) => [o + u * d, v]), 'ease'); }

export function beatTool(kind, l) {
  const c = S.comp; if (!c.beats.length) throw Error('Сначала найди бит: выдели музыку и нажми «Найти бит»');
  if (kind === 'cut') { let cur = l, n = 0; const b = c.beats.filter(t => t > l.in + .1 && t < l.out - .1); let last = l.in; for (const t of b) { if (t - last < .4) continue; const r = splitLayer(cur, t, c); if (r) { const m = S.proj.media[r.media]; if (m?.dur) r.off = hash(++n * 3.3) * Math.max(0, m.dur - (r.out - r.in)); r.ain = { type: [24, 25, 29, 27][n % 4], dur: .22 }; cur.out = t + .22; cur = r; last = t; } } return; }
  const fx = { flash: [['flash', { amount: 70, auto: 0 }]], shake: [['shake', { amount: 45, rotv: 3, auto: 1 }]], zoom: [['punch', { amount: 14, auto: 0 }]], glitch: [['glitch', { amount: 110, auto: 1 }]], rgb: [['rgb', { amount: 28, auto: 1 }]], all: [['punch', { amount: 12 }], ['shake', { amount: 25, rotv: 2, auto: 1 }], ['rgb', { amount: 16, auto: 1 }], ['flash', { amount: 35 }]] }[kind];
  const a = newLayer('adjust', { name: 'Под бит', in: 0, out: c.dur }); a.start = 0; a.fx = fx.map(([t, v]) => newFx(t, v)); addLayer(a);
}
// ---------- Автоэдит ----------
export async function autoEdit(ms, mus, style, title, maxDur = 30) {
  const c = S.comp, st = STYLES[style], { beats, bpm } = await audio.beats(mus.id), dur = Math.min(maxDur, mus.dur); let b = beats.filter(t => t < dur); if (b.length < dur / 2) { const a = b[0] || 0, s = 60 / bpm; b = []; for (let t = a; t < dur; t += s) b.push(t); }
  c.beats = b; c.dur = dur; const cuts = [0]; let k = 0; for (const t of b) { if (++k % st.step === 0 && t - cuts.at(-1) >= .42 && t < dur - .3) cuts.push(t); } cuts.push(dur); const used = {};
  for (let i = 0; i < cuts.length - 1; i++) { const m = ms[i % ms.length], a = cuts[i], z = cuts[i + 1], d = z - a, tr = Math.min(.28, d * .4), l = layerFromMedia(m, { in: a, out: i < cuts.length - 2 ? z + .28 : z }); l.start = a; if (m.kind === 'video') { const n = used[m.id] = (used[m.id] || 0) + 1; l.off = ((n - 1) * .618 + .08) % 1 * Math.max(0, m.dur - d - .3); l.mute = true; } else { const s = Math.max(c.w / m.w, c.h / m.h) * 100; l.p.sx = keysFrom([[0, s * 1.02], [d, s * 1.16]], 'lin'); l.p.sy = keysFrom([[0, s * 1.02], [d, s * 1.16]], 'lin'); } if (i) l.ain = { type: st.tr[i % st.tr.length], dur: tr }; addLayer(l, 0); }
  const look = newLayer('adjust', { name: 'Цвет', in: 0, out: dur }); look.fx = [newFx('cine', { kind: st.look, amount: 85 }), newFx('vig', { amount: 40 }), ...st.more.filter(x => x[0] !== 'letter' || c.w > c.h * 1.2).map(x => newFx(...x))]; look.start = 0; addLayer(look, 0); beatTool(st.fx);
  if (title) { const t = newLayer('text', { name: 'Титр', in: 0, out: Math.min(dur, 3), p: { txt: title, font: 2, bold: 700, size: c.w * .13, ls: c.w * .006, tin: 10, tout: 10, tst: .03, tdur: .4 } }); t.start = 0; t.fx = [newFx('dglow', { amount: 110, thr: 40 })]; addLayer(t, 0); }
  const a = newLayer('audio', { media: mus.id, name: mus.name, in: 0, out: dur }); a.start = 0; a.p.fout.v = 1; addLayer(a, c.layers.length); S.t = 0;
}
export function importSrt(txt) { let n = 0; const T = s => { const m = s.match(/(\d+):(\d+):(\d+)[,.](\d+)/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : 0; }; for (const b of txt.replace(/\r/g, '').split(/\n\n+/)) { const i = b.split('\n'), k = i.findIndex(x => x.includes('-->')); if (k < 0) continue; const [a, z] = i[k].split('-->').map(T), s = i.slice(k + 1).join('\n').replace(/<[^>]+>/g, '').trim(); if (!s || z <= a) continue; const l = newLayer('text', { name: s.slice(0, 30), in: a, out: z, p: { txt: s, size: S.comp.w * .05, box: 55, sw: 0 } }); l.start = a; l.p.y.v = S.comp.h * .85; addLayer(l, 0); n++; } return n; }

// ---------- Шаблоны ----------
export function addTemplate(i, text) { const t = TEMPLATES[i], U = Math.min(S.comp.w, S.comp.h * .92) / 10; const c = S.comp, solo = !c.layers.length, a = S.t; if (solo) c.dur = Math.max(1, a + t[3]); else c.dur = Math.max(c.dur, a + t[3]); const L = t[4](text ?? t[2], U); for (const l of L) addLayer(l, 0); for (const l of L) { if (l.type === 'text') fitText(l); if (l.type === 'vfx') l.name = VFX[l.gen].name; } S.sel = new Set([L.at(-1).id]); return L; }
const mg = document.createElement('canvas').getContext('2d');
import { fontFam } from './model.js';
export function fitText(l, k = .9) { const v = q => ev(l.p[q], l.in, S.comp, l); mg.font = `${v('bold')} ${v('size')}px "${fontFam(v('font'))}"`; const w = Math.max(...String(v('txt')).split('\n').map(s => mg.measureText(s).width + s.length * v('ls'))), mx = S.comp.w * k; if (w > mx && !l.p.size.k) { l.p.size.v = Math.floor(v('size') * mx / w); l.p.ls.v *= mx / w; } }
export { srcTime };
