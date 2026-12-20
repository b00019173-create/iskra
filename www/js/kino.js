// Киношные сцены, надписи и приемы из эдитов
import { uid, clamp } from './util.js';
import { S, edit, changed, newLayer, addLayer, newFx, newComp, keysFrom, P, newAnimator, selLayer, layerMVP, toComp } from './model.js';
import { ai } from './ai.js';
import { form, ask, work, toast } from './ui.js';
import * as ops from './ops.js';
import * as stage from './stage.js';
import * as tools from './tools.js';
import * as TL from './timeline.js';

const T = (txt, p, o = {}) => newLayer('text', { name: String(txt).split('\n')[0].slice(0, 24) || 'Текст', p: { txt, ...p }, ...o });
const at = (l, x, y) => { l.p.x.v = S.comp.w * x; l.p.y.v = S.comp.h * y; return l; };
const left = l => { l.p.ax = { v: 0, x: '-width/2' }; return l; };
const span = (l, a, b) => { l.in = l.start = S.t + a; l.out = S.t + b; return l; };
const solid = (color, o = {}) => newLayer('solid', { name: 'Фон', p: { color, grad: 0 }, ...o });
const gen = (id, p = {}, o = {}) => newLayer('vfx', { gen: id, p: { w: S.comp.w, h: S.comp.h, ...p }, ...o });
const adj = (name, fx, o = {}) => newLayer('adjust', { name, fx, ...o });
const K = (a, e) => keysFrom(a, e);
const grade = (kind, d, more = []) => span(adj('Цвет и пленка', [newFx('cine', { kind, amount: 90 }), newFx('vig', { amount: 55 }), newFx('fgrain', { amount: 26 }), ...more]), 0, d);
// Для вертикального кадра кинополосы слишком узкие: там их нет
const bars = () => S.comp.w > S.comp.h * 1.2 ? newFx('letter', { k: 2.39 }) : newFx('fgrain', { amount: 10 });
// Аниматор: видимость раскрывается от первого символа или слова к последнему
const reveal = (u, d, v, t0 = 0) => newAnimator(Object.keys(v), { u, sh: 1, s: 0, e: 100, o: K([[t0, -100], [t0 + d, 100]], 'lin'), ...v });
const withA = (l, ...a) => { l.ta = [...(l.ta || []), ...a]; return l; };
const slam = (t, k = 260) => newFx('camx', { s: K([[t, k, 'out'], [t + .22, 100, 'lin']]), ms: K([[t, 160, 'out'], [t + .22, 0, 'lin']]), ca: K([[t, 60, 'out'], [t + .3, 0, 'lin']]), mir: 0 });
const hit = (a, c = '#ffffff') => span(adj('Вспышка', [newFx('dip', { amount: K([[0, 78, 'out'], [.28, 0, 'lin']]), c, hot: 130 })]), a, a + .3);
const jolt = a => span(adj('Удар камеры', [newFx('shake', { amount: K([[0, 70, 'out'], [.4, 0, 'lin']]), hz: 17, rotv: 1.2 })]), a, a + .4);

