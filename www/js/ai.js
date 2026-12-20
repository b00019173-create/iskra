// Умные инструменты: вырезание человека/предмета, слежение, стабилизация, чистый фон, захват движений
import { clamp, sleep } from './util.js';
import { S, ev, srcTime, fileTime, changed, P } from './model.js';
import { media } from './media.js';

const tasks = {}, loading = {}; let vis, lib;
const CFG = {
  fast: ['ImageSegmenter', 'selfie_segmenter.tflite', { outputConfidenceMasks: true, outputCategoryMask: false, runningMode: 'IMAGE' }],
  person: ['ImageSegmenter', 'selfie_multiclass.tflite', { outputConfidenceMasks: true, outputCategoryMask: false, runningMode: 'IMAGE' }],
  object: ['InteractiveSegmenter', 'magic_touch.tflite', { outputConfidenceMasks: true, outputCategoryMask: false }],
  face: ['FaceLandmarker', 'face_landmarker.task', { runningMode: 'IMAGE', numFaces: 1 }],
  hand: ['HandLandmarker', 'hand_landmarker.task', { runningMode: 'IMAGE', numHands: 1, minHandDetectionConfidence: .3 }],
  pose: ['PoseLandmarker', 'pose_landmarker.task', { runningMode: 'IMAGE', numPoses: 1 }],
};
let chain = Promise.resolve();
function task(k) { // по одному: загрузчик MediaPipe не любит параллельный запуск
  return loading[k] ||= (chain = chain.catch(() => { }).then(async () => {
    lib ||= await import('../lib/mediapipe/vision_bundle.mjs'); vis ||= await lib.FilesetResolver.forVisionTasks(new URL('../lib/mediapipe/wasm', import.meta.url).href);
    const [cls, file, o] = CFG[k]; const buf = new Uint8Array(await (await fetch('models/' + file)).arrayBuffer());
    tasks[k] = await lib[cls].createFromOptions(vis, { baseOptions: { modelAssetBuffer: buf, delegate: 'CPU' }, ...o }); changed('view'); return tasks[k];
  }).catch(e => { loading[k] = null; console.error('ИИ ' + k, e); throw e; }));
}
const scv = document.createElement('canvas'), sg = scv.getContext('2d', { willReadFrequently: true });
function shrink(src, w, h, max) { const k = Math.min(1, max / Math.max(w, h)); scv.width = Math.max(2, Math.round(w * k)); scv.height = Math.max(2, Math.round(h * k)); sg.drawImage(src, 0, 0, scv.width, scv.height); return scv; }
function segPerson(k, cv) { const r = tasks[k].segment(cv), ms = r.confidenceMasks, m = ms[0], a = m.getAsFloat32Array(), o = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) o[i] = (k === 'person' ? 1 - a[i] : a[i]) * 255; const q = { d: o, w: m.width, h: m.height }; r.close(); return q; }
function segObject(cv, x, y) { const r = tasks.object.segment(cv, { keypoint: { x: clamp(x, .001, .999), y: clamp(y, .001, .999) } }), m = r.confidenceMasks.at(-1), a = m.getAsFloat32Array(), o = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] * 255; const q = { d: o, w: m.width, h: m.height }; const at = o[Math.floor(y * m.height) * m.width + Math.floor(x * m.width)]; if (at < 90) for (let i = 0; i < o.length; i++) o[i] = 255 - o[i]; r.close(); return q; }

