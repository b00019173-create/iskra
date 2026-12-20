// Сборка кадра на WebGL2
import { clamp, lerp, M, strSeed, noise1, hash, rgb2hex, hex2rgb } from './util.js';
import { S, TYPES, FXDEF, ev, ease, paramDefs, worldMatrix, cameraView, projMatrix, layerMVP, toComp, srcTime, beatAt, camDist, env, lightsOf, EXTRA } from './model.js';
import { HEAD, fxSource, VFX, vfxSource } from './effects.js';
import { drawSource, walker } from './draw2d.js';
import { media } from './media.js';
import { render3D } from './three3d.js';
import { ai } from './ai.js';

const VS = `#version 300 es
in vec2 p; out vec2 uv; void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
const VQ = `#version 300 es
in vec2 p; out vec2 uv; uniform mat4 mvp; uniform vec2 sz; void main(){uv=p*.5+.5;gl_Position=mvp*vec4(p*.5*sz,0.,1.);}`;

const VL = `#version 300 es
in vec2 p; out vec2 uv; out vec3 wp; uniform mat4 mvp,wm; uniform vec2 sz; void main(){uv=p*.5+.5;vec4 q=vec4(p*.5*sz,0.,1.);wp=(wm*q).xyz;gl_Position=mvp*q;}`;

export class GLR {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
    if (!gl) throw Error('На этом устройстве нет WebGL2');
    this.progs = new Map(); this.pool = []; this.errors = []; this.half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); this.hdr = false; this.f32 = !!(gl.getExtension('EXT_color_buffer_float') && gl.getExtension('OES_texture_float_linear')); this.deep = false;
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.maxTex = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    this.white = this.tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
  }
  tex() { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
  upload(t, src, flip = false) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); }
  fb(w, h, hf) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); hf = !!((hf || this.hdr) && this.half);
    const i = this.pool.findIndex(f => f.w === w && f.h === h && f.hf === hf); if (i >= 0) return this.pool.splice(i, 1)[0];
    const gl = this.gl, t = this.tex(); if (hf) gl.texImage2D(gl.TEXTURE_2D, 0, this.deep ? gl.RGBA32F : gl.RGBA16F, w, h, 0, gl.RGBA, this.deep ? gl.FLOAT : gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, fb, w, h, hf };
  }
  free(...f) { for (const x of f) if (x && x.fb) { if (this.pool.length > 34) { const o = this.pool.shift(); this.gl.deleteTexture(o.t); this.gl.deleteFramebuffer(o.fb); } this.pool.push(x); } }
  clear(f, c = [0, 0, 0, 0]) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, f.fb); gl.viewport(0, 0, f.w, f.h); gl.clearColor(...c); gl.clear(gl.COLOR_BUFFER_BIT); }
  prog(key, fs, vs = VS) {
    let p = this.progs.get(key); if (p) return p;
    const gl = this.gl, mk = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) { const e = key + ': ' + gl.getShaderInfoLog(h); this.errors.push(e); console.error(e); } return h; };
    const pr = gl.createProgram(); gl.attachShader(pr, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, fs)); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
    const u = {}; if (gl.getProgramParameter(pr, gl.LINK_STATUS)) for (let i = 0, n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(pr, i); u[a.name] = { l: gl.getUniformLocation(pr, a.name), t: a.type }; }
    this.progs.set(key, p = { pr, u }); return p;
  }
  draw(p, target, un) {
    const gl = this.gl; gl.useProgram(p.pr); gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fb : null); gl.viewport(0, 0, target ? target.w : this.canvas.width, target ? target.h : this.canvas.height);
    let unit = 0;
    for (const k in p.u) {
      const { l, t } = p.u[k], v = un[k];
      if (t === gl.SAMPLER_2D) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, (v && v.t) || v || this.white); gl.uniform1i(l, unit++); }
      else if (t === gl.FLOAT) gl.uniform1f(l, +v || 0);
      else if (t === gl.FLOAT_VEC2) gl.uniform2fv(l, v || [0, 0]);
      else if (t === gl.FLOAT_VEC3) gl.uniform3fv(l, v || [0, 0, 0]);
      else if (t === gl.FLOAT_MAT4) gl.uniformMatrix4fv(l, false, v);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.activeTexture(gl.TEXTURE0);
  }
  pass(key, body, tex, un) {  // полный экран → новый буфер; p_* объявляются сами
    if (!this.progs.has(key)) { const d = [...new Set(body.match(/\bp_\w+/g) || [])]; body = HEAD + d.map(n => `uniform ${Array.isArray(un[n]) ? 'vec3' : 'float'} ${n};`).join('\n') + '\n' + body; }
    const f = this.fb(tex.w, tex.h); this.gl.disable(this.gl.BLEND); this.draw(this.prog(key, body), f, { ...un, tex, res: [tex.w, tex.h] }); return f;
  }
}

const LAYER_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D tex,mask,aim; uniform float flip,op,hasM,hasA,wgt;uniform vec3 rf;
void main(){vec2 q=vec2(uv.x,flip>.5?uv.y:1.-uv.y);vec4 c=texture(tex,q);if(hasM>.5)c*=texture(mask,uv).a;if(hasA>.5){float m=smoothstep(.5-rf.x+rf.y,.5+rf.x+rf.y,texture(aim,uv).r);if(hasA>1.5)m=1.-m;c*=m;}o=c*op*wgt;}`;
// Слой в трехмерной сцене: свет, блик, затухание, прожектор
const LIT_FS = `#version 300 es
precision highp float; in vec2 uv; in vec3 wp; out vec4 o; uniform sampler2D tex,mask,aim; uniform float flip,op,hasM,hasA,wgt,nl;uniform vec3 rf; uniform vec3 nrm,eye,amb,mA,mB; uniform vec3 lp[6],ld[6],lc[6],lk[6],lf[6];
void main(){vec2 q=vec2(uv.x,flip>.5?uv.y:1.-uv.y);vec4 c=texture(tex,q);if(hasM>.5)c*=texture(mask,uv).a;if(hasA>.5){float m=smoothstep(.5-rf.x+rf.y,.5+rf.x+rf.y,texture(aim,uv).r);if(hasA>1.5)m=1.-m;c*=m;}
vec3 N=normalize(nrm),E=normalize(eye-wp);if(dot(N,E)<0.)N=-N;vec3 a=amb*mA.x,s=vec3(0.);
for(int i=0;i<6;i++){if(float(i)>=nl-.5)break;vec3 L=lp[i]-wp;float d=length(L),k=1.;if(lk[i].x>.5&&lk[i].x<1.5)L=-ld[i];else{L/=max(d,1e-3);if(lf[i].x>1.5){float r=max(lf[i].y,1.);k=d<r?1.:(r*r)/(d*d);}else if(lf[i].x>.5)k=1.-smoothstep(lf[i].y,lf[i].y+lf[i].z,d);}
if(lk[i].x>2.5)k*=smoothstep(lk[i].y,lk[i].z+1e-4,dot(-L,ld[i]));float n=max(dot(N,L),0.);a+=lc[i]*n*k*mA.y*2.;if(n>0.)s+=lc[i]*k*mA.z*pow(max(dot(reflect(-L,N),E),0.),mB.x);}
vec3 b=c.a>.001?c.rgb/c.a:vec3(0.);o=vec4(c.rgb*a+s*mix(vec3(1.),b,mB.y)*c.a,c.a);o.rgb=min(o.rgb,vec3(4.)*c.a);o*=op*wgt;}`;
// Тень: луч от точки слоя к источнику света, пересечение с плоскостью другого слоя (или вид из источника для 3D-моделей)
const SHADOW_FS = `#version 300 es
precision highp float; in vec2 uv; in vec3 wp; out vec4 o; uniform sampler2D tex,mask,aim; uniform float flip,hasM,hasA,dk,dif,tr,kind,three,far;uniform vec3 rf; uniform vec2 csz; uniform vec3 lpos,ldir; uniform mat4 ci;
vec4 smp(vec2 u){if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)return vec4(0.);vec4 c=texture(tex,vec2(u.x,flip>.5?u.y:1.-u.y));if(hasM>.5)c*=texture(mask,u).a;if(hasA>.5){float m=smoothstep(.5-rf.x+rf.y,.5+rf.x+rf.y,texture(aim,u).r);if(hasA>1.5)m=1.-m;c*=m;}return c;}
void main(){o=vec4(1.);vec3 L=kind>.5&&kind<1.5?wp-ldir*60000.:lpos;vec2 u,r;if(three>.5){vec4 q=ci*vec4(wp,1.);if(q.w<=0.||(kind<.5||kind>1.5)&&distance(wp,lpos)<far)return;u=q.xy/q.w*.5+.5;r=vec2(dif)/csz*.5;}
else{vec3 a=(ci*vec4(wp,1.)).xyz,b=(ci*vec4(L,1.)).xyz;float t=a.z/(a.z-b.z);if(!(t>.0005&&t<.9995))return;u=(a.xy+(b.xy-a.xy)*t)/csz+.5;r=vec2(dif*min(t*3.,1.))/csz;}
vec4 s=vec4(0.);float n=0.;for(int i=0;i<40;i++){float g=float(i)*2.39996,d=sqrt((float(i)+.5)/40.);s+=smp(u+vec2(cos(g),sin(g))*d*r);n+=1.;if(dif<.01)break;}s/=n;
vec3 c=s.a>.001?s.rgb/s.a:vec3(0.);o=vec4(mix(vec3(1.),mix(vec3(1.-dk),c,tr),s.a),1.);}`;
const BLEND_FS = `void main(){vec4 a=texture(tex,uv),b=texture(t1,uv)*op;if(pt>.5)b*=a.a;int m=int(mode+.5);if(m==1){o=vec4(min(a.rgb+b.rgb,vec3(1.)),max(a.a,b.a));return;}vec3 cb=un(a),cs=un(b),r=cs;
if(m==2)r=cb+cs-cb*cs;else if(m==3)r=cb*cs;else if(m==4)r=mix(2.*cb*cs,1.-2.*(1.-cb)*(1.-cs),step(.5,cb));else if(m==5)r=mix(cb-(1.-2.*cs)*cb*(1.-cb),cb+(2.*cs-1.)*(sqrt(cb)-cb),step(.5,cs));else if(m==6)r=mix(2.*cb*cs,1.-2.*(1.-cb)*(1.-cs),step(.5,cs));else if(m==7)r=min(vec3(1.),cb/max(1.-cs,vec3(.001)));else if(m==8)r=1.-min(vec3(1.),(1.-cb)/max(cs,vec3(.001)));else if(m==9)r=min(cb,cs);else if(m==10)r=max(cb,cs);else if(m==11)r=abs(cb-cs);else if(m==12)r=cb+cs-2.*cb*cs;else if(m==13)r=clamp(cb+2.*cs-1.,0.,1.);else if(m==14)r=mix(1.-min(vec3(1.),(1.-cb)/max(2.*cs,vec3(.001))),min(vec3(1.),cb/max(2.-2.*cs,vec3(.001))),step(.5,cs));else if(m==15)r=step(vec3(1.),cb+cs);else if(m==16)r=max(cb-cs,vec3(0.));else if(m==17){vec3 h=r2h(cb);h.x=r2h(cs).x;r=h2r(h);r+=lum(cb)-lum(r);}else if(m==18){vec3 h=r2h(cb);h.y=r2h(cs).y;r=h2r(h);r+=lum(cb)-lum(r);}else if(m==19)r=cs+lum(cb)-lum(cs);else if(m==20)r=cb+lum(cs)-lum(cb);else if(m==21)r=max(cb+cs-1.,vec3(0.));r=clamp(r,0.,1.);
o=vec4(b.rgb*(1.-a.a)+a.rgb*(1.-b.a)+a.a*b.a*r,b.a+a.a*(1.-b.a));}`;

