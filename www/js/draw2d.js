// Слои, которые рисуются на 2D-холсте: текст, фигуры, фон, частицы, визуализация, персонаж
import { clamp, lerp, hash, noise1, rgba, hex2rgb, rgb2hex, strSeed, M } from './util.js';
import { S, ev, env, paramDefs, ease, fontFam, worldMatrix, beatAt, srcTime } from './model.js';
import { pathPts } from './compositor.js';
import { audio } from './audio.js';

const cv = document.createElement('canvas'), g = cv.getContext('2d');
const mg = document.createElement('canvas').getContext('2d');
export const mixc = (a, b, k) => { const p = hex2rgb(a), q = hex2rgb(b); return rgb2hex(p.map((v, i) => lerp(v, q[i], k))); };
function begin(w, h, rs, max) { const k = Math.min(rs, max / w, max / h); cv.width = Math.max(2, Math.ceil(w * k)); cv.height = Math.max(2, Math.ceil(h * k)); g.setTransform(k, 0, 0, k, cv.width / 2, cv.height / 2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.shadowColor = 'transparent'; g.lineJoin = 'round'; g.lineCap = 'round'; return k; }

// Значения всех параметров слоя вместе с аниматорами и контуром для текста
function valsOf(l, t, comp) { const v = {}; for (const d of paramDefs(l)) v[d.k] = ev(l.p[d.k], t, comp, l, d.k); if (l.pnl) v.pnl = nullPts(l, t, comp); if (l.type === 'text') { if (l.ta?.length) v.ta = l.ta.filter(a => a.on !== false).map(a => { const o = { id: a.id }; for (const k in a.p) o[k] = ev(a.p[k], t, comp, l, a.id + k); return o; }); const m = v.pm > .5 && l.masks[Math.round(v.pm) - 1]; if (m) v.path = { p: ev(m.path, t, comp, l), s: m.smooth ? 1 : 0 }; } return v; }
export function drawSource(l, t, comp, rs, max, oldKey) {
  const v = valsOf(l, t, comp);
  const D = { text: dText, shape: dShape, solid: dSolid, particles: dPart, viz: dViz, hero: dHero }[l.type]; if (!D) return null;
  const r = D(l, v, t, comp); if (!r) return null;
  const key = r.key === 0 ? 0 : JSON.stringify([v, rs, r.key]); if (key && key === oldKey) return { same: true, w: r.w, h: r.h };
  if (r.w < 1 || r.h < 1) return null;
  const k = begin(r.w, r.h, rs, max); r.draw(k); return { canvas: cv, w: r.w, h: r.h, key };
}
env.size = (l, t, comp) => sourceSize(l, t, comp, S.proj);
export function sourceSize(l, t, comp, proj = S.proj) {
  if (l.type === 'video' || l.type === 'image') { const m = proj.media[l.media]; return m ? [m.w, m.h] : [100, 100]; }
  if (l.type === 'comp') { const c = proj.comps[l.comp]; return c ? [c.w, c.h] : [100, 100]; }
  if (l.type === 'vfx') return [ev(l.p.w, t, comp, l), ev(l.p.h, t, comp, l)];
  if (['text3d', 'shape3d', 'model'].includes(l.type)) { const s = ev(l.p.size, t, comp, l); return l.type === 'text3d' ? [s * .72 * String(ev(l.p.txt, t, comp, l)).length, s] : [s, s]; }
  if (l.type === 'adjust') return [comp.w, comp.h]; if (['null', 'light', 'camera'].includes(l.type)) return [90, 90];
  const v = valsOf(l, t, comp);
  const D = { text: dText, shape: dShape, solid: dSolid, particles: dPart, viz: dViz, hero: dHero }[l.type], r = D && D(l, v, t, comp); return r ? [r.bw || r.w, r.bh || r.h] : [100, 100];
}

// ---------- текст ----------
function letter(kind, u, i, out) {  // u: 0 — нет, 1 — на месте
  const r = { x: 0, y: 0, rot: 0, s: 1, o: 1, b: 0 }, e = ease('out', u), q = 1 - e, sg = out ? -1 : 1;
  switch (kind) {
    case 1: r.o = u > .02 ? 1 : 0; break;
    case 2: r.y = (1 - ease('bounce', u)) * -1.6; r.o = clamp(u * 6); break;
    case 3: r.o = u; break;
    case 4: r.y = q * 1.1 * sg; r.o = u; break;
    case 5: r.y = -q * 1.6 * sg; r.o = clamp(u * 2); break;
    case 6: r.rot = q * Math.PI * sg; r.s = Math.max(.01, e); r.o = u; break;
    case 7: r.s = Math.max(.01, ease('back', u)); r.o = clamp(u * 4); break;
    case 8: r.y = Math.sin(q * Math.PI * 2) * .5; r.o = u; break;
    case 9: r.x = (hash(i + 1) - .5) * 9 * q; r.y = (hash(i + 50) - .5) * 9 * q; r.rot = (hash(i + 90) - .5) * 9 * q; r.o = clamp(u * 2); break;
    case 10: r.b = q * .35; r.o = u; r.s = 1 + q * .4; break;
  }
  return r;
}
// Раскладка строк: перенос по ширине абзаца, вертикальный текст, номера букв, слов и строк для аниматоров
const SEG = window.Intl?.Segmenter ? new Intl.Segmenter('ru', { granularity: 'grapheme' }) : null, chars = s => SEG ? [...SEG.segment(s)].map(x => x.segment) : [...s];
const nullPts = (l, t, comp) => { const w = M.inv(worldMatrix(l, t, comp)); return l.pnl.map((id, i) => { const n = comp.layers.find(x => x.id === id); if (!n) return l.path[i] || [0, 0]; const o = M.ap(worldMatrix(n, t, comp), 0, 0), z = M.ap(w, o[0], o[1], o[2]); return [z[0], z[1]]; }); };
export const fontOf = v => `${v.ital > .5 ? 'italic ' : ''}${Math.round(v.bold)} ${v.size}px "${fontFam(v.font)}", "Segoe UI", Roboto, sans-serif`;
function wrapLines(txt, w, ls) { const o = []; for (const p of txt.split('\n')) { if (!(w > 0)) { o.push(p); continue; } let cur = ''; for (const q of p.split(' ')) { const n = cur ? cur + ' ' + q : q; if (cur && mg.measureText(n).width + ls * n.length > w) { o.push(cur); cur = q; } else cur = n; } o.push(cur); } return o; }
// Точки контура на равных расстояниях
export function flat(p, smooth, closed, n = 10) { if (!smooth || p.length < 3) return closed ? [...p, p[0]] : p; const L = p.length, at = i => closed ? p[(i + L) % L] : p[clamp(i, 0, L - 1)], o = []; for (let i = 0; i < (closed ? L : L - 1); i++) { const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2), p1 = [b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], p2 = [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6]; for (let k = 0; k < n; k++) { const u = k / n, q = 1 - u; o.push([0, 1].map(j => q * q * q * b[j] + 3 * q * q * u * p1[j] + 3 * q * u * u * p2[j] + u * u * u * c[j])); } } o.push(closed ? o[0] : p[L - 1]); return o; }
export function walker(p) { const S = [0]; for (let i = 1; i < p.length; i++) S.push(S[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); const len = S.at(-1); return { len, at(s, loop) { if (loop && len) s = ((s % len) + len) % len; let i = 1; while (i < p.length - 1 && S[i] < s) i++; const a = p[i - 1], b = p[i] || a, d = S[i] - S[i - 1] || 1e-6, u = (s - S[i - 1]) / d; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, Math.atan2(b[1] - a[1], b[0] - a[0])]; } }; }
function rank(N, id) { const a = Array.from({ length: N }, (_, i) => i).sort((p, q) => hash(p * 1.7 + id) - hash(q * 1.7 + id)), r = []; a.forEach((x, i) => r[x] = i); return r; }
function taWeight(p, i, N, t, id) {
  let a = (p.s + p.o) / 100 * N, b = (p.e + p.o) / 100 * N; if (b < a) [a, b] = [b, a]; if (p.rnd > .5) i = (p.rk ||= rank(N, id))[i]; const u = (i + .5 - a) / Math.max(1e-6, b - a), inn = u > 0 && u < 1; let w;
  switch (Math.round(p.sh)) { case 1: w = clamp(u); break; case 2: w = 1 - clamp(u); break; case 3: w = inn ? 1 - Math.abs(u * 2 - 1) : 0; break; case 4: w = inn ? Math.sqrt(1 - (u * 2 - 1) ** 2) : 0; break; case 5: w = inn ? .5 - .5 * Math.cos(u * 2 * Math.PI) : 0; break; default: w = clamp(Math.min(b, i + 1) - Math.max(a, i)); }
  if (p.wa) w *= lerp(1, noise1(t * p.wf + i * 3.7, id), p.wa / 100); return w * p.am / 100;
}
function dText(l, v, t, comp) {
  const font = fontOf(v), hs = (v.hsc || 100) / 100, vert = v.vert > .5, TA = v.ta || []; mg.font = font; mg.letterSpacing = '0px'; let txt = String(v.txt); if (v.caps > .5) txt = txt.toLocaleUpperCase('ru');
  const lines = wrapLines(txt, vert ? 0 : v.tbw / hs, v.ls), L = lines.map(s => { const ch = chars(s); let x = 0, acc = ''; const pos = ch.map(c => { const a = mg.measureText(acc).width * hs + x; acc += c; x += v.ls; return [a, mg.measureText(c).width * hs, c]; }); return { pos, w: mg.measureText(s).width * hs + v.ls * Math.max(0, ch.length - 1) }; });
  const lh = v.size * v.lh / 100, step = v.size * 1.02 + v.ls; let tw, th; if (vert) { tw = lh * L.length; th = Math.max(1, ...L.map(x => x.pos.length * step - v.ls)); } else { tw = Math.max(1, ...L.map(x => x.w), 0); th = lh * L.length; }
  // буквы: положение центра и номера для диапазонов
  const G = []; let n = 0, nb = 0, wi = 0; L.forEach((ln, li) => { let gap = true; ln.pos.forEach(([x, cw, c], ci) => { const sp = !c.trim(); if (sp) gap = true; else if (gap) { wi++; gap = false; } let px, py; if (vert) { px = tw / 2 - lh * (li + .5); const H = ln.pos.length * step - v.ls, y0 = v.align < .5 ? -th / 2 : v.align > 1.5 ? th / 2 - H : -H / 2; py = y0 + step * ci + v.size / 2; } else { const x0 = v.align < .5 ? -tw / 2 : v.align > 1.5 ? tw / 2 - ln.w : -ln.w / 2; px = x0 + x + cw / 2; py = -th / 2 + lh * (li + .5) - v.base; } G.push({ c, x: px, y: py, i: n++, b: sp ? nb : nb++, w: Math.max(0, wi - 1), l: li, cw, sp }); }); });
  const total = n, NN = [n, nb, wi, L.length]; let ex = 0; for (const p of TA) { const id = strSeed(p.id), q = Math.round(p.u), N = NN[q]; for (const o of G) (o.k ||= []).push(q === 1 && o.sp ? 0 : taWeight(p, [o.i, o.b, o.w, o.l][q], N, t, id)); ex = Math.max(ex, Math.abs(p.x || 0) + Math.abs(p.y || 0) + (p.bl || 0) * 2.5 + v.size * Math.max(0, (p.sc ?? 100) / 100 - 1) + (p.sw || 0) + Math.abs(p.ls || 0) * (G.length / 2) + (p.rz || p.sk ? v.size * .6 : 0)); }
  TA.forEach((p, j) => { if (!p.ls) return; for (let li = 0; li < L.length; li++) { const A = G.filter(o => o.l === li); let s = 0; for (const o of A) { o.tr = (o.tr || 0) + s + p.ls * o.k[j] / 2; s += p.ls * o.k[j]; } const f = v.align < .5 ? 0 : v.align > 1.5 ? s : s / 2; for (const o of A) o.tr -= f; } });
  const path = v.path && walker(flat(v.path.p, v.path.s, true, 14)), arcR = !path && v.arc ? tw / (v.arc * Math.PI / 180) : 0, anim = v.tin || v.tout || v.tlive, pad = v.size * (anim ? 1.1 : .35) + v.sw + (v.shad ? v.size * .25 : 0) + (v.box ? v.size * .3 : 0) + Math.min(ex, 6000) + (v.ital > .5 ? v.size * .2 : 0);
  let w = tw + pad * 2, h = th + pad * 2, bw = tw + v.size * .2, bh = th; if (arcR) { const R = Math.abs(arcR) + th; w = Math.max(w, Math.min(R * 2 + pad * 2, tw * 1.3 + pad * 2)); h += Math.min(R * 2, Math.abs(tw * Math.tan(Math.min(1.2, Math.abs(v.arc) * Math.PI / 720)))) * 2; }
  if (path) { const mx = Math.max(...v.path.p.map(p => Math.abs(p[0]))), my = Math.max(...v.path.p.map(p => Math.abs(p[1]))); bw = mx * 2.1; bh = my * 2.1; w = bw + v.size * 3 + pad * 2; h = bh + v.size * 3 + pad * 2; }
  const lt = t - l.in, rt = l.out - t, busy = (v.tin && lt < v.tdur + total * v.tst + .05) || (v.tout && rt < v.tdur + total * v.tst + .05) || v.tlive || TA.some(p => p.wa);
  return {
    w, h, bw, bh, key: busy ? Math.round(t * 600) / 600 : 1, draw(k) {
      if (v.box) { g.fillStyle = rgba(v.bcol, v.box / 100); g.beginPath(); g.roundRect(-tw / 2 - v.size * .3, -th / 2 - v.size * .12, tw + v.size * .6, th + v.size * .24, Math.min(v.brad, th / 2 + v.size * .12)); g.fill(); }
      g.font = font; g.textBaseline = 'middle'; g.textAlign = 'center'; const bt = beatAt(comp, t, .16);
      const put = (o, what) => {
        let c = o.c; const i = o.i, x = o.x + (o.tr || 0), y = o.y; let a = { x: 0, y: 0, rot: 0, s: 1, o: 1, b: 0 };
        const mix = b => { a.x += b.x; a.y += b.y; a.rot += b.rot; a.s *= b.s; a.o *= b.o; a.b += b.b; };
        if (v.tin) mix(letter(Math.round(v.tin), clamp((lt - i * v.tst) / v.tdur), i, false)); if (v.tout) mix(letter(Math.round(v.tout), clamp((rt - (total - 1 - i) * v.tst) / v.tdur), i, true));
        let col = v.color, grad = v.grad > .5, sw = v.sw, scol = v.scol, px = 0, py = 0, sk = 0, bl = 0; const lv = Math.round(v.tlive);
        TA.forEach((p, j) => { const q = o.k[j]; if (!q) return; px += (p.x || 0) * q; py += (p.y || 0) * q; if (p.sc != null) a.s *= Math.max(0, 1 + (p.sc / 100 - 1) * q); a.rot += (p.rz || 0) * q * Math.PI / 180; sk += (p.sk || 0) * q; if (p.op != null) a.o *= clamp(1 + (p.op / 100 - 1) * q); bl += (p.bl || 0) * Math.abs(q); if (p.col) { col = mixc(col, p.col, clamp(q)); if (q > .5) grad = false; } if (p.scol) scol = mixc(scol, p.scol, clamp(q)); sw = Math.max(0, sw + (p.sw || 0) * q); if (p.ch) c = chars(c).map(z => { const cc = z.codePointAt(0) + Math.round(p.ch * q), lo = z.codePointAt(0) > 1000 ? 1040 : 33, n2 = lo === 33 ? 94 : 64; return String.fromCodePoint(lo + ((cc - lo) % n2 + n2) % n2); }).join(''); });
        if (lv === 1) a.y += Math.sin(t * 5 - i * .5) * .12; else if (lv === 2) { a.x += noise1(t * 16, i) * .05; a.y += noise1(t * 16, i + 99) * .05; a.rot += noise1(t * 12, i + 7) * .08; } else if (lv === 3) a.y -= bt * .35 * (.6 + .4 * hash(i)); else if (lv === 4) col = `hsl(${(t * 140 + i * 22) % 360} 95% 62%)`;
        if (a.o <= .003 || a.s <= .001 || (what === 1 && !sw)) return; g.save(); g.globalAlpha = a.o;
        if (path) { const A = v.align < .5 ? tw / 2 : v.align > 1.5 ? path.len - tw / 2 : path.len / 2; let s = A + x + v.pmo; const rv = v.pmr > .5, q = path.at(rv ? path.len - s : s, true), an = q[2] + (rv ? Math.PI : 0); g.translate(q[0], q[1]); if (v.pmp > .5) g.rotate(an); g.translate(0, y - th / 2 + v.size * .12); }
        else if (arcR) { const an = x / arcR; g.translate(Math.sin(an) * (arcR - y), arcR - Math.cos(an) * (arcR - y)); g.rotate(an); } else g.translate(x, y);
        g.translate(a.x * v.size + px, a.y * v.size + py); g.rotate(a.rot); if (sk) g.transform(1, 0, -Math.tan(sk * Math.PI / 180), 1, 0, 0); g.scale(a.s * hs, a.s); const B = a.b * v.size + bl; if (B > .05) g.filter = `blur(${B * k}px)`;
        if (what === 0) { g.shadowColor = `rgba(0,0,0,${v.shad / 100})`; g.shadowBlur = v.size * .14 * k; g.shadowOffsetY = v.size * .05 * k; g.fillStyle = col; if (sw) { g.lineWidth = sw * 2; g.strokeStyle = scol; g.strokeText(c, 0, 0); } else g.fillText(c, 0, 0); }
        else if (what === 1) { g.lineWidth = sw * 2; g.strokeStyle = scol; g.strokeText(c, 0, 0); }
        else { if (grad) { const gr = g.createLinearGradient(0, -v.size * .45, 0, v.size * .45); gr.addColorStop(0, v.color); gr.addColorStop(1, v.color2); g.fillStyle = gr; } else g.fillStyle = col; g.fillText(c, 0, 0); }
        g.restore();
      };
      const pass = q => { for (const o of G) if (!o.sp) put(o, q); }; if (v.shad) pass(0); if (v.sw || TA.some(p => p.sw)) pass(1); pass(2);
    }
  };
}

