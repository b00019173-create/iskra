// Проект: композиции, слои, свойства, ключевые кадры, отмена
import { uid, clamp, lerp, hex2rgb, rgb2hex, noise1, strSeed, hash, M } from './util.js';
import { compile, Host, val, mathHost, mathFns } from './expr.js';

// Встроенные шрифты, за ними добавленные пользователем (порядок не меняется: номер шрифта хранится в проекте)
export const FONTS = ['Montserrat', 'RussoOne', 'Oswald', 'RubikMonoOne', 'Rubik', 'Unbounded', 'Lobster', 'Pacifico', 'MarckScript', 'Caveat', 'YesevaOne', 'PressStart2P'];

// "ключ|Имя|значение|мин|макс" · "#цвет" · "ключ|Имя|0|вариант,вариант" · '"строка"'
export function parseParams(s) {
  return s.split('\n').map(x => x.trim()).filter(Boolean).map(x => {
    const a = x.split('|'), k = a[0], name = a[1]; let d = a[2];
    if (d[0] === '"') return { k, name, type: 'str', def: d.slice(1, -1).replace(/\\n/g, '\n') };
    if (d[0] === '#') return { k, name, type: 'col', def: d }; if (d[0] === '@') return { k, name, type: 'lay', def: '' };
    if (a.length === 4) return { k, name, type: 'sel', def: +d, opts: a[3].split(',') };
    return { k, name, type: 'num', def: +d, min: +a[3], max: +a[4] };
  });
}
const TR = parseParams(`x|X|0|-4000|4000
y|Y|0|-4000|4000
z|Z|0|-3000|3000
ax|Точка привязки X|0|-2000|2000
ay|Точка привязки Y|0|-2000|2000
sx|Масштаб X %|100|-500|500
sy|Масштаб Y %|100|-500|500
rz|Поворот|0|-36000|36000
rx|Поворот по X|0|-36000|36000
ry|Поворот по Y|0|-36000|36000
op|Непрозрачность|100|0|100`);
export const TRANSFORM = TR;
const AV = parseParams(`speed|Скорость %|100|-400|800
vol|Громкость %|100|0|400
fin|Нарастание, с|0|0|10
fout|Затухание, с|0|0|10
bass|Басы дБ|0|-20|20
treb|Высокие дБ|0|-20|20
echo|Эхо %|0|0|90`);
const MAT = `color|Цвет|#ffb020
metal|Металл|60|0|100
rough|Шероховатость|30|0|100
emis|Свечение|0|0|300
shadow|Тень на полу|0|0|100`;
export const TYPES = {
  video: { name: 'Видео', icon: '🎬', av: 1 },
  image: { name: 'Изображение', icon: '🖼️' },
  audio: { name: 'Звук', icon: '🎵', av: 1, nov: 1 },
  comp: { name: 'Композиция', icon: '📦', av: 1 },
  text: { name: 'Текст', icon: '🔤', params: parseParams(`txt|Текст|"Текст"
font|Шрифт|0|${FONTS.join(',')}
size|Размер|140|8|800
color|Цвет|#ffffff
grad|Градиент|0|нет,да
color2|Второй цвет|#ff5aa0
bold|Жирность|800|100|900
sw|Обводка|0|0|60
scol|Цвет обводки|#000000
ls|Трекинг|0|-50|200
lh|Интерлиньяж %|115|60|300
align|Выравнивание|1|слева,по центру,справа
arc|Дуга|0|-360|360
shad|Тень|0|0|100
box|Подложка %|0|0|100
bcol|Цвет подложки|#000000
brad|Углы подложки|24|0|200
tin|Анимация появления|0|нет,печатная машинка,прыжок,из прозрачности,взлёт,падение,вращение,увеличение,волна,разлёт,размытие
tout|Анимация исчезновения|0|нет,печатная машинка,прыжок,из прозрачности,взлёт,падение,вращение,увеличение,волна,разлёт,размытие
tdur|Длительность символа, с|0.5|0.05|3
tst|Задержка символов, с|0.05|0|0.5
tlive|Постоянная анимация|0|нет,волна,дрожь,прыгают под бит,радуга
ital|Курсив|0|нет,да
caps|Прописные|0|нет,да
vert|Направление текста|0|горизонтально,вертикально
tbw|Ширина абзаца (0 — без переноса)|0|0|4000
base|Смещение базовой линии|0|-500|500
hsc|Масштаб по горизонтали %|100|10|400
pm|Контур|0|нет,маска 1,маска 2,маска 3,маска 4
pmo|Отступ от начала|0|-8000|8000
pmr|Обратить контур|0|нет,да
pmp|Перпендикулярно контуру|1|нет,да`) },
  shape: { name: 'Слой-фигура', icon: '⬛', params: parseParams(`kind|Фигура|0|прямоугольник,эллипс,треугольник,звезда,многоугольник,сердце,стрелка,кольцо,рисунок
w|Ширина|400|1|4000
h|Высота|400|1|4000
fill|Заливка|1|нет,да
color|Цвет|#7c5cff
grad|Градиент|0|нет,да
color2|Второй цвет|#22d3ee
sw|Обводка|0|0|200
scol|Цвет обводки|#ffffff
rad|Скругление|24|0|1000
n|Углов / лучей|5|3|24
inner|Глубина лучей %|45|5|100
t0|Начало %|0|0|100
t1|Конец %|100|0|100
tof|Смещение, °|0|-3600|3600
cap|Концы линий|1|стыковые,круглые,квадратные
dsh|Штрих|0|0|1000
gap|Промежуток|0|0|1000
dof|Сдвиг штриха|0|-5000|5000
rn|Копии|1|1|100
rpx|Шаг по X|100|-4000|4000
rpy|Шаг по Y|0|-4000|4000
rpr|Поворот копий|0|-360|360
rps|Масштаб копий %|100|1|300
rpo|Непрозрачность последней %|100|0|100
rc|Радиус скругления углов|0|0|1000
of|Смещение контура|0|-500|500
zz|Зигзаг: размер|0|-500|500
zn|Зигзаг: гребней на сегмент|5|1|60
pk|Втягивание и раздувание|0|-200|200
tw|Скручивание, °|0|-1080|1080
wg|Покачивание контура: размер|0|0|500
wd|Покачивание контура: детали|4|1|40
wf|Покачивание контура: раз в секунду|2|0|30`) },
  solid: { name: 'Сплошная заливка', icon: '🟪', params: parseParams(`color|Цвет|#12122a
grad|Градиент|1|нет,линейный,круговой
color2|Второй цвет|#5b2be0
ang|Угол|45|-360|360`) },
  vfx: { name: 'Спецэффект', icon: '🔥' },
  particles: { name: 'Частицы', icon: '✨', params: parseParams(`kind|Вид|0|искры,звёзды,сердца,круги,квадраты,снежинки,свой символ
emo|Символ|"💸"
rate|Сколько в секунду|40|0|400
life|Жизнь, с|2|0.1|10
size|Размер|24|1|300
sizeE|Размер в конце %|20|0|300
spd|Скорость|400|0|3000
dir|Направление|-90|-360|360
spread|Разброс|60|0|360
grav|Гравитация|300|-2000|2000
area|Ширина источника|20|0|4000
spin|Вращение|180|-1000|1000
color|Цвет|#ffd35a
color2|Цвет в конце|#ff3b6b`) },
  viz: { name: 'Аудиоспектр', icon: '📊', params: parseParams(`kind|Вид|0|столбики,зеркало,круг,волна
w|Ширина|1000|50|4000
h|Высота|400|50|4000
n|Полосок|48|8|128
color|Цвет|#22d3ee
color2|Второй цвет|#ff4d9d
gain|Сила %|100|10|400`) },
  hero: { name: 'Персонаж', icon: '🧍', params: parseParams(`act|Действие|0|стоит,идёт,бежит,машет,прыгает,танцует,думает,радуется,повторяет за видео
aspd|Темп %|100|0|400
mood|Эмоция|0|спокойный,радость,грусть,злость,удивление
talk|Рот открыт %|0|0|100
look|Взгляд|0|-100|100
skin|Кожа|#f2c19b
hair|Волосы|#3b2417
hst|Причёска|0|короткая,длинная,кепка,ёжик,хвост
shirt|Одежда|#e8483f
pants|Штаны|#2d3a66
shoes|Обувь|#22252e
armL|Левая рука|0|-180|180
armR|Правая рука|0|-180|180
head|Наклон головы|0|-45|45
size|Размер|800|50|3000`) },
  text3d: { name: '3D-текст', icon: '🅰️', three: 1, params: parseParams(`txt|Текст|"3D ТЕКСТ"
font|Шрифт|1|${FONTS.join(',')}
size|Размер|220|20|1000
depth|Толщина|60|1|400
bevel|Фаска|6|0|40
` + MAT) },
  shape3d: { name: '3D-объект', icon: '🧊', three: 1, params: parseParams(`kind|Фигура|0|куб,шар,цилиндр,конус,кольцо,узел,кристалл,монета
size|Размер|400|10|3000
` + MAT) },
  model: { name: '3D-модель', icon: '🗿', three: 1, params: parseParams(`size|Размер|600|10|5000
clip|Анимация №|0|0|20
aspd|Темп анимации %|100|-400|400
shadow|Тень на полу|40|0|100`) },
  light: { name: 'Источник света', icon: '💡', nov: 1, params: parseParams(`kind|Тип источника света|0|точечный,параллельный,окружающий,прожектор
color|Цвет|#ffffff
pow|Интенсивность %|100|0|1000
cone|Угол конуса|90|1|170
conf|Растушевка конуса %|50|0|100
fall|Затухание|0|нет,плавное,обратный квадрат
frad|Радиус|500|0|20000
fdis|Расстояние затухания|2000|1|20000
lsh|Отбрасывает тени|0|выкл,вкл
ldk|Затемнение тени %|70|0|100
ldf|Рассеивание тени|20|0|300`) },
  camera: { name: 'Камера', icon: '🎥', nov: 1, params: parseParams(`zoom|Масштаб %|100|10|800
dof|Глубина резкости|0|выкл,вкл
foc|Фокусное расстояние|1500|1|50000
aper|Диафрагма|80|0|2000
blv|Уровень размытия %|100|0|500
birn|Число лепестков диафрагмы|0|круг,5,6,8
bhl|Яркость бликов|40|0|300`) },
  null: { name: 'Пустой объект', icon: '➕', nov: 1 },
  adjust: { name: 'Корректирующий слой', icon: '🎨' },
};
export const BLENDS = ['Нормальный', 'Сложение', 'Экран', 'Умножение', 'Перекрытие', 'Мягкий свет', 'Жесткий свет', 'Осветление основы', 'Затемнение основы', 'Затемнение', 'Осветление', 'Разница', 'Исключение', 'Линейный свет', 'Яркий свет', 'Жесткое смешение', 'Вычитание', 'Цветовой тон', 'Насыщенность', 'Цвет', 'Яркость', 'Линейный затемнитель'];
export const EASES = [['lin', 'Линейная'], ['ease', 'Плавная'], ['in', 'Ускорение'], ['out', 'Замедление'], ['back', 'С выходом за предел'], ['elastic', 'Пружина'], ['bounce', 'Отскок'], ['hold', 'Удержание']];

