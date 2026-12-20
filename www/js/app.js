// Запуск, начальный экран, автосохранение, управление из скриптов
import { $, el, sleep } from './util.js';
import * as model from './model.js';
import { S, changed, listeners, newProject, setProject, edit, FXDEF } from './model.js';
import { unlock } from './lock.js';
import { desk, idb, pickFiles, isMobile, writeTo, deskUrl } from './platform.js';
import { media } from './media.js';
import { audio, SFX, MUSIC, synth } from './audio.js';
import { ai } from './ai.js';
import { exp } from './export.js';
import { VFX } from './effects.js';
import './aefx.js';
import './cine.js';
import * as tools from './tools.js';
import * as ops from './ops.js';
import * as ui from './ui.js';
import * as stage from './stage.js';
import * as TL from './timeline.js';
import * as pan from './panels.js';
import * as cmd from './commands.js';
import * as que from './queue.js';
import * as pro from './pro.js';
import * as kino from './kino.js';

const PRE = [['Вертикально 9:16', 1080, 1920, 30], ['HD 1920x1080', 1920, 1080, 30], ['Квадрат 1:1', 1080, 1080, 30], ['Портрет 4:5', 1080, 1350, 30], ['4K UHD', 3840, 2160, 30]];
export async function home() {
  if (S.proj) await save(true); stage.pause(); stage.cancelMode(); ui.closeMenus(); media.reset(); $('#app').hidden = true; S.proj = S.comp = null; const h = $('#home'); h.hidden = false; const ps = (await idb.all('projects')).sort((a, b) => b.time - a.time);
  const mk = async () => { await open(newProject('Без имени', 1920, 1080)); await ops.newCompDlg(true); };
  h.replaceChildren(el('aside', {}, el('h1', {}, 'Искра'), el('button', { class: 'hb pri', onclick: mk }, 'Новый проект'), desk ? el('button', { class: 'hb', onclick: ui.guard(openFile) }, 'Открыть проект…') : null, el('button', { class: 'hb', onclick: async () => { await open(newProject('Автомонтаж', 1080, 1920)); pan.setSpace('Монтаж'); pan.show('auto'); } }, 'Автомонтаж')),
    el('main', {}, el('h2', {}, 'Новая композиция'), el('div', { class: 'pres' }, PRE.map(([n, w, hh, f]) => el('button', { onclick: () => open(newProject('Без имени', w, hh, f)) }, n, el('small', {}, `${w} x ${hh}, ${f} кадр/с`)))), el('h2', {}, 'Последние проекты'), ps.length ? el('table', { class: 'rec' }, el('tr', {}, el('th', { style: 'width:80px' }), el('th', {}, 'Имя'), el('th', {}, 'Изменен'), el('th', { style: 'width:30px' })), ps.map(p => el('tr', { class: 'r', tabIndex: 0, onclick: () => open(JSON.parse(p.json)), onkeydown: e => { if (e.key === 'Enter') open(JSON.parse(p.json)); } }, el('td', {}, p.thumb ? el('img', { src: p.thumb, alt: '' }) : null), el('td', {}, p.name), el('td', { class: 'dim' }, new Date(p.time).toLocaleString('ru', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })), el('td', {}, el('button', { class: 'ib', title: 'Удалить проект', onclick: async e => { e.stopPropagation(); if (await ui.ask('Удалить проект «' + p.name + '»?', { value: null, text: 'Вернуть его будет нельзя. Исходные файлы на устройстве останутся.', ok: 'Удалить' })) { const j = JSON.parse(p.json); if (!desk) for (const id in j.media) await idb.del('media', id); await idb.del('projects', p.id); home(); } } }, '✕'))))) : el('p', { class: 'note' }, 'Здесь появятся ваши проекты. Они сохраняются сами.')));
}
export async function open(p) { media.reset(); pan.resetAll(); TL.reset(); S.file = null; setProject(p); $('#home').hidden = true; $('#app').hidden = false; pan.ui.bottom = 'tl'; pan.bottom('tl'); pan.layout(); pan.build(); await sleep(30); stage.fit(); TL.fit(); changed(); S.dirty = false; pro.loadFonts(p); return p; }
export async function openFile() { const [f] = await pickFiles('.iskra', false); if (f) { await open(await pro.relink(JSON.parse(await (await fetch(deskUrl(f.path))).text()), f.path)); S.file = f.path; } }
export async function saveFile() { const p = S.file || await desk.save(S.proj.name + '.iskra'); if (!p) return; await writeTo(p, new Blob([JSON.stringify(S.proj)])); S.file = p; ui.toast('Проект сохранен: ' + p); }
export async function renameProject() { const n = await ui.ask('Имя проекта', { name: 'Имя', value: S.proj.name }); if (n) { edit(() => S.proj.name = n); cmd.buildMenu(); } }
let last = '';
export async function save(force) { if (!S.proj || (!S.dirty && !force)) return; S.dirty = false; const json = JSON.stringify(S.proj); if (json === last || !Object.values(S.proj.comps).some(c => c.layers.length) && !Object.keys(S.proj.media).length) return; last = json; let thumb = ''; try { const c = document.createElement('canvas'), s = $('#cv'), k = 220 / Math.max(s.width, s.height); c.width = s.width * k; c.height = s.height * k; c.getContext('2d').drawImage(s, 0, 0, c.width, c.height); thumb = c.toDataURL('image/jpeg', .7); } catch (e) { } await idb.put('projects', S.proj.id, { id: S.proj.id, name: S.proj.name, time: Date.now(), thumb, json }); }
let savedAt = 0; setInterval(() => { if (!exp.busy && !S.playing && Date.now() - savedAt >= pro.prefs.auto * 1000) { savedAt = Date.now(); save().catch(console.error); } }, 1000); addEventListener('visibilitychange', () => { if (document.hidden) { save().catch(() => { }); if (S.playing) stage.pause(); } });

