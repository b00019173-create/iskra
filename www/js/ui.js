// Окна, меню, уведомления
import { $, el, clamp } from './util.js';
import { S, changed } from './model.js';
import { ai } from './ai.js';
import { ic } from './icons.js';
import { isMobile } from './platform.js';
import * as stage from './stage.js';
import { tc, parseTc } from './tree.js';

let tt; export function toast(s, err) { const t = $('#toast'); t.textContent = s; t.className = 'on' + (err ? ' err' : ''); clearTimeout(tt); tt = setTimeout(() => t.className = '', err ? 6000 : 3000); }
let onClose = null;
export function modal(title, body, foot, o = {}) { closeModal(); const m = $('#modal'), d = el('div', { class: 'dlg' + (o.wide ? ' wide' : ''), role: 'dialog', 'aria-label': title }, el('header', {}, el('b', {}, title), o.fixed ? null : el('button', { class: 'ib', title: 'Закрыть', 'aria-label': 'Закрыть', onclick: closeModal }, ic('close', 12))), el('div', { class: 'db' }, body), foot ? el('footer', {}, foot) : null); m.replaceChildren(d); m.hidden = false; onClose = o.onClose || null; return d; }
export function closeModal() { const m = $('#modal'); if (m.hidden) return; m.hidden = true; m.replaceChildren(); const f = onClose; onClose = null; f?.(); }
export const btn = (t, f, pri) => el('button', { type: 'button', class: pri ? 'pri' : '', onclick: f }, t);

// Диалог с полями. Возвращает объект значений или null
export function form(title, fields, { ok = 'OK', note, wide, onChange } = {}) {
  return new Promise(res => {
    const v = {}, inp = {}; let ans = null; const list = el('div', { class: 'form' });
    const build = f => {
      if (f.type === 'note') return el('p', { class: 'note' }, f.name); v[f.k] = f.v; let i; const ch = x => { v[f.k] = x; onChange?.(f.k, v, api); };
      if (f.type === 'sel') { i = el('select', { onchange: () => ch(f.num === false ? i.value : +i.value) }, f.opts.map((o, j) => Array.isArray(o) ? el('option', { value: o[0] }, o[1]) : el('option', { value: j }, o))); i.value = f.v; }
      else if (f.type === 'chk') { i = el('input', { type: 'checkbox', checked: !!f.v, onchange: () => ch(i.checked) }); return inp[f.k] = i, el('label', { class: 'chk' }, i, f.name); }
      else if (f.type === 'col') i = el('input', { type: 'color', value: f.v, oninput: () => ch(i.value) });
      else if (f.type === 'multi') i = el('textarea', { rows: 5, value: f.v, oninput: () => ch(i.value) });
      else if (f.type === 'tc') i = el('input', { type: 'text', value: tc(f.v, f.fps), onchange: () => { const x = parseTc(i.value, f.fps); if (x != null) ch(x); i.value = tc(v[f.k], f.fps); } });
      else if (f.type === 'num') i = el('input', { type: 'text', inputMode: 'decimal', value: String(f.v).replace('.', ','), oninput: () => { const n = parseFloat(i.value.replace(',', '.')); if (Number.isFinite(n)) ch(clamp(n, f.min ?? -1e9, f.max ?? 1e9)); } });
      else i = el('input', { type: 'text', value: f.v, oninput: () => ch(i.value) });
      inp[f.k] = i; return el('label', { class: 'fr' }, el('span', {}, f.name), i, f.unit ? el('em', {}, f.unit) : null);
    };
    const api = { set(k, x) { v[k] = x; const i = inp[k]; if (i) i.type === 'checkbox' ? i.checked = x : i.value = typeof x === 'number' ? String(x).replace('.', ',') : x; } };
    list.append(...(note ? [el('p', { class: 'note' }, note)] : []), ...fields.filter(Boolean).map(build));
    const go = () => { document.activeElement?.blur?.(); ans = v; closeModal(); }, f = el('form', { onsubmit: e => { e.preventDefault(); go(); } }, list, el('button', { type: 'submit', hidden: true }));
    modal(title, f, [btn('Отмена', closeModal), btn(ok, go, 1)], { wide, onClose: () => res(ans) }); const a = list.querySelector('input[type=text],textarea'); if (a) { a.focus(); a.select?.(); }
  });
}
export const ask = async (title, { value = '', name = '', multi, text, ok = 'OK' } = {}) => { const r = await form(title, value == null ? [] : [{ k: 'v', name, type: multi ? 'multi' : 'text', v: value }], { note: text, ok }); return r ? (value == null ? true : r.v) : null; };
export async function work(title, fn) {
  const bar = el('div'), tx = el('div', { class: 'note' }, 'Подготовка…'); stage.pause(); modal(title, [el('div', { class: 'prog' }, bar), tx], [btn('Остановить', () => { ai.cancel = true; })], { fixed: 1 }); stage.stage.hold = true; const t0 = performance.now();
  try { return await fn(p => { bar.style.width = p * 100 + '%'; const e = (performance.now() - t0) / 1000; tx.textContent = `${Math.round(p * 100)}%` + (p > .04 ? ` · осталось ${Math.ceil(e / p * (1 - p))} с` : ''); }); } catch (e) { console.error(e); toast(e.message || String(e), true); return null; } finally { stage.stage.hold = false; closeModal(); changed(); }
}
export const guard = f => async (...a) => { try { return await f(...a); } catch (e) { console.error(e); toast(e.message || String(e), true); } };

