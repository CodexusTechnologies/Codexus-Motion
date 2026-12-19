// Codexus Motion desktop app (Windows, macOS, Linux)
const { app, BrowserWindow, Menu, shell, dialog, session, protocol, net } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const DIST = path.join(__dirname, '..', 'dist');

// Serve the editor from app://codexus so WebAssembly, workers and storage behave like a real website.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

const isMac = process.platform === 'darwin';
let win;

if (!app.requestSingleInstanceLock()) app.quit();

function createWindow() {
  win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 960,
    minHeight: 620,
    title: 'Codexus Motion',
    backgroundColor: '#0d0f1c',
    icon: path.join(__dirname, '..', 'build', 'icons', '512x512.png'),
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // keep rendering smoothly while exporting in the background
    },
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL('app://codexus/index.html');

  // open external links in the system browser
  // allow the microphone for voiceover recording
  win.webContents.session.setPermissionRequestHandler((_wc, permission, cb) => cb(['media', 'microphone', 'audioCapture'].includes(permission)));
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

function buildMenu() {
  const send = (key, mods = []) => () => win?.webContents.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers: mods });
  const mod = isMac ? 'meta' : 'control';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: 'File',
      submenu: [
        { label: 'Export Video', accelerator: 'CmdOrCtrl+E', click: send('E', [mod]) },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: send('Z', [mod]) },
        { label: 'Redo', accelerator: 'CmdOrCtrl+Shift+Z', click: send('Z', [mod, 'shift']) },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Split Clip', accelerator: 'CmdOrCtrl+B', click: send('B', [mod]) },
        { label: 'Duplicate Clip', accelerator: 'CmdOrCtrl+D', click: send('D', [mod]) },
      ],
    },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'toggleDevTools' }] },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'Codexus Motion on GitHub', click: () => shell.openExternal('https://github.com/CodexusTechnologies/Codexus-Motion') },
        { label: 'Report an issue', click: () => shell.openExternal('https://github.com/CodexusTechnologies/Codexus-Motion/issues') },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(() => {
  app.setAppUserModelId('tech.codexus.motion');

  protocol.handle('app', (req) => {
    const { pathname } = new URL(req.url);
    const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
    if (!file.startsWith(DIST)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  // Ask where to save every exported video or project file
  session.defaultSession.on('will-download', (_e, item) => {
    const file = dialog.showSaveDialogSync(win, {
      title: 'Save from Codexus Motion',
      defaultPath: path.join(app.getPath('videos'), item.getFilename()),
    });
    if (file) item.setSavePath(file);
    else item.cancel();
  });

  buildMenu();
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});

app.on('window-all-closed', () => {
  if (!isMac) app.quit();
});
