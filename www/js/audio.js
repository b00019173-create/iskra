// Звук: сведение, громкость, спектр, поиск бита, готовые звуки
import { clamp, hash } from './util.js';
import { S, env, ev, srcTime, fileTime, rateAt, TYPES } from './model.js';
import { media } from './media.js';
import { desk } from './platform.js';

const bufs = new Map(); let ctx, live = null;
const ac = () => ctx ||= new AudioContext({ sampleRate: 48000 });
const HOP = 480; // 100 отсчётов громкости в секунду
async function load(id) {
  let b = bufs.get(id); if (b) return b.p; b = {}; bufs.set(id, b);
  b.p = (async () => {
    try { let a; try { a = await ac().decodeAudioData(await media.arrayBuffer(id)); } catch (e) { const m = S.proj.media[id]; if (!desk || !m?.path) throw e; const p = await desk.convert(m.path, 'audio'); a = await ac().decodeAudioData(await (await fetch('app://iskra/__media?p=' + encodeURIComponent(p))).arrayBuffer()); }
      b.buf = a; const d = a.getChannelData(0), n = Math.ceil(d.length / HOP), e = new Float32Array(n); let mx = .01; for (let i = 0; i < n; i++) { let s = 0; const q = Math.min(d.length, (i + 1) * HOP); for (let j = i * HOP; j < q; j++) s += d[j] * d[j]; e[i] = Math.sqrt(s / HOP); if (e[i] > mx) mx = e[i]; } b.env = e; b.max = mx; return b;
    } catch (e) { b.none = true; return b; }
  })(); return b.p;
}
function* audible(comp, t, depth = 0, gain = 1) {
  for (const l of comp.layers) { if (!TYPES[l.type].av || l.mute || (l.type === 'audio' && !l.on) || t < l.in || t >= l.out) continue; const g = gain * ev(l.p.vol, t, comp, l) / 100, st = srcTime(l, t, comp); if (l.type === 'comp') { const c = S.proj.comps[l.comp]; if (c && depth < 5) yield* audible(c, st, depth + 1, g); } else { const b = bufs.get(l.media); if (b?.buf) yield { b, st: fileTime(S.proj.media[l.media], st), g }; } }
}
function revd(b) { if (!b.rev) { const s = b.buf, r = ac().createBuffer(s.numberOfChannels, s.length, s.sampleRate); for (let c = 0; c < s.numberOfChannels; c++) r.copyToChannel(Float32Array.from(s.getChannelData(c)).reverse(), c); b.rev = r; } return b.rev; }
async function preload(comp, d = 0) { await Promise.all(comp.layers.filter(l => TYPES[l.type].av && !l.mute).map(l => l.type === 'comp' ? (d < 5 && S.proj.comps[l.comp] ? preload(S.proj.comps[l.comp], d + 1) : 0) : load(l.media))); }
// from — время композиции, t0 — время контекста
function schedule(c, dest, comp, from, to, t0, nodes, depth = 0) {
  for (const l of comp.layers) {
    if (!TYPES[l.type].av || l.mute || (l.type === 'audio' && !l.on)) continue; const a = Math.max(from, l.in), z = Math.min(to, l.out); if (z - a < .005) continue;
    const g = c.createGain(), when = t0 + a - from, dur = z - a, n = Math.max(2, Math.min(4000, Math.ceil(dur * 40))), cv = new Float32Array(n), fi = ev(l.p.fin, a, comp, l), fo = ev(l.p.fout, a, comp, l);
    for (let i = 0; i < n; i++) { const t = a + dur * i / (n - 1); cv[i] = ev(l.p.vol, t, comp, l) / 100 * (fi ? clamp((t - l.in) / fi) : 1) * (fo ? clamp((l.out - t) / fo) : 1); }
    try { g.gain.setValueCurveAtTime(cv, when, Math.max(.01, dur - .002)); } catch (e) { g.gain.value = cv[0]; }
    let out = g; const bs = ev(l.p.bass, a, comp, l), tr = ev(l.p.treb, a, comp, l), ec = ev(l.p.echo, a, comp, l);
    if (bs) { const f = c.createBiquadFilter(); f.type = 'lowshelf'; f.frequency.value = 160; f.gain.value = bs; out.connect(f); out = f; } if (tr) { const f = c.createBiquadFilter(); f.type = 'highshelf'; f.frequency.value = 4000; f.gain.value = tr; out.connect(f); out = f; }
    if (ec) { const d = c.createDelay(1), fb = c.createGain(); d.delayTime.value = .26; fb.gain.value = ec / 130; out.connect(d); d.connect(fb); fb.connect(d); fb.connect(dest); } out.connect(dest);
    const md = S.proj.media[l.media], rt = md?.rate || 1, lp = md?.loop > 1, sp0 = rateAt(l, a, comp) * rt, vary = l.p.speed.k?.length || l.p.speed.x || l.p.remap, st = l.type === 'comp' ? srcTime(l, a, comp) : fileTime(md, srcTime(l, a, comp));
    if (l.type === 'comp') { const k = S.proj.comps[l.comp]; if (k && depth < 5 && Math.abs(sp0 - 1) < .01 && !vary) schedule(c, g, k, st, st + dur, when, nodes, depth + 1); continue; }
    const b = bufs.get(l.media); if (!b?.buf || (!vary && Math.abs(sp0) < .02)) continue; const s = c.createBufferSource(), rev = sp0 < 0 && !vary; s.buffer = rev ? revd(b) : b.buf; s.loop = lp;
    if (vary) { const r = new Float32Array(n); for (let i = 0; i < n; i++) r[i] = clamp(rateAt(l, a + dur * i / (n - 1), comp) * rt, .001, 16); try { s.playbackRate.setValueCurveAtTime(r, when, Math.max(.01, dur - .002)); } catch (e) { } } else s.playbackRate.value = Math.abs(sp0);
    const off = rev ? b.buf.duration - st : st; if (off >= b.buf.duration) continue; s.connect(g); s.start(Math.max(0, when + (off < 0 ? -off / Math.abs(sp0 || 1) : 0)), Math.max(0, off)); s.stop(when + dur); nodes?.push(s);
  }
}
// БПФ
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]]; } } for (let L = 2; L <= n; L <<= 1) { const a = -2 * Math.PI / L, wr = Math.cos(a), wi = Math.sin(a); for (let i = 0; i < n; i += L) { let cr = 1, ci = 0; for (let k = 0; k < L / 2; k++) { const p = i + k, q = p + L / 2, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } }
function samples(comp, t, n) { const o = new Float32Array(n); for (const { b, st, g } of audible(comp, t)) { const d = b.buf.getChannelData(0), s = Math.floor(st * b.buf.sampleRate) - (n >> 1); for (let i = 0; i < n; i++) o[i] += (d[s + i] || 0) * g; } return o; }
export const audio = {
  load, preload, ctx: ac, purge() { bufs.clear(); },
  // Пиковый уровень левого и правого каналов
  stereo(comp, t) { const o = [0, 0], n = 1600; const A = [new Float32Array(n), new Float32Array(n)]; for (const { b, st, g } of audible(comp, t)) { const s = Math.floor(st * b.buf.sampleRate); for (let c = 0; c < 2; c++) { const d = b.buf.getChannelData(Math.min(c, b.buf.numberOfChannels - 1)); for (let i = 0; i < n; i++) A[c][i] += (d[s + i] || 0) * g; } } for (let c = 0; c < 2; c++) for (let i = 0; i < n; i++) o[c] = Math.max(o[c], Math.abs(A[c][i])); return o; }, buf: id => bufs.get(id),
  level(comp, t) { let s = 0; for (const { b, st, g } of audible(comp, t)) s = Math.max(s, (b.env[Math.floor(st * b.buf.sampleRate / HOP)] || 0) / b.max * g); return clamp(s, 0, 1.5); },
  spectrum(comp, t, n) { const N = 2048, re = samples(comp, t, N), im = new Float32Array(N); for (let i = 0; i < N; i++) re[i] *= .5 - .5 * Math.cos(2 * Math.PI * i / N); fft(re, im); const o = [], f0 = 40, f1 = 13000; for (let i = 0; i < n; i++) { const a = Math.max(1, Math.floor(f0 * Math.pow(f1 / f0, i / n) * N / 48000)), b = Math.max(a + 1, Math.ceil(f0 * Math.pow(f1 / f0, (i + 1) / n) * N / 48000)); let m = 0; for (let j = a; j < b && j < N / 2; j++) m = Math.max(m, Math.hypot(re[j], im[j])); o.push(clamp(Math.pow(m / N * 5.5, .6) * (.55 + .8 * i / n))); } return o; },
  wave(comp, t, n) { const s = samples(comp, t, n * 8), o = []; for (let i = 0; i < n; i++) o.push(s[i * 8]); return o; },
  async play(comp, from, to = comp.dur) { this.stop(); await preload(comp); const c = ac(); if (c.state !== 'running') await Promise.race([c.resume(), new Promise(r => setTimeout(r, 600))]); const nodes = [], m = c.createGain(); m.connect(c.destination); const t0 = c.currentTime + .06; schedule(c, m, comp, from, to, t0, nodes); live = { nodes, m, t0, from, run: c.state === 'running' }; return live; },
  time() { return live?.run ? live.from + Math.max(0, ac().currentTime - live.t0) : null; },
  stop() { if (live) { for (const n of live.nodes) try { n.stop(); n.disconnect(); } catch (e) { } live.m.disconnect(); live = null; } },
  async render(comp, from, to) { await preload(comp); const n = Math.ceil((to - from) * 48000), o = new OfflineAudioContext(2, Math.max(1, n), 48000), cmp = o.createDynamicsCompressor(); cmp.threshold.value = -2; cmp.knee.value = 2; cmp.ratio.value = 12; cmp.attack.value = .002; cmp.connect(o.destination); schedule(o, cmp, comp, from, to, 0, null); return o.startRendering(); },
  has(comp, d = 0) { return comp.layers.some(l => TYPES[l.type].av && !l.mute && (l.type === 'comp' ? d < 5 && S.proj.comps[l.comp] && this.has(S.proj.comps[l.comp], d + 1) : bufs.get(l.media)?.buf)); },
  // Поиск ударов: рост энергии басов относительно соседей, затем подгонка темпа
  async beats(id) {
    const b = await load(id); if (!b.buf) throw Error('В этом файле нет звука'); const s = b.buf, o = new OfflineAudioContext(1, Math.ceil(s.duration * 11025), 11025), src = o.createBufferSource(), f = o.createBiquadFilter(); src.buffer = s; f.type = 'lowpass'; f.frequency.value = 170; src.connect(f); f.connect(o.destination); src.start();
    const d = (await o.startRendering()).getChannelData(0), H = 110, n = Math.floor(d.length / H), e = new Float32Array(n), fl = new Float32Array(n); for (let i = 0; i < n; i++) { let q = 0; for (let j = 0; j < H; j++) q += d[i * H + j] ** 2; e[i] = Math.log(1 + q * 20); } for (let i = 2; i < n; i++) fl[i] = Math.max(0, e[i] - e[i - 2]);
    const rate = 11025 / H, pk = []; for (let i = 4; i < n - 4; i++) { let m = 0, c = 0; for (let j = Math.max(0, i - 40); j < Math.min(n, i + 40); j++) { m += fl[j]; c++; } m /= c; if (fl[i] > m * 1.8 + .015 && fl[i] >= Math.max(fl[i - 1], fl[i - 2], fl[i - 3], fl[i + 1], fl[i + 2], fl[i + 3])) { const t = (i - 1) / rate; if (!pk.length || t - pk.at(-1) > .2) pk.push(t); } }
    let best = [0, 0]; for (let bpm = 70; bpm <= 180; bpm += .5) { const lag = 60 / bpm * rate; let q = 0; for (let i = 0; i < n - lag - 1; i++) { const j = i + lag, k = Math.floor(j); q += fl[i] * (fl[k] + (fl[k + 1] - fl[k]) * (j - k)); } q *= 1 - Math.abs(bpm - 120) / 400; if (q > best[0]) best = [q, bpm]; }
    return { beats: pk, bpm: best[1] };
  },
  // Паузы в речи
  async silences(id, thr = .06, min = .45) { const b = await load(id); if (!b.buf) return []; const r = [], rate = b.buf.sampleRate / HOP; let s = -1; for (let i = 0; i <= b.env.length; i++) { const q = i < b.env.length && b.env[i] / b.max < thr; if (q && s < 0) s = i; if (!q && s >= 0) { if ((i - s) / rate > min) r.push([s / rate + .1, i / rate - .1]); s = -1; } } return r; },
  wav(buf) { const ch = buf.numberOfChannels, n = buf.length, b = new ArrayBuffer(44 + n * ch * 2), v = new DataView(b), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); w(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * ch * 2, true); const d = []; for (let c = 0; c < ch; c++) d.push(buf.getChannelData(c)); let o = 44; for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++, o += 2) v.setInt16(o, clamp(d[c][i], -1, 1) * 32767, true); return new Blob([b], { type: 'audio/wav' }); },
};
env.audio = (c, t) => audio.level(c, t);