// Появление / исчезновение / постоянное движение слоя
export const TRANS = ['нет', 'прозрачность', 'слева', 'справа', 'снизу', 'сверху', 'увеличение', 'уменьшение', 'вращение', 'рывок размытия', 'глитч', 'вспышка', 'шторка', 'круг', 'отскок', 'переворот 3D', 'сгорание', 'рассыпание', 'жалюзи', 'пиксели', 'размытие', 'зум-удар', 'тряска', 'дверь 3D',
  'вспышка света', 'хлыст влево', 'хлыст вправо', 'хлыст вверх', 'хлыст вниз', 'наезд с размытием', 'отъезд с размытием', 'вращение по часовой', 'вращение против часовой', 'сквозь отверстие', 'смаз с цветными краями', 'засветка пленки', 'растворение по яркости', 'жидкое смещение', 'линза', 'удар с тряской', 'через черное', 'перелистывание', 'наплыв с расфокусом'];
// Переходы, в которых двигаются оба кадра: уходящий (под слоем) и приходящий
export const PAIR = i => i >= 24;
function pairFx(type, a, u, o, mir) {  // a: уходит; u: 0 — покой, 1 — середина перехода
  const p = u * u * u, v = u * u, whip = (x, y) => [['camx', { x: (a ? 1 : -1) * x * 100 * p, y: (a ? 1 : -1) * y * 100 * p, mx: x * 95 * v, my: y * 95 * v, mir, ca: 55 }]];
  switch (type) {
    case 24: return [['dip', { amount: 100 * v, c: '#ffffff', hot: 160 }], ['dglow', { amount: 260 * v, spread: 80, thr: 55 }]];
    case 25: return whip(-1, 0); case 26: return whip(1, 0); case 27: return whip(0, -1); case 28: return whip(0, 1);
    case 29: return [['camx', { s: a ? 100 + 260 * p : 100 / (1 + 1.1 * p), ms: a ? 150 * v : 50 * v, cx: o.x, cy: o.y, mir, ca: 60 }]];
    case 30: return [['camx', { s: a ? 100 / (1 + 1.1 * p) : 100 + 260 * p, ms: a ? 50 * v : 150 * v, cx: o.x, cy: o.y, mir, ca: 60 }]];
    case 31: case 32: { const d = type === 31 ? 1 : -1; return [['camx', { r: d * (a ? 100 : -100) * p, mr: d * 55 * v, s: 100 + 45 * v, mir, ca: 40 }]]; }
    case 34: return [['smear', { amount: 190 * v, ang: a ? 0 : 180, size: 26, ca: 90, ev: 40 * u }], ['warpz', { amount: (a ? 40 : -50) * v, ca: 120 }]];
    case 35: return [['lkburn', { amount: 100 * u, ev: a ? 0 : 160 }]];
    case 37: return [['liq', { amount: 170 * v, ev: a ? 60 * u : 120 - 60 * u, ca: 70 }], ['camx', { s: 100 + 18 * v, mir }]];
    case 38: return [['warpz', { amount: (a ? 190 : -150) * p, x: o.x, y: o.y, ca: 130 }], ['camx', { s: a ? 100 + 60 * p : 100, ms: 60 * v, cx: o.x, cy: o.y, mir }]];
    case 39: return [['camx', { x: noise1(u * 9 + (a ? 0 : 20), 3) * 7 * v, y: noise1(u * 9, 8) * 7 * v, r: noise1(u * 8, 5) * 7 * v, s: 100 + 30 * v, mx: 10 * v, my: 8 * v, mir, ca: 70 }], ['dip', { amount: 85 * p, hot: 200 }]];
    case 40: return [['dip', { amount: 100 * u, c: '#000000', hot: 0 }]];
    case 42: return [['lblur', { r: 60 * v, hl: 120 }], ['camx', { s: a ? 100 + 12 * v : 100 + 12 * v, mir }]];
  }
  return [];
}
export const LOOPS = ['нет', 'пульс', 'качание', 'парение', 'дрожь', 'вращение', 'удар под бит', 'прыжок под бит', 'медленный зум', 'мигание', 'разворот 3D', 'пульс от громкости'];
function transMod(type, k, m, comp, out, l) {  // k: 0 — слоя нет, 1 — на месте
  if (PAIR(type)) {
    const T = (out ? l.aout : l.ain), o = { x: T.x ?? 50, y: T.y ?? 50 }, mir = ['video', 'image', 'comp', 'solid', 'vfx'].includes(l.type) ? 1 : 0, put = f => m.fx.push(...f);
    if (type === 33) { const p = k * k * k; if (out) { put([['hole', { ...o, r: 130 * k * k, soft: 25 }]]); return; } m.under = [['camx', { s: 100 + 900 * p, ms: 260 * k * k, cx: o.x, cy: o.y }]]; put([['camx', { s: 35 + 65 * ease('ease', k), cx: 50 + (o.x - 50) * (1 - k), cy: 50 + (o.y - 50) * (1 - k), ms: 22 * (1 - k) }], ['hole', { ...o, r: 4 * k + 125 * p, soft: 22, rim: 45 * (1 - k) }]]); return; }
    if (type === 36) return put([['gwipe', { p: 100 * (1 - ease('ease', k)), soft: 28, inv: out ? 1 : 0 }], ['dglow', { amount: 140 * (1 - k), thr: 60 }]]);
    if (type === 41) { if (out) put([['pturn', { p: 100 * (1 - ease('ease', k)) }]]); else { m.back = [['pturn', { p: 100 * ease('ease', k) }]]; } return; }
    if (out) return put(pairFx(type, 1, 1 - k, o, mir));
    if (k < .5) { m.under = pairFx(type, 1, k * 2, o, 1); m.op = 0; } else put(pairFx(type, 0, (1 - k) * 2, o, mir)); return;
  }
  const e = ease('out', k), i = 1 - e, W = comp.w, H = comp.h, sg = out ? -1 : 1;
  switch (type) {
    case 1: m.op *= k; break;
    case 2: m.dx -= W * i * sg; m.mb = 1; break; case 3: m.dx += W * i * sg; m.mb = 1; break;
    case 4: m.dy += H * i * sg; m.mb = 1; break; case 5: m.dy -= H * i * sg; m.mb = 1; break;
    case 6: m.s *= Math.max(.001, ease('back', k)); m.op *= clamp(k * 4); break;
    case 7: m.s *= 1 + i * 2; m.op *= clamp(k * 2); break;
    case 8: m.rz += -360 * i * sg; m.s *= Math.max(.001, e); break;
    case 9: m.dx -= W * .9 * i * sg; m.fx.push(['dblur', { r: 420 * i, ang: 0 }]); m.op *= clamp(k * 3); break;
    case 10: m.fx.push(['glitch', { amount: 190 * (1 - k), hz: 18, auto: 0 }]); m.op *= k > .15 ? 1 : 0; break;
    case 11: m.fx.push(['flash', { amount: 100 * (1 - k), c: '#ffffff', auto: 1, hz: 8 }]); m.op *= clamp(k * 5); break;
    case 12: m.fx.push(['wipe', { p: 100 * (1 - ease('ease', k)), ang: out ? 0 : 180, soft: 8 }]); break;
    case 13: m.fx.push(['iris', { p: 100 * ease('ease', k), soft: 2 }]); break;
    case 14: m.dy -= H * .8 * (1 - ease('bounce', k)); break;
    case 15: m.ry += 180 * i * sg; m.op *= k > .3 ? 1 : k / .3; break;
    case 16: m.fx.push(['burn', { p: 100 * (1 - k), size: 220, c: '#ff7a1a' }]); break;
    case 17: m.fx.push(['diss', { p: 100 * (1 - k), size: 9 }]); break;
    case 18: m.fx.push(['blinds', { p: 100 * (1 - ease('ease', k)), n: 12, ang: 0 }]); break;
    case 19: m.fx.push(['pixel', { size: 1 + 140 * (1 - k) }]); m.op *= clamp(k * 3); break;
    case 20: m.fx.push(['blur', { r: 90 * (1 - k) }]); m.op *= clamp(k * 2); break;
    case 21: m.s *= 1 + 2.2 * i * i; m.fx.push(['zblur', { r: 60 * i, x: 50, y: 50 }]); m.op *= clamp(k * 3); break;
    case 22: m.fx.push(['shake', { amount: 130 * (1 - k), hz: 22, rotv: 8 * (1 - k), auto: 0 }]); m.op *= clamp(k * 4); break;
    case 23: m.ry += 95 * i * sg; m.dx -= W * .5 * i; m.op *= clamp(k * 3); break;
  }
}
export function layerMods(l, t, comp) {
  const m = { dx: 0, dy: 0, dz: 0, s: 1, sx: 1, sy: 1, rz: 0, rx: 0, ry: 0, op: 1, fx: [], mb: 0 };
  if (l.ain?.type && t < l.in + l.ain.dur) transMod(l.ain.type, clamp((t - l.in) / l.ain.dur), m, comp, false, l);
  if (l.aout?.type && t > l.out - l.aout.dur) transMod(l.aout.type, clamp((l.out - t) / l.aout.dur), m, comp, true, l);
  const a = l.aloop; if (a?.type) {
    const A = a.amp / 50, T = (t - l.in) * a.spd / 100, w = Math.sin(T * Math.PI * 2), b = beatAt(comp, t, .18);
    switch (a.type) {
      case 1: m.s *= 1 + w * .06 * A; break; case 2: m.rz += w * 8 * A; break; case 3: m.dy += Math.sin(T * 2.2) * comp.h * .012 * A; m.rz += Math.sin(T * 1.3) * 1.2 * A; break;
      case 4: m.dx += noise1(T * 14, 1) * 14 * A; m.dy += noise1(T * 14, 2) * 14 * A; m.rz += noise1(T * 14, 3) * 2 * A; break;
      case 5: m.rz += T * 180; break; case 6: m.s *= 1 + b * .18 * A; break; case 7: m.dy -= b * comp.h * .05 * A; break;
      case 8: m.s *= 1 + (t - l.in) * .03 * A * a.spd / 100; break; case 9: m.op *= .5 + .5 * Math.sign(Math.sin(T * 12.57)) * clamp(A) + .5 * (1 - clamp(A)); break;
      case 10: m.ry += T * 120; break; case 11: m.s *= 1 + env.audio(comp, t) * .35 * A; break;
    }
  }
  if (l.stab && l.stab.on) { const s = l.stab, i = clamp((srcTime(l, t, comp) - s.t0) * s.fps, 0, s.x.length - 1), a0 = Math.floor(i), f = i - a0, b0 = Math.min(a0 + 1, s.x.length - 1), q = k => lerp(s[k][a0], s[k][b0], f), k = s.amount / 100; m.stab = [q('x') * k, q('y') * k, q('r') * k, 1 + (s.zoom - 1) * k]; }
  return m;
}

