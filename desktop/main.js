// Оболочка «Искры» для Windows
// Управление командами: Искра.exe --script файл.js [--keep]  — выполнить сценарий (Studio.*) в скрытом окне и выйти
const { app, BrowserWindow, protocol, ipcMain, dialog, shell, Menu, clipboard } = require('electron');
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const WWW = path.join(__dirname, 'www'), FF = path.join(process.resourcesPath, 'ffmpeg', 'ffmpeg.exe');
const arg = n => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : null; }, script = arg('script');
if (arg('profile')) app.setPath('userData', path.resolve(arg('profile'))); else app.setPath('userData', path.join(app.getPath('appData'), 'Iskra'));
for (const [k, v] of [['autoplay-policy', 'no-user-gesture-required'], ['disable-renderer-backgrounding'], ['disable-background-timer-throttling'], ['force_high_performance_gpu'], ['disable-features', 'CalculateNativeWinOcclusion']]) app.commandLine.appendSwitch(k, v);
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', wasm: 'application/wasm', ttf: 'font/ttf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac' };
function body(st) { let closed = false; return new ReadableStream({ start(c) { st.on('data', d => { if (closed) return; c.enqueue(new Uint8Array(d)); if (c.desiredSize <= 0) st.pause(); }); st.on('end', () => { if (!closed) { closed = true; c.close(); } }); st.on('error', e => { if (!closed) { closed = true; c.error(e); } }); }, pull() { st.resume(); }, cancel() { closed = true; st.destroy(); } }, { highWaterMark: 4 }); }
async function serve(req) {
  const u = new URL(req.url); let f;
  if (u.pathname === '/__media') { f = u.searchParams.get('p'); if (!f || !path.isAbsolute(f) || f.startsWith('\\\\')) return new Response('', { status: 403 }); }
  else { f = path.normalize(path.join(WWW, decodeURIComponent(u.pathname))); if (!f.startsWith(WWW + path.sep)) return new Response('', { status: 403 }); }
  let s; try { s = await fs.promises.stat(f); if (!s.isFile()) throw 0; } catch (e) { return new Response('', { status: 404 }); }
  const h = { 'Content-Type': MIME[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' }, r = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (r && s.size) { let a = r[1] ? +r[1] : Math.max(0, s.size - +r[2]), b = r[1] && r[2] ? Math.min(+r[2], s.size - 1) : s.size - 1; if (a >= s.size) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${s.size}` } }); return new Response(body(fs.createReadStream(f, { start: a, end: b, highWaterMark: 1 << 18 })), { status: 206, headers: { ...h, 'Content-Range': `bytes ${a}-${b}/${s.size}`, 'Content-Length': String(b - a + 1) } }); }
  return new Response(body(fs.createReadStream(f, { highWaterMark: 1 << 18 })), { headers: { ...h, 'Content-Length': String(s.size) } });
}
let win; const files = new Map(), temps = new Set(); let fid = 0;
const ff = a => new Promise((ok, no) => { const p = spawn(FF, ['-hide_banner', '-loglevel', 'error', '-y', ...a], { windowsHide: true }); let e = ''; p.stderr.on('data', d => e += d); p.on('error', no); p.on('close', c => c ? no(Error('Не удалось обработать файл: ' + e.slice(-300))) : ok()); });
const dataDir = () => { const d = path.join(app.getPath('userData'), 'files'); fs.mkdirSync(d, { recursive: true }); return d; };
const uniq = (n, x) => path.join(dataDir(), path.basename(n).replace(/\.[^.]*$/, '').replace(/[<>:"/\\|?*]/g, '_').slice(0, 60) + '_' + Date.now().toString(36) + x);
const V = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', '-g', '15', '-movflags', '+faststart'];
const api = {
  async open(accept, multi) { const ex = { 'video/*': 'mp4 mov webm mkv avi m4v 3gp wmv flv mpg mpeg ts mts', 'image/*': 'png jpg jpeg webp gif bmp svg avif', 'audio/*': 'mp3 wav ogg m4a aac flac opus wma' }, e = [...new Set(accept.split(',').flatMap(a => ex[a] ? ex[a].split(' ') : [a.replace('.', '')]))]; const r = await dialog.showOpenDialog(win, { properties: ['openFile', ...(multi ? ['multiSelections'] : [])], filters: [{ name: 'Файлы', extensions: e }] }); return r.canceled ? [] : r.filePaths; },
  async save(name) { const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath(/\.(mp4|mov|gif)$/.test(name) ? 'videos' : 'documents'), name) }); return r.canceled ? null : r.filePath; },
  async fopen(p) { const h = await fs.promises.open(p, 'w'); files.set(++fid, h); return fid; }, async fwrite(id, pos, d) { await files.get(id).write(d, 0, d.length, pos); }, async fclose(id) { await files.get(id).close(); files.delete(id); },
  async convert(p, kind) { const o = uniq(p, kind === 'video' ? '.mp4' : '.wav'); await ff(kind === 'video' ? ['-i', p, '-map', '0:v:0', '-map', '0:a:0?', ...V, '-c:a', 'aac', '-b:a', '192k', o] : ['-i', p, '-vn', '-ar', '48000', '-ac', '2', o]); return o; },
  async smooth(p, from, dur) { const o = uniq('плавно', '.mp4'); await ff(['-ss', String(from), '-t', String(dur), '-i', p, '-an', '-vf', "scale='min(1920,iw)':-2,setpts=4*PTS,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1", ...V, o]); return o; },
  async dataFile(name, d) { const p = uniq(name, path.extname(name)); await fs.promises.writeFile(p, d); return p; },
  async tempDir() { const d = await fs.promises.mkdtemp(path.join(app.getPath('temp'), 'iskra-')); temps.add(d); return d; },
  async frame(dir, i, d) { if (!temps.has(dir)) throw Error('нет папки'); await fs.promises.writeFile(path.join(dir, i < 0 ? 'a.wav' : `f${String(i).padStart(6, '0')}.png`), d); },
  async encodeMov(dir, fps, out) { if (!temps.has(dir)) throw Error('нет папки'); const a = path.join(dir, 'a.wav'), has = fs.existsSync(a); await ff(['-framerate', String(fps), '-i', path.join(dir, 'f%06d.png'), ...(has ? ['-i', a] : []), '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', ...(has ? ['-c:a', 'pcm_s16le', '-shortest'] : []), out]); },
  async dropTemp(dir) { if (temps.delete(dir)) await fs.promises.rm(dir, { recursive: true, force: true }); },
  // Собрать файлы проекта в одну папку: оригиналы только копируются
  async collect(name, list) { const r = await dialog.showOpenDialog(win, { title: 'Куда собрать проект', properties: ['openDirectory', 'createDirectory'] }); if (r.canceled) return null; let dir = path.join(r.filePaths[0], path.basename(name)), n = 1; while (fs.existsSync(dir)) dir = path.join(r.filePaths[0], path.basename(name) + ' ' + ++n); const src = path.join(dir, '(Исходники)'); await fs.promises.mkdir(src, { recursive: true }); const map = {}, used = new Set(); for (const p of list) { if (map[p] || !fs.existsSync(p)) continue; let b = path.basename(p), k = 1; while (used.has(b.toLowerCase())) b = path.parse(p).name + '_' + ++k + path.extname(p); used.add(b.toLowerCase()); map[p] = path.join(src, b); await fs.promises.copyFile(p, map[p]); } return { dir, map, file: path.join(dir, path.basename(name) + '.iskra') }; },
  async find(file, list) { const o = {}, d = path.dirname(file); for (const p of list) if (!fs.existsSync(p)) for (const q of [path.join(d, '(Исходники)', path.basename(p)), path.join(d, path.basename(p))]) if (fs.existsSync(q)) { o[p] = q; break; } return o; },
  // Отметка о введенном коде: отдельный файл, не зависит от хранилища браузера
  async key(v) { const f = arg('profile') ? path.join(app.getPath('userData'), 'key.txt') : path.join(app.getPath('home'), '.iskra', 'key.txt'); if (v) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, String(v).slice(0, 64)); win.webContents.session.flushStorageData(); } try { return fs.readFileSync(f, 'utf8').trim(); } catch (e) { return null; } },
  async clip() { return clipboard.readText().slice(0, 2000); },
  async reveal(p) { shell.showItemInFolder(p); },
};
ipcMain.handle('d', (e, n, ...a) => { if (!Object.hasOwn(api, n) || new URL(e.senderFrame.url).protocol !== 'app:') throw Error('нет'); return api[n](...a); });
// Вторая копия не открывается: показываем уже открытое окно
const alone = script || arg('profile') || app.requestSingleInstanceLock(); if (!alone) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
if (alone) app.whenReady().then(() => {
  protocol.handle('app', serve); Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 600, show: !script || process.argv.includes('--show'), backgroundColor: '#0d0e15', title: 'Искра', icon: path.join(__dirname, 'icon.ico'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  if (!script) win.maximize(); win.loadURL('app://iskra/index.html'); win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', (e, u) => { if (!u.startsWith('app://')) e.preventDefault(); });
  win.webContents.on('before-input-event', (e, i) => { if (i.type === 'keyDown' && i.key === 'F12') win.webContents.toggleDevTools(); if (i.type === 'keyDown' && i.key === 'F11') win.setFullScreen(!win.isFullScreen()); });
  win.webContents.on('context-menu', (e, q) => { if (!q.isEditable) return; Menu.buildFromTemplate([{ label: 'Вырезать', role: 'cut', enabled: q.editFlags.canCut }, { label: 'Копировать', role: 'copy', enabled: q.editFlags.canCopy }, { label: 'Вставить', role: 'paste' }, { type: 'separator' }, { label: 'Выделить все', role: 'selectAll' }]).popup({ window: win }); });
  if (arg('code')) win.webContents.once('did-finish-load', () => setTimeout(() => win.webContents.executeJavaScript("if(!document.querySelector('#lock').hidden){document.querySelector('#code').value=" + JSON.stringify(arg('code')) + ";document.querySelector('#lockf').requestSubmit()}").catch(() => { }), 700));
  if (script) {
    win.webContents.on('console-message', e => { if (e.level === 'error' || e.level === 'warning') process.stdout.write(`[${e.level}] ${e.message}\n`); }); const bail = setTimeout(() => { process.stdout.write('Программа ещё не открыта кодом или не запустилась.\n'); app.exit(2); }, 60000);
    ipcMain.once('ready', async () => { clearTimeout(bail); let code = 0; try { const r = await win.webContents.executeJavaScript(`(async()=>{${fs.readFileSync(script, 'utf8')}\n})()`, true); process.stdout.write('OK ' + JSON.stringify(r ?? null, null, 1) + '\n'); } catch (e) { code = 1; process.stdout.write('ОШИБКА ' + (e?.stack || e) + '\n'); } if (!process.argv.includes('--keep')) app.exit(code); });
  }
});
app.on('window-all-closed', () => app.quit());
