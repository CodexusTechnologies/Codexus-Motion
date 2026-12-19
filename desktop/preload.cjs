// Exposes a tiny, safe surface to the editor running inside the desktop app.
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('codexusDesktop', {
  platform: process.platform,
  versions: { electron: process.versions.electron, chrome: process.versions.chrome },
});
