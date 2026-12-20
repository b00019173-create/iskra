// Дерево свойств слоя и поля со значениями (общие для таймлайна и панели эффектов)
import { el, clamp } from './util.js';
import { S, L, TYPES, TRANSFORM, AVPARAMS, FXDEF, MASKP, REMAP, P, edit, snap, changed, ev, keyVal, setKey, setVal, paramDefs, EXTRA, TAP, TASEL, PAINTP, material } from './model.js';
import { compile } from './expr.js';
import { ic } from './icons.js';

export const tc = (t, fps = S.comp.fps) => { const f = Math.round(Math.max(0, t) * fps + 1e-4), F = Math.round(fps), q = n => String(n).padStart(2, '0'); return `${Math.floor(f / F / 3600)}:${q(Math.floor(f / F / 60) % 60)}:${q(Math.floor(f / F) % 60)}:${q(f % F)}`; };
export function parseTc(s, fps = S.comp.fps, cur = 0) { s = String(s).trim(); const rel = /^\+/.test(s); if (rel) s = s.slice(1); let v; if (/[:;]/.test(s)) { const a = s.split(/[:;]/).map(Number).reverse(); v = (a[0] || 0) / fps + (a[1] || 0) + (a[2] || 0) * 60 + (a[3] || 0) * 3600; } else if (/[.,]/.test(s)) v = +s.replace(',', '.'); else { const n = s.padStart(8, '0'); v = +n.slice(-2) / fps + +n.slice(-4, -2) + +n.slice(-6, -4) * 60 + +n.slice(-8, -6) * 3600; } return Number.isFinite(v) ? v + (rel ? cur : 0) : null; }