// ---------- анимация ----------
export function bez(c, x) {
  const [x1, y1, x2, y2] = c; let a = 0, b = 1, u = x;
  for (let i = 0; i < 22; i++) { u = (a + b) / 2; const v = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u; if (v < x) a = u; else b = u; }
  return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
}
export function ease(e, u) {
  if (Array.isArray(e)) return bez(e, u);
  switch (e) {
    case 'hold': return u >= 1 ? 1 : 0;
    case 'ease': return u * u * u * (u * (u * 6 - 15) + 10);
    case 'in': return u * u * u;
    case 'out': return 1 - Math.pow(1 - u, 3);
    case 'back': { const c = 1.9; return 1 + (c + 1) * Math.pow(u - 1, 3) + c * Math.pow(u - 1, 2); }
    case 'elastic': return u <= 0 ? 0 : u >= 1 ? 1 : Math.pow(2, -10 * u) * Math.sin((u * 10 - .75) * 2 * Math.PI / 3) + 1;
    case 'bounce': { const n = 7.5625, d = 2.75; if (u < 1 / d) return n * u * u; if (u < 2 / d) return n * (u -= 1.5 / d) * u + .75; if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + .9375; return n * (u -= 2.625 / d) * u + .984375; }
    default: return u;
  }
}
export function keyVal(P, t) {
  const k = P.k; if (!k || !k.length) return P.v;
  if (t <= k[0].t) return k[0].v;
  const n = k.length; if (t >= k[n - 1].t) return k[n - 1].v;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k[m].t <= t) lo = m; else hi = m; }
  const a = k[lo], b = k[hi], u = ease(a.e || 'lin', (t - a.t) / (b.t - a.t || 1e-6));
  if (typeof a.v === 'number') return lerp(a.v, b.v, u);
  if (Array.isArray(a.v)) return a.v.length === b.v.length ? a.v.map((p, i) => [lerp(p[0], b.v[i][0], u), lerp(p[1], b.v[i][1], u)]) : a.v;
  if (a.v[0] === '#' && b.v[0] === '#') { const p = hex2rgb(a.v), q = hex2rgb(b.v); return rgb2hex(p.map((v, i) => lerp(v, q[i], u))); }
  return u >= 1 ? b.v : a.v;
}
export const env = { audio: () => 0, size: () => [100, 100], view: null, lay: null };  // сюда звуковой модуль подставляет уровень громкости
export function beatAt(comp, t, d = .25) {
  const b = comp.beats; if (!b || !b.length) return 0;
  let last = -1; for (const x of b) { if (x <= t + .001) last = x; else break; }
  return last < 0 ? 0 : Math.exp(-(t - last) / Math.max(.01, d));
}
export function ev(P, t, comp, L, key = '') {
  if (P == null) return 0;
  if (typeof P !== 'object') return P;
  if (P.nl && L && comp) { const w = M.inv(worldMatrix(L, t, comp)), p = []; P.nl.forEach((id, i) => { const n = comp.layers.find(x => x.id === id); if (!n) { if (P.v[i]) p.push(P.v[i]); return; } const q = worldMatrix(n, t, comp), o = M.ap(q, 0, 0), z = M.ap(w, o[0], o[1], o[2]); p.push([z[0], z[1]]); }); return p; }
  const lt = t - (L ? L.start : 0); let v = keyVal(P, lt);
  if (P.x && !Array.isArray(v) && depthX < 10) {
    const c = compile(P.x); if (!c.f) return v; depthX++;
    try {
      let r = c.f(lookup(P, t, comp || S.comp, L, key, lt, v)), was = exprErr.get(P); if (typeof v === 'number') { if (Array.isArray(r)) r = r[idxOf(key)] ?? r[0]; r = typeof r === 'boolean' ? +r : +r; if (Number.isFinite(r)) v = r; else throw Error('Результат не число'); }
      else if (v[0] === '#' && Array.isArray(r)) v = rgb2hex(r.slice(0, 3).map(x => clamp(x))); else if (r != null) v = typeof r === 'number' ? String(+r.toFixed(4)) : String(r); if (was) exprErr.delete(P);
    } catch (e) { exprErr.set(P, e.message); } finally { depthX--; }
  }
  return v;
}
// ---------- что видно внутри выражения ----------
let depthX = 0; export const exprErr = new WeakMap();
const idxOf = k => /z$/.test(k) ? 2 : /y$/.test(k) ? 1 : 0, GRP = { x: ['x', 'y', 'z'], ax: ['ax', 'ay'], sx: ['sx', 'sy'] }, grpOf = (k, L) => { for (const g in GRP) if (GRP[g].includes(k)) return GRP[g].filter(q => q !== 'z' || L?.d3); return null; };
const loopV = (P, lt, ty = 'cycle', n = 0, inn) => {
  const K = P.k || []; if (K.length < 2) return keyVal(P, lt); const a = inn ? K[0].t : K[n ? Math.max(0, K.length - 1 - n) : 0].t, b = inn ? K[n ? Math.min(K.length - 1, n) : K.length - 1].t : K.at(-1).t, sp = b - a; if (inn ? lt >= K[0].t : lt <= K.at(-1).t) return keyVal(P, lt); if (sp <= 0) return keyVal(P, lt);
  if (ty === 'continue') { const e = inn ? K[0].t : K.at(-1).t, h = .001, s = (keyVal(P, e + (inn ? h : 0)) - keyVal(P, e - (inn ? 0 : h))) / h; return keyVal(P, e) + s * (lt - e); } const q = (lt - a) / sp, c = Math.floor(q); let u = q - c; if (ty === 'pingpong' && Math.abs(c) % 2) u = 1 - u; return keyVal(P, a + u * sp) + (ty === 'offset' ? (keyVal(P, b) - keyVal(P, a)) * c : 0);
};
const velo = (f, t) => { const a = f(t - .005), b = f(t + .005); return Array.isArray(a) ? a.map((x, i) => (b[i] - x) / .01) : (b - a) / .01; };
const propHost = (ps, L, comp, t) => {
  const at = q => { const r = ps.map(p => ev(p.P, q, comp, L, p.k)); return r.length > 1 ? r : r[0]; }, K = ps.find(p => p.P?.k)?.P.k || [], kh = i => new Host(n => n === 'time' ? K[i].t + (L?.start || 0) : n === 'index' ? i + 1 : n === 'value' ? at(K[i].t + L.start) : undefined);
  return new Host(n => { switch (n) { case 'value': return at(t); case 'valueAtTime': return at; case 'velocity': return velo(at, t); case 'velocityAtTime': return q => velo(at, q); case 'speed': { const v = velo(at, t); return Array.isArray(v) ? Math.hypot(...v) : Math.abs(v); } case 'numKeys': return K.length; case 'key': return i => kh(clamp(i, 1, K.length) - 1); case 'nearestKey': return q => kh(K.reduce((m, k, i) => Math.abs(k.t + L.start - q) < Math.abs(K[m].t + L.start - q) ? i : m, 0)); case 'wiggle': return (f, a) => { const v = at(t), w = i => noise1(t * f, strSeed(L.id + i)) * a; return Array.isArray(v) ? v.map((x, i) => x + w(i)) : v + w(0); }; case 'loopOut': return (ty, m) => { const r = ps.map(p => loopV(p.P, t - L.start, ty, m)); return r.length > 1 ? r : r[0]; }; case 'length': return ps.length; } }, () => at(t));
};
const TRN = { position: ['x', 'y', 'z'], scale: ['sx', 'sy'], anchorPoint: ['ax', 'ay'], rotation: ['rz'], rotationZ: ['rz'], rotationX: ['rx'], rotationY: ['ry'], zRotation: ['rz'], xRotation: ['rx'], yRotation: ['ry'], opacity: ['op'], xPosition: ['x'], yPosition: ['y'], zPosition: ['z'] };
const named = (a, n, nm) => typeof n === 'number' ? a[n - 1] : a.find(x => nm(x).some(q => q === n)) || a.find(x => nm(x).some(q => String(q).toLowerCase() === String(n).toLowerCase()));
export function layerHost(l, comp, t) {
  const tr = n => TRN[n] && propHost(TRN[n].filter(k => k !== 'z' || l.d3).map(k => ({ P: l.p[k], k })), l, comp, t), one = (P, k) => propHost([{ P, k }], l, comp, t), m = q => layerMVP(l, q ?? t, comp, null), sz = q => env.size(l, q ?? t, comp);
  const h = new Host(n => {
    if (TRN[n]) return tr(n); switch (n) {
      case 'transform': return new Host(tr); case 'name': return l.name; case 'index': return comp.layers.indexOf(l) + 1; case 'inPoint': return l.in; case 'outPoint': return l.out; case 'startTime': return l.start; case 'width': return sz()[0]; case 'height': return sz()[1]; case 'enabled': return l.on; case 'active': return l.on && t >= l.in && t < l.out;
      case 'hasParent': return !!l.parent; case 'parent': { const p = comp.layers.find(x => x.id === l.parent); if (!p) throw Error('У слоя нет родителя'); return layerHost(p, comp, t); } case 'time': return t - l.start;
      case 'sourceTime': return () => srcTime(l, t, comp); case 'toComp': case 'toWorld': return (p, q) => [...toComp(m(q), comp, p[0], p[1], p[2] || 0), 0].slice(0, l.d3 ? 3 : 2); case 'fromComp': case 'fromWorld': return (p, q) => fromComp(m(q), comp, p[0], p[1]);
      case 'sourceRectAtTime': return q => { const [w, hh] = sz(q); return new Host(k => ({ width: w, height: hh, left: -w / 2, top: -hh / 2 })[k]); };
      case 'effect': return n2 => { const f = named(l.fx, n2, f => [f.name, FXDEF[f.type]?.name, f.type]); if (!f) throw Error('Нет эффекта «' + n2 + '»'); const D = FXDEF[f.type].params, g = p => { const d = named(D, p, d => [d.name, d.k]); if (!d) throw Error('Нет параметра «' + p + '»'); const P0 = f.p[d.k] || { v: d.def }; if (d.type === 'col') return new Host(k => k === 'value' ? hex2rgb(ev(P0, t, comp, l, d.k)) : undefined, () => [...hex2rgb(ev(P0, t, comp, l, d.k)), 1]); return one(P0, d.k); }; return g; };
      case 'mask': return n2 => { const k = named(l.masks, n2, k => [k.name, 'Маска ' + (l.masks.indexOf(k) + 1)]); if (!k) throw Error('Нет маски «' + n2 + '»'); return new Host(q => ({ maskFeather: one(k.feather, 'feather'), maskOpacity: one(k.op, 'op'), maskExpansion: one(k.exp, 'exp') })[q]); };
      case 'text': return new Host(q => q === 'sourceText' && l.p.txt ? one(l.p.txt, 'txt') : undefined); case 'audioLevels': case 'audio': return new Host(() => undefined, () => env.audio(comp, t)); case 'timeRemap': return l.p.remap && one(l.p.remap, 'remap'); case 'content': return n2 => { const d = named(paramDefs(l), n2, d => [d.name, d.k]); if (!d) throw Error('Нет свойства «' + n2 + '»'); return one(l.p[d.k], d.k); };
    }
  }); h.l = l; return h;
}
const compHost = (c, t) => new Host(n => { switch (n) { case 'width': return c.w; case 'height': return c.h; case 'duration': return c.dur; case 'frameDuration': return 1 / c.fps; case 'frameRate': return c.fps; case 'name': return c.name; case 'numLayers': return c.layers.length; case 'layer': return q => { if (q instanceof Host) return q; const l = named(c.layers, q, x => [x.name]); if (!l) throw Error('Нет слоя «' + q + '»'); return layerHost(l, c, t); }; case 'activeCamera': { const l = c.layers.find(x => x.type === 'camera' && x.on); if (!l) throw Error('Нет камеры'); return layerHost(l, c, t); } } });
const mixA = (a, b, u) => Array.isArray(a) ? a.map((x, i) => lerp(x, b[i] ?? 0, u)) : lerp(a, b, u), rng = fn => (x, ...a) => { if (a.length < 3) { const [p, q] = a.length === 2 ? a : [0, 1]; return mixA(p, q, fn(clamp(x))); } const [p, q, c, d] = a; return mixA(c, d, fn(clamp((x - p) / (q - p || 1e-9)))); };
const FN = {
  ...mathFns, sqrt: x => Math.sqrt(Math.max(0, x)), clamp: (x, a = 0, b = 1) => Array.isArray(x) ? x.map(q => clamp(q, Math.min(a, b), Math.max(a, b))) : clamp(x, Math.min(a, b), Math.max(a, b)), linear: rng(u => u), ease: rng(u => u * u * (3 - 2 * u)), easeIn: rng(u => u * u), easeOut: rng(u => 1 - (1 - u) * (1 - u)), degreesToRadians: x => x * Math.PI / 180, radiansToDegrees: x => x * 180 / Math.PI,
  add: (a, b) => a.map((x, i) => x + (b[i] || 0)), sub: (a, b) => a.map((x, i) => x - (b[i] || 0)), mul: (a, k) => a.map(x => x * k), div: (a, k) => a.map(x => x / (k || 1e-9)), length: (a, b) => b ? Math.hypot(...a.map((x, i) => x - (b[i] || 0))) : Math.hypot(...a), normalize: a => { const n = Math.hypot(...a) || 1; return a.map(x => x / n); }, dot: (a, b) => a.reduce((s, x, i) => s + x * (b[i] || 0), 0), cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  lookAt: (a, b) => { const d = b.map((x, i) => x - (a[i] || 0)); return [Math.atan2(d[1], Math.hypot(d[0], d[2] || 0)) * 180 / Math.PI, -Math.atan2(d[0], d[2] || 1e-6) * 180 / Math.PI, 0]; }, noise: x => Array.isArray(x) ? noise1(x[0] + (x[1] || 0) * 57, 3) : noise1(x, 3), parseInt: x => parseInt(x, 10) || 0, parseFloat: x => parseFloat(x) || 0, Number: x => +x || 0, String: x => String(x), hexToRgb: h => [...hex2rgb(h), 1],
};
function lookup(P, t0, comp, L, key, lt, v) {
  let sd = strSeed((L ? L.id : '') + key), t = t0, rn = 0, fixed = false; const K = P.k || [], a0 = K.length ? K[0].t : 0, span = K.length ? K.at(-1).t - a0 : 0, isN = typeof v === 'number', self = { P, k: key }, G = grpOf(key, L), sib = () => G ? G.map(k => k === key ? v : keyVal(L.p[k], lt)) : [v], here = () => L ? layerHost(L, comp, t) : undefined;
  const rnd = (a, b) => { const u = hash(sd + (fixed ? 0 : Math.round(t * 1000)) * .618 + ++rn * 7.13); return a == null ? u : b == null ? mixA(Array.isArray(a) ? a.map(() => 0) : 0, a, u) : mixA(a, b, u); };
  return n => {
    switch (n) {
      case 'value': return v; case 'value[]': return sib(); case 'time': return t; case 't': return lt; case 'index': return L && comp ? comp.layers.indexOf(L) + 1 : 1; case 'Math': return mathHost;
      case 'wiggle': return (f = 2, am = 20, s = 0) => isN ? v + noise1(t * f, sd + s) * am : v; case 'beat': return (d = .25) => beatAt(comp, t, d); case 'audio': return () => env.audio(comp, t);
      case 'loopOut': return (ty, m) => loopV(P, lt, ty, m); case 'loopIn': return (ty, m) => loopV(P, lt, ty, m, true); case 'loop': return () => span > 0 ? keyVal(P, a0 + (((lt - a0) % span) + span) % span) : v; case 'pingpong': return () => { if (span <= 0) return v; const m = (((lt - a0) % (2 * span)) + 2 * span) % (2 * span); return keyVal(P, a0 + (m > span ? 2 * span - m : m)); };
      case 'random': return (a, b) => b == null && typeof a === 'number' && fixed === false && rn === 0 && a === Math.floor(a) && a < 1000 && a !== 1 ? (rn++, hash(sd + a)) : rnd(a, b); case 'gaussRandom': return (a, b) => { const u = (rnd() + rnd() + rnd()) / 3; return a == null ? u : b == null ? a * u : mixA(a, b, u); }; case 'seedRandom': return (s, f = false) => { sd = sd + s * 13.7; fixed = !!f; return 0; };
      case 'posterizeTime': return f => { t = Math.floor(t * f) / f; lt = t - (L ? L.start : 0); v = keyVal(P, lt); return 0; }; case 'valueAtTime': return q => keyVal(P, q - (L ? L.start : 0)); case 'velocity': return velo(q => keyVal(P, q), lt); case 'speed': return Math.abs(velo(q => keyVal(P, q), lt));
      case 'numKeys': return K.length; case 'key': case 'nearestKey': return L && propHost([self], L, comp, t).get(n); case 'timeToFrames': return (q = t, f = comp.fps) => Math.round(q * f); case 'framesToTime': return (q, f = comp.fps) => q / f; case 'timeToTimecode': return (q = t) => { const z = x => String(Math.floor(x)).padStart(2, '0'); return `${z(q / 3600)}:${z(q / 60 % 60)}:${z(q % 60)}:${z(q % 1 * comp.fps + 1e-4)}`; };
      case 'thisComp': return compHost(comp, t); case 'comp': return q => { const c = Object.values(S.proj.comps).find(x => x.name === q); if (!c) throw Error('Нет композиции «' + q + '»'); return compHost(c, t); }; case 'thisLayer': return here(); case 'thisProperty': return L && propHost([self], L, comp, t);
    }
    if (n in FN && Object.prototype.hasOwnProperty.call(FN, n)) return FN[n]; return here()?.get(n);
  };
}

