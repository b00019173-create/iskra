// Выражения: свой разбор языка (подмножество JavaScript) без eval.
// Умеет: числа, строки, массивы, var/let/const, if/else, for, while, функции, обращения к слоям и эффектам.
const cache = new Map();
const TK = /(\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)|([\p{L}_$][\p{L}\p{N}_$]*)|(=>|===|!==|==|!=|<=|>=|&&|\|\||\+\+|--|\+=|-=|\*=|\/=|[-+*/%^()<>,?:![\]{}.;=])/yu;

// Объект программы, доступный в выражении. get(имя) отдает значение или undefined
export class Host { constructor(get, value) { this.get = get; this.value = value; } }
export const val = x => x instanceof Host && x.value ? x.value() : x;
const br = (f, a, b) => Array.isArray(a) ? a.map((x, i) => f(x, Array.isArray(b) ? b[i] ?? 0 : b)) : Array.isArray(b) ? b.map(y => f(a, y)) : f(a, b);
const num = x => typeof x === 'boolean' ? +x : x;
const OP = {
  '+': (a, b) => typeof a === 'string' || typeof b === 'string' ? String(a) + b : br((x, y) => x + y, num(a), num(b)), '-': (a, b) => br((x, y) => x - y, num(a), num(b)), '*': (a, b) => br((x, y) => x * y, num(a), num(b)), '/': (a, b) => br((x, y) => x / (y || 1e-9), num(a), num(b)),
  '%': (a, b) => { const m = b || 1; return ((a % m) + m) % m; }, '^': (a, b) => Math.pow(a, b), '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '==': (a, b) => num(a) === num(b), '!=': (a, b) => num(a) !== num(b), '===': (a, b) => a === b, '!==': (a, b) => a !== b,
};
const PREC = { '||': 1, '&&': 2, '==': 3, '!=': 3, '===': 3, '!==': 3, '<': 4, '>': 4, '<=': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6, '^': 7 };
const MA = { PI: Math.PI, E: Math.E, SQRT2: Math.SQRT2 }; for (const k of ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'abs', 'min', 'max', 'floor', 'ceil', 'round', 'sqrt', 'pow', 'exp', 'log', 'sign', 'hypot', 'trunc', 'cbrt', 'log10', 'log2']) MA[k] = Math[k];
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export const mathHost = new Host(k => own(MA, k) ? MA[k] : undefined);
const ARR = { push: (a, x) => a.push(x), slice: (a, p, q) => a.slice(p, q), join: (a, s) => a.join(s), indexOf: (a, x) => a.indexOf(x), reverse: a => [...a].reverse(), concat: (a, b) => a.concat(b) };
const STR = { toUpperCase: s => s.toUpperCase(), toLowerCase: s => s.toLowerCase(), slice: (s, a, b) => s.slice(a, b), substr: (s, a, b) => s.slice(a, b == null ? undefined : a + b), substring: (s, a, b) => s.substring(a, b), split: (s, d) => s.split(d), charAt: (s, i) => s.charAt(i), indexOf: (s, x) => s.indexOf(x), replace: (s, a, b) => s.replace(String(a), String(b)), trim: s => s.trim(), padStart: (s, n, c) => s.padStart(Math.min(n, 99), c), repeat: (s, n) => s.repeat(Math.min(99, n)) };
const NUM = { toFixed: (x, n) => x.toFixed(n), toString: x => String(x) };
function member(o, k) {
  if (o instanceof Host) { if (typeof k === 'number' && o.value) { const v = o.value(); return Array.isArray(v) ? v[k] ?? 0 : k ? 0 : v; } const v = o.get(k); if (v === undefined) throw Error('Нет свойства «' + k + '»'); return v; }
  if (Array.isArray(o)) { if (typeof k === 'number') return o[k] ?? 0; if (k === 'length') return o.length; if (own(ARR, k)) return (...a) => ARR[k](o, ...a); }
  else if (typeof o === 'string') { if (typeof k === 'number') return o[k] ?? ''; if (k === 'length') return o.length; if (own(STR, k)) return (...a) => STR[k](o, ...a); }
  else if (typeof o === 'number') { if (typeof k === 'number') return k ? 0 : o; if (own(NUM, k)) return (...a) => NUM[k](o, ...a); }
  throw Error('Нет свойства «' + k + '»');
}
class Ret { constructor(v) { this.v = v; } }