const T = Object.fromEntries(TRANSFORM.map(d => [d.k, d]));
const prop = (l, id, name, ks, o = {}) => ({ id, name, ps: ks.filter(k => l.p[k]).map(k => ({ P: l.p[k], d: typeof o.d === 'object' ? o.d : T[k] || o.D?.find(d => d.k === k), k })), ...o });
const each = (l, D, pre) => D.filter(d => l.p[d.k]).map(d => ({ id: 'p.' + d.k, name: d.name, ps: [{ P: l.p[d.k], d, k: d.k }] }));
const GR = {
  shape: [['Контур', ['kind', 'w', 'h', 'rad', 'n', 'inner']], ['Заливка', ['fill', 'color', 'grad', 'color2']], ['Обводка', ['sw', 'scol', 'cap', 'dsh', 'gap', 'dof']], ['Усечь контуры', ['t0', 't1', 'tof']], ['Повторитель', ['rn', 'rpx', 'rpy', 'rpr', 'rps', 'rpo']], ['Скругленные углы', ['rc']], ['Сместить контуры', ['of']], ['Зигзаг', ['zz', 'zn']], ['Втягивание и раздувание', ['pk']], ['Скручивание', ['tw']], ['Покачивание контуров', ['wg', 'wd', 'wf']]],
  text: [['Формат символов', ['font', 'size', 'bold', 'ital', 'caps', 'color', 'grad', 'color2', 'sw', 'scol', 'ls', 'lh', 'base', 'hsc', 'align', 'vert', 'tbw']], ['Параметры контура', ['pm', 'pmo', 'pmr', 'pmp', 'arc']], ['Фон и тень', ['shad', 'box', 'bcol', 'brad']], ['Готовая анимация', ['tin', 'tout', 'tdur', 'tst', 'tlive']]],
  text3d: [['Геометрия', ['font', 'size', 'depth', 'bevel']], ['Параметры материала', ['color', 'metal', 'rough', 'emis', 'shadow']]], shape3d: [['Геометрия', ['kind', 'size']], ['Параметры материала', ['color', 'metal', 'rough', 'emis', 'shadow']]],
};
export const SHMOD = ['Усечь контуры', 'Повторитель', 'Скругленные углы', 'Сместить контуры', 'Зигзаг', 'Втягивание и раздувание', 'Скручивание', 'Покачивание контуров'];
const SHON = { 'Повторитель': { rn: 3 }, 'Скругленные углы': { rc: 20 }, 'Сместить контуры': { of: 10 }, 'Зигзаг': { zz: 10 }, 'Втягивание и раздувание': { pk: 20 }, 'Скручивание': { tw: 45 }, 'Покачивание контуров': { wg: 15 } };
const groupKeys = n => GR.shape.find(g => g[0] === n)[1];
export const addMod = (l, n) => edit(() => { l.add = [...new Set([...(l.add || []), n])]; const d = SHON[n] || {}; for (const k in d) if (l.p[k] && !l.p[k].k && !l.p[k].x && l.p[k].v === defs(l)[k]) l.p[k].v = d[k]; });
const defs = l => Object.fromEntries(paramDefs(l).map(d => [d.k, d.def]));
export const delMod = (l, n) => edit(() => { l.add = (l.add || []).filter(x => x !== n); const D = defs(l); for (const k of groupKeys(n)) l.p[k] = P(D[k]); });
// «Анимировать»: свойства, из которых собирается аниматор текста
export const ANIMP = [['Положение', ['x', 'y']], ['Масштаб', ['sc']], ['Наклон', ['sk']], ['Поворот', ['rz']], ['Непрозрачность', ['op']], ['Все свойства преобразования', ['x', 'y', 'sc', 'rz', 'op']], ['Цвет заливки', ['col']], ['Цвет обводки', ['scol']], ['Ширина обводки', ['sw']], ['Трекинг', ['ls']], ['Смещение символа', ['ch']], ['Размытие', ['bl']]];
const db = { fmt: v => v < .15 ? '-∞ дБ' : (20 * Math.log10(v / 100)).toFixed(1).replace('.', ',') + ' дБ', parse: s => { const n = parseFloat(String(s).replace(',', '.').replace('−', '-')); return /∞/.test(s) || n <= -60 ? 0 : Number.isFinite(n) ? 100 * Math.pow(10, Math.min(12, n) / 20) : null; } };
const turn = { fmt: v => { const n = Math.trunc(v / 360), r = v - n * 360; return `${n}x${r < 0 ? '-' : '+'}${Math.abs(r).toFixed(1).replace('.', ',')}°`; }, parse: s => { const m = /^\s*([+-]?\d+)\s*[xх×]\s*([+-]?[\d.,]+)?/i.exec(s); if (m) return +m[1] * 360 + (parseFloat((m[2] || '0').replace(',', '.')) || 0); return calc(String(s).replace('°', '')); } };
const TITLE = { text: 'Текст', shape: 'Содержимое', camera: 'Параметры камеры', light: 'Параметры источника света', solid: 'Заливка', vfx: 'Генератор', particles: 'Излучатель', viz: 'Аудиоспектр', hero: 'Персонаж', text3d: 'Текст', shape3d: 'Объект', model: 'Модель' };
export function transformRows(l) {
  const d3 = l.d3, cam = l.type === 'camera' || l.type === 'light';
  return [cam ? null : prop(l, 'anchor', 'Точка привязки', ['ax', 'ay']), ...(l.sep ? [prop(l, 'posx', 'Положение X', ['x']), prop(l, 'posy', 'Положение Y', ['y']), d3 ? prop(l, 'posz', 'Положение Z', ['z']) : null] : [prop(l, 'pos', 'Положение', d3 ? ['x', 'y', 'z'] : ['x', 'y'])]), cam ? null : prop(l, 'scale', 'Масштаб', ['sx', 'sy'], { link: 1, unit: '%' }),
    d3 ? prop(l, 'rotx', 'Поворот по X', ['rx'], { unit: '°', fp: turn }) : null, d3 ? prop(l, 'roty', 'Поворот по Y', ['ry'], { unit: '°', fp: turn }) : null, prop(l, 'rot', d3 ? 'Поворот по Z' : 'Поворот', ['rz'], { unit: '°', fp: turn }), cam || l.type === 'null' ? null : prop(l, 'opacity', 'Непрозрачность', ['op'], { unit: '%' })].filter(Boolean);
}
export const fxRows = (l, f) => (FXDEF[f.type]?.params || []).map(d => ({ id: 'f.' + f.id + '.' + d.k, name: d.name, ps: [{ P: f.p[d.k] ||= P(d.def), d, k: d.k }] }));
export function tree(l) {
  const o = [], TP = TYPES[l.type], D = paramDefs(l);
  if (l.marksOnly) return o;
  if (l.p.remap) o.push({ id: 'p.remap', name: REMAP.name, ps: [{ P: l.p.remap, d: REMAP, k: 'remap' }] });
  if (D.length) { const g = GR[l.type], rows = each(l, D), kids = []; if (g) { const used = new Set(g.flatMap(x => x[1])); for (const r of rows) if (!used.has(r.ps[0].k)) { if (r.ps[0].k === 'txt') r.name = 'Исходный текст'; kids.push(r); } const dv = l.type === 'shape' && defs(l); for (const [n, ks] of g) { const mod = dv && SHMOD.includes(n); if (mod && !l.add?.includes(n) && ks.every(k => !l.p[k] || l.p[k].x == null && !l.p[k].k?.length && l.p[k].v === dv[k])) continue; kids.push({ id: 'g.' + n, name: n, mod: mod && n, kids: ks.map(k => rows.find(r => r.ps[0].k === k)).filter(Boolean) }); }
    if (l.type === 'text') for (const [i, a] of (l.ta || []).entries()) { const R = k => { const d = TAP.find(d => d.k === k); return a.p[k] && { id: 'a.' + a.id + '.' + k, name: d.name, ps: [{ P: a.p[k], d, k }] }; }, xy = a.p.x && { id: 'a.' + a.id + '.xy', name: 'Положение', ps: [{ P: a.p.x, d: TAP.find(d => d.k === 'x'), k: 'x' }, { P: a.p.y, d: TAP.find(d => d.k === 'y'), k: 'y' }] }; kids.push({ id: 'ta.' + a.id, name: a.name || 'Аниматор ' + (i + 1), ta: a, kids: [{ id: 'tas.' + a.id, name: 'Селектор диапазона', kids: TASEL.map(R).filter(Boolean) }, xy, ...TAP.filter(d => !TASEL.includes(d.k) && d.k !== 'x' && d.k !== 'y').map(d => R(d.k))].filter(Boolean) }); } } else kids.push(...rows); o.push({ id: 'content', name: TITLE[l.type] || 'Параметры', kids, act: l.type === 'text' ? 'Анимировать' : l.type === 'shape' ? 'Добавить' : null }); }
  if (l.paint?.length) o.push({ id: 'paint', name: 'Рисование', kids: l.paint.map(s => ({ id: 'ps.' + s.id, name: s.name, stroke: s, kids: PAINTP.filter(d => s.kind === 'clone' ? d.k !== 'col' : s.kind === 'brush' ? d.k !== 'dx' && d.k !== 'dy' : !['col', 'dx', 'dy'].includes(d.k)).map(d => ({ id: 's.' + s.id + '.' + d.k, name: d.name, ps: [{ P: s.p[d.k], d, k: d.k }] })) })) });
  if (l.masks.length) o.push({ id: 'masks', name: 'Маски', kids: l.masks.map((m, i) => { for (const d of MASKP) if (typeof m[d.k] !== 'object') m[d.k] = P(m[d.k] ?? d.def); return { id: 'mask.' + m.id, name: m.name || 'Маска ' + (i + 1), mask: m, kids: [{ id: 'm.' + m.id, name: 'Контур маски', ps: [{ P: m.path, d: { k: 'path', type: 'path', name: 'Контур маски' }, k: 'path' }] }, ...MASKP.map(d => ({ id: 'm.' + m.id + '.' + d.k, name: d.name, ps: [{ P: m[d.k], d, k: d.k }], unit: d.k === 'op' ? '%' : ' пикс.' }))] }; }) });
  if (l.fx.length) o.push({ id: 'effects', name: 'Эффекты', kids: l.fx.filter(f => FXDEF[f.type]).map(f => ({ id: 'fx.' + f.id, name: f.name || FXDEF[f.type].name, fx: f, kids: fxRows(l, f) })) });
  if (l.type !== 'audio' && l.type !== 'adjust') o.push({ id: 'transform', name: 'Преобразование', reset: () => { for (const r of transformRows(l)) for (const q of r.ps) { delete q.P.k; delete q.P.x; q.P.v = q.k === 'x' ? S.comp.w / 2 : q.k === 'y' ? S.comp.h / 2 : q.d.def; } }, kids: transformRows(l) });
  if (l.d3 && !TP.nov) { material(l); o.push({ id: 'material', name: 'Параметры материала', kids: each(l, Object.values(EXTRA).filter(d => !TP.three || d.k === 'mcs' || d.k === 'mlt')) }); }
  if (l.type === 'adjust') o.push({ id: 'transform', name: 'Преобразование', kids: [prop(l, 'opacity', 'Непрозрачность', ['op'], { unit: '%' })] });
  if (TP.av) o.push({ id: 'audio', name: 'Аудио', kids: [...each(l, AVPARAMS.filter(d => d.k !== 'speed')).map(r => r.ps[0].k === 'vol' ? { ...r, name: 'Уровни звука', fp: db, dbs: 1 } : r), ...each(l, AVPARAMS.filter(d => d.k === 'speed')).map(r => ({ ...r, name: 'Скорость воспроизведения', unit: '%' })), ...(TP.nov || l.type === 'comp' ? [] : [])] });
  return o;
}
export const leaves = (l, n = tree(l), o = []) => { for (const r of n) r.kids ? leaves(l, r.kids, o) : o.push(r); return o; };
export const keyTimes = r => { const s = []; for (const q of r.ps) for (const k of q.P.k || []) if (!s.some(x => Math.abs(x - k.t) < .004)) s.push(k.t); return s.sort((a, b) => a - b); };
export const keysAt = (r, t) => { const o = []; for (const q of r.ps) for (const k of q.P.k || []) if (Math.abs(k.t - t) < .004) o.push({ P: q.P, k }); return o; };
export const isAnim = r => r.ps.some(q => q.P.k?.length);
const here = (r, l) => keysAt(r, S.t - l.start);