export const ai = {
  task, tasks,
  // Текстура-маска слоя для текущего кадра (или null, пока модель грузится)
  maskFor(C, l, t, comp, r = l.cut) {
    const src = l.type === 'video' ? media.frame(l) : l.type === 'image' ? media.image(l.media) : null, c = C.slot(l.id); if (!src) return c.at || null;
    const m = S.proj.media[l.media], k = r.who === 'object' ? 'object' : C.o.final || l.type === 'image' ? 'person' : 'fast';
    if (!tasks[k]) { task(k).catch(() => { }); return null; }
    const x = r.who === 'object' ? ev(r.px, t, comp, l) : 0, y = r.who === 'object' ? ev(r.py, t, comp, l) : 0, key = [k, src.currentTime || 0, l.media, x.toFixed(4), y.toFixed(4)].join();
    if (c.ak === key) return c.at; const cv = shrink(src, m.w, m.h, k === 'object' ? 640 : 512);
    let q; try { q = k === 'object' ? segObject(cv, x, y) : segPerson(k, cv); } catch (e) { console.warn(e); return c.at || null; }
    const R = C.R, gl = R.gl; c.at ||= R.tex(); gl.bindTexture(gl.TEXTURE_2D, c.at); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, q.w, q.h, 0, gl.RED, gl.UNSIGNED_BYTE, q.d); c.ak = key; return c.at;
  },
  async ready(comp, d = 0) { for (const l of comp.layers) { const w = [l.cut?.who, l.rem?.on && l.rem.who !== 'mask' && l.rem.who].filter(Boolean); for (const k of w) await task(k === 'object' ? 'object' : 'person'); if (l.type === 'comp' && d < 5 && S.proj.comps[l.comp]) await this.ready(S.proj.comps[l.comp], d + 1); } },

  // Пройти кадры слоя: fn(холст, время композиции, номер)
  async scan(l, fps, max, fn, prog, from = l.in, to = l.out) {
    const m = S.proj.media[l.media], n = Math.max(1, Math.round((to - from) * fps)), v = l.type === 'video' ? await media.scanner(l.media) : media.image(l.media); if (!v) throw Error('Файл ещё не загружен');
    this.cancel = false;
    for (let i = 0; i <= n; i++) { if (this.cancel) throw Error('Остановлено'); const t = Math.min(to - .001, from + i / fps); if (l.type === 'video') await media.seekEl(v, clamp(fileTime(m, srcTime(l, t)), 0, m.dur - .04)); await fn(shrink(v, m.w, m.h, max), t, i); prog?.(i / n); if (i % 8 === 0) await sleep(0); }
    if (l.type === 'video') { v.removeAttribute('src'); v.load(); }
  },
  gray(cv) { const d = sg.getImageData(0, 0, cv.width, cv.height).data, g = new Float32Array(cv.width * cv.height); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = d[j] * .299 + d[j + 1] * .587 + d[j + 2] * .114; g.w = cv.width; g.h = cv.height; return g; },
  // Слежение за точкой: x,y — доли кадра исходника; результат [{t,x,y}] в долях
  async trackPoint(l, x, y, { size = .05, from, to, fps = S.comp.fps } = {}, prog) {
    const out = []; let tpl = null, px, py, vx = 0, vy = 0, r, lost = 0;
    await this.scan(l, fps, 720, (cv, t) => {
      const g = this.gray(cv), W = g.w, H = g.h; if (!tpl) { r = Math.max(8, Math.round(size * Math.max(W, H) / 2)); px = x * W; py = y * H; }
      const st = r > 16 ? 2 : 1, sample = (cx, cy) => { const a = []; let s = 0; for (let j = -r; j <= r; j += st) for (let i = -r; i <= r; i += st) { const X = clamp(cx + i, 0, W - 1.001), Y = clamp(cy + j, 0, H - 1.001), xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, o = yi * W + xi; const v = (g[o] * (1 - fx) + g[o + 1] * fx) * (1 - fy) + (g[o + W] * (1 - fx) + g[o + W + 1] * fx) * fy; a.push(v); s += v; } s /= a.length; let q = 0; for (let i = 0; i < a.length; i++) { a[i] -= s; q += a[i] * a[i]; } q = Math.sqrt(q) || 1; for (let i = 0; i < a.length; i++) a[i] /= q; return a; };
      if (!tpl) { tpl = sample(px, py); out.push({ t, x: px / W, y: py / H }); return; }
      const score = (cx, cy) => { const a = sample(cx, cy); let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * tpl[i]; return s; };
      const R = Math.round(Math.max(14, r * 1.3) * (lost ? 2 : 1)), cx = px + vx, cy = py + vy; let b = [-2, cx, cy];
      for (let j = -R; j <= R; j += 3) for (let i = -R; i <= R; i += 3) { const s = score(cx + i, cy + j) - Math.hypot(i, j) / R * .06; if (s > b[0]) b = [s, cx + i, cy + j]; }
      for (const q of [1, .5, .25]) { const [, ox, oy] = b; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const s = score(ox + i * q, oy + j * q); if (s > b[0]) b = [s, ox + i * q, oy + j * q]; } }
      if (b[0] > .55) { const nx = clamp(b[1], 0, W), ny = clamp(b[2], 0, H); vx = (nx - px) * .7; vy = (ny - py) * .7; px = nx; py = ny; lost = 0; if (b[0] > .7) { const a = sample(px, py); let q = 0; for (let i = 0; i < a.length; i++) { tpl[i] = tpl[i] * .93 + a[i] * .07; q += tpl[i] ** 2; } q = Math.sqrt(q); for (let i = 0; i < a.length; i++) tpl[i] /= q; } } else { lost++; vx *= .5; vy *= .5; }
      out.push({ t, x: px / W, y: py / H, lost: lost > 0 });
    }, prog, from, to); out.lost = out.filter(o => o.lost).length / out.length; return out;
  },
  // Лицо / рука: точка, масштаб, поворот
  async trackBody(kind, l, prog, { part = 'center' } = {}) {
    const T = await task(kind), out = []; let found = 0;
    await this.scan(l, S.comp.fps, 720, (cv, t) => {
      const r = T.detect(cv), p = kind === 'face' ? r.faceLandmarks?.[0] : r.landmarks?.[0]; if (!p) return; found++; const W = cv.width, H = cv.height, q = i => [p[i].x * W, p[i].y * H];
      const [a, b] = kind === 'face' ? [q(33), q(263)] : [q(5), q(17)], c = kind === 'face' ? q({ center: 168, forehead: 10, nose: 1, mouth: 13, chin: 152 }[part] ?? 168) : q(part === 'finger' ? 8 : 9);
      out.push({ t, x: c[0] / W, y: c[1] / H, s: Math.hypot(b[0] - a[0], b[1] - a[1]) / W, r: Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI });
    }, prog); if (!found) throw Error(kind === 'face' ? 'Лицо в видео не найдено' : 'Рука в видео не найдена');
    for (let i = 1; i < out.length; i++) { while (out[i].r - out[i - 1].r > 180) out[i].r -= 360; while (out[i].r - out[i - 1].r < -180) out[i].r += 360; }
    const k = out.map((o, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], q = f => (a[f] + 2 * o[f] + b[f]) / 4; return { t: o.t, x: q('x'), y: q('y'), s: q('s'), r: q('r') }; }); return k;
  },
  // Глаза: центры радужек, радиус (доли ширины кадра) и прищур в процентах
  async trackEyes(l, prog) {
    const T = await task('face'), out = []; await this.scan(l, S.comp.fps, 960, (cv, t) => { const p = T.detect(cv).faceLandmarks?.[0]; if (!p) return; const W = cv.width, H = cv.height, D = (a, b) => Math.hypot((p[a].x - p[b].x) * W, (p[a].y - p[b].y) * H), c = (i, a, b) => p[i] || { x: (p[a].x + p[b].x) / 2, y: (p[a].y + p[b].y) / 2 }, A = c(468, 33, 133), B = c(473, 362, 263), w = (D(33, 133) + D(362, 263)) / 2; out.push({ t, lx: A.x, ly: A.y, rx: B.x, ry: B.y, r: w * .21 / W, open: clamp((D(159, 145) + D(386, 374)) / 2 / w / .26) * 100 }); }, prog);
    if (!out.length) throw Error('Лицо в видео не найдено'); return out.map((o, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], q = { t: o.t, open: o.open }; for (const f of ['lx', 'ly', 'rx', 'ry', 'r']) q[f] = (a[f] + 2 * o[f] + b[f]) / 4; return q; });
  },
  async mocap(l, prog) {
    const T = await task('pose'), F = [], fps = 24; let last = null, base = null;
    await this.scan(l, fps, 640, cv => {
      const r = T.detect(cv), p = r.landmarks?.[0]; if (p) {
        const W = cv.width, H = cv.height, q = i => [p[i].x * W, p[i].y * H], mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], A = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI;
        // На экране «левая рука» персонажа справа, как и у человека, стоящего к камере лицом
        const sh = mid(q(11), q(12)), hip = mid(q(23), q(24)), an = mid(q(27), q(28)), body = -(A(hip, sh) - 180 * Math.sign(A(hip, sh) || 1)), len = Math.hypot(sh[0] - hip[0], sh[1] - hip[1]) || 1; base ??= (an[1] - hip[1]) / len;
        const seg = (a, b, c) => { const u = A(q(a), q(b)), w = A(q(b), q(c)); return [u, ((w - u + 540) % 360) - 180]; }, la = seg(11, 13, 15), ra = seg(12, 14, 16), ll = seg(23, 25, 27), rl = seg(24, 26, 28), n = q(0), hd = Math.atan2(n[0] - sh[0], sh[1] - n[1]) * 180 / Math.PI;
        last = [clamp(-((an[1] - hip[1]) / len - base) * .28, -.3, .3), body, clamp((hd - body) * .4, -14, 14), ...la, ...ra, ...ll, ...rl];
      } if (last) F.push(last);
    }, prog); if (!F.length) throw Error('Человек в видео не найден');
    const lerpA = (a, b) => a + (((b - a + 540) % 360) - 180) * .5; for (let i = 1; i < F.length; i++) F[i] = F[i].map((v, j) => j < 2 ? (v + F[i - 1][j]) / 2 : lerpA(F[i - 1][j], v)); return { t0: 0, fps, f: F.map(f => f.map(v => +v.toFixed(3))) };
  },
  async stabilize(l, prog) {
    const fps = Math.min(30, S.comp.fps), X = [0], Y = [0], Rr = [0]; let prev = null, W, H; const t0 = srcTime(l, l.in), span = srcTime(l, l.out) - t0;
    const half = g => { const w = g.w >> 2, h = g.h >> 2, o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += g[(y * 4 + j) * g.w + x * 4 + i]; o[y * w + x] = s / 16; } o.w = w; o.h = h; return o; };
    const ssd = (a, b, x, y, dx, dy, r, st, lim) => { let s = 0; for (let j = -r; j <= r; j += st) for (let i = -r; i <= r; i += st) { const d = a[(y + j) * a.w + x + i] - b[(y + dy + j) * b.w + x + dx + i]; s += d * d; } return s; };
    await this.scan(l, fps, 480, cv => {
      const g = this.gray(cv), s = half(g); W = g.w; H = g.h; if (prev) {
        let b = [1e18, 0, 0]; const M = 9; for (let dy = -M; dy <= M; dy++) for (let dx = -M; dx <= M; dx++) { let q = 0, n = 0; for (let y = M; y < s.h - M; y += 3) for (let x = M; x < s.w - M; x += 3) { const d = prev.s[y * s.w + x] - s[(y + dy) * s.w + x + dx]; q += Math.min(900, d * d); n++; } if (q / n < b[0]) b = [q / n, dx, dy]; }
        const gx = b[1] * 4, gy = b[2] * 4, pts = [], r = 7, m = r + 7; for (let j = 0; j < 8; j++) for (let i = 0; i < 12; i++) {
          const x = Math.round(W * (i + .5) / 12), y = Math.round(H * (j + .5) / 8); if (x < m + Math.abs(gx) || y < m + Math.abs(gy) || x >= W - m - Math.abs(gx) || y >= H - m - Math.abs(gy)) continue;
          let tx = 0, ty = 0; for (let q = -r; q <= r; q += 2) for (let p = -r; p <= r; p += 2) { const o = (y + q) * W + x + p; tx += Math.abs(prev.g[o + 1] - prev.g[o - 1]); ty += Math.abs(prev.g[o + W] - prev.g[o - W]); } if (Math.min(tx, ty) < 260) continue;
          let c = [1e18, 0, 0]; const V = {}; for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) { const e = V[dx + ',' + dy] = ssd(prev.g, g, x, y, gx + dx, gy + dy, r, 1); if (e < c[0]) c = [e, dx, dy]; } const sub = (a, e, z) => { const d = a + z - 2 * e; return d > 0 ? clamp((a - z) / (2 * d), -.5, .5) : 0; }, e = c[0], k = (a, b2) => V[a + ',' + b2] ?? e;
          pts.push([x - W / 2, y - H / 2, gx + c[1] + sub(k(c[1] - 1, c[2]), e, k(c[1] + 1, c[2])), gy + c[2] + sub(k(c[1], c[2] - 1), e, k(c[1], c[2] + 1))]);
        }
        const med = a => a.sort((p, q) => p - q)[a.length >> 1] || 0; let dx = gx, dy = gy, ro = 0; if (pts.length > 5) { dx = med(pts.map(p => p[2])); dy = med(pts.map(p => p[3])); for (let it = 0; it < 4; it++) { const th = it < 2 ? 4 : 1.6, inl = pts.filter(p => Math.hypot(p[2] - dx + ro * p[1], p[3] - dy - ro * p[0]) < th); if (inl.length < 5) break; const n = inl.length, a = k => inl.reduce((s, p) => s + p[k], 0) / n, mx = a(0), my = a(1), mu = a(2), mv = a(3); let nu = 0, de = 1; for (const p of inl) { nu += (p[0] - mx) * (p[3] - mv) - (p[1] - my) * (p[2] - mu); de += (p[0] - mx) ** 2 + (p[1] - my) ** 2; } ro = nu / de; dx = mu + ro * my; dy = mv - ro * mx; } }
        X.push(X.at(-1) + dx); Y.push(Y.at(-1) + dy); Rr.push(Rr.at(-1) + ro * 180 / Math.PI);
      } prev = { g, s };
    }, prog);
    const sm = a => { const sg2 = fps * .7, R = Math.ceil(sg2 * 2.5), n = a.length; return a.map((_, i) => { let s = 0, w = 0; for (let k = -R; k <= R; k++) { const j = clamp(i + k, 0, n - 1), q = Math.exp(-k * k / (2 * sg2 * sg2)); s += (k + i < 0 ? 2 * a[0] - a[Math.min(n - 1, -(i + k))] : k + i > n - 1 ? 2 * a[n - 1] - a[Math.max(0, 2 * (n - 1) - i - k)] : a[j]) * q; w += q; } return s / w; }); };
    const fx = (a, d) => { const s = sm(a); return s.map((v, i) => +((v - a[i]) / d).toFixed(6)); }, x = fx(X, W), y = fx(Y, H), r = fx(Rr, 1); let z = 1; for (let i = 0; i < x.length; i++) z = Math.max(z, 1 + 2 * Math.max(Math.abs(x[i]), Math.abs(y[i])) + Math.abs(Math.sin(r[i] * Math.PI / 180)) * Math.max(W / H, H / W));
    const shake = Math.sqrt(x.reduce((s, v, i) => s + v * v + y[i] * y[i], 0) / x.length) * 100; return { on: true, t0, fps: (x.length - 1) / Math.max(.01, span), x, y, r, zoom: Math.min(1.35, +z.toFixed(4)), amount: 100, shake };
  },
  // Чистый фон: медиана по времени (камера должна стоять)
  async cleanPlate(l, who, prog) {
    const N = 15, fr = [], mk = []; let W, H; if (who !== 'mask') await task('person').catch(() => { }); const useP = who === 'person' && tasks.person;
    await this.scan(l, N / Math.max(.2, l.out - l.in), 1600, cv => { W = cv.width; H = cv.height; fr.push(sg.getImageData(0, 0, W, H).data); if (useP) { const full = document.createElement('canvas'); full.width = 512; full.height = Math.round(512 * H / W); full.getContext('2d').drawImage(cv, 0, 0, full.width, full.height); mk.push(segPerson('person', full)); } }, prog);
    const o = new ImageData(W, H), b = [[], [], []]; for (let y = 0; y < H; y++) { if (y % 60 === 0) await sleep(0); for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; b[0].length = b[1].length = b[2].length = 0; for (let f = 0; f < fr.length; f++) { if (useP) { const m = mk[f]; if (m.d[Math.floor(y / H * m.h) * m.w + Math.floor(x / W * m.w)] > 50) continue; } for (let c = 0; c < 3; c++) b[c].push(fr[f][i + c]); } if (!b[0].length) for (const f of fr) for (let c = 0; c < 3; c++) b[c].push(f[i + c]); for (let c = 0; c < 3; c++) { const a = b[c]; a.sort((p, q) => p - q); o.data[i + c] = a[a.length >> 1]; } o.data[i + 3] = 255; } }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d').putImageData(o, 0, 0); return media.addBlob(await new Promise(r => cv.toBlob(r, 'image/png')), 'Чистый_фон_' + Date.now().toString(36) + '.png');
  },
};