export const TEMPLATES = [
  ['', 'Кинотитр: свечение и пыль', 'ПОСЛЕДНИЙ РЕЙС', 6, (s, U) => [span(solid('#040507'), 0, 6), span(gen('volume', { amount: 55, c: '#7f97b8' }, { blend: 1 }), 0, 6), span(gen('motes', { amount: 70 }, { blend: 1 }), 0, 6), span(withA(T(s, { font: 10, size: U, bold: 400, color: '#f1ece2', ls: K([[0, U * .1], [6, U * .24]], 'lin') }, { fx: [newFx('dglow', { amount: 90, thr: 40 })], aout: { type: 1, dur: .8 } }), reveal(0, 1.8, { op: 0, bl: U * .3 })), .5, 5.8), grade(1, 6, [bars()])]],
  ['', 'Удар по биту', 'БЕЗ ТОРМОЗОВ', 3.5, (s, U) => [span(solid('#050505'), 0, 3.5), span(gen('studio', { c: '#7a2026', amount: 80 }), 0, 3.5), span(T(s, { font: 2, bold: 700, size: U * 2, color: '#ffffff', caps: 1 }, { fx: [slam(0), newFx('dglow', { amount: 110, thr: 50 })], mb: true }), .4, 3.5), hit(.4), jolt(.4), grade(11, 3.5)]],
  ['', 'Неоновый контур за объектом', 'НОЧЬ', 5, (s, U) => [span(solid('#030306'), 0, 5), span(gen('studio', { c: '#26407a', wet: 90 }), 0, 5), span(at(T(s, { font: 2, bold: 700, size: U * 3.2, ls: U * .06 }, { fx: [newFx('saber', { c: '#ff2038', w: 3.2, amount: 190, tur: 4, flick: 18, vol: K([[0, 0], [1.1, 100]], 'ease') })] }), .5, .44), .2, 5), grade(2, 5, [newFx('halat', { amount: 60 })])]],
  ['', 'Красная надпись на асфальте', 'НЕ ОСТАНАВЛИВАЙСЯ', 5, (s, U) => { const l = withA(at(T(s.replace(/ /g, '\n'), { font: 2, bold: 700, size: U * 2.6, color: '#f0141a', lh: 100, rx: 60, rz: -4 }, { fx: [newFx('dglow', { amount: 60, thr: 25, c: '#ff3020' })] }), .5, .72), reveal(2, 1.4, { op: 0, bl: U * .2 })); l.d3 = true; l.p.z = K([[0, U * 2], [5, -U * 1.5]], 'lin'); return [span(solid('#08090b'), 0, 5), span(gen('studio', { c: '#8793a4', hz: 40, wet: 85, amount: 80 }), 0, 5), span(l, .2, 5), span(gen('vsmoke', { amount: 35, c: '#6e7680' }, { blend: 1 }), 0, 5), grade(1, 5, [bars()])]; }],
  ['', 'Гигантские хромовые буквы', 'GT', 5, (s, U) => [span(solid('#020203'), 0, 5), span(gen('studio', { c: '#8ea3bd', amount: 110 }), 0, 5), span(at(T(s, { font: 5, bold: 900, size: U * 4.6, color: '#c9ced6' }, { fx: [newFx('chrome', { kind: 0, ref: 210, con: 105, r: 22 }), newFx('camx', { s: K([[0, 112], [5, 100]], 'out') })], ain: { type: 1, dur: .6 } }), .5, .46), .1, 5), span(adj('Блики', [newFx('anam', { amount: 70, thr: 88, c: '#86b4ff' }), newFx('lens2', { amount: 16 })]), 0, 5), grade(4, 5)]],
  ['', 'Титр из металла, объемный', 'ЛЕГЕНДА', 6, (s, U) => [span(solid('#020307'), 0, 6), span(gen('vsmoke', { amount: 50, c: '#4b5c74' }), 0, 6), span(newLayer('text3d', { name: s, p: { txt: s, font: 1, size: U * 1.5, depth: U * .4, color: '#c9a46a', metal: 95, rough: 26, ry: K([[0, -32], [5.5, 10]], 'out'), z: K([[0, U * 5], [5.5, -U]], 'out') }, ain: { type: 1, dur: 1 }, aout: { type: 1, dur: .7 }, fx: [newFx('dglow', { amount: 60, thr: 65 })] }), .2, 6), span(at(newLayer('light', { name: 'Теплый свет', p: { kind: 0, pow: 260, color: '#ffd9a6', x: K([[0, 0], [6, S.comp.w]], 'lin'), z: -U * 5 } }), 0, .3), 0, 6), span(newLayer('light', { name: 'Заполняющий свет', p: { kind: 2, pow: 45, color: '#7fa0d8' } }), 0, 6), grade(0, 6, [bars()])]],
  ['', 'Глаз вампира: краснеет изнутри', '', 5, () => [span(gen('eye', { open: K([[0, 0, 'hold'], [.7, 0, 'out'], [1.15, 100, 'lin']]), turn: K([[0, 0, 'hold'], [1.7, 0, 'ease'], [3.1, 100, 'lin']]), pup: K([[0, 40, 'hold'], [1.7, 40, 'ease'], [3, 20, 'lin']]) }, { fx: [newFx('camx', { s: K([[0, 100], [5, 118]], 'lin'), mir: 1 })] }), 0, 5), grade(5, 5, [newFx('halat', { amount: 70 }), bars()])]],
  ['', 'Трейлер: три фразы', 'ОДИН ГОРОД\nОДНА НОЧЬ\nСКОРО', 7.5, (s, U) => [span(solid('#030303'), 0, 7.5), span(gen('vsmoke', { amount: 42, c: '#5a463c' }), 0, 7.5), span(gen('embers', { amount: 70 }, { blend: 1 }), 0, 7.5), ...s.split('\n').slice(0, 3).flatMap((x, i) => { const a = i * 2.3 + .3; return [span(withA(T(x, { font: 2, bold: 500, size: U * (i === 2 ? 1.6 : 1.1), color: '#efe4d2', ls: K([[0, U * .08], [2.4, U * .2]], 'lin') }, { fx: [newFx('dglow', { amount: 70, thr: 45, c: '#ffc59a' })], aout: { type: 1, dur: .35 } }), reveal(0, .7, { op: 0, bl: U * .25 })), a, i === 2 ? 7.5 : a + 2), hit(a, '#ffe2c4')]; }), grade(3, 7.5, [bars()])]],
  ['', 'Строка из песни', 'я помню тот вечер', 4, (s, U) => [span(withA(T(s, { font: 10, size: U * .85, color: '#ffffff', bold: 400 }, { fx: [newFx('dglow', { amount: 150, thr: 25, spread: 60 })], aout: { type: 1, dur: .4 } }), reveal(2, 1.6, { op: 0, bl: U * .22 })), 0, 4)]],
  ['', 'Рукописный акцент', 'навсегда', 4, (s, U) => [span(withA(T(s, { font: 8, size: U * 2, color: '#d1101a', bold: 400, rz: -6 }, { fx: [newFx('dglow', { amount: 90, thr: 20, c: '#ff3a30' })], aout: { type: 1, dur: .3 } }), reveal(0, 1, { op: 0 })), 0, 4)]],
  ['', 'Место и дата', 'МОСКВА\n03:47', 5, (s, U) => [span(at(left(T(s, { font: 2, bold: 400, size: U * .55, lh: 135, ls: U * .08, align: 0, tin: 1, tst: .06, tdur: .05, color: '#f2f2f2' }, { aout: { type: 1, dur: .4 } })), .1, .8), 0, 5)]],
  ['', 'Плашка с именем', 'Имя Фамилия\nдолжность', 5, (s, U) => { const [a, b = ''] = s.split('\n'); return [span(at(newLayer('shape', { name: 'Линия', p: { w: U * .06, h: K([[0, 0], [.5, U * 1.5]], 'out'), color: '#d8242c' }, aout: { type: 1, dur: .4 } }), .12, .8), 0, 5), span(withA(at(left(T(a, { font: 0, bold: 700, size: U * .6, align: 0 }, { aout: { type: 1, dur: .4 } })), .135, .782), reveal(0, .7, { op: 0, x: -U * .4 })), .25, 5), span(withA(at(left(T(b || ' ', { font: 0, bold: 400, size: U * .34, align: 0, color: '#b9bdc4' }, { aout: { type: 1, dur: .4 } })), .135, .838), reveal(0, .7, { op: 0, x: -U * .4 })), .4, 5)]; }],
  ['', 'Титры на черном', 'РЕЖИССЕР\nИмя\n\nСЦЕНАРИЙ\nИмя\n\nМУЗЫКА\nИмя\n\nКОНЕЦ', 12, (s, U) => [span(solid('#000000'), 0, 12), span(T(s, { font: 10, size: U * .55, bold: 400, lh: 145, color: '#e9e4da', y: K([[0, S.comp.h * 1.15 + U * 5], [12, -S.comp.h * .15 - U * 5]], 'lin') }), 0, 12)]],
  ['', 'Сбой сигнала', 'НЕТ СИГНАЛА', 3.5, (s, U) => [span(solid('#05070a'), 0, 3.5), span(T(s, { font: 2, bold: 600, size: U * 1.2, ls: U * .1, color: '#e8eef2' }, { fx: [newFx('rgb', { amount: 6 }), newFx('glitch', { amount: 55, auto: 2 })], ain: { type: 10, dur: .4 }, aout: { type: 10, dur: .4 } }), .2, 3.5), span(adj('Кассета', [newFx('vhs', { amount: 35 })]), 0, 3.5), grade(7, 3.5)]],
  ['', 'Концовка канала', 'СПАСИБО ЗА ПРОСМОТР', 10, (s, U) => { const W = S.comp.w, H = S.comp.h, v = H > W, b = (x, y, i) => span(at(newLayer('shape', { name: 'Место для видео', p: { w: v ? W * .8 : W * .36, h: v ? W * .45 : W * .2025, color: '#0c0d10', rad: U * .08, sw: U * .025, scol: '#8b9099' }, ain: { type: 1, dur: .7 }, aout: { type: 1, dur: .4 } }), x, y), .5 + i * .2, 10); return [span(gen('studio', { c: '#4e6076', amount: 70 }), 0, 10), span(gen('motes', { amount: 45 }, { blend: 1 }), 0, 10), b(v ? .5 : .27, v ? .42 : .58, 0), b(v ? .5 : .73, v ? .66 : .58, 1), span(withA(at(T(s, { font: 2, bold: 500, size: U * .7, ls: U * .08 }), .5, .18), reveal(0, 1, { op: 0, bl: U * .2 })), .2, 10), grade(1, 10)]; }],
  ['', 'Заставка стрима с отсчетом', 'СКОРО НАЧНЕМ', 20, (s, U) => [span(gen('studio', { c: '#5c3038', amount: 90 }), 0, 20), span(gen('vsmoke', { amount: 40 }, { blend: 1 }), 0, 20), span(withA(at(T(s, { font: 2, bold: 600, size: U * 1.1, ls: U * .1 }, { fx: [newFx('dglow', { amount: 90, thr: 45 })] }), .5, .44), reveal(0, 1.4, { op: 0, bl: U * .25 })), .2, 20), ...Array.from({ length: 10 }, (_, i) => span(at(T(String(10 - i), { font: 2, bold: 300, size: U * .9, color: '#d9d9d9' }, { ain: { type: 1, dur: .2 }, aout: { type: 1, dur: .2 } }), .5, .6), 10 + i, 11 + i)), grade(11, 20)]],
  ['', 'Подача товара', 'НОВАЯ МОДЕЛЬ\nуже в продаже', 6, (s, U) => { const [a, b = ''] = s.split('\n'); return [span(gen('studio', { c: '#9aa7b8', amount: 110, wet: 90 }), 0, 6), span(withA(at(T(a, { font: 0, bold: 800, size: U * .95, color: '#ffffff' }, { fx: [newFx('sweep', { spd: 30, amount: 60 })] }), .5, .2), reveal(2, .9, { op: 0, y: U * .4, bl: U * .15 })), .3, 6), span(at(T(b || ' ', { font: 0, bold: 400, size: U * .4, color: '#b9c0ca', ls: U * .05 }, { ain: { type: 1, dur: .6 } }), .5, .29), 1, 6), grade(0, 6)]; }],
  ['', 'Подписи сверху и снизу', 'КОГДА СДЕЛАЛ\nВСЕ САМ', 5, (s, U) => { const [a, ...b] = s.split('\n'); return [span(at(T(a, { font: 2, bold: 700, size: U, sw: U * .08 }), .5, .1), 0, 5), span(at(T(b.join('\n') || ' ', { font: 2, bold: 700, size: U, sw: U * .08 }), .5, .9), .5, 5)]; }],
];

