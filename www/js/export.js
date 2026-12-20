// Экспорт: MP4 (H.264+AAC), GIF, PNG, набор PNG, MOV с прозрачностью (Windows)
import * as Mux from '../lib/mp4-muxer.mjs';
import { GIFEncoder, quantize, applyPalette } from '../lib/gifenc.mjs';
import { S } from './model.js';
import { sleep } from './util.js';
import { Compositor } from './compositor.js';
import { media } from './media.js';
import { audio } from './audio.js';
import { ai } from './ai.js';
import { pending } from './three3d.js';
import { desk, writeTo } from './platform.js';

// toDataURL вместо toBlob: в фоновом окне toBlob ждёт простоя и тормозит
export const png = async cv => (await fetch(cv.toDataURL('image/png'))).blob();
export const exp = {
  busy: false, stop: false,
  async frames(comp, o, fn, prog) { // общая петля: точный кадр за кадром
    const cv = document.createElement('canvas'), C = new Compositor(cv), n = Math.max(1, Math.round((o.to - o.from) * o.fps)), t0 = performance.now();
    try {
      await document.fonts.ready; await media.ready(comp); await ai.ready(comp); await audio.preload(comp);
      for (let i = 0; i < n; i++) {
        if (this.stop) throw Error('Экспорт остановлен'); const t = o.from + i / o.fps; await media.seek(comp, t); const ro = { scale: o.scale, alpha: o.alpha, final: true, fast: o.draft }; C.render(comp, t, ro);
        for (let k = 0; pending.size && k < 200; k++) { await Promise.allSettled([...pending]); C.render(comp, t, ro); }
        await fn(cv, i, n); const el = (performance.now() - t0) / 1000; prog?.((i + 1) / n, el / (i + 1) * (n - i - 1)); if (i % 4 === 0) await sleep(0);
      }
      if (C.R.errors.length) console.error(C.R.errors.join('\n'));
    } finally { C.R.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  },
  async still(comp, t, scale = 1, alpha = false) { let b; await this.frames(comp, { from: t, to: t + .001, fps: 1, scale, alpha }, async cv => { b = await png(cv); }); return b; },
  async mp4(comp, o, prog) {
    if (!window.VideoEncoder) throw Error('Это устройство не умеет кодировать видео. Обнови Android System WebView.');
    const W = Math.round(comp.w * o.scale / 2) * 2, H = Math.round(comp.h * o.scale / 2) * 2, bitrate = Math.round(W * H * o.fps * ({ low: .06, mid: .11, high: .2 }[o.quality] || .11)); let cfg;
    for (const codec of ['avc1.640034', 'avc1.640033', 'avc1.64002a', 'avc1.4d0034', 'avc1.4d0033', 'avc1.4d002a', 'avc1.42e034', 'avc1.42e02a']) { for (const hw of ['prefer-hardware', 'no-preference', 'prefer-software']) { const c = { codec, width: W, height: H, bitrate, framerate: o.fps, hardwareAcceleration: hw, avc: { format: 'avc' }, latencyMode: 'quality' }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) { cfg = c; break; } } catch (e) { } } if (cfg) break; }
    if (!cfg) throw Error('Такой размер не поддерживается. Выбери размер поменьше.');
    await audio.preload(comp); const hasA = !o.mute && audio.has(comp); let acfg = null; if (hasA && window.AudioEncoder) for (const c of [{ codec: 'mp4a.40.2', bitrate: 192000 }, { codec: 'opus', bitrate: 160000 }]) { const k = { ...c, sampleRate: 48000, numberOfChannels: 2 }; try { if ((await AudioEncoder.isConfigSupported(k)).supported) { acfg = k; break; } } catch (e) { } }
    const target = new Mux.ArrayBufferTarget(), mux = new Mux.Muxer({ target, video: { codec: 'avc', width: W, height: H, frameRate: o.fps }, ...(acfg ? { audio: { codec: acfg.codec === 'opus' ? 'opus' : 'aac', numberOfChannels: 2, sampleRate: 48000 } } : {}), fastStart: 'in-memory', firstTimestampBehavior: 'offset' });
    let err = null; const ve = new VideoEncoder({ output: (c, m) => mux.addVideoChunk(c, m), error: e => err = e }); ve.configure(cfg);
    try {
      await this.frames(comp, o, async (cv, i) => { if (err) throw err; const f = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / o.fps), duration: Math.round(1e6 / o.fps), alpha: 'discard', ...(cv.width !== W || cv.height !== H ? { visibleRect: { x: 0, y: 0, width: Math.min(W, cv.width), height: Math.min(H, cv.height) } } : {}) }); ve.encode(f, { keyFrame: i % (o.fps * 2) === 0 }); f.close(); while (ve.encodeQueueSize > 6) await sleep(2); }, (p, e) => prog?.(p * .97, e));
      await ve.flush(); if (err) throw err;
    } finally { if (ve.state !== 'closed') ve.close(); }
    if (acfg) {
      const b = await audio.render(comp, o.from, o.to), ae = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: e => err = e }); ae.configure(acfg); const st = 4800, L = b.getChannelData(0), R = b.numberOfChannels > 1 ? b.getChannelData(1) : L;
      for (let i = 0; i < b.length; i += st) { const n = Math.min(st, b.length - i), d = new Float32Array(n * 2); d.set(L.subarray(i, i + n), 0); d.set(R.subarray(i, i + n), n); const a = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(i / 48000 * 1e6), data: d }); ae.encode(a); a.close(); } await ae.flush(); ae.close(); if (err) throw err;
    }
    mux.finalize(); prog?.(1, 0); const r = new Blob([target.buffer], { type: 'video/mp4' }); r.note = hasA && !acfg ? 'без звука: устройство не умеет его кодировать' : ''; return r;
  },
  async wav(comp, o, prog) { await audio.preload(comp); if (!audio.has(comp)) throw Error('В композиции нет звука'); const b = audio.wav(await audio.render(comp, o.from, o.to)); prog?.(1, 0); return b; },
  async gif(comp, o, prog) { const g = GIFEncoder(), c = document.createElement('canvas'), q = c.getContext('2d', { willReadFrequently: true }); await this.frames(comp, o, async cv => { c.width = cv.width; c.height = cv.height; q.drawImage(cv, 0, 0); const d = q.getImageData(0, 0, c.width, c.height).data, p = quantize(d, 256, o.alpha ? { format: 'rgba4444', oneBitAlpha: true } : {}), ix = applyPalette(d, p, o.alpha ? 'rgba4444' : 'rgb565'), tr = o.alpha ? p.findIndex(x => x[3] === 0) : -1; g.writeFrame(ix, c.width, c.height, { palette: p, delay: 1000 / o.fps, transparent: tr >= 0, transparentIndex: Math.max(0, tr), dispose: tr >= 0 ? 2 : -1 }); }, prog); g.finish(); return new Blob([g.bytes()], { type: 'image/gif' }); },
  async zip(comp, o, prog) { const z = new Zip(); await this.frames(comp, o, async (cv, i) => { const b = await png(cv); z.add(`кадр_${String(i + 1).padStart(5, '0')}.png`, new Uint8Array(await b.arrayBuffer())); }, prog); return z.done(); },
  async mov(comp, o, path, prog) { // Windows: ProRes 4444 с прозрачностью
    const dir = await desk.tempDir(); try { await this.frames(comp, o, async (cv, i) => { const b = await png(cv); await desk.frame(dir, i, new Uint8Array(await b.arrayBuffer())); }, (p, e) => prog?.(p * .9, e)); await audio.preload(comp); if (!o.mute && audio.has(comp)) await desk.frame(dir, -1, new Uint8Array(await audio.wav(await audio.render(comp, o.from, o.to)).arrayBuffer())); await desk.encodeMov(dir, o.fps, path); } finally { await desk.dropTemp(dir); } prog?.(1, 0); return path;
  },
};
class Zip { // без сжатия
  constructor() { this.p = []; this.c = []; this.o = 0; this.n = 0; if (!Zip.T) { Zip.T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }); } }
  add(name, d) { let c = -1; for (let i = 0; i < d.length; i++) c = Zip.T[(c ^ d[i]) & 255] ^ (c >>> 8); c = (c ^ -1) >>> 0; const nm = new TextEncoder().encode(name), h = new DataView(new ArrayBuffer(30)), e = new DataView(new ArrayBuffer(46)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nm.length, true); e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x800, true); e.setUint32(16, c, true); e.setUint32(20, d.length, true); e.setUint32(24, d.length, true); e.setUint16(28, nm.length, true); e.setUint32(42, this.o, true); this.p.push(h.buffer, nm, d); this.c.push(e.buffer, nm); this.o += 30 + nm.length + d.length; this.n++; }
  done() { const sz = this.c.reduce((a, b) => a + b.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, this.n, true); e.setUint16(10, this.n, true); e.setUint32(12, sz, true); e.setUint32(16, this.o, true); return new Blob([...this.p, ...this.c, e.buffer], { type: 'application/zip' }); }
}