// ---------- фигуры ----------
function shapePts(v) {
  const w = v.w / 2, h = v.h / 2, n = Math.round(v.n), P = [];
  switch (Math.round(v.kind)) {
    case 2: return [[0, -h], [w, h], [-w, h]];
    case 3: for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n - Math.PI / 2, r = i % 2 ? v.inner / 100 : 1; P.push([Math.cos(a) * w * r, Math.sin(a) * h * r]); } return P;
    case 4: for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n - Math.PI / 2; P.push([Math.cos(a) * w, Math.sin(a) * h]); } return P;
    case 5: for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2; P.push([Math.pow(Math.sin(a), 3) * w, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 17 * h]); } return P;
    case 6: return [[-w, -h * .35], [w * .2, -h * .35], [w * .2, -h], [w, 0], [w * .2, h], [w * .2, h * .35], [-w, h * .35]];
  }
}
// Изменители контура: скругление углов, втягивание, скручивание, зигзаг, покачивание, смещение
const sub2 = (p, q, n) => Array.from({ length: n }, (_, i) => [p[0] + (q[0] - p[0]) * i / n, p[1] + (q[1] - p[1]) * i / n]);
function nrm(p, i, cl) { const n = p.length, a = p[cl ? (i - 1 + n) % n : Math.max(0, i - 1)], b = p[cl ? (i + 1) % n : Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1; return [dy / d, -dx / d]; }
function modify(p, cl, v, t, seed) {
  const segs = q => q.map((a, i) => [a, q[(i + 1) % q.length]]).slice(0, cl ? q.length : q.length - 1);
  if (v.rc > 0) { const o = []; p.forEach((b, i) => { if (!cl && (!i || i === p.length - 1)) return o.push(b); const a = p[(i - 1 + p.length) % p.length], c = p[(i + 1) % p.length], la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, r = Math.min(v.rc, la / 2, lc / 2), A = [b[0] + (a[0] - b[0]) * r / la, b[1] + (a[1] - b[1]) * r / la], C = [b[0] + (c[0] - b[0]) * r / lc, b[1] + (c[1] - b[1]) * r / lc]; for (let k = 0; k <= 8; k++) { const u = k / 8, q = 1 - u; o.push([q * q * A[0] + 2 * q * u * b[0] + u * u * C[0], q * q * A[1] + 2 * q * u * b[1] + u * u * C[1]]); } }); p = o; }
  if (v.pk || v.tw) { const cx = p.reduce((s, a) => s + a[0], 0) / p.length, cy = p.reduce((s, a) => s + a[1], 0) / p.length, R = Math.max(1, ...p.map(a => Math.hypot(a[0] - cx, a[1] - cy))), m = Math.max(2, Math.ceil(160 / p.length)), o = []; for (const [a, b] of segs(p)) sub2(a, b, m).forEach((q, i) => { let x = q[0] - cx, y = q[1] - cy; const f = v.pk ? 1 + v.pk / 100 * (Math.sin(Math.PI * i / m) * 2 - 1) * .6 : 1; x *= f; y *= f; if (v.tw) { const an = v.tw * Math.PI / 180 * (1 - Math.hypot(x, y) / R), c = Math.cos(an), s = Math.sin(an); [x, y] = [x * c - y * s, x * s + y * c]; } o.push([x + cx, y + cy]); }); if (!cl) o.push(p.at(-1)); p = o; }
  if (v.zz) { const o = []; for (const [a, b] of segs(p)) { const n = Math.max(1, Math.round(v.zn)) * 2, dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1; sub2(a, b, n).forEach((q, i) => { const s = i ? (i % 2 ? 1 : -1) * v.zz : 0; o.push([q[0] + dy / d * s, q[1] - dx / d * s]); }); } if (!cl) o.push(p.at(-1)); p = o; }
  if (v.wg) { const W = walker(cl ? [...p, p[0]] : p), n = Math.min(700, Math.max(40, Math.round(W.len / 8))), o = []; for (let i = 0; i < (cl ? n : n + 1); i++) { const s = W.len * i / n, q = W.at(s), k = s / W.len * v.wd * 4, z = t * v.wf, w = j => { const a = noise1(k + z, seed + j), f = cl ? clamp(Math.min(i, n - i) / n * 8) : 1; return a * f + noise1(z + .5, seed + j) * (1 - f); }; o.push([q[0] + w(1) * v.wg, q[1] + w(2) * v.wg]); } p = o; }
  if (v.of) p = p.map((a, i) => { const q = nrm(p, i, cl); return [a[0] + q[0] * v.of, a[1] + q[1] * v.of]; });
  return p;
}
function dShape(l, v, t = 0) {
  const kind = Math.round(v.kind); let w = v.w, h = v.h, pts = v.pnl || l.path, cl = kind !== 8 || !!l.closed; const mod = v.rc || v.pk || v.tw || v.zz || v.wg || v.of, a = Math.min(v.t0, v.t1) / 100, b = Math.max(v.t0, v.t1) / 100, trim = b - a < .9995, dash = v.dsh > 0;
  if (kind === 8 && pts) { const xs = pts.map(p => Math.abs(p[0])), ys = pts.map(p => Math.abs(p[1])); w = Math.max(10, ...xs) * 2; h = Math.max(10, ...ys) * 2; }
  let P = null; const r = Math.min(v.rad, w / 2, h / 2);
  if (mod || trim || kind > 1 && kind !== 7) {
    if (kind === 0) { const x = w / 2, y = h / 2; P = r > .5 ? [[x - r, -y + r, -90], [x - r, y - r, 0], [-x + r, y - r, 90], [-x + r, -y + r, 180]].flatMap(([cx, cy, d]) => Array.from({ length: 9 }, (_, i) => { const q = (d + i * 11.25) * Math.PI / 180; return [cx + Math.cos(q) * r, cy + Math.sin(q) * r]; })) : [[-x, -y], [x, -y], [x, y], [-x, y]]; }
    else if (kind === 1 || kind === 7) P = Array.from({ length: 96 }, (_, i) => { const q = i / 96 * Math.PI * 2 - Math.PI / 2; return [Math.cos(q) * w / 2, Math.sin(q) * h / 2]; });
    else if (kind === 8) { P = flat(pts || [[0, 0], [1, 1]], l.smooth !== false, cl, 12); if (cl) P = P.slice(0, -1); } else P = shapePts(v);
    if (mod) P = modify(P, cl, v, t, strSeed(l.id));
  }
  let parts = P && [{ p: P, cl }]; if (trim) { parts = []; if (b - a > 1e-4) { const W = walker(cl ? [...P, P[0]] : P), all = cl ? [...P, P[0]] : P, cum = [0]; for (let i = 1; i < all.length; i++) cum.push(cum[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1])); let s = ((a + v.tof / 360) % 1 + 1) % 1, e = s + b - a; const piece = (x, y) => { const o = [W.at(x * W.len).slice(0, 2)]; all.forEach((q, i) => { if (cum[i] > x * W.len + .01 && cum[i] < y * W.len - .01) o.push(q); }); o.push(W.at(y * W.len).slice(0, 2)); return o; }; if (e > 1) { const A = piece(s, 1), B = piece(0, e - 1); if (cl) parts.push({ p: [...A, ...B.slice(1)] }); else parts.push({ p: A }, { p: B }); } else parts.push({ p: piece(s, e) }); } }
  const sw = kind === 7 ? Math.max(v.sw, 1) : v.sw, rn = Math.max(1, Math.round(v.rn)); let bx = w / 2, by = h / 2; if (mod) for (const p of P) { bx = Math.max(bx, Math.abs(p[0])); by = Math.max(by, Math.abs(p[1])); }
  const bw = bx * 2, bh = by * 2; let rx = bx, ry = by; if (rn > 1) { let x = 0, y = 0, an = 0, sc = 1, k = v.rps / 100; const R = Math.hypot(bx, by); for (let i = 1; i < rn; i++) { x += (Math.cos(an) * v.rpx - Math.sin(an) * v.rpy) * sc; y += (Math.sin(an) * v.rpx + Math.cos(an) * v.rpy) * sc; an += v.rpr * Math.PI / 180; sc *= k; const q = v.rpr ? [R * sc, R * sc] : [bx * sc, by * sc]; rx = Math.max(rx, Math.abs(x) + q[0]); ry = Math.max(ry, Math.abs(y) + q[1]); } rx = Math.min(rx, 12000); ry = Math.min(ry, 12000); }
  const pad = sw * Math.max(1, rn > 1 ? Math.pow(Math.max(1, v.rps / 100), rn - 1) : 1) + 4;
  return {
    w: rx * 2 + pad * 2, h: ry * 2 + pad * 2, bw, bh, key: (v.wg && v.wf ? Math.round(t * 240) : 1) + (kind === 8 ? JSON.stringify(pts || []).length + '|' + (pts?.[0] || '') + (l.smooth !== false ? 's' : '') : ''), draw() {
      const path = () => { if (!parts) { g.beginPath(); if (kind === 0) g.roundRect(-w / 2, -h / 2, w, h, r); else g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2); return; } g.beginPath(); for (const q of parts) { if (kind === 8 && l.smooth !== false && !mod && !trim) { pathPts(g, pts, true, cl); return; } q.p.forEach((z, i) => i ? g.lineTo(z[0], z[1]) : g.moveTo(z[0], z[1])); if (q.cl) g.closePath(); } };
      g.lineCap = ['butt', 'round', 'square'][Math.round(v.cap)] || 'round'; const one = () => { path(); if (v.fill > .5 && kind !== 7) { if (v.grad > .5) { const gr = g.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); gr.addColorStop(0, v.color); gr.addColorStop(1, v.color2); g.fillStyle = gr; } else g.fillStyle = v.color; g.fill(); } if (sw) { g.lineWidth = sw; g.strokeStyle = v.scol; if (dash) { g.setLineDash([v.dsh, v.gap || v.dsh]); g.lineDashOffset = -v.dof; } g.stroke(); g.setLineDash([]); } };
      if (rn < 2) return one(); const M0 = g.getTransform(), T = []; let m = M0; for (let i = 0; i < rn; i++) { T.push(m); m = m.translate(v.rpx, v.rpy).rotate(v.rpr).scale(v.rps / 100); } for (let i = rn - 1; i >= 0; i--) { g.setTransform(T[i]); g.globalAlpha = lerp(1, v.rpo / 100, i / (rn - 1)); one(); } g.setTransform(M0); g.globalAlpha = 1;
    }
  };
}
function dSolid(l, v, t, comp) {
  return { w: comp.w, h: comp.h, key: 1, draw() {
    const k = Math.round(v.grad), R = Math.hypot(comp.w, comp.h) / 2; if (k === 1) { const a = v.ang * Math.PI / 180, x = Math.cos(a) * R, y = Math.sin(a) * R, gr = g.createLinearGradient(-x, -y, x, y); gr.addColorStop(0, v.color); gr.addColorStop(1, v.color2); g.fillStyle = gr; }
    else if (k === 2) { const gr = g.createRadialGradient(0, 0, 0, 0, 0, R); gr.addColorStop(0, v.color2); gr.addColorStop(1, v.color); g.fillStyle = gr; } else g.fillStyle = v.color;
    g.fillRect(-comp.w / 2 - 2, -comp.h / 2 - 2, comp.w + 4, comp.h + 4);
  } };
}