// Секундомер, навигация по ключам
export function toggleAnim(r, l) { edit(() => { const lt = S.t - l.start; if (isAnim(r)) for (const q of r.ps) { if (q.P.k) { q.P.v = keyVal(q.P, lt); delete q.P.k; } } else for (const q of r.ps) setKey(q.P, lt, q.d.type === 'path' ? keyVal(q.P, lt).map(p => [...p]) : keyVal(q.P, lt)); }); }
export function toggleKey(r, l) { edit(() => { const lt = S.t - l.start, h = here(r, l); if (h.length) for (const { P: p, k } of h) { p.k.splice(p.k.indexOf(k), 1); if (!p.k.length) { delete p.k; p.v = k.v; } } else for (const q of r.ps) setKey(q.P, lt, keyVal(q.P, lt)); }); }
export function keyNav(r, l, seek) {
  const b = (n, t, f) => el('button', { class: 'kn', title: t, 'aria-label': t, onclick: e => { e.stopPropagation(); f(); } }, ic(n, 12)); const go = d => { const lt = S.t - l.start, k = keyTimes(r), t = d < 0 ? k.filter(x => x < lt - .004).at(-1) : k.find(x => x > lt + .004); if (t != null) seek(t + l.start); };
  const p = b('kprev', 'К предыдущему ключевому кадру', () => go(-1)), m = b('kf', 'Добавить или удалить ключевой кадр', () => toggleKey(r, l)), n = b('knext', 'К следующему ключевому кадру', () => go(1)), w = el('span', { class: 'knav' }, p, m, n); let st = null;
  const upd = () => { const a = isAnim(r), lt = S.t - l.start, kt = a ? keyTimes(r) : []; w.style.visibility = a ? '' : 'hidden'; if (!a) return; const on = here(r, l).length > 0; if (on !== st) { st = on; m.replaceChildren(ic(on ? 'kfon' : 'kf', 12)); m.classList.toggle('on', on); } p.disabled = !kt.some(x => x < lt - .004); n.disabled = !kt.some(x => x > lt + .004); }; upd(); return { el: w, upd };
}
export const watch = (r, l) => el('button', { class: 'sw' + (isAnim(r) ? ' on' : ''), title: 'Включить анимацию свойства (секундомер)', 'aria-label': 'Секундомер: ' + r.name, onclick: e => { e.stopPropagation(); if (e.altKey) { if (r.ps[0].d.type === 'path') return; edit(() => { const has = r.ps.some(q => q.P.x != null); for (const q of r.ps) if (has) delete q.P.x; else q.P.x = 'value'; }); } else toggleAnim(r, l); } }, ic('watch', 13));

