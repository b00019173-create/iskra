const { contextBridge, ipcRenderer, webUtils } = require('electron');
const c = n => (...a) => ipcRenderer.invoke('d', n, ...a);
const api = { pathOf: f => webUtils.getPathForFile(f), ready: () => ipcRenderer.send('ready') };
for (const n of ['open', 'save', 'fopen', 'fwrite', 'fclose', 'convert', 'smooth', 'dataFile', 'tempDir', 'frame', 'encodeMov', 'dropTemp', 'reveal', 'collect', 'find', 'key', 'clip']) api[n] = c(n);
contextBridge.exposeInMainWorld('desk', api);