// Стили текста: [имя, параметры, эффект]
export const TEXTS = u => [['Кино: засечки со свечением', { font: 10, bold: 400, ls: u * .008 }, ['dglow', { amount: 120, thr: 30 }]], ['Узкий жирный', { font: 2, bold: 700, caps: 1 }], ['Красный акцент', { font: 2, bold: 700, color: '#c30d12' }], ['Красная рукопись', { font: 8, bold: 400, color: '#d1101a' }, ['dglow', { amount: 80, thr: 20, c: '#ff3a30' }]], ['Белое свечение', { font: 0, bold: 500 }, ['dglow', { amount: 170, thr: 20, spread: 60 }]], ['Неоновый контур', { font: 2, bold: 700 }, ['saber', { c: '#ff2038', w: 3, amount: 180, tur: 4 }]], ['Хром', { font: 5, bold: 900 }, ['chrome', { kind: 0, ref: 140 }]], ['Черный глянец', { font: 5, bold: 900 }, ['chrome', { kind: 3 }]], ['Контровой свет', { font: 2, bold: 700, color: '#16181c' }, ['rim', { c: '#ff3a2a' }]], ['Широкий трекинг', { font: 2, bold: 400, ls: u * .03, tin: 10, tout: 10, tst: .03 }], ['Печатная машинка', { font: 2, bold: 400, tin: 1, tdur: .05, tst: .07 }], ['Размытие по символам', { tin: 10, tout: 10, tst: .03 }], ['Металл', { font: 10, grad: 1, color: '#e8dcc0', color2: '#6f5a38' }, ['sweep', { spd: 25, amount: 50 }]], ['Сбой сигнала', { font: 2, bold: 600 }, ['glitch', { amount: 45 }]], ['Субтитры', { font: 0, bold: 600, size: u * .045, box: 55, brad: 6 }], ['По дуге', { font: 2, arc: 120 }]];