// ---------- проект ----------
export const S = { proj: null, comp: null, t: 0, sel: new Set(), playing: false, prop: null, undo: [], redo: [], dirty: false };
export const listeners = new Set();
export const changed = (what = 'all') => { S.dirty = true; S.rev = (S.rev || 0) + 1; for (const f of listeners) f(what); };
export function newComp(name, w, h, fps = 30, dur = 10, bg = '#000000') { return { id: uid('c'), name, w, h, fps, dur, bg, layers: [], beats: [] }; }
export function newProject(name, w = 1080, h = 1920, fps = 30, dur = 10) {
  const c = newComp('Главная', w, h, fps, dur);
  return { v: 1, id: uid('p'), name, media: {}, comps: { [c.id]: c }, main: c.id, time: Date.now() };
}
// Проекты из прошлых версий: добавляем недостающие свойства
function upgrade(p) {
  p.media ||= {}; p.folders ||= []; for (const c of Object.values(p.comps)) { c.beats ||= []; for (const l of c.layers) { if (l.p) material(l); l.fx = (l.fx || []).filter(f => FXDEF[f.type]); l.masks ||= []; for (const f of l.fx) for (const d of FXDEF[f.type].params) f.p[d.k] ||= P(d.def); for (const m of l.masks) for (const d of MASKP) if (m[d.k] == null || typeof m[d.k] !== 'object') m[d.k] = P(m[d.k] ?? d.def); let n; try { n = newLayer(l.type, l.gen ? { gen: l.gen } : {}, c); } catch (e) { continue; } for (const k in n.p) l.p[k] ||= n.p[k]; for (const k in n) if (l[k] === undefined) l[k] = n[k]; } } return p;
}
export function setProject(p) { S.proj = upgrade(p); S.comp = p.comps[p.main]; S.t = 0; S.sel.clear(); S.prop = null; S.undo = []; S.redo = []; changed(); S.dirty = false; }
export const L = id => S.comp.layers.find(l => l.id === id);
export const selLayer = () => S.sel.size ? L([...S.sel].at(-1)) : null;
export function paramDefs(l) {
  const T = TYPES[l.type]; let d = [...(T.params || [])];
  if (l.type === 'vfx') d = VFXPARAMS[l.gen] || [];
  return d;
}
export const VFXPARAMS = {};
export const P = v => ({ v });
export function newLayer(type, o = {}, comp = S.comp) {
  const T = TYPES[type], t = Math.min(S.t, comp.dur - .1), l = {
    id: uid('l'), type, name: o.name || T.name, in: o.in ?? t, out: 0, start: 0, off: o.off || 0, on: true, solo: false, lock: false, blend: o.blend || 0, parent: null, matte: null, d3: !!o.d3, mb: false, mute: false,
    p: {}, fx: [], masks: [], ain: { type: 0, dur: .6 }, aout: { type: 0, dur: .6 }, aloop: { type: 0, amp: 50, spd: 100 },
  };
  for (const k of ['media', 'comp', 'gen', 'path']) if (o[k] != null) l[k] = o[k];
  l.start = l.in; l.out = o.out ?? Math.min(comp.dur, l.in + (o.dur || comp.dur));
  if (l.out <= l.in) l.out = l.in + (o.dur || 1);
  for (const d of TR) l.p[d.k] = P(d.def);
  l.p.x.v = comp.w / 2; l.p.y.v = comp.h / 2;
  if (type === 'camera') { l.p.z.v = -camDist(comp); l.d3 = true; }
  if (type === 'light') { l.p.x.v = comp.w * .8; l.p.y.v = comp.h * .15; l.p.z.v = -800; l.d3 = true; }
  if (T.three) l.d3 = true;
  if (T.av) for (const d of AV) l.p[d.k] = P(d.def);
  for (const d of paramDefs(l)) l.p[d.k] = P(d.def);
  for (const k in (o.p || {})) l.p[k] = typeof o.p[k] === 'object' ? o.p[k] : P(o.p[k]);
  for (const k of ['ain', 'aout', 'aloop']) if (o[k]) Object.assign(l[k], o[k]);
  if (type === 'camera' && !o.p?.foc) l.p.foc.v = Math.round(camDist(comp)); material(l);
  if (o.fx) l.fx = o.fx; if (o.mb) l.mb = true; if (o.parent) l.parent = o.parent;
  return l;
}
export const AVPARAMS = AV;
export const camDist = c => c.w * 1.2;
export function addLayer(l, at = 0, comp = S.comp) { comp.layers.splice(at, 0, l); if (l.out > comp.dur) comp.dur = l.out; if (comp === S.comp) { S.sel = new Set([l.id]); } return l; }