const stepOf = d => d.time ? 1 / S.comp.fps : d.max - d.min <= 12 ? .01 : d.max - d.min <= 60 ? .1 : 1;
const fmtN = (v, d) => { const n = d.max - d.min <= 12 ? 2 : 1; return (+v).toFixed(n).replace('.', ','); };
// Число, которое тянут мышью или вводят с клавиатуры
export function scrub({ get, set, d = { min: -1e9, max: 1e9 }, unit = '', fmt, parse, title, mul }) {
  const s = el('span', { class: 'val', tabIndex: 0, role: 'spinbutton', title: title || 'Тяните или щелкните, чтобы ввести значение' }), show = () => { const v = get(); const t = fmt ? fmt(v) : fmtN(v, d) + unit; if (s.textContent !== t && !s.ed) s.textContent = t; }; let g = null; show();
  const open = () => { if (s.ed) return; s.ed = 1; const i = el('input', { type: 'text', class: 'vin', value: fmt ? fmt(get()) : String(+(+get()).toFixed(3)).replace('.', ',') }); let done = 0; const fin = ok => { if (done) return; done = 1; s.ed = 0; i.replaceWith(s); if (ok) { let v = parse ? parse(i.value) : calc(i.value); if (v != null && Number.isFinite(v)) set(v, true); } show(); }; i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') fin(true); else if (e.key === 'Escape') fin(false); }; i.onblur = () => fin(true); s.replaceWith(i); i.focus(); i.select(); };
  s.onpointerdown = e => { if (e.button) return; e.stopPropagation(); g = { x: e.clientX, v: get(), m: 0 }; s.setPointerCapture(e.pointerId); };
  s.onpointermove = e => { if (!g) return; const dx = e.clientX - g.x; if (!g.m && Math.abs(dx) < 3) return; g.m = 1; const n = e.shiftKey ? 10 : e.ctrlKey ? .1 : 1, v = clamp(mul ? Math.max(g.v, .1) * Math.pow(10, dx * n * .1 / 20) : g.v + dx * stepOf(d) * n, d.min, d.max); set(+v.toFixed(3)); show(); };
  s.onpointerup = () => { const m = g?.m; g = null; if (m === 0) open(); else if (m) changed(); }; s.onpointercancel = () => { g = null; }; s.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); open(); } };
  return { el: s, upd: show, open };
}
const calc = s => { const c = compile(String(s).replace(/,/g, '.')); if (c.err) return null; try { return c.f({}); } catch (e) { return null; } };
// Все значения строки
export function values(r, l, { onText } = {}) {
  const box = el('span', { class: 'vals' }), ups = [], key = r.id + l.id;
  const put = (q, v, whole) => { const ch = { ...q }; if (r.link && l.lk !== false && !whole) { const a = r.ps[0].P, b = r.ps[1].P, lt = S.t - l.start, x = keyVal(a, lt), y = keyVal(b, lt), o = q === r.ps[0] ? x : y, k = o ? v / o : 1; edit(() => { const A = o ? x * k : v, B = o ? y * k : v; wr(r.ps[0], A); wr(r.ps[1], B); }, key); } else edit(() => { wr(ch, v); if (isAnim(r)) for (const z of r.ps) if (z.P !== q.P) wr(z, keyVal(z.P, S.t - l.start)); }, key); };
  const wr = (q, v) => setVal(q.P, typeof v === 'number' ? +v.toFixed(3) : v, S.t, l);
  if (r.link) { const b = el('button', { class: 'lk' + (l.lk !== false ? ' on' : ''), title: 'Сохранять пропорции', onclick: e => { e.stopPropagation(); edit(() => l.lk = l.lk === false); } }, ic('link', 12)); box.append(b); }
  r.ps.forEach((q, i) => {
    const d = q.d, raw = () => keyVal(q.P, S.t - l.start), cur = () => q.P.x ? ev(q.P, S.t, S.comp, l, q.k) : raw();
    if (d.type === 'num') { if (i) box.append(', '); const z = scrub({ get: cur, set: v => put(q, v), d, unit: r.ps.length > 1 && i < r.ps.length - 1 ? '' : r.unit || '', ...(d.time ? { fmt: v => tc(v), parse: s => parseTc(s) } : r.fp || {}), mul: r.dbs }); if (q.P.x) z.el.classList.add('ex'); box.append(z.el); ups.push(z.upd); }
    else if (d.type === 'col') { const c = el('input', { type: 'color', class: 'sw2', 'aria-label': r.name }); c.oninput = () => edit(() => wr(q, c.value), key); c.onpointerdown = e => e.stopPropagation(); box.append(c); ups.push(() => { const v = raw(); if (c.value !== v) c.value = v; }); }
    else if (d.type === 'sel') { const s = el('select', { class: 'vsel', 'aria-label': r.name }, d.opts.map((o, j) => el('option', { value: j }, o)), d.k === 'font' ? (S.proj.fonts || []).map((f, j) => el('option', { value: 1000 + j }, f.n)) : null); s.onchange = () => edit(() => wr(q, +s.value)); s.onpointerdown = e => e.stopPropagation(); box.append(s); ups.push(() => { const v = String(Math.round(raw())); if (s.value !== v) s.value = v; }); }
    else if (d.type === 'lay') { const s = el('select', { class: 'vsel', 'aria-label': r.name }, [el('option', { value: '' }, 'Нет'), ...S.comp.layers.filter(x => x !== l && !TYPES[x.type].nov && x.type !== 'adjust').map(x => el('option', { value: x.id }, (S.comp.layers.indexOf(x) + 1) + '. ' + x.name))]); s.onchange = () => edit(() => wr(q, s.value)); s.onpointerdown = e => e.stopPropagation(); box.append(s); ups.push(() => { const v = raw() || ''; if (s.value !== v) s.value = v; }); }
    else if (d.type === 'path') box.append(el('span', { class: 'dim' }, 'Форма…')); else if (d.type === 'str') { const b = el('button', { class: 'lnk', onclick: e => { e.stopPropagation(); onText?.(l, q); } }); box.append(b); ups.push(() => { b.textContent = String(raw()).split('\n')[0].slice(0, 22) || 'Пусто'; }); }
  });
  const upd = () => { for (const u of ups) u(); }; upd(); return { el: box, upd };
}
// Код для выражения: ссылка на свойство слоя
export function linkCode(l, r, from) {
  const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"', b = l === from ? 'thisLayer' : `thisComp.layer(${q(l.name)})`, T2 = { anchor: 'anchorPoint', pos: 'position', posx: 'xPosition', posy: 'yPosition', posz: 'zPosition', scale: 'scale', rot: 'rotation', rotx: 'rotationX', roty: 'rotationY', opacity: 'opacity' };
  if (T2[r.id]) return `${b}.transform.${T2[r.id]}`; if (r.id === 'p.txt') return b + '.text.sourceText'; if (r.id === 'p.remap') return b + '.timeRemap'; const p = r.id.split('.');
  if (p[0] === 'f') { const f = l.fx.find(f => f.id === p[1]); return `${b}.effect(${q(f.name || FXDEF[f.type].name)})(${q(r.name)})`; } if (p[0] === 'm' && p[2]) { const m = l.masks.find(m => m.id === p[1]); return `${b}.mask(${q(m.name || 'Маска ' + (l.masks.indexOf(m) + 1))}).${{ feather: 'maskFeather', op: 'maskOpacity', exp: 'maskExpansion' }[p[2]]}`; } if (p[0] === 'p') return `${b}.content(${q(p[1])})`; return null;
}
export const exprError = s => { const c = compile(s); return c.err || null; };
export function resetRow(r, l) { edit(() => { for (const q of r.ps) { if (q.d.type === 'path') continue; delete q.P.k; delete q.P.x; q.P.v = q.k === 'x' && q.d === T.x ? S.comp.w / 2 : q.k === 'y' && q.d === T.y ? S.comp.h / 2 : q.d.def; } }); }