// ---------- частицы (положение считается формулой, поэтому перемотка точная) ----------
function starPath(q, r) { q.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, k = i % 2 ? r * .45 : r; q.lineTo(Math.cos(a) * k, Math.sin(a) * k); } q.closePath(); }
function dPart(l, v, t, comp) {
  const W = comp.w * 1.6, H = comp.h * 1.6;
  return { w: W, h: H, bw: 200 + v.area, bh: 200, key: 0, draw() {
    if (v.rate < .01) return; const lt = t - l.in, i1 = Math.floor(lt * v.rate), i0 = Math.max(0, Math.ceil((lt - v.life) * v.rate)), kind = Math.round(v.kind);
    for (let i = Math.max(i0, i1 - 1500); i <= i1; i++) {
      const age = lt - i / v.rate, u = age / v.life; if (u < 0 || u > 1) continue; const r = n => hash(i * 1.37 + n * 17.1);
      const a = (v.dir + (r(1) - .5) * v.spread) * Math.PI / 180, s = v.spd * (.5 + r(2) * .7), x = (r(3) - .5) * v.area + Math.cos(a) * s * age, y = Math.sin(a) * s * age + v.grav * age * age / 2;
      const sz = v.size * (.6 + r(4) * .8) * lerp(1, v.sizeE / 100, u) / 2; if (sz < .2) continue;
      g.save(); g.translate(x, y); g.rotate((r(5) * 360 + v.spin * age * (r(6) > .5 ? 1 : -1)) * Math.PI / 180); g.globalAlpha = clamp(u * 12) * clamp((1 - u) * 2.5); g.fillStyle = mixc(v.color, v.color2, u);
      if (kind === 0) { const gr = g.createRadialGradient(0, 0, 0, 0, 0, sz * 2); gr.addColorStop(0, '#fff'); gr.addColorStop(.3, g.fillStyle); gr.addColorStop(1, rgba(mixc(v.color, v.color2, u), 0)); g.fillStyle = gr; g.globalCompositeOperation = 'lighter'; g.fillRect(-sz * 2, -sz * 2, sz * 4, sz * 4); }
      else if (kind === 1) { starPath(g, sz); g.fill(); } else if (kind === 2) { g.rotate(0); g.setTransform(g.getTransform().scale(sz / 10)); g.beginPath(); g.moveTo(0, 8); g.bezierCurveTo(-14, -2, -8, -12, 0, -5); g.bezierCurveTo(8, -12, 14, -2, 0, 8); g.fill(); }
      else if (kind === 3) { g.beginPath(); g.arc(0, 0, sz, 0, 7); g.fill(); } else if (kind === 4) g.fillRect(-sz, -sz, sz * 2, sz * 2);
      else if (kind === 5) { g.strokeStyle = g.fillStyle; g.lineWidth = sz * .16; for (let q = 0; q < 6; q++) { g.rotate(Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, sz); g.moveTo(0, sz * .6); g.lineTo(sz * .25, sz * .85); g.moveTo(0, sz * .6); g.lineTo(-sz * .25, sz * .85); g.stroke(); } }
      else { g.font = `${sz * 2}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(v.emo, 0, 0); }
      g.restore();
    }
  } };
}
function dViz(l, v, t, comp) {
  const kind = Math.round(v.kind), S = kind === 2 ? Math.max(v.w, v.h) : 0, w = S || v.w, h = S || v.h;
  return { w: w + 20, h: h + 20, bw: w, bh: h, key: 0, draw() {
    const n = Math.round(v.n), sp = audio.spectrum(comp, t, n).map(x => clamp(x * v.gain / 100)), gr = kind === 2 ? g.createLinearGradient(-w / 2, 0, w / 2, 0) : g.createLinearGradient(0, h / 2, 0, -h / 2); gr.addColorStop(0, v.color); gr.addColorStop(1, v.color2); g.fillStyle = g.strokeStyle = gr; const bw = w / n;
    if (kind < 2) sp.forEach((s, i) => { const H = Math.max(bw * .5, s * h); g.beginPath(); g.roundRect(-w / 2 + i * bw + bw * .15, kind ? -H / 2 : h / 2 - H, bw * .7, H, bw * .35); g.fill(); });
    else if (kind === 2) { const R = w * .27; g.lineWidth = Math.max(2, R * 2 * Math.PI / n * .55); for (let i = 0; i < n; i++) { const s = sp[i < n / 2 ? i * 2 : (n - 1 - i) * 2 + 1] || 0, a = i / n * Math.PI * 2 - Math.PI / 2; g.beginPath(); g.moveTo(Math.cos(a) * R, Math.sin(a) * R); g.lineTo(Math.cos(a) * (R + 4 + s * w * .21), Math.sin(a) * (R + 4 + s * w * .21)); g.stroke(); } }
    else { const wv = audio.wave(comp, t, 160); g.lineWidth = Math.max(3, h * .02); g.beginPath(); wv.forEach((s, i) => g.lineTo(-w / 2 + i / 159 * w, clamp(s * v.gain / 60, -1, 1) * h / 2)); g.stroke(); }
  } };
}

// ---------- персонаж ----------
// Углы в градусах: 0 — рука/нога вниз; плюс — вперёд (вправо на экране)
function heroPose(l, v, t, comp) {
  const T = (t - l.start) * v.aspd / 100, s = Math.sin, p = { hipY: 0, body: 0, head: v.head, aL: [8, 6], aR: [-8, -6], lL: [3, 0], lR: [-3, 0], side: 0 }, act = Math.round(v.act), br = s(T * 2.2);
  if (act === 0) { p.hipY = br * .006; p.aL[0] += br * 2; p.aR[0] -= br * 2; p.head += s(T * 1.1) * 1.5; }
  else if (act === 1 || act === 2) { const run = act === 2, w = T * (run ? 11 : 6.5), A = run ? 48 : 28; p.side = 1; p.lL = [s(w) * A, -Math.max(0, s(w - 1.1 + Math.PI)) * (run ? 95 : 48)]; p.lR = [-s(w) * A, -Math.max(0, s(w - 1.1)) * (run ? 95 : 48)]; p.aL = [-s(w) * A * .9, run ? 85 : 18 + s(w) * 8]; p.aR = [s(w) * A * .9, run ? 85 : 18 - s(w) * 8]; p.hipY = -Math.abs(s(w)) * (run ? .045 : .016); p.body = run ? 11 : 3; }
  else if (act === 3) { p.aR = [-150 + s(T * 9) * 6, -22 + s(T * 9) * 24]; p.head += s(T * 2) * 3; p.hipY = br * .005; }
  else if (act === 4) { const c = (T * .9) % 1, air = c > .25 && c < .85 ? (c - .25) / .6 : 0, q = air ? 4 * air * (1 - air) : 0, cr = c <= .25 ? s(c / .25 * Math.PI) : c >= .85 ? s((c - .85) / .15 * Math.PI) : 0; p.hipY = -q * .34 + cr * .07; p.lL = [12 + cr * 34, -cr * 72 - q * 25]; p.lR = [-12 + cr * 24, -cr * 72 - q * 25]; p.aL = [30 + q * 120, 10]; p.aR = [-30 - q * 120, -10]; }
  else if (act === 5) { const w = T * 6.28; p.body = s(w) * 7; p.hipY = -Math.abs(s(w)) * .03; p.aL = [90 + s(w) * 55, 50 * s(w + 1)]; p.aR = [-90 + s(w) * 55, 50 * s(w)]; p.lL = [10 + s(w) * 12, -12 + s(w) * 12]; p.lR = [-10 + s(w) * 12, -12 - s(w) * 12]; p.head += s(w * 2) * 7; }
  else if (act === 6) { p.aR = [-28, -132]; p.aL = [22, -70]; p.head += 7 + s(T * .9) * 3; p.hipY = br * .005; }
  else if (act === 7) { const w = T * 9; p.aL = [155 + s(w) * 10, 12]; p.aR = [-155 - s(w) * 10, -12]; p.hipY = -Math.abs(s(w * .5)) * .07; p.lL = [9, -6]; p.lR = [-9, 6]; p.head += s(w * .5) * 5; }
  else if (act === 8 && l.mocap) { const m = l.mocap, i = clamp((t - l.start - m.t0) * m.fps, 0, m.f.length - 1), a = m.f[Math.floor(i)], b = m.f[Math.min(m.f.length - 1, Math.floor(i) + 1)], f = i % 1, q = a.map((x, j) => { let d = b[j] - x; if (j > 1) d = ((d + 540) % 360) - 180; return x + d * f; }); p.hipY = q[0]; p.body = q[1]; p.head += q[2]; p.aL = [q[3], q[4]]; p.aR = [q[5], q[6]]; p.lL = [q[7], q[8]]; p.lR = [q[9], q[10]]; }
  p.aL[0] += v.armL; p.aR[0] += v.armR; return p;
}
function dHero(l, v, t, comp) {
  const H = v.size, W = H * 1.25;
  return { w: W, h: H * 1.35, bw: H * .5, bh: H, key: 0, draw() {
    const u = H / 100, p = heroPose(l, v, t, comp), dk = (c, k = .25) => mixc(c, '#000000', k), out = '#1b1420', lw = u * .9, side = p.side, rad = d => d * Math.PI / 180;
    g.save(); g.translate(0, u * 2 + p.hipY * H);  // таз
    const limb = (x, y, a, len, w, col, foot) => {
      const a1 = rad(a[0]), a2 = rad(a[0] + a[1]), kx = x + Math.sin(a1) * len, ky = y + Math.cos(a1) * len, ex = kx + Math.sin(a2) * len, ey = ky + Math.cos(a2) * len;
      for (const [c, ww] of [[out, w + lw * 2], [col, w]]) { g.strokeStyle = c; g.lineWidth = ww; g.beginPath(); g.moveTo(x, y); g.lineTo(kx, ky); g.lineTo(ex, ey); g.stroke(); } return [ex, ey, a2];
    };
    const leg = (x, a, c) => { const e = limb(x, 0, a, u * 18, u * 8.5, c); g.save(); g.translate(e[0], e[1]); g.rotate(-e[2] * .75); g.fillStyle = v.shoes; g.strokeStyle = out; g.lineWidth = lw; g.beginPath(); const d = side ? 1 : x < 0 ? -1 : 1; g.ellipse(d * u * 3, u * 1.8, u * 7, u * 3.9, 0, 0, 7); g.fill(); g.stroke(); g.restore(); };
    const back = side ? .28 : 0, sx = side ? 1.5 : 5;
    leg(-u * sx, side ? p.lR : [-Math.abs(p.lR[0]) * (p.lR[0] > 0 ? -1 : 1), p.lR[1]], dk(v.pants, back)); leg(u * sx, p.lL, v.pants);
    g.rotate(rad(p.body)); const sh = -u * 29, ax = side ? 2 : 12;
    const arm = (x, a, c, hc) => { const e = limb(x, sh, a, u * 13.5, u * 6.6, c); g.fillStyle = hc; g.strokeStyle = out; g.lineWidth = lw; g.beginPath(); g.arc(e[0] + Math.sin(e[2]) * u * 2, e[1] + Math.cos(e[2]) * u * 2, u * 4.2, 0, 7); g.fill(); g.stroke(); };
    const up = a => Math.abs(a[0]) > 100; if (!up(p.aR)) arm(-u * ax, p.aR, dk(v.shirt, .1 + back), dk(v.skin, back * .6));
    if (Math.round(v.hst) === 1) { g.fillStyle = dk(v.hair, .15); g.strokeStyle = out; g.lineWidth = lw; g.beginPath(); g.roundRect(-u * 15, sh - u * 22, u * 30, u * 31, u * 10); g.fill(); g.stroke(); }
    g.fillStyle = v.shirt; g.strokeStyle = out; g.lineWidth = lw; const bw = side ? 9.5 : 12.5; g.beginPath(); g.moveTo(-u * bw, sh + u * 1); g.quadraticCurveTo(0, sh - u * 7, u * bw, sh + u * 1); g.lineTo(u * (bw - 2), u * 3); g.quadraticCurveTo(0, u * 6, -u * (bw - 2), u * 3); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = dk(v.shirt, .18); g.beginPath(); g.moveTo(u * (bw - 4), sh + u * 4); g.lineTo(u * (bw - 2.5), u * 3); g.quadraticCurveTo(0, u * 5.5, -u * (bw - 3), u * 3); g.quadraticCurveTo(u * 4, u * 1, u * (bw - 4), sh + u * 4); g.fill();
    // голова
    g.save(); g.translate(side ? u * 2 : 0, sh - u * 4); g.rotate(rad(p.head)); g.translate(0, -u * 12); const hs = Math.round(v.hst), R = u * 13;
    if (hs === 4) { g.fillStyle = v.hair; g.strokeStyle = out; g.lineWidth = lw; g.beginPath(); g.ellipse(-R * 1.15, u * 1 + Math.sin(t * 7) * u, u * 5, u * 10, .5, 0, 7); g.fill(); g.stroke(); }
    g.fillStyle = v.skin; g.strokeStyle = out; g.lineWidth = lw; if (!side) for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * R, u * 1.5, u * 2.6, u * 3.6, 0, 0, 7); g.fill(); g.stroke(); }
    g.beginPath(); g.ellipse(0, 0, R, R * 1.06, 0, 0, 7); g.fill(); g.stroke();
    const fx = side ? u * 4.5 : 0, lk = v.look / 100 * u * 1.6, mood = Math.round(v.mood), bl = ((t * .31 + hash(l.id.length)) % 1) < .035, es = side ? 4.2 : 5;
    for (const s of [-1, 1]) {
      const ex = fx + s * u * es, ey = -u * .5, er = mood === 4 ? 3.9 : 3.3;
      if (bl) { g.strokeStyle = out; g.lineWidth = lw; g.beginPath(); g.moveTo(ex - u * 2.6, ey); g.lineTo(ex + u * 2.6, ey); g.stroke(); }
      else { g.fillStyle = '#fff'; g.strokeStyle = out; g.lineWidth = lw * .7; g.beginPath(); g.ellipse(ex, ey, u * 2.9, u * er, 0, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#241a22'; g.beginPath(); g.arc(ex + lk + (side ? u * .7 : 0), ey + u * .3, u * 1.65, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + lk + u * .6, ey - u * .4, u * .55, 0, 7); g.fill(); }
      const by = ey - u * (mood === 4 ? 6.6 : 5), q = mood === 3 ? 1.7 : mood === 2 ? -1.5 : 0; g.strokeStyle = dk(v.hair, .2); g.lineWidth = u * 1.5; g.beginPath(); g.moveTo(ex - s * u * 2.6, by + q * u); g.quadraticCurveTo(ex, by - (q ? 0 : u), ex + s * u * 2.6, by - q * u * .6); g.stroke();
    }
    g.fillStyle = dk(v.skin, .12); g.beginPath(); g.ellipse(fx + u * .6, u * 3.4, u * 1.5, u * 1.1, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,90,90,.2)'; for (const s of [-1, 1]) { g.beginPath(); g.arc(fx + s * u * 7, u * 4.5, u * 2.4, 0, 7); g.fill(); }
    const mo = clamp(v.talk / 100), my = u * 7.4; g.strokeStyle = out; g.lineWidth = lw; g.beginPath();
    if (mo > .04) { g.ellipse(fx, my, u * (3.2 + (mood === 1 ? 1.3 : 0)), u * (.6 + mo * 3), 0, 0, 7); g.fillStyle = '#6d1f2b'; g.fill(); g.stroke(); g.save(); g.clip(); g.fillStyle = '#f08a90'; g.beginPath(); g.ellipse(fx, my + u * (1 + mo * 2.4), u * 2.6, u * 1.6, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillRect(fx - u * 3, my - u * (.6 + mo * 3), u * 6, u * 1.1); g.restore(); }
    else if (mood === 1) { g.moveTo(fx - u * 4.4, my - u * 1); g.quadraticCurveTo(fx, my + u * 5.4, fx + u * 4.4, my - u * 1); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.stroke(); }
    else if (mood === 4) { g.ellipse(fx, my + u * .6, u * 1.8, u * 2.3, 0, 0, 7); g.fillStyle = '#6d1f2b'; g.fill(); g.stroke(); }
    else { const q = mood === 2 ? -2.2 : mood === 3 ? -1.4 : 1.5; g.moveTo(fx - u * 3, my); g.quadraticCurveTo(fx, my + q * u, fx + u * 3, my); g.stroke(); }
    g.fillStyle = v.hair; g.strokeStyle = out; g.lineWidth = lw;
    if (hs === 2) { g.fillStyle = v.shirt; g.beginPath(); g.arc(0, -u * 2.5, R * 1.04, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.roundRect(side ? u * 2 : -u * 11, -u * 4.6, u * (side ? 20 : 22), u * 3.6, u * 1.8); g.fillStyle = dk(v.shirt, .2); g.fill(); g.stroke(); }
    else if (hs === 3) { g.beginPath(); g.moveTo(-R * .99, -u * 2); for (let i = 0; i <= 6; i++) { const a = Math.PI + i / 6 * Math.PI; g.lineTo(Math.cos(a - .12) * R * 1.02, Math.sin(a - .12) * R * 1.04); g.lineTo(Math.cos(a + .06) * R * 1.34, Math.sin(a + .06) * R * 1.36); } g.lineTo(R * .96, -u * 3); g.quadraticCurveTo(0, -u * 11, -R * .99, -u * 2); g.fill(); g.stroke(); }
    else { g.beginPath(); g.moveTo(-R * 1.03, u * (hs === 1 ? 4 : 0)); g.bezierCurveTo(-R * 1.3, -R * 1.5, R * 1.3, -R * 1.5, R * 1.03, u * (hs === 1 ? 4 : 0)); g.quadraticCurveTo(R * .85, -u * 6, R * .35, -u * 7.2); g.quadraticCurveTo(-R * .2, -u * 5.2, -R * .8, -u * 6.5); g.quadraticCurveTo(-R * .95, -u * 3, -R * 1.03, u * (hs === 1 ? 4 : 0)); g.fill(); g.stroke(); }
    g.restore(); if (up(p.aR)) arm(-u * ax, p.aR, dk(v.shirt, .1), v.skin); arm(u * ax * (side ? -.2 : 1), p.aL, v.shirt, v.skin); g.restore();
  } };
}