// ---------- звуки, созданные программой (без авторских прав) ----------
const nz = (i) => hash(i * .731 + 3.1) * 2 - 1;
export const SFX = [
  ['Свист', .7, (t, i, s) => { const k = t / .7, a = Math.sin(Math.PI * k) ** 2; s.f = .05 + .5 * Math.sin(Math.PI * k) ** 2; s.y = (s.y || 0) + s.f * (nz(i) - (s.y || 0)); return s.y * a * 1.1; }],
  ['Взрыв', 2.2, (t, i, s) => { s.y = (s.y || 0) + Math.max(.015, .4 * Math.exp(-t * 5)) * (nz(i) - (s.y || 0)); return Math.tanh((s.y * 3.2 + Math.sin(2 * Math.PI * (38 * t + 5 * (1 - Math.exp(-t * 9)))) * .9) * Math.exp(-t * 2.2) * 1.6); }],
  ['Удар', .6, t => Math.tanh(Math.sin(2 * Math.PI * (45 * t + 6 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 8) * 2)],
  ['Нарастание', 2.5, (t, i) => { const k = t / 2.5; return (nz(i) * .25 + Math.sin(2 * Math.PI * (120 * t + 130 * t * t)) * .35) * k * k; }],
  ['Клик', .08, (t) => Math.sin(2 * Math.PI * 1900 * t) * Math.exp(-t * 90)],
  ['Поп', .18, t => Math.sin(2 * Math.PI * (320 * t + 900 * t * t)) * Math.exp(-t * 22)],
  ['Магия', 1.8, t => [0, .09, .18, .27, .36, .45].reduce((a, d, j) => a + (t > d ? Math.sin(2 * Math.PI * [1047, 1319, 1568, 2093, 2637, 3136][j] * (t - d)) * Math.exp(-(t - d) * 4.5) * .2 : 0), 0)],
  ['Лазер', .45, t => Math.sign(Math.sin(2 * Math.PI * (2200 * t - 2100 * t * t))) * Math.exp(-t * 8) * .35],
  ['Глитч', .5, (t, i) => (Math.floor(t * 40) % 3 ? 1 : 0) * (hash(Math.floor(t * 40)) > .4 ? Math.sign(Math.sin(2 * Math.PI * (200 + 1800 * hash(Math.floor(t * 40) + 5)) * t)) * .3 : nz(Math.floor(i / 6)) * .35)],
  ['Монетка', .6, t => Math.sin(2 * Math.PI * (t < .08 ? 988 : 1319) * t) * Math.exp(-Math.max(0, t - .08) * 7) * .4],
  ['Сердце', 1, t => [0, .28].reduce((a, d) => a + (t > d ? Math.sin(2 * Math.PI * 48 * (t - d)) * Math.exp(-(t - d) * 14) : 0), 0)],
  ['Гром', 3.5, (t, i, s) => { s.y = (s.y || 0) + .03 * (nz(i) - (s.y || 0)); return Math.tanh(s.y * 12 * Math.exp(-t * 1.1) * (.6 + .4 * Math.sin(t * 17 + Math.sin(t * 7) * 3))); }],
];
const kick = t => t < 0 ? 0 : Math.sin(2 * Math.PI * (46 * t + 5 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 9), hat = (t, i) => t < 0 ? 0 : nz(i) * Math.exp(-t * 70) * .22, clap = (t, i) => t < 0 ? 0 : nz(i) * Math.exp(-t * 20) * .42;
const tone = (f, t) => 2 * ((f * t) % 1) - 1;
export const MUSIC = [
  ['Бит «Драйв» 128', 128, [55, 55, 65.4, 49], 0], ['Бит «Фонк» 140', 140, [41.2, 41.2, 49, 36.7], 1], ['Бит «Чилл» 88', 88, [65.4, 49, 55, 43.65], 2],
].map(([n, bpm, ch, st]) => [n, 60 / bpm * 32, (t, i, s) => {
  const b = 60 / bpm, q = t / b, bt = t % b, f = ch[Math.floor(q / 4) % 4], st8 = t % (b / 2); let o = 0; const full = q >= 8;
  if (st === 2) { const x = q % 4; o += kick(x < 1 ? bt : x >= 2.5 && x < 3.5 ? t - (Math.floor(q / 4) * 4 + 2.5) * b : 9) * .8 + clap(x >= 1 && x < 2 || x >= 3 ? bt : 9, i) * .5; } else o += kick(bt) * .9 + (full && Math.floor(q) % 2 ? clap(bt, i) : 0);
  if (full) o += hat(st === 1 ? t % (b / 4) : (t + b / 2) % b, i) * (st === 2 ? .5 : 1);
  const duck = 1 - Math.exp(-bt * 7) * .85, bass = tone(f * (st === 1 ? 1 : 1), t) * .3; s.l = (s.l || 0) + .06 * (bass - (s.l || 0)); o += s.l * duck * (st === 1 ? Math.exp(-st8 * 2) : 1) * 1.5;
  const ar = [1, 1.189, 1.498, 2, 1.498, 1.189, 2, 2.378][Math.floor(q * 2) % 8], m = f * 8 * ar; s.m = (s.m || 0) + (st === 2 ? .05 : .16) * ((st === 1 ? Math.sign(Math.sin(2 * Math.PI * m * t * .75)) : tone(m, t)) * Math.exp(-st8 * 7) - (s.m || 0)); if (q >= 4) o += s.m * .34;
  return Math.tanh(o * .95) * .85;
}]);
export function synth([name, dur, fn]) { const sr = 48000, n = Math.floor(dur * sr), b = ac().createBuffer(1, n, sr), d = b.getChannelData(0), s = {}; for (let i = 0; i < n; i++) d[i] = clamp(fn(i / sr, i, s) * Math.min(1, (n - i) / 400), -1, 1); return audio.wav(b); }