// Края подложки: мягкость и сдвиг
const RF = c => [clamp((c?.soft ?? 50) / 200, .01, .5), -(c?.shift || 0) / 250, 0];
export class Compositor {
  constructor(canvas) { this.R = new GLR(canvas); this.cache = new Map(); this.scale = 1; this.q = 1; }
  forget(id) { const c = this.cache.get(id); if (c) { for (const k of ['tex', 'mt', 'at', 'pt']) if (c[k]) this.R.gl.deleteTexture(c[k]); this.cache.delete(id); } }
  slot(id) { let c = this.cache.get(id); if (!c) this.cache.set(id, c = {}); return c; }
  render(comp, t, o = {}) {
    const R = this.R; this.s = o.scale || 1; this.o = o; env.view = o.final ? null : o.view || null; env.lay = o.final ? null : o.lay || null; const bits = S.proj.bits || 8, hdr = bits > 8, deep = bits === 32 && R.f32; if (R.hdr !== hdr || R.deep !== deep) { R.hdr = hdr; R.deep = deep; for (const f of R.pool) { R.gl.deleteTexture(f.t); R.gl.deleteFramebuffer(f.fb); } R.pool = []; }
    const W = Math.round(comp.w * this.s), H = Math.round(comp.h * this.s);
    if (R.canvas.width !== W || R.canvas.height !== H) { R.canvas.width = W; R.canvas.height = H; }
    const f = this.comp(comp, t, o.alpha, 0); R.gl.disable(R.gl.BLEND);
    R.clear({ fb: null, w: W, h: H });
    if (o.ch || o.roi) R.draw(R.prog('view', HEAD + 'uniform float ch;uniform vec3 ra,rb;void main(){vec4 c=texture(tex,uv);vec2 q=vec2(uv.x,1.-uv.y);if(q.x<ra.x||q.y<ra.y||q.x>rb.x||q.y>rb.y){o=vec4(0.);return;}vec3 u=un(c);o=ch<.5?c:ch<1.5?vec4(vec3(c.r),1.):ch<2.5?vec4(vec3(c.g),1.):ch<3.5?vec4(vec3(c.b),1.):ch<4.5?vec4(vec3(c.a),1.):vec4(u,1.);}'), null, { tex: f, res: [W, H], ch: o.ch || 0, ra: o.roi ? [o.roi[0], o.roi[1], 0] : [0, 0, 0], rb: o.roi ? [o.roi[2], o.roi[3], 0] : [1, 1, 0] });
    else R.draw(R.prog('copy', HEAD + 'void main(){o=texture(tex,uv);}'), null, { tex: f, res: [W, H] }); R.free(f);
    if (this.cache.size > 160) for (const id of [...this.cache.keys()].slice(0, 60)) if (!S.comp.layers.some(l => l.id === id)) this.forget(id);
  }
  comp(comp, t, alpha, depth) {
    const R = this.R, s = this.s; let acc = R.fb(comp.w * s, comp.h * s);
    R.clear(acc, alpha || comp.bg === 'none' ? [0, 0, 0, 0] : [...hex2rgb(comp.bg), 1]);
    if (env.lay && !depth) { const l = comp.layers.find(x => x.id === env.lay.id); if (l) { const z = { ...l, d3: false, parent: null, matte: null, mb: 0, fx: env.lay.fx ? l.fx : [], ain: null, aout: null, aloop: null, stab: null }, f = this.layer(z, t, comp, layerMods(z, t, comp), cameraView(comp, t), 0, 0); if (f) { R.free(acc); return f; } } return acc; }
    const cams = cameraView(comp, t), solo = comp.layers.some(l => l.solo), vis = comp.layers.filter(l => l.on && !(l.guide && this.o.final) && !TYPES[l.type].nov && t >= l.in && t < l.out && (!solo || l.solo));
    const mattes = new Set(vis.filter(l => l.matte).map(l => l.matte.id)); let list = vis.filter(l => !mattes.has(l.id)).reverse();
    // подряд идущие 3D-слои сортируем по глубине
    for (let i = 0; i < list.length;) { if (!list[i].d3) { i++; continue; } let j = i; while (j < list.length && list[j].d3) j++; const part = list.slice(i, j).map((l, n) => { const w = M.mul(cams.cam.view, worldMatrix(l, t, comp)); return { l, z: w[14], n }; }).sort((a, b) => Math.abs(b.z - a.z) > .5 ? b.z - a.z : a.n - b.n); part.forEach((p, n) => list[i + n] = p.l); i = j; }
    const bt = beatAt(comp, t);
    for (const l of list) {
      const op = clamp(ev(l.p.op, t, comp, l, 'op') / 100), mod = layerMods(l, t, comp); if (op > .001 && mod.under?.length) { const z = { ...l, fx: [], masks: [] }, r = this.fx(acc, z, t, comp, { ...mod, fx: mod.under }, bt, cams); if (r && r !== acc) { R.free(acc); acc = r; } } if (op * mod.op <= .001) continue;
      let f, blend = l.blend;
      if (l.type === 'adjust') {
        f = this.fx(acc, l, t, comp, mod, bt, cams, true);
        const mk = this.maskTex(l, t, comp, comp.w, comp.h); // маска общего эффекта в координатах кадра
        const r = R.pass('adj', `uniform sampler2D t1,mk;uniform float op,hasM;void main(){float k=op;if(hasM>.5)k*=texture(mk,vec2(uv.x,1.-uv.y)).a;o=mix(texture(tex,uv),texture(t1,uv),k);}`, acc, { t1: f || acc, op: op * mod.op, hasM: mk ? 1 : 0, mk });
        if (f && f !== acc) R.free(f); R.free(acc); acc = r; continue;
      }
      if (l.adj) {  // обычный слой работает как корректирующий: эффекты видны там, где слой непрозрачен
        f = this.fx(acc, l, t, comp, mod, bt, cams, true); const z = { ...l, fx: [], adj: 0 }, a = this.layer(z, t, comp, { ...mod, fx: [] }, cams, bt, depth), r = R.pass('adj2', 'uniform sampler2D t1,t2;uniform float op;void main(){o=mix(texture(tex,uv),texture(t1,uv),texture(t2,uv).a*op);}', acc, { t1: f || acc, t2: a || acc, op: a ? op * mod.op : 0 });
        if (f && f !== acc) R.free(f); if (a) R.free(a); R.free(acc); acc = r; continue;
      }
      const pz = l.fx.find(x => x.on && x.type === 'postert'), pt = pz ? l.in + Math.floor((t - l.in) * ev(pz.p.fps, t, comp, l) + 1e-4) / ev(pz.p.fps, t, comp, l) : t; f = this.layer(l, pt, comp, pz ? layerMods(l, pt, comp) : mod, cams, bt, depth); if (!f) continue;
      if (l.matte) {
        const ml = comp.layers.find(x => x.id === l.matte.id);
        if (ml && t >= ml.in && t < ml.out) { const mf = this.layer(ml, t, comp, layerMods(ml, t, comp), cams, bt, depth); if (mf) { const r = R.pass('matte', `uniform sampler2D t1;uniform float mode;void main(){vec4 m=texture(t1,uv);float k=mode<1.5?m.a:lum(m.rgb);if(mode>.5&&mode<1.5||mode>2.5)k=1.-k;o=texture(tex,uv)*k;}`, f, { t1: mf, mode: l.matte.mode || 0 }); R.free(f, mf); f = r; } }
      }
      if (mod.back) { const z = { ...l, fx: [], masks: [] }, top = this.fx(acc, z, t, comp, { ...mod, fx: mod.back }, bt, cams), r = R.pass('over', 'uniform sampler2D t1;uniform float op;void main(){vec4 b=texture(t1,uv);vec4 a=mix(texture(tex,uv),texture(tex,uv)+vec4(0.),op);o=b+a*(1.-b.a);}', f, { t1: top, op: 1 }); if (top !== acc) R.free(top); R.free(acc, f); acc = r; continue; }
      const r = R.pass('blend', 'uniform sampler2D t1;uniform float mode,op,pt;' + BLEND_FS, acc, { t1: f, mode: blend, op: op * mod.op, pt: l.pt ? 1 : 0 }); R.free(acc, f); acc = r;
    }
    return acc;
  }
  layer(l, t, comp, mod, cams, bt, depth) {
    const R = this.R, gl = R.gl, s = this.s, T = TYPES[l.type]; let f;
    if (T.three) {
      const cv = render3D(l, t, comp, mod, cams, Math.round(comp.w * s), Math.round(comp.h * s)); if (!cv) return null;
      const c = this.slot(l.id); c.tex ||= R.tex(); R.upload(c.tex, cv, true); f = R.fb(comp.w * s, comp.h * s); gl.disable(gl.BLEND); R.draw(R.prog('copy', HEAD + 'void main(){o=texture(tex,uv);}'), f, { tex: c.tex, res: [f.w, f.h] });
    } else {
      let src = this.source(l, t, comp, depth); if (!src) return null; if (l.paint?.length) src = this.painted(l, src, t, comp);
      const LS = l.d3 && !env.lay ? lightsOf(comp, t) : [], mt3 = k => l.p[k] ? ev(l.p[k], t, comp, l, k) : EXTRA[k].def, lit = LS.length && mt3('mal') > .5;
      f = R.fb(comp.w * s, comp.h * s); R.clear(f); const p = lit ? R.prog('layerL', LIT_FS, VL) : R.prog('layer', LAYER_FS, VQ);
      const mask = this.maskTex(l, t, comp, src.w, src.h), am = l.cut ? ai.maskFor(this, l, t, comp) : null;
      const u = { tex: src.tex, flip: src.flip ? 1 : 0, sz: [src.w, src.h], op: 1, mask, hasM: mask ? 1 : 0, aim: am, hasA: am ? (l.cut.inv ? 2 : 1) : 0, rf: RF(l.cut), wgt: 1 };
      const mat = (tt, mm) => { let m = layerMVP(l, tt, comp, mm, cams); if (mm.stab) { const q = mm.stab; m = M.chain(m, M.t(q[0] * src.w, q[1] * src.h), M.rz(q[2]), M.s(q[3], q[3])); } return m; };
      if (lit) { // данные о свете для шейдера
        const W = worldMatrix(l, t, comp, mod), P = LS.filter(x => x.kind !== 2).slice(0, 6), F = fn => P.flatMap(fn), am = LS.filter(x => x.kind === 2).reduce((a, x) => a.map((v, i) => v + x.col[i] * x.pow), [0, 0, 0]), E = M.ap(M.inv(cams.cam.view), 0, 0, 0);
        Object.assign(u, { nrm: [W[8], W[9], W[10]], eye: E.slice(0, 3), amb: am, nl: P.length, mA: [mt3('mam') / 100, mt3('mdi') / 100, mt3('msp') / 100], mB: [2 + mt3('msh') * 1.6, mt3('mme') / 100, 0] }); if (P.length) Object.assign(u, { 'lp[0]': F(x => x.pos), 'ld[0]': F(x => x.dir), 'lc[0]': F(x => x.col.map(v => v * x.pow)), 'lk[0]': F(x => [x.kind, x.co, x.ci]), 'lf[0]': F(x => [x.fall, x.rad, x.dist]) });
      }
      const wm = (tt, mm) => lit ? { wm: worldMatrix(l, tt, comp, mm) } : null;
      gl.enable(gl.BLEND);
      const ec = l.fx.find(x => x.on && x.type === 'echo');
      if (ec) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const n = Math.round(ev(ec.p.n, t, comp, l)), dt = ev(ec.p.dt, t, comp, l), de = ev(ec.p.dec, t, comp, l) / 100; for (let i = n; i > 0; i--) { const tt = t - i * dt; if (tt < l.in) continue; const mm = layerMods(l, tt, comp); R.draw(p, f, { ...u, ...wm(tt, mm), mvp: mat(tt, mm), op: Math.pow(de, i) * mm.op }); } }
      const N = ((l.mb && comp.mb !== false) || mod.mb) && !this.o.fast ? comp.mbs || 14 : 1;
      if (N > 1) { gl.blendFunc(gl.ONE, gl.ONE); const sh = (comp.sh ?? 180) / 360 / comp.fps; for (let i = 0; i < N; i++) { const tt = clamp(t + (i / (N - 1) - .5) * sh, l.in, l.out - 1e-4); const mm = layerMods(l, tt, comp); R.draw(p, f, { ...u, ...wm(tt, mm), mvp: mat(tt, mm), wgt: 1 / N }); } }
      else { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); R.draw(p, f, { ...u, ...wm(t, mod), mvp: mat(t, mod) }); }
      if (LS.some(x => x.shadow) && mt3('mas') > .5 && !this.o.fast && comp.r3 !== 'draft' && !this.inSh) this.shadows(f, l, LS, t, comp, mod, mat(t, mod), src, depth);
      gl.disable(gl.BLEND); if (src.free) R.free(src.free);
    }
    const r = this.fx(f, l, t, comp, mod, bt, cams); if (r && r !== f) { R.free(f); f = r; }
    const D = cams.cam.dof; if (D && l.d3 && comp.r3 !== 'draft' && !this.inSh) { const z = M.mul(cams.cam.view, worldMatrix(l, t, comp, mod))[14], rad = Math.min(150, D.aper / 2 * Math.abs(z - D.foc) / Math.max(1, z) * D.k); if (z > 1 && rad > .6) { const d = FXDEF.lblur, o = { r: rad, hl: D.hl, n: D.n, rot: 0 }, g = R.fb(f.w, f.h); gl.disable(gl.BLEND); R.draw(R.prog('fx_lblur', fxSource(d)), g, { time: t, S: s, beat: 0, ctr: [.5, .5], dur: 1, p_r: o.r, p_hl: o.hl, p_n: o.n, p_rot: 0, tex: f, res: [f.w, f.h] }); R.free(f); f = g; } }
    return f;
  }
  // Тени от других 3D-слоев на этом слое
  shadows(f, l, LS, t, comp, mod, mvp, src, depth) {
    const R = this.R, gl = R.gl, A = LS.filter(x => x.kind !== 2), sum = A.reduce((s, x) => s + x.pow, 0) || 1, wm = worldMatrix(l, t, comp, mod), pr = R.prog('shadow', SHADOW_FS, VL); this.inSh = true;
    try {
      for (const c of comp.layers) {
        if (c === l || c.id === l.id || !c.d3 || !c.on || t < c.in || t >= c.out || !(c.p.mcs && ev(c.p.mcs, t, comp, c, 'mcs') > .5)) continue;
        const T = TYPES[c.type], cw = worldMatrix(c, t, comp, layerMods(c, t, comp)), op = clamp(ev(c.p.op, t, comp, c, 'op') / 100); if (op < .01) continue;
        let cs = null; if (!T.three) { cs = this.source(c, t, comp, depth + 1); if (!cs) continue; } const mk = cs && this.maskTex(c, t, comp, cs.w, cs.h), am = cs && c.cut ? ai.maskFor(this, c, t, comp) : null;
        for (const x of A) {
          if (!x.shadow) continue; let u = { mvp, wm, sz: [src.w, src.h], dk: x.dark * op * x.pow / sum, dif: x.soft, tr: c.p.mlt ? ev(c.p.mlt, t, comp, c, 'mlt') / 100 : 0, kind: x.kind, lpos: x.pos, ldir: x.dir };
          if (cs) Object.assign(u, { tex: cs.tex, flip: cs.flip ? 1 : 0, csz: [cs.w, cs.h], mask: mk, hasM: mk ? 1 : 0, aim: am, hasA: am ? (c.cut.inv ? 2 : 1) : 0, rf: RF(c.cut), ci: M.inv(cw), three: 0 });
          else { // модель или объемный текст: силуэт, каким его видит источник света
            const sz = ev(c.p.size, t, comp, c, 'size') * (c.type === 'text3d' ? Math.max(1.2, String(ev(c.p.txt, t, comp, c)).length * .8) : 1.8), P = [cw[12], cw[13], cw[14]], from = x.kind === 1 ? P.map((v, i) => v - x.dir[i] * sz * 6) : x.pos, d = P.map((v, i) => v - from[i]), dist = Math.hypot(...d) || 1, z = d.map(v => v / dist);
            let X = [z[2], 0, -z[0]]; const n = Math.hypot(...X); X = n < 1e-3 ? [1, 0, 0] : X.map(v => v / n); const Y = [z[1] * X[2] - z[2] * X[1], z[2] * X[0] - z[0] * X[2], z[0] * X[1] - z[1] * X[0]], w = [...X, 0, ...Y, 0, ...z, 0, ...from, 1], fl = dist * Math.min(comp.w, comp.h) / sz, cam = { view: M.inv(w), f: fl, world: w }, W = 640, H = Math.round(640 * comp.h / comp.w);
            const cv = render3D(c, t, comp, layerMods(c, t, comp), { cam, def: cam }, W, H, true); if (!cv) continue; const k = this.slot('sh' + c.id + x.id); k.tex ||= R.tex(); R.upload(k.tex, cv, false); Object.assign(u, { tex: k.tex, flip: 1, csz: [sz * comp.w / Math.min(comp.w, comp.h), sz * comp.h / Math.min(comp.w, comp.h)], hasM: 0, hasA: 0, ci: M.mul(projMatrix(comp, cam), M.id()), three: 1, far: dist });
          }
          gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR); R.draw(pr, f, u);
        }
        if (cs?.free) R.free(cs.free);
      }
    } finally { this.inSh = false; }
  }
  // Мазки кисти, штампа и ластика поверх исходника слоя
  painted(l, src, t, comp) {
    const on = l.paint.filter(s => s.on !== false && t >= s.t0 - 1e-4 && t < s.t1 - 1e-4 && s.pts.length); if (!on.length) return src; const R = this.R, gl = R.gl, k = Math.min(1, 1920 / Math.max(src.w, src.h));
    let cur = R.fb(Math.max(2, src.w * k), Math.max(2, src.h * k)); gl.disable(gl.BLEND); R.draw(R.prog('pnt0', HEAD + 'uniform float flip;void main(){o=texture(tex,vec2(uv.x,flip>.5?uv.y:1.-uv.y));}'), cur, { tex: src.tex, flip: src.flip ? 1 : 0, res: [cur.w, cur.h] }); if (src.free) R.free(src.free);
    for (const s of on) {
      const v = {}; for (const q in s.p) v[q] = ev(s.p[q], t, comp, l, s.id + q); const c = this.slot('ps' + s.id), key = [v.s, v.e, v.size, v.hard, cur.w, cur.h, s.pts.length, s.ver || 0].join();
      if (c.key !== key) { c.key = key; c.tex ||= R.tex(); R.upload(c.tex, strokeMask(s.pts, v, cur.w, cur.h, k)); }
      const n = R.pass('pnt', 'uniform sampler2D mk;uniform float kind,op;uniform vec2 off;void main(){vec4 c=texture(tex,uv);float m=texture(mk,uv).a*op;o=kind<.5?mix(c,vec4(p_col,1.),m):kind<1.5?c*(1.-m):mix(c,T(uv+off),m);}', cur, { mk: c.tex, kind: { brush: 0, erase: 1, clone: 2 }[s.kind], op: v.op / 100, off: [v.dx * k / cur.w, v.dy * k / cur.h], p_col: hex2rgb(v.col) }); R.free(cur); cur = n;
    }
    return { tex: cur, w: src.w, h: src.h, flip: true, free: cur };
  }
  fx(f, l, t, comp, mod, bt, cams, keep) {
    const R = this.R; let cur = f, ctr = [.5, .5];
    if ((!l.fx.length || l.fxOff) && !mod.fx.length) return null;
    const c = toComp(layerMVP(l, t, comp, mod, cams), comp, 0, 0); if (Number.isFinite(c[0])) ctr = [c[0] / comp.w, 1 - c[1] / comp.h];
    const run = (type, vals) => {
      const d = FXDEF[type]; if (!d || d.draw) return; const u = { time: t - l.in + 1e-4, S: this.s, beat: bt, ctr, dur: l.out - l.in };
      for (const p of d.params) { const v = vals(p); u['p_' + p.k] = p.type === 'col' ? hex2rgb(v) : v; }
      const v = {}; for (const p of d.params) v[p.k] = vals(p);
      let r; if (d.run) r = d.run({ R, tex: cur, u, v, lt: id => this.other(id, l, t, comp, cams, bt) }); else { r = R.fb(cur.w, cur.h); R.gl.disable(R.gl.BLEND); R.draw(R.prog('fx_' + type, fxSource(d)), r, { ...u, tex: cur, res: [cur.w, cur.h] }); }
      if (r && r !== cur) { if (cur !== f) R.free(cur); cur = r; }
    };
    if (!l.fxOff) for (const x of l.fx) if (x.on) run(x.type, p => ev(x.p[p.k] ?? p.def, t, comp, l, x.id + p.k));
    for (const [type, v] of mod.fx) run(type, p => v[p.k] ?? p.def);
    return cur;
  }
  other(id, l, t, comp, cams, bt) {  // картинка другого слоя для эффектов, которым нужна карта
    const q = comp.layers.find(x => x.id === id), busy = this.busy ||= new Set(); if (!q || q === l || busy.has(q.id) || TYPES[q.type].nov || q.type === 'adjust' || t < q.in || t >= q.out) return null;
    busy.add(q.id); try { return this.layer(q, t, comp, layerMods(q, t, comp), cams, bt, 5); } finally { busy.delete(q.id); }
  }
  maskTex(l, t, comp, w, h) {
    const pm = l.type === 'text' && l.p.pm ? Math.round(ev(l.p.pm, t, comp, l)) - 1 : -1, ms = l.masks.filter((m, i) => m.on !== false && m.mode !== 'rem' && m.mode !== 'none' && i !== pm); if (!ms.length) return null;
    const c = this.slot(l.id), k = Math.min(1, 1024 / Math.max(w, h)), vals = ms.map(m => [ev(m.path, t, comp, l), m.mode, ev(m.feather, t, comp, l), m.inv ? 1 : 0, m.smooth ? 1 : 0, m.op == null ? 100 : ev(m.op, t, comp, l), ev(m.exp, t, comp, l)]), key = JSON.stringify(vals) + w + 'x' + h;
    if (c.mk !== key) { c.mk = key; c.mt ||= this.R.tex(); this.R.upload(c.mt, drawMask(vals, w, h, k)); } return c.mt;
  }
  source(l, t, comp, depth) {
    const R = this.R, c = this.slot(l.id);
    if (l.q === 2 && !this.o.final) { const [w, h] = env.size(l, t, comp), q = this.slot('wire' + l.id), key = w + 'x' + h; if (q.key !== key) { q.key = key; const cv = document.createElement('canvas'), k = Math.min(1, 800 / Math.max(w, h)); cv.width = Math.max(2, w * k); cv.height = Math.max(2, h * k); const g = cv.getContext('2d'); g.strokeStyle = '#bbb'; g.lineWidth = 2; g.strokeRect(1, 1, cv.width - 2, cv.height - 2); g.beginPath(); g.moveTo(0, 0); g.lineTo(cv.width, cv.height); g.moveTo(cv.width, 0); g.lineTo(0, cv.height); g.stroke(); q.tex ||= R.tex(); R.upload(q.tex, cv); } return { tex: q.tex, w, h, flip: true }; }
    if (l.type === 'comp') { const k = S.proj.comps[l.comp]; if (!k || depth > 6) return null; const st = srcTime(l, t, comp); if (st < 0 || st > k.dur) return null; const s0 = this.s, eV = env.view, eL = env.lay; env.view = env.lay = null; if (l.raster && !this.o.fast) this.s = Math.min(4, s0 * Math.max(1, Math.abs(ev(l.p.sx, t, comp, l, 'sx')) / 100), 4096 / Math.max(k.w, k.h)); if (l.q === 1 && !this.o.final) this.s = s0 * .5; const f = this.comp(k, st, k.bg === 'none' || l.clear, depth + 1); this.s = s0; env.view = eV; env.lay = eL; return { tex: f, w: k.w, h: k.h, flip: false, free: f }; }
    if (l.type === 'vfx') {
      const g = VFX[l.gen]; if (!g) return null; const v = {}; for (const d of paramDefs(l)) v[d.k] = ev(l.p[d.k], t, comp, l, d.k);
      const k = Math.min(1, 1600 / Math.max(v.w, v.h) / this.s), f = R.fb(v.w * this.s * k, v.h * this.s * k), u = { time: (t - l.start) * v.spd / 100 + (g.dur ? 0 : 3), S: this.s * k, res: [f.w, f.h], beat: beatAt(comp, t) };
      for (const d of paramDefs(l)) u['p_' + d.k] = d.type === 'col' ? hex2rgb(v[d.k]) : v[d.k];
      R.gl.disable(R.gl.BLEND); R.draw(R.prog('vfx_' + l.gen, vfxSource(g)), f, u); return { tex: f, w: v.w, h: v.h, flip: false, free: f };
    }
    if (l.type === 'video' || l.type === 'image') {
      const m = S.proj.media[l.media]; if (!m) return null; const e = l.type === 'video' ? media.frame(l) : media.image(l.media); if (!e) return c.tex && c.w ? this.removed(l, t, comp, c, m) : null;
      const st = l.type === 'video' ? (e.codecKey ?? e.currentTime) : 0; c.tex ||= R.tex(); const blend = l.type === 'video' && l.fbl && comp.fbl !== false && !l.rem?.on, now = blend ? srcTime(l, t, comp) : 0;
      if (blend && c.st !== st && c.w) { [c.tex, c.old] = [c.old || R.tex(), c.tex]; c.ot = c.nt; c.nt = now; }
      if (c.st !== st || c.src !== (e.src || 1) || !c.w) { try { R.upload(c.tex, e); c.st = st; c.src = e.src || 1; c.w = m.w; } catch (x) { if (!c.w) return null; } }
      if (blend && c.old && c.ot != null) { const step = Math.abs(c.nt - c.ot), k = clamp(Math.abs(now - c.nt) / Math.max(1e-3, step)); if (step > 1e-3 && step < .25 && k < .999) { const f = R.fb(Math.min(m.w, 1920), Math.round(Math.min(m.w, 1920) * m.h / m.w)); R.gl.disable(R.gl.BLEND); R.draw(R.prog('fblend', HEAD + 'uniform sampler2D t1;uniform float k;void main(){o=mix(texture(t1,uv),texture(tex,uv),k);}'), f, { tex: c.tex, t1: c.old, k, res: [f.w, f.h] }); return { tex: f, w: m.w, h: m.h, flip: true, free: f }; } }
      return this.removed(l, t, comp, c, m);
    }
    // всё, что рисуется на 2D-холсте
    const sc = Math.max(Math.abs(ev(l.p.sx, t, comp, l, 'sx')), Math.abs(ev(l.p.sy, t, comp, l, 'sy'))) / 100, rs = l.q === 1 && !this.o.final ? .3 : clamp(Math.ceil(this.s * sc * 4) / 4, .25, l.raster ? 10 : 3);
    const d = drawSource(l, t, comp, rs, this.R.maxTex, c.key); if (!d) return null;
    if (!d.same) { c.tex ||= R.tex(); R.upload(c.tex, d.canvas); c.key = d.key; c.w = d.w; c.h = d.h; }
    return { tex: c.tex, w: c.w, h: c.h, flip: true };
  }
  // «Убрать объект»: закрасить область чистым фоном или соседними пикселями
  removed(l, t, comp, c, m) {
    const base = { tex: c.tex, w: m.w, h: m.h, flip: true }, r = l.rem; if (!r || !r.on) return base;
    const R = this.R, gl = R.gl, ms = l.masks.filter(x => x.mode === 'rem' && x.on !== false); let mt = null, inv = 0;
    if (r.who === 'mask') { if (!ms.length) return base; const vals = ms.map(x => [ev(x.path, t, comp, l), 'add', ev(x.feather, t, comp, l), 0, x.smooth ? 1 : 0, 100]), key = JSON.stringify(vals); if (c.rk !== key) { c.rk = key; c.pt ||= R.tex(); R.upload(c.pt, drawMask(vals, m.w, m.h, Math.min(1, 1024 / Math.max(m.w, m.h)))); } mt = c.pt; }
    else mt = ai.maskFor(this, l, t, comp, r);
    if (!mt) return base;
    const k = Math.min(1, 1920 / Math.max(m.w, m.h)), hole = { w: Math.round(m.w * k), h: Math.round(m.h * k) };
    const A = `uniform sampler2D mk;uniform float al,gr;float H(vec2 u){float m=0.;for(int i=0;i<12;i++){float a=float(i)*.5236;vec2 q=u+vec2(cos(a),sin(a))*gr/res;vec4 x=texture(mk,q);m=max(m,al>.5?x.a:x.r);q=u+vec2(cos(a),sin(a))*gr*.5/res;x=texture(mk,q);m=max(m,al>.5?x.a:x.r);}return smoothstep(.2,.6,m);}`;
    const u = { mk: mt, al: r.who === 'mask' ? 1 : 0, gr: (r.grow || 0) * k, tex: c.tex }, plate = r.mode === 'plate' && r.plate && media.image(r.plate);
    if (plate) { const pc = this.slot('pl' + r.plate); if (!pc.tex) { pc.tex = R.tex(); R.upload(pc.tex, plate); } const f = R.fb(hole.w, hole.h); gl.disable(gl.BLEND); R.draw(R.prog('rem_plate', HEAD + A + 'uniform sampler2D pl;void main(){o=mix(texture(tex,uv),texture(pl,uv),H(uv));}'), f, { ...u, pl: pc.tex, res: [f.w, f.h] }); return { ...base, tex: f, flip: true, free: f }; }
    const a = R.fb(512, Math.max(2, Math.round(512 * m.h / m.w))); gl.disable(gl.BLEND);
    R.draw(R.prog('rem_hole', HEAD + A + 'void main(){o=vec4(texture(tex,uv).rgb,1.)*(1.-H(uv));}'), a, { ...u, gr: u.gr * a.w / hole.w, res: [a.w, a.h] });
    gl.bindTexture(gl.TEXTURE_2D, a.t); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const f = R.fb(hole.w, hole.h);
    R.draw(R.prog('rem_fill', HEAD + A + `uniform sampler2D ho;void main(){vec4 s=vec4(0.);for(float l=0.;l<9.;l+=.5){vec4 c=textureLod(ho,uv,l);s+=c*(1.-s.a)*smoothstep(0.,.6,c.a);if(s.a>.985)break;}vec3 c=s.rgb/max(s.a,.001);c+=(h2(uv*res+time)-.5)*.025;o=mix(texture(tex,uv),vec4(c,1.),H(uv));}`), f, { ...u, ho: a.t, res: [f.w, f.h], time: t });
    gl.bindTexture(gl.TEXTURE_2D, a.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); R.free(a); return { ...base, tex: f, free: f };
  }
}
let scv;
function strokeMask(pts, v, W, H, k) {
  scv ||= document.createElement('canvas'); scv.width = W; scv.height = H; const g = scv.getContext('2d'), a = Math.min(v.s, v.e) / 100, b = Math.max(v.s, v.e) / 100; if (b <= a) return scv; g.setTransform(k, 0, 0, k, W / 2, H / 2);
  const soft = (1 - v.hard / 100) * v.size * .3; if (soft > .3) g.filter = `blur(${soft * k}px)`; g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = g.lineJoin = 'round'; g.lineWidth = Math.max(.5, v.size - soft * 1.6);
  if (pts.length < 2) { g.beginPath(); g.arc(pts[0][0], pts[0][1], g.lineWidth / 2, 0, 7); g.fill(); return scv; }
  const w = walker(pts), n = Math.max(2, Math.min(1500, Math.ceil(w.len * (b - a) / 3))); g.beginPath(); for (let i = 0; i <= n; i++) { const p = w.at(w.len * (a + (b - a) * i / n)); i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); } g.stroke(); return scv;
}
let mcv;
export function drawMask(vals, w, h, k) {
  mcv ||= document.createElement('canvas'); const W = mcv.width = Math.max(2, Math.round(w * k)), H = mcv.height = Math.max(2, Math.round(h * k)), g = mcv.getContext('2d');
  let first = true;
  for (const [pts, mode, fe, inv, smooth, op, ex] of vals) {
    if (!pts || pts.length < 2) continue;
    const c = document.createElement('canvas'); c.width = W; c.height = H; const q = c.getContext('2d'); q.setTransform(k, 0, 0, k, W / 2, H / 2); if (fe) q.filter = `blur(${fe * k}px)`; q.fillStyle = '#fff'; q.globalAlpha = op / 100; pathPts(q, pts, smooth, true); q.fill(); if (ex) { q.lineWidth = Math.abs(ex) * 2; q.lineJoin = 'round'; q.strokeStyle = '#fff'; if (ex < 0) { q.globalCompositeOperation = 'destination-out'; q.globalAlpha = 1; } q.stroke(); q.globalCompositeOperation = 'source-over'; }
    q.filter = 'none'; if (inv) { q.setTransform(1, 0, 0, 1, 0, 0); q.globalAlpha = 1; q.globalCompositeOperation = 'source-out'; q.fillRect(0, 0, W, H); }
    if (first && mode === 'sub') { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); }
    g.globalCompositeOperation = first && mode !== 'sub' ? 'source-over' : mode === 'sub' ? 'destination-out' : mode === 'int' ? 'destination-in' : mode === 'dif' ? 'xor' : 'source-over'; g.drawImage(c, 0, 0); first = false;
  }
  return mcv;
}
export function pathPts(q, p, smooth, close) {
  q.beginPath(); const n = p.length;
  if (!smooth || n < 3) { p.forEach((a, i) => i ? q.lineTo(a[0], a[1]) : q.moveTo(a[0], a[1])); if (close) q.closePath(); return; }
  const at = i => close ? p[(i + n) % n] : p[clamp(i, 0, n - 1)]; q.moveTo(p[0][0], p[0][1]);
  for (let i = 0; i < (close ? n : n - 1); i++) { const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2); q.bezierCurveTo(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6, c[0], c[1]); }
  if (close) q.closePath();
}
