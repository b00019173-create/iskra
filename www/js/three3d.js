// 3D-слои: текст, фигуры, модели GLB, свет
import * as THREE from 'three';
import { GLTFLoader } from '../lib/three/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../lib/three/environments/RoomEnvironment.js';
import * as opentype from '../lib/opentype.mjs';
import { M, clamp } from './util.js';
import { S, ev, worldMatrix, paramDefs, FONTS, changed, lightsOf } from './model.js';
import { media } from './media.js';

let R, scene, cam, root, envTex; const objs = new Map(), fonts = new Map();
const C = [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1];  // наши координаты ↔ three
function init() {
  R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); R.setClearColor(0, 0); R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = false;
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(40, 1, 1, 50000); cam.matrixAutoUpdate = false; root = new THREE.Group(); scene.add(root);
  const pm = new THREE.PMREMGenerator(R); envTex = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environment = envTex;
}
export const pending = new Set();
function wait(p) { pending.add(p); p.finally(() => { pending.delete(p); changed('view'); }); }
function getFont(i) {
  const uf = i >= 1000 && S.proj.fonts?.[i - 1000], n = uf?.m ? uf.fam : FONTS[i] || FONTS[1]; let f = fonts.get(n); if (f) return f.font;
  f = {}; fonts.set(n, f); wait((uf?.m ? media.arrayBuffer(uf.m) : fetch(`fonts/${n}.ttf`).then(r => r.arrayBuffer())).then(b => { f.font = opentype.parse(b); }).catch(e => console.error(e))); return null;
}
function textGeo(v) {
  const f = getFont(Math.round(v.font)); if (!f) return null; const group = []; const lines = String(v.txt).split('\n'); let y = 0;
  const shapes = [];
  for (const ln of lines) {
    const p = f.getPath(ln, 0, y, v.size), w = f.getAdvanceWidth(ln, v.size), sp = new THREE.ShapePath(); y += v.size * 1.15;
    for (const c of p.commands) { const X = a => a - w / 2; if (c.type === 'M') sp.moveTo(X(c.x), -c.y); else if (c.type === 'L') sp.lineTo(X(c.x), -c.y); else if (c.type === 'Q') sp.quadraticCurveTo(X(c.x1), -c.y1, X(c.x), -c.y); else if (c.type === 'C') sp.bezierCurveTo(X(c.x1), -c.y1, X(c.x2), -c.y2, X(c.x), -c.y); }
    shapes.push(...sp.toShapes());
  }
  if (!shapes.length) return null;
  const g = new THREE.ExtrudeGeometry(shapes, { depth: v.depth, bevelEnabled: v.bevel > 0, bevelThickness: v.bevel, bevelSize: v.bevel * .6, bevelSegments: 3, curveSegments: 8 }); g.computeBoundingBox(); const b = g.boundingBox; g.translate(0, -(b.max.y + b.min.y) / 2, -(b.max.z + b.min.z) / 2); return g;
}
function shapeGeo(v) {
  const s = v.size, r = s / 2;
  switch (Math.round(v.kind)) {
    case 1: return new THREE.SphereGeometry(r, 64, 40); case 2: return new THREE.CylinderGeometry(r * .7, r * .7, s, 64); case 3: return new THREE.ConeGeometry(r * .8, s, 64); case 4: return new THREE.TorusGeometry(r * .72, r * .26, 32, 96);
    case 5: return new THREE.TorusKnotGeometry(r * .6, r * .2, 180, 24); case 6: { const g = new THREE.OctahedronGeometry(r, 0); g.scale(.7, 1, .7); return g; } case 7: { const g = new THREE.CylinderGeometry(r, r, s * .1, 72); g.rotateX(Math.PI / 2); return g; }
    default: return new THREE.BoxGeometry(s * .8, s * .8, s * .8);
  }
}
let shTex; function shadowPlane() { if (!shTex) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(0,0,0,1)'); q.addColorStop(.5, 'rgba(0,0,0,.55)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); shTex = new THREE.CanvasTexture(c); } const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.renderOrder = -1; return m; }
// Модель .obj: вершины, нормали, координаты текстуры, грани; цвета материалов из файла .mtl не читаются
function parseObj(txt) {
  const V = [], N = [], U = [], g = new THREE.Group(); let pos = [], nor = [], uvs = [], hasN = true; const flush = () => { if (!pos.length) return; const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); if (hasN) b.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else b.computeVertexNormals(); g.add(new THREE.Mesh(b, new THREE.MeshStandardMaterial({ color: 0xb8b8b8, roughness: .45, metalness: .2, side: THREE.DoubleSide }))); pos = []; nor = []; uvs = []; hasN = true; };
  for (const ln of txt.split('\n')) { const a = ln.trim().split(/\s+/); switch (a[0]) { case 'v': V.push([+a[1], +a[2], +a[3]]); break; case 'vn': N.push([+a[1], +a[2], +a[3]]); break; case 'vt': U.push([+a[1], +a[2] || 0]); break; case 'o': case 'g': case 'usemtl': flush(); break; case 'f': { const f = a.slice(1).map(s => s.split('/').map((x, i) => { const n = parseInt(x); return Number.isFinite(n) ? (n < 0 ? [V, U, N][i].length + n : n - 1) : -1; })); for (let i = 1; i < f.length - 1; i++) for (const q of [f[0], f[i], f[i + 1]]) { pos.push(...(V[q[0]] || [0, 0, 0])); uvs.push(...(U[q[1]] || [0, 0])); const n = N[q[2]]; if (n) nor.push(...n); else { hasN = false; nor.push(0, 0, 1); } } } } }
  flush(); if (!g.children.length) throw Error('в файле .obj нет граней'); return g;
}
const gltfs = new Map();
function loadModel(id) {
  let g = gltfs.get(id); if (g) return g; g = {}; gltfs.set(id, g);
  wait(media.arrayBuffer(id).then(b => /\.obj$/i.test(S.proj.media[id]?.name || '') ? { scene: parseObj(new TextDecoder().decode(b)), animations: [] } : new Promise((ok, no) => new GLTFLoader().parse(b, '', ok, no))).then(r => { const bx = new THREE.Box3().setFromObject(r.scene), c = bx.getCenter(new THREE.Vector3()), s = bx.getSize(new THREE.Vector3()); g.k = 1 / Math.max(s.x, s.y, s.z, 1e-6); g.size = s; r.scene.position.sub(c); const w = new THREE.Group(); w.add(r.scene); g.obj = w; g.clips = r.animations; g.mixer = new THREE.AnimationMixer(r.scene); }).catch(e => { g.err = 1; console.error('Модель:', e); })); return g;
}
export function render3D(l, t, comp, mod, cams, W, H, sil) {
  if (!R) init(); const v = {}; for (const d of paramDefs(l)) v[d.k] = ev(l.p[d.k], t, comp, l, d.k);
  let o = objs.get(l.id); if (!o) { o = { g: new THREE.Group() }; o.g.matrixAutoUpdate = false; objs.set(l.id, o); }
  if (l.type === 'model') { const m = loadModel(l.media); if (!m.obj) return null; if (o.m !== m) { o.g.clear(); o.g.add(m.obj); o.sh = shadowPlane(); o.g.add(o.sh); o.m = m; } if (m.obj.parent !== o.g) o.g.add(m.obj); m.obj.scale.setScalar(m.k * v.size); const c = m.clips[Math.round(v.clip)]; if (c) { const a = m.mixer.clipAction(c); if (m.cur !== c) { m.mixer.stopAllAction(); a.play(); m.cur = c; } a.play(); m.mixer.setTime(Math.max(0, (t - l.start) * v.aspd / 100) % Math.max(c.duration, .01)); } o.hh = m.size.y * m.k * v.size / 2; o.sw = Math.max(m.size.x, m.size.z) * m.k * v.size; }
  else {
    const key = l.type === 'text3d' ? JSON.stringify([v.txt, v.font, v.size, v.depth, v.bevel]) : v.kind + '|' + v.size;
    if (o.key !== key) { const ge = l.type === 'text3d' ? textGeo(v) : shapeGeo(v); if (!ge) return null; if (!o.mesh) { o.mesh = new THREE.Mesh(ge, new THREE.MeshPhysicalMaterial({ clearcoat: .3 })); o.sh = shadowPlane(); o.g.add(o.mesh, o.sh); } else { o.mesh.geometry.dispose(); o.mesh.geometry = ge; } o.key = key; ge.computeBoundingBox(); const b = ge.boundingBox; o.hh = (b.max.y - b.min.y) / 2; o.sw = (b.max.x - b.min.x); }
    const m = o.mesh.material; m.color.set(v.color); m.metalness = v.metal / 100; m.roughness = v.rough / 100; m.emissive.set(v.color); m.emissiveIntensity = v.emis / 100; m.flatShading = l.type === 'shape3d' && Math.round(v.kind) === 6; if (m.flatShading !== o.fs) { o.fs = m.flatShading; m.needsUpdate = true; }
  }
  if (o.sh) { o.sh.visible = v.shadow > 0 && !sil; o.sh.material.opacity = v.shadow / 100; o.sh.position.y = -o.hh * 1.01; o.sh.scale.set(o.sw * 1.35, Math.max(o.sw * .7, v.depth || 0) * 1.1, 1); }
  root.clear(); root.add(o.g); o.g.matrix.fromArray(M.chain(C, worldMatrix(l, t, comp, mod), C)); o.g.matrixWorldNeedsUpdate = true;
  // свет
  const lights = lightsOf(comp, t); scene.environmentIntensity = lights.length ? .25 : .45;
  if (!lights.length) { const a = new THREE.DirectionalLight(0xffffff, 1.5); a.position.set(comp.w * .9, comp.h * .6, 1400); a.target.position.set(comp.w / 2, -comp.h / 2, 0); root.add(a, a.target); }
  for (const x of lights) {
    const pos = [x.pos[0], -x.pos[1], -x.pos[2]], to = [0, 1, 2].map(i => x.pos[i] + x.dir[i] * 1000), k = x.kind; let pw = x.pow, L; if (x.fall && k !== 1 && k !== 2) { const w = worldMatrix(l, t, comp, mod), d = Math.hypot(w[12] - x.pos[0], w[13] - x.pos[1], w[14] - x.pos[2]); pw *= x.fall === 2 ? (d < x.rad ? 1 : x.rad * x.rad / (d * d)) : clamp(1 - (d - x.rad) / Math.max(1, x.dist)); }
    if (k === 2) L = new THREE.AmbientLight(x.hex, pw * 1.6); else if (k === 1) L = new THREE.DirectionalLight(x.hex, pw * 3); else if (k === 3) L = new THREE.SpotLight(x.hex, pw * 12, 0, Math.min(1.5, x.half), x.conf, .12); else L = new THREE.PointLight(x.hex, pw * 9, 0, .12); if (L.target) { L.target.position.set(to[0], -to[1], -to[2]); root.add(L.target); } L.position.set(...pos); root.add(L);
  }
  const c = cams.cam; cam.fov = 2 * Math.atan(comp.h / 2 / c.f) * 180 / Math.PI; cam.aspect = comp.w / comp.h; cam.near = 5; cam.far = 60000; cam.updateProjectionMatrix();
  cam.matrix.fromArray(M.chain(C, M.inv(c.view), C)); cam.matrixWorldNeedsUpdate = true; R.setPixelRatio(1); const sz = R.getSize(new THREE.Vector2()); if (sz.x !== W || sz.y !== H) R.setSize(W, H, false);
  R.render(scene, cam); return R.domElement;
}
export const threeInfo = () => ({ clips: id => gltfs.get(id)?.clips?.map(c => c.name) || [] });