export function snap() { S.undo.push(JSON.stringify(S.proj)); while (S.undo.length > (S.undoMax || 80)) S.undo.shift(); S.redo.length = 0; }
function restore(s) { const cid = S.comp.id, sel = [...S.sel]; S.proj = JSON.parse(s); S.comp = S.proj.comps[cid] || S.proj.comps[S.proj.main]; S.sel = new Set(sel.filter(i => L(i))); changed(); }
export function undo() { if (S.undo.length) { S.redo.push(JSON.stringify(S.proj)); restore(S.undo.pop()); } }
export function redo() { if (S.redo.length) { S.undo.push(JSON.stringify(S.proj)); restore(S.redo.pop()); } }
// Изменение с отменой; частые правки одного ползунка склеиваются
let lastKey = '', lastTime = 0;
export function edit(fn, key = '') { const n = Date.now(); if (!key || key !== lastKey || n - lastTime > 900) snap(); lastKey = key; lastTime = n; const r = fn(); changed(key ? 'val' : 'all'); return r; }

export function setVal(pr, v, t, l) {  // ставит значение: если есть ключи — пишет ключ
  if (pr.k && pr.k.length) setKey(pr, t - l.start, v); else pr.v = v;
}
export function setKey(pr, lt, v, e) {
  pr.k ||= []; const i = pr.k.findIndex(k => Math.abs(k.t - lt) < .008);
  if (i >= 0) { pr.k[i].v = v; if (e) pr.k[i].e = e; return pr.k[i]; }
  const prev = pr.k.filter(k => k.t < lt).at(-1), k = { t: lt, v, e: e || (typeof prev?.e === 'string' ? prev.e : 'lin') }; pr.k.push(k); pr.k.sort((a, b) => a.t - b.t); return k;
}
export function keysFrom(arr, e = 'ease') { return { v: arr[0][1], k: arr.map(a => ({ t: a[0], v: a[1], e: a[2] || e })) }; }