function parse(src) {
  const tk = []; let nl = false; TK.lastIndex = 0;
  for (let p = 0; p < src.length;) { TK.lastIndex = p; const m = TK.exec(src); if (!m) throw Error('Непонятный символ «' + src[p] + '»'); p = TK.lastIndex; if (m[1]) { if (m[1].includes('\n')) nl = true; continue; } tk.push({ v: m[0], k: m[2] ? 's' : m[3] ? 'n' : m[4] ? 'i' : 'o', nl }); nl = false; }
  let i = 0; const is = v => tk[i] && tk[i].k !== 's' && tk[i].v === v, eat = v => { if (!is(v)) throw Error('Ожидалось «' + v + '»'); i++; }, opt = v => is(v) && (i++, true), id = () => { if (tk[i]?.k !== 'i') throw Error('Ожидалось имя'); return tk[i++].v; };
  const find = (c, n) => { for (let s = c.s; s; s = s.up) if (n in s.v) return s; return null; };
  const args = () => { const a = []; if (!is(')')) do a.push(expr()); while (opt(',')); eat(')'); return a; };
  const func = (ps, body, ex) => c => { const up = c.s; return (...a) => { if (++c.d > 60) throw Error('Слишком глубокий вызов'); const keep = c.s; c.s = { v: Object.create(null), up }; ps.forEach((p, j) => c.s.v[p] = a[j] ?? 0); try { if (ex) return body(c); body(c); return 0; } catch (e) { if (e instanceof Ret) return e.v; throw e; } finally { c.s = keep; c.d--; } }; };
  function arrow() { // (a, b) => … или a => …
    const s = i; let ps = null; if (tk[i].k === 'i' && tk[i + 1]?.v === '=>') { ps = [tk[i].v]; i += 2; } else if (is('(')) { let j = i + 1; const q = []; while (tk[j]?.k === 'i') { q.push(tk[j++].v); if (tk[j]?.v === ',') j++; else break; } if (tk[j]?.v === ')' && tk[j + 1]?.v === '=>') { ps = q; i = j + 2; } }
    if (!ps) { i = s; return null; } if (is('{')) return func(ps, block()); return func(ps, expr(), true);
  }
  function prim() {
    const t = tk[i]; if (!t) throw Error('Выражение не закончено'); const ar = (t.k === 'i' || t.v === '(') && arrow(); if (ar) return ar; i++;
    if (t.k === 's') { const s = t.v.slice(1, -1).replace(/\\(n|.)/g, (m, q) => q === 'n' ? '\n' : q); return () => s; } if (t.k === 'n') { const n = +t.v; return () => n; }
    if (t.k === 'i') {
      if (t.v === 'true') return () => true; if (t.v === 'false') return () => false; if (t.v === 'null' || t.v === 'undefined') return () => 0; if (t.v === 'function') { const ps = []; eat('('); if (!is(')')) do ps.push(id()); while (opt(',')); eat(')'); return func(ps, block()); }
      const n = t.v, f = c => { const s = find(c, n); if (s) return s.v[n]; const v = c.g(n); if (v === undefined) throw Error('Нет переменной «' + n + '»'); return v; }; f.n = n; return f;
    }
    if (t.v === '(') { const e = expr(); eat(')'); return e; } if (t.v === '[') { const a = []; if (!is(']')) do a.push(expr()); while (opt(',')); eat(']'); return c => a.map(x => val(x(c))); }
    throw Error('Лишнее: ' + t.v);
  }
  function post() {
    let e = prim();
    for (;;) {
      if (opt('.')) { const o = e, k = id(); e = c => member(o(c), k); e.o = o; e.k = () => k; } else if (is('[')) { i++; const o = e, k = expr(); eat(']'); e = o.n === 'value' ? c => { const s = find(c, 'value'); return member(s ? s.v.value : c.g('value[]'), val(k(c))); } : c => member(o(c), val(k(c))); e.o = o; e.k = c => val(k(c)); }
      else if (is('(') && !(tk[i].nl && e.n === undefined && !e.o)) { i++; const f = e, a = args(), n = f.n || 'вызов'; e = c => { const q = f(c); if (typeof q !== 'function') throw Error('Нет функции «' + n + '»'); return q(...a.map(x => val(x(c)))); }; }
      else if ((is('++') || is('--')) && !tk[i].nl) { const d = tk[i++].v === '++' ? 1 : -1, g = e, set = assign(g); e = c => { const v = val(g(c)); set(c, v + d); return v; }; } else return e;
    }
  }
  function unary() { if (opt('-')) { const e = unary(); return c => br((x, y) => x * y, val(e(c)), -1); } if (opt('+')) return unary(); if (opt('!')) { const e = unary(); return c => !val(e(c)); } if (is('++') || is('--')) { const d = tk[i++].v === '++' ? 1 : -1, g = unary(), set = assign(g); return c => { const v = val(g(c)) + d; set(c, v); return v; }; } return post(); }
  function bin(min) { let l = unary(); for (;;) { const t = tk[i], p = t && t.k === 'o' && PREC[t.v]; if (!p || p < min) return l; i++; const a = l, b = bin(p + 1), o = t.v; l = o === '&&' ? c => { const x = val(a(c)); return x ? val(b(c)) : x; } : o === '||' ? c => val(a(c)) || val(b(c)) : c => OP[o](val(a(c)), val(b(c))); } }
  const assign = g => { if (g.n) return (c, v) => { const s = find(c, g.n) || c.s; s.v[g.n] = v; }; if (g.o) return (c, v) => { const a = g.o(c), k = g.k(c); if (Array.isArray(a) && typeof k === 'number' && k >= 0 && k < 1e4) a[k] = v; else throw Error('Это значение нельзя изменить'); }; throw Error('Сюда нельзя записать значение'); };
  function expr() { const q = bin(1); if (opt('?')) { const a = expr(); eat(':'); const b = expr(); return c => val(q(c)) ? a(c) : b(c); } if (tk[i]?.k === 'o' && ['=', '+=', '-=', '*=', '/='].includes(tk[i].v)) { const o = tk[i++].v, set = assign(q), e = expr(); return c => { let v = val(e(c)); if (o !== '=') v = OP[o[0]](val(q(c)), v); set(c, v); return v; }; } return q; }
  function block() { if (opt('{')) { const a = []; while (!is('}')) { if (!tk[i]) throw Error('Не хватает «}»'); const s = stmt(); if (s) a.push(s); } i++; return c => { for (const s of a) s(c); }; } return stmt() || (() => { }); }
  const tick = c => { if (++c.n > 1e5) throw Error('Слишком долгий цикл'); };
  const decl = () => { const a = []; do { const n = id(), e = opt('=') ? expr() : () => 0; a.push([n, e]); } while (opt(',')); return c => { for (const [n, e] of a) { let v = e(c); if (!(v instanceof Host)) v = val(v); (c.s.v)[n] = v; } }; };
  function stmt() {
    if (opt(';')) return null; const t = tk[i]; if (t.k === 'i') {
      if (['var', 'let', 'const'].includes(t.v)) { i++; const d = decl(); opt(';'); return d; }
      if (t.v === 'if') { i++; eat('('); const q = expr(); eat(')'); const a = block(); opt(';'); let b = null; if (is('else')) { i++; b = block(); } return c => { if (val(q(c))) a(c); else b?.(c); }; }
      if (t.v === 'while') { i++; eat('('); const q = expr(); eat(')'); const a = block(); return c => { while (val(q(c))) { tick(c); a(c); } }; }
      if (t.v === 'for') { i++; eat('('); let a = null; if (!is(';')) { if (['var', 'let', 'const'].includes(tk[i].v)) { i++; a = decl(); } else a = expr(); } eat(';'); const q = is(';') ? () => true : expr(); eat(';'); const z = is(')') ? null : expr(); eat(')'); const b = block(); return c => { a?.(c); while (val(q(c))) { tick(c); b(c); z?.(c); } }; }
      if (t.v === 'return') { i++; const e = is(';') || is('}') ? () => 0 : expr(); opt(';'); return c => { throw new Ret(val(e(c))); }; }
      if (t.v === 'function' && tk[i + 1]?.k === 'i') { i++; const n = id(), ps = []; eat('('); if (!is(')')) do ps.push(id()); while (opt(',')); eat(')'); const f = func(ps, block()); return c => { c.s.v[n] = f(c); }; }
    }
    if (is('{')) return block(); const e = expr(); if (tk[i] && !is(';') && !is('}') && !tk[i].nl) throw Error('Лишнее: ' + tk[i].v); opt(';'); return c => { c.r = e(c); };
  }
  const body = []; while (i < tk.length) { const s = stmt(); if (s) body.push(s); } if (!body.length) throw Error('Пустое выражение');
  return g => { const c = { g: typeof g === 'function' ? g : n => own(g, n) ? g[n] : n === 'Math' ? mathHost : own(MA, n) ? MA[n] : undefined, s: { v: Object.create(null), up: null }, r: 0, n: 0, d: 0 }; try { for (const s of body) s(c); } catch (e) { if (e instanceof Ret) return e.v; throw e; } return val(c.r); };
}
export function compile(src) {
  src = String(src); if (!cache.has(src)) { if (cache.size > 600) cache.clear(); let f; try { f = { f: parse(src) }; } catch (e) { f = { err: e.message }; } cache.set(src, f); }
  return cache.get(src);
}
export { MA as mathFns };