// ---------- меню ----------
// Пункт: {n: имя, f: действие, k: клавиши, c: отмечен, d: недоступен, s: подменю} или '-'
let pops = [];
export const closeMenus = (from = 0) => { for (const p of pops.splice(from)) p.remove(); if (!from) { document.querySelectorAll('#menubar .on').forEach(x => x.classList.remove('on')); } };
export const menuOpen = () => pops.length > 0;
const val = x => typeof x === 'function' ? x() : x;
export function popMenu(items, x, y, { level = 0, title, back, minW = 0 } = {}) {
  closeMenus(isMobile() ? 0 : level); items = val(items).filter(Boolean).filter((q, i, a) => q !== '-' || (i && a[i - 1] !== '-' && i < a.length - 1)); const mob = isMobile();
  const p = el('div', { class: 'pop' + (mob ? ' mob' : ''), role: 'menu', oncontextmenu: e => e.preventDefault() }); if (mob && (title || back)) p.append(el('button', { class: 'mi back', onclick: back || (() => closeMenus()) }, ic(back ? 'kprev' : 'close', 14), el('span', {}, title || 'Меню')));
  let timer; for (const q of items) {
    if (q === '-') { p.append(el('hr')); continue; } const off = !!val(q.d), b = el('button', { class: 'mi', role: 'menuitem', disabled: off }, el('i', {}, val(q.c) ? '✓' : ''), q.col ? el('u', { style: `background:${q.col}` }) : null, el('span', {}, q.n), q.k && !mob ? el('kbd', {}, q.k) : null, q.s ? ic('twr', 12) : null);
    const sub = () => { if (mob) popMenu(q.s, 0, 0, { level: 0, title: q.n, back: () => popMenu(items, 0, 0, { title, back }) }); else { const r = b.getBoundingClientRect(); popMenu(q.s, r.right - 2, r.top - 4, { level: level + 1, alt: r.left }); b.classList.add('open'); } };
    if (q.s) { b.onclick = sub; if (!mob) b.onpointerenter = () => { clearTimeout(timer); timer = setTimeout(sub, 140); }; } else { b.onclick = () => { closeMenus(); guard(async () => q.f?.())(); }; if (!mob) b.onpointerenter = () => { clearTimeout(timer); timer = setTimeout(() => closeMenus(level + 1), 160); }; }
    p.append(b);
  }
  p.onpointerleave = () => clearTimeout(timer); document.body.append(p); pops.push(p);
  if (!mob) { if (minW) p.style.minWidth = minW + 'px'; const r = p.getBoundingClientRect(); let X = x, Y = y; if (X + r.width > innerWidth - 4) X = level ? Math.max(4, pops[level - 1].getBoundingClientRect().left - r.width + 3) : innerWidth - r.width - 4; if (Y + r.height > innerHeight - 4) Y = Math.max(4, innerHeight - r.height - 4); p.style.left = X + 'px'; p.style.top = Y + 'px'; }
  return p;
}
addEventListener('pointerdown', e => { if (pops.length && !e.target.closest('.pop') && !e.target.closest('#menubar')) closeMenus(); }, true);
export const ctxMenu = (e, items, title) => { e.preventDefault(); e.stopPropagation(); popMenu(items, e.clientX, e.clientY, { title }); };