// Время исходника для видео/звука/вложенной композиции с учётом скорости
export function srcTime(l, t, comp = S.comp) {
  if (l.p.remap) return ev(l.p.remap, t, comp, l, 'remap');
  const sp = l.p.speed; if (!sp) return t - l.in + l.off;
  if (!sp.k?.length && !sp.x) return l.off + (t - l.in) * sp.v / 100;
  const n = Math.max(1, Math.ceil(Math.abs(t - l.in) * 60)), d = (t - l.in) / n; let s = 0;
  for (let i = 0; i < n; i++) s += ev(sp, l.in + (i + .5) * d, comp, l, 'speed');
  return l.off + s * d / 100;
}
// Время внутри файла с учетом интерпретации видеоряда: другая частота кадров и повтор
export const fileTime = (m, st) => { if (!m) return st; if (m.rate) st *= m.rate; if (m.loop > 1 && m.dur) { const e = m.dur * m.loop; st = st >= e ? m.dur - .04 : ((st % m.dur) + m.dur) % m.dur; } return st; };
export const fontFam = i => { i = Math.round(i); return i >= 1000 ? S.proj?.fonts?.[i - 1000]?.fam || FONTS[0] : FONTS[i] || FONTS[0]; };
export const rateAt = (l, t, comp = S.comp) => l.p.remap ? (srcTime(l, t + .01, comp) - srcTime(l, t - .01, comp)) / .02 : ev(l.p.speed, t, comp, l, 'speed') / 100;
export function splitLayer(l, t, comp = S.comp) {
  if (t <= l.in + .01 || t >= l.out - .01) return null;
  const r = JSON.parse(JSON.stringify(l)); r.id = uid('l'); r.off = srcTime(l, t, comp); r.in = t; l.out = t; r.ain = { type: 0, dur: .6 }; l.aout = { type: 0, dur: .6 };
  if (l.p.fout) { l.p.fout = P(0); r.p.fin = P(0); }
  comp.layers.splice(comp.layers.indexOf(l), 0, r); return r;
}
export function trimIn(l, t, comp = S.comp) { t = Math.min(t, l.out - .04); l.off = srcTime(l, t, comp); l.in = t; }
export function moveLayer(l, dt) { l.in += dt; l.out += dt; l.start += dt; }