let pend = new Set(), raf = 0, lastSel = '';
listeners.add(w => { if (!S.comp || $('#app').hidden) return; pend.add(w); if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const p = pend; pend = new Set(); if (!S.comp) return; if (p.has('all')) { TL.buildBar(); const n = $('#pname'); if (n) n.textContent = S.proj.name; } pan.update(p); const k = [...S.sel].join(); if (k !== lastSel || p.has('all')) { lastSel = k; cmd.buildTools(); } if (p.has('all') || p.has('sel') || p.has('media')) TL.redraw(); else if (!(p.size === 1 && p.has('view'))) TL.draw(); }); });

export function help() { ui.modal('С чего начать', el('div', {}, ...[['Импорт', 'Файл > Импорт (Ctrl+I) или перетащите файлы в окно. Они появятся в панели «Проект».'], ['Слои', 'Перетащите файл из проекта на таймлайн. Текст, фигуры, камеру и свет создает меню «Слой» > «Создать».'], ['Анимация', 'Раскройте слой в таймлайне, нажмите секундомер у свойства, перейдите на другое время и измените значение.'], ['Эффекты', 'Дважды щелкните по эффекту в панели «Эффекты и шаблоны». Настройки откроются слева.'], ['Экспорт', 'Композиция > Добавить в очередь рендеринга (Ctrl+M), затем «Рендеринг».']].map(([a, b]) => el('p', { style: 'margin:0 0 10px' }, el('b', {}, a + '. '), b))), [ui.btn('Закрыть', ui.closeModal, 1)], { wide: 1 }); }
export function about() { ui.modal('О программе', el('div', {}, el('p', { style: 'margin-top:0' }, 'Искра 2.1. Программа для анимации, монтажа и спецэффектов. Работает без интернета и ничего никуда не отправляет.'), el('p', { class: 'note' }, 'Использованы свободные библиотеки: three.js, MediaPipe, mp4-muxer, gifenc, opentype.js, шрифты Google Fonts (OFL)' + (desk ? ', Electron, FFmpeg (GPL)' : '') + '.')), [ui.btn('Закрыть', ui.closeModal, 1)]); }
window.appBack = () => { if (exp.busy) return true; if (ui.menuOpen()) { ui.closeMenus(); return true; } if (!$('#modal').hidden) { if (!stage.stage.hold) ui.closeModal(); return true; } if (stage.inMode()) { stage.cancelMode(); return true; } if (!$('#app').hidden) { if (isMobile() && pan.ui.mob !== 'tl') { pan.bottom('tl'); return true; } home(); return true; } return false; };
addEventListener('unhandledrejection', e => console.error('Ошибка:', e.reason?.message || e.reason));

(async () => {
  await unlock(); for (const f of model.FONTS) document.fonts.load(`700 20px "${f}"`, 'Аа').then(() => changed('view'));
  stage.initStage(); TL.initTimeline({ seek: t => stage.seek(t) }); pan.initPanels(); cmd.initKeys();
  addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }); addEventListener('drop', ui.guard(async e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); if (S.comp) { e.target.closest('#tl,#stage') ? await ops.dropFiles(e.dataTransfer.files) : await ops.importFiles([...e.dataTransfer.files].map(f => desk ? { path: desk.pathOf(f), name: f.name } : { file: f, name: f.name })); } }));
  let w = isMobile(); addEventListener('resize', () => { if (S.comp && isMobile() !== w) { w = isMobile(); pan.layout(); pan.build(); } });
  await home();
  // Управление командами (для Claude и скриптов): окно консоли → Studio.*
  window.Studio = { S, model, media, audio, ai, exp, tools, stage, TL, ops, cmd, pan, que, pro, kino, ui: { ...ui, ...ops, ...pan }, FXDEF, VFX, SFX, MUSIC, synth, open, home, save, saveFile, runExport: que.runExport, newProject, addFile: (path, name) => media.add({ path, name: name || path.split(/[\\/]/).pop() }), saveProject: async p => writeTo(p, new Blob([JSON.stringify(S.proj)])), loadProject: async p => open(JSON.parse(await (await fetch(deskUrl(p))).text())), still: async (t, p, scale = 1) => { const h = stage.stage.hold; stage.stage.hold = true; let b; try { b = await exp.still(S.comp, t, scale); } finally { stage.stage.hold = h; changed('view'); } if (p) await writeTo(p, b); return b; } };
  desk?.ready();
})();