// Автомонтаж: цвет — вид эффекта «Кинопленка», tr — переходы с размытием движения
export const STYLES = {
  'Быстрые машины': { look: 4, fx: 'all', tr: [24, 25, 29, 27, 34], step: 1, more: [['halat', { amount: 45 }]] },
  'Холодный матовый': { look: 1, fx: 'zoom', tr: [42, 36, 24], step: 2, more: [['fgrain', { amount: 30 }]] },
  'Трейлер': { look: 0, fx: 'shake', tr: [40, 24, 39], step: 2, more: [['letter', { k: 2.39 }]] },
  'Ночной неон': { look: 2, fx: 'rgb', tr: [25, 31, 34, 24], step: 1, more: [['halat', { amount: 80 }]] },
  'Плавный': { look: 6, fx: 'zoom', tr: [36, 42, 35], step: 4, more: [['letter', { k: 2 }]] },
  'Пленка': { look: 9, fx: 'flash', tr: [35, 40, 36], step: 2, more: [['film', { amount: 35 }]] },
};

const LY = { 'Белое свечение': [{ font: 0, bold: 500 }, ['dglow', { amount: 150, thr: 20, spread: 55 }]], 'Засечки': [{ font: 10, bold: 400 }, ['dglow', { amount: 100, thr: 30 }]], 'Узкий жирный': [{ font: 2, bold: 700, caps: 1 }, ['dglow', { amount: 70, thr: 45 }]], 'Красная рукопись': [{ font: 8, bold: 400, color: '#d1101a' }, ['dglow', { amount: 80, thr: 20, c: '#ff3a30' }]] };
// Слова песни по ритму: каждая строка — слой, слова открываются по меткам ритма; *слово* выделяется красным
export async function lyrics(o) {
  const v = o || await form('Слова по ритму', [{ k: 't', name: 'Строки', type: 'multi', v: 'я помню тот *вечер*\nкогда все началось' }, { k: 's', name: 'Стиль', type: 'sel', num: false, opts: Object.keys(LY).map(x => [x, x]), v: 'Белое свечение' }, { k: 'n', name: 'Отметок ритма на слово', type: 'num', v: 1, min: 1, max: 8 }], { note: 'Каждая строка — отдельная надпись. Слово в *звездочках* станет красным. Без отметок ритма слова идут раз в 0,45 с.' }); if (!v) return;
  const rows = v.t.split('\n').map(x => x.trim()).filter(Boolean); if (!rows.length) throw Error('Введите текст');
  const c = S.comp, bt = c.beats.filter(t => t >= S.t - .01); let i = 0; const tm = () => { const k = i++ * v.n; return bt[k] ?? (bt.at(-1) ?? S.t - .45) + (k - bt.length + 1) * .45; };
  return edit(() => {
    const out = []; let nx = tm();
    for (const r of rows) {
      const w = r.split(/\s+/), T0 = w.map(() => { const a = nx; nx = tm(); return a; }), [p, f] = LY[v.s], l = newLayer('text', { name: r.replace(/\*/g, '').slice(0, 30), in: T0[0], out: Math.max(T0[0] + .4, nx), p: { txt: r.replace(/\*/g, ''), size: Math.min(c.w, c.h) * .1, ...p }, fx: [newFx(...f)], aout: { type: 1, dur: .12 } }); l.start = l.in;
      const n = w.length, ks = [{ t: 0, v: 0, e: 'out' }]; T0.forEach((t, j) => { const a = t - l.start; if (j) ks.push({ t: +a.toFixed(3), v: j / n * 100, e: 'out' }); ks.push({ t: +(a + .14).toFixed(3), v: (j + 1) / n * 100, e: 'hold' }); });
      l.ta = [newAnimator(['op', 'bl'], { u: 2, op: 0, bl: Math.min(c.w, c.h) * .02, s: { v: 0, k: ks } })]; l.ta[0].name = 'Слова по ритму';
      w.forEach((x, j) => { if (/^\*.+\*\W*$/.test(x)) { const a = newAnimator(['col'], { u: 2, col: '#e01820', s: j / n * 100, e: (j + 1) / n * 100 }); a.name = 'Акцент'; l.ta.push(a); } });
      addLayer(l); tools.fitText(l, .86); out.push(l);
    } return out;
  });
}