// ---------- матрицы ----------
export function localMatrix(l, t, comp, mod) {
  if (env.lay && env.lay.id === l.id && env.lay.comp === comp.id) return M.mul(M.t(comp.w / 2, comp.h / 2), M.s(env.lay.k, env.lay.k));
  const g = k => ev(l.p[k], t, comp, l, k), m = mod || {};
  let x = g('x') + (m.dx || 0), y = g('y') + (m.dy || 0), z = g('z') + (m.dz || 0), rz = g('rz') + (m.rz || 0), sc = m.s ?? 1;
  const sx = g('sx') / 100 * sc * (m.sx ?? 1), sy = g('sy') / 100 * sc * (m.sy ?? 1);
  let r = M.mul(M.t(x, y, z), M.rz(rz));
  if (l.d3 || m.rx || m.ry) r = M.chain(r, M.ry(g('ry') + (m.ry || 0)), M.rx(g('rx') + (m.rx || 0)));
  return M.chain(r, M.s(sx || 1e-4, sy || 1e-4, TYPES[l.type].three ? sx || 1e-4 : 1), M.t(-g('ax'), -g('ay')));
}
export function worldMatrix(l, t, comp, mod, depth = 0) {
  const m = localMatrix(l, t, comp, mod); if (!l.parent || depth > 20 || env.lay?.id === l.id) return m;
  const p = comp.layers.find(a => a.id === l.parent); return p ? M.mul(worldMatrix(p, t, comp, null, depth + 1), m) : m;
}
export function cameraView(comp, t) {
  const D = camDist(comp), c = comp.layers.find(l => l.type === 'camera' && l.on && t >= l.in && t < l.out);
  const def = { view: M.t(-comp.w / 2, -comp.h / 2, D), f: D }; if (env.lay) return { def, cam: def, has: false };
  if (env.view) { const [rx, ry] = { front: [0, 0], back: [0, 180], left: [0, 90], right: [0, -90], top: [-90, 0], bottom: [90, 0], c1: [-24, 34], c2: [-24, -34], c3: [-50, 0] }[env.view], far = env.view[0] === 'c' && env.view !== 'center' ? 2 : 24, w = M.chain(M.t(comp.w / 2, comp.h / 2, 0), M.ry(ry), M.rx(rx), M.t(0, 0, -D * far)); return { def, cam: { view: M.inv(w), f: D * far * .62, world: w }, has: true, ortho: 1 }; }
  if (!c) return { def, cam: def, has: false };
  const g = k => ev(c.p[k], t, comp, c, k); let w = M.chain(M.t(g('x'), g('y'), g('z')), M.rz(g('rz')), M.ry(g('ry')), M.rx(g('rx')));
  if (c.parent) { const p = comp.layers.find(a => a.id === c.parent); if (p) w = M.mul(worldMatrix(p, t, comp), w); }
  return { def, cam: { view: M.inv(w), f: D * g('zoom') / 100, world: w, dof: g('dof') > .5 && g('aper') > 0 ? { foc: g('foc'), aper: g('aper'), k: g('blv') / 100, n: g('birn'), hl: g('bhl') } : null }, has: true };
}
export function projMatrix(comp, v) { return M.mul([2 * v.f / comp.w, 0, 0, 0, 0, -2 * v.f / comp.h, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0], v.view); }
export function layerMVP(l, t, comp, mod, cams = cameraView(comp, t)) { return M.mul(projMatrix(comp, l.d3 && env.lay?.id !== l.id ? cams.cam : cams.def), worldMatrix(l, t, comp, mod)); }
export function toComp(mvp, comp, x, y, z = 0) { const p = M.ap(mvp, x, y, z); return [(p[0] / p[3] * .5 + .5) * comp.w, (-p[1] / p[3] * .5 + .5) * comp.h]; }
export function fromComp(mvp, comp, X, Y) {  // пересечение луча с плоскостью слоя z=0
  const nx = X / comp.w * 2 - 1, ny = 1 - Y / comp.h * 2, m = mvp;
  const a = m[0] - nx * m[3], b = m[4] - nx * m[7], c = nx * m[15] - m[12], d = m[1] - ny * m[3], e = m[5] - ny * m[7], f = ny * m[15] - m[13], D = a * e - b * d || 1e-9;
  return [(c * e - b * f) / D, (a * f - c * d) / D];
}
// Привязка без прыжка (2D-разложение)
export function setParent(l, pid, t, comp = S.comp) {
  let a = pid; while (a) { if (a === l.id) return false; a = comp.layers.find(x => x.id === a)?.parent; }
  const w = worldMatrix(l, t, comp); l.parent = pid || null;
  const p = pid ? worldMatrix(comp.layers.find(x => x.id === pid), t, comp) : M.id(), m = M.mul(M.inv(p), w);
  const ax = ev(l.p.ax, t, comp, l), ay = ev(l.p.ay, t, comp, l), o = M.ap(m, ax, ay);
  if (!l.p.x.k?.length) l.p.x.v = o[0]; if (!l.p.y.k?.length) l.p.y.v = o[1]; if (!l.p.z.k?.length) l.p.z.v = o[2];
  if (!l.d3) { if (!l.p.rz.k?.length) l.p.rz.v = Math.atan2(m[1], m[0]) * 180 / Math.PI; if (!l.p.sx.k?.length) l.p.sx.v = Math.hypot(m[0], m[1]) * 100 * Math.sign(l.p.sx.v || 1); if (!l.p.sy.k?.length) l.p.sy.v = Math.hypot(m[4], m[5]) * 100 * Math.sign(l.p.sy.v || 1); }
  return true;
}
export function allProps(l) {  // все анимируемые свойства слоя
  const r = []; for (const d of [...TR, ...(TYPES[l.type].av ? AV : []), ...paramDefs(l)]) if (l.p[d.k]) r.push({ id: 'p.' + d.k, P: l.p[d.k], d, name: d.name });
  for (const f of l.fx) for (const d of (FXDEF[f.type]?.params || [])) { f.p[d.k] ||= P(d.def); r.push({ id: 'f.' + f.id + '.' + d.k, P: f.p[d.k], d, name: FXDEF[f.type].name + ': ' + d.name }); }
  for (const k in EXTRA) if (l.p[k] && l.d3) r.push({ id: 'p.' + k, P: l.p[k], d: EXTRA[k], name: EXTRA[k].name });
  for (const [a, D, pre, nm] of [...(l.ta || []).map((a, i) => [a, TAP, 'a.', a.name || 'Аниматор ' + (i + 1)]), ...(l.paint || []).map(a => [a, PAINTP, 's.', a.name])]) for (const d of D) if (a.p[d.k]) r.push({ id: pre + a.id + '.' + d.k, P: a.p[d.k], d, name: nm + ': ' + d.name });
  if (l.p.remap) r.push({ id: 'p.remap', P: l.p.remap, d: REMAP, name: REMAP.name });
  l.masks.forEach((m, i) => { if (m.path) r.push({ id: 'm.' + m.id, P: m.path, d: { k: 'path', type: 'path', name: 'Контур маски' }, name: 'Маска ' + (i + 1) }); for (const d of MASKP) if (typeof m[d.k] === 'object') r.push({ id: 'm.' + m.id + '.' + d.k, P: m[d.k], d, name: 'Маска ' + (i + 1) + ': ' + d.name }); });
  return r;
}
export const REMAP = { k: 'remap', name: 'Перераспределение времени', type: 'num', def: 0, min: 0, max: 100000, time: 1 };
export const MASKP = [{ k: 'feather', name: 'Растушевка маски', type: 'num', def: 0, min: 0, max: 1000 }, { k: 'op', name: 'Непрозрачность маски', type: 'num', def: 100, min: 0, max: 100 }, { k: 'exp', name: 'Расширение маски', type: 'num', def: 0, min: -1000, max: 1000 }];
// Источники света кадра в готовом для расчета виде
export function lightsOf(comp, t) {
  return comp.layers.filter(x => x.type === 'light' && x.on && t >= x.in && t < x.out).map(x => {
    const g = k => x.p[k] ? ev(x.p[k], t, comp, x, k) : 0, w = worldMatrix(x, t, comp), pos = [w[12], w[13], w[14]], turned = g('rx') || g('ry'), kind = Math.round(g('kind')); let d = turned ? [w[8], w[9], w[10]] : [comp.w / 2 - pos[0], comp.h / 2 - pos[1], -pos[2]]; const n = Math.hypot(...d) || 1; d = d.map(v => v / n); if (!turned && n < 2) d = [0, 0, 1];
    const half = g('cone') / 2 * Math.PI / 180; return { id: x.id, kind, pos, dir: d, col: hex2rgb(g('color')), hex: g('color'), pow: g('pow') / 100, half, conf: g('conf') / 100, co: Math.cos(half), ci: Math.cos(half * (1 - g('conf') / 100)), fall: Math.round(g('fall')), rad: g('frad'), dist: g('fdis'), shadow: g('lsh') > .5 && kind !== 2, dark: g('ldk') / 100, soft: g('ldf') };
  });
}
export function material(l) { if (l.d3 && !TYPES[l.type].nov) for (const k in EXTRA) l.p[k] ||= P(EXTRA[k].def); return l; }
// Параметры материала для плоских 3D-слоев (появляются вместе с переключателем 3D)
export const EXTRA = Object.fromEntries(parseParams(`mcs|Отбрасывает тени|0|выкл,вкл,только
mlt|Пропускание света %|0|0|100
mas|Принимает тени|1|выкл,вкл
mal|Принимает свет|1|выкл,вкл
mam|Окружающий %|100|0|100
mdi|Рассеянный %|50|0|100
msp|Зеркальная интенсивность %|50|0|100
msh|Зеркальный блеск %|5|0|100
mme|Металл %|100|0|100`).map(d => [d.k, d]));
// Аниматор текста: диапазон + свойства, которые он меняет
export const TAP = parseParams(`s|Начало %|0|-100|200
e|Конец %|100|-100|200
o|Смещение %|0|-200|200
u|Основано на|0|символы,символы без пробелов,слова,строки
sh|Форма|0|квадрат,наклон вверх,наклон вниз,треугольник,круг,плавная
am|Величина %|100|-100|100
rnd|Случайный порядок|0|нет,да
wa|Покачивание: величина %|0|0|100
wf|Покачивание: раз в секунду|2|0|30
x|Положение X|0|-4000|4000
y|Положение Y|0|-4000|4000
sc|Масштаб %|100|0|1000
rz|Поворот|0|-3600|3600
sk|Наклон|0|-85|85
op|Непрозрачность %|100|0|100
bl|Размытие|0|0|300
ls|Трекинг|0|-500|500
col|Цвет заливки|#ff3030
scol|Цвет обводки|#ffffff
sw|Ширина обводки|0|0|100
ch|Смещение символа|0|-200|200`);
export const TASEL = ['s', 'e', 'o', 'u', 'sh', 'am', 'rnd', 'wa', 'wf'];
export function newAnimator(keys, vals = {}) { if (keys.includes('x') !== keys.includes('y')) keys = [...keys, 'x', 'y']; const a = { id: uid('a'), name: '', p: {} }; for (const d of TAP) if (TASEL.includes(d.k) || keys.includes(d.k)) a.p[d.k] = typeof vals[d.k] === 'object' ? vals[d.k] : P(vals[d.k] ?? d.def); return a; }
// Мазки кисти, штампа и ластика
export const PAINTP = parseParams(`s|Начало %|0|0|100
e|Конец %|100|0|100
size|Диаметр|40|1|2000
hard|Жесткость %|80|0|100
op|Непрозрачность %|100|0|100
col|Цвет|#ffffff
dx|Положение клона X|0|-8000|8000
dy|Положение клона Y|0|-8000|8000`);
export const FXDEF = {};
export function newFx(type, vals = {}) { const f = { id: uid('f'), type, on: true, p: {} }; for (const d of FXDEF[type].params) f.p[d.k] = P(d.def); for (const k in vals) f.p[k] = typeof vals[k] === 'object' ? vals[k] : P(vals[k]); return f; }