const vid = () => { const l = selLayer(); if (l?.type !== 'video') throw Error('Выделите слой с видео'); return l; };
// Глаза: положение, размер и прищур с каждого кадра; покраснение — ключи свойства «Величина»
export async function eyesTrack() {
  const l = vid(), m = S.proj.media[l.media], E = await work('Отслеживание глаз', q => ai.trackEyes(l, q)); if (!E) return;
  edit(() => { const f = newFx('eyes'), k = (n, g) => f.p[n] = { v: 0, k: E.map(o => ({ t: +(o.t - l.start).toFixed(4), v: +g(o).toFixed(3), e: 'lin' })) }, a = E[0].t - l.start, d = E.at(-1).t - E[0].t; k('lx', o => o.lx * 100); k('ly', o => o.ly * 100); k('rx', o => o.rx * 100); k('ry', o => o.ry * 100); k('r', o => o.r * m.w); k('open', o => o.open); f.p.amount = K([[a, 0], [a + Math.min(1.4, d * .6), 100]], 'ease'); l.fx.push(f); }); TL.reveal('fx'); toast('Свечение привязано к глазам. Момент покраснения меняется ключами «Величина».');
}
// Неоновая рамка, которая держится за точку видео
export async function neonTrack() {
  const l = vid(), v = await form('Неон по точке', [{ k: 'k', name: 'Фигура', type: 'sel', opts: [[1, 'Круг'], [0, 'Рамка'], [4, 'Многоугольник'], [-1, 'Надпись']], v: 1 }, { k: 'c', name: 'Цвет', type: 'col', v: '#ff2038' }, { k: 's', name: 'Размер, пикс.', type: 'num', v: Math.round(S.comp.h * .16), min: 10, max: 3000 }, { k: 't', name: 'Текст надписи', type: 'text', v: 'ТЕКСТ' }]); if (!v) return;
  const p = await stage.pickPoint('Щелкните по точке, за которой будет следовать неон'); if (!p) return; const t = await work('Анализ движения', q => ops.fullTrack(l, p, q, .07)); if (!t) return;
  edit(() => { const n = tools.bake(l, t, { name: 'Точка неона', scale: false, rot: false }), kd = +v.k, o = { in: l.in, out: l.out, name: 'Неон', fx: [newFx('saber', { c: v.c, w: 3, amount: 190, tur: 6 })] }, x = kd < 0 ? newLayer('text', { ...o, p: { txt: v.t, font: 2, bold: 700, size: +v.s } }) : newLayer('shape', { ...o, p: { kind: kd, w: +v.s, h: +v.s * (kd === 0 ? .6 : 1), color: '#ffffff' } }); x.start = l.start; addLayer(x); tools.attach(x, n, true); });
}
// Текст в перспективе на поверхности: 4 угла
export async function surfaceText() { const l = vid(), s = await ask('Текст на поверхности', { name: 'Текст', value: 'ТЕКСТ', multi: true }); if (!s) return; await ops.cornerTrack(() => { const c = S.comp, n = newComp('Надпись: ' + s.split('\n')[0].slice(0, 18), c.w, c.h, c.fps, c.dur, 'none'), t = newLayer('text', { in: 0, out: c.dur, p: { txt: s, font: 2, bold: 700, size: c.h * .5, color: '#c30d12' } }, n); t.start = 0; n.layers.push(t); S.proj.comps[n.id] = n; const k = S.comp; tools.fitText(t, .96); S.comp = k; const x = newLayer('comp', { comp: n.id, name: n.name, in: l.in, out: l.out }); return x; }); }
// Объект светится, остальное уходит в темноту
export async function highlight() {
  let l = selLayer(); if (!['video', 'image'].includes(l?.type)) throw Error('Выделите видео или изображение'); if (!l.cut) { await ops.rotoPick(); if (!l.cut) return; }
  edit(() => { const top = JSON.parse(JSON.stringify(l)); top.id = uid('l'); top.name = l.name + ' (объект)'; top.mute = true; top.fx.push(newFx('dglow', { amount: 110, thr: 45 }), newFx('rim', { c: '#ff3a2a', w: 10, all: 60 })); l.cut = null; l.fx.push(newFx('expo', { [Object.keys(newFx('expo').p)[0]]: -1.6 }), newFx('blur', { r: 6 })); S.comp.layers.splice(S.comp.layers.indexOf(l), 0, top); S.sel = new Set([top.id]); });
}
// Гигантский текст между фоном и человеком
export async function textBehind() {
  const l = selLayer(); if (!['video', 'image'].includes(l?.type)) throw Error('Выделите видео или изображение'); const s = await ask('Текст за человеком', { name: 'Текст', value: 'ИМЯ' }); if (!s) return;
  edit(() => { const top = JSON.parse(JSON.stringify(l)), i = S.comp.layers.indexOf(l); top.id = uid('l'); top.name = l.name + ' (передний план)'; top.mute = true; top.cut = l.cut || { who: 'person', inv: false }; l.cut = null; const t = newLayer('text', { name: s, in: l.in, out: l.out, p: { txt: s, font: 2, bold: 700, size: S.comp.h * .6 }, fx: [newFx('saber', { c: '#ff2038', w: 4, amount: 200, tur: 4 })] }); t.start = l.start; S.comp.layers.splice(i, 0, top, t); tools.fitText(t, .95); S.sel = new Set([t.id]); });
}
