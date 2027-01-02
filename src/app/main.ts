import { app, BrowserWindow, ipcMain, screen, globalShortcut, session, systemPreferences, shell, desktopCapturer } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { InterviewController } from './InterviewController';
import { PrivacyManager, PrivacyStatus, isSafeExternalUrl } from './privacy';

let overlayWin: BrowserWindow | null = null;
const privacyManager = new PrivacyManager({ defaultEnabled: true });

const ALLOWED_PERMISSIONS = new Set(['media', 'audioCapture', 'microphone', 'display-capture', 'clipboard-read', 'clipboard-sanitized-write']);

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self' https://api.groq.com",
  "font-src 'self' data:",
  "media-src 'self' blob:",
].join('; ');

function broadcastPrivacyStatus(status: PrivacyStatus): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send('privacy:changed', status);
    }
  }
}

async function requestMicPermission(): Promise<void> {
  if (process.platform === 'darwin') {
    const status = systemPreferences.getMediaAccessStatus('microphone');
    if (status !== 'granted') {
      await systemPreferences.askForMediaAccess('microphone');
    }
  }
}

function createOverlay(): void {
  const { width } = screen.getPrimaryDisplay().workAreaSize;

  overlayWin = new BrowserWindow({
    width: 380,
    height: 600,
    x: width - 400,
    y: 60,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    resizable: true,
    hasShadow: false,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Restrict permissions to audio/media & clipboard only
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => {
    cb(ALLOWED_PERMISSIONS.has(perm));
  });
  session.defaultSession.setPermissionCheckHandler((_wc, perm) => {
    return ALLOWED_PERMISSIONS.has(perm);
  });

  // Enforce Content Security Policy instead of stripping it
  session.defaultSession.webRequest.onHeadersReceived((details, cb) => {
    const headers = { ...details.responseHeaders };
    delete headers['content-security-policy'];
    delete headers['Content-Security-Policy'];
    headers['Content-Security-Policy'] = [CONTENT_SECURITY_POLICY];
    cb({ responseHeaders: headers });
  });

  // Protect main overlay window from screen capture by default
  privacyManager.registerWindow(overlayWin);

  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  overlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  overlayWin.loadFile('overlay.html');

  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    if (overlayWin) {
      overlayWin.isVisible() ? overlayWin.hide() : (overlayWin.show(), overlayWin.focus());
    }
  });

  let minimized = false;
  globalShortcut.register('CommandOrControl+Shift+M', () => {
    if (overlayWin) {
      minimized = !minimized;
      overlayWin.setSize(380, minimized ? 48 : 600);
    }
  });

  globalShortcut.register('CommandOrControl+Shift+P', () => {
    const status = privacyManager.toggle();
    broadcastPrivacyStatus(status);
  });
}

// ── Ensure any newly created window inherits privacy protection ──
app.on('browser-window-created', (_event, win) => {
  const status = privacyManager.registerWindow(win);
  if (status.warning) {
    console.warn('PrivacyManager warning:', status.warning);
  }
});

// ── Privacy IPC controls ──
ipcMain.handle('privacy:get-status', () => privacyManager.getStatus());
ipcMain.handle('privacy:set-enabled', (_event, enabled: boolean) => {
  const status = privacyManager.setEnabled(Boolean(enabled));
  broadcastPrivacyStatus(status);
  return status;
});
ipcMain.handle('privacy:toggle', () => {
  const status = privacyManager.toggle();
  broadcastPrivacyStatus(status);
  return status;
});

// ── Safe external URL handler ──
ipcMain.handle('open-external', async (_event, rawUrl: string) => {
  if (!isSafeExternalUrl(rawUrl)) {
    return { ok: false, error: 'Blocked unsafe external URL.' };
  }
  await shell.openExternal(rawUrl.trim());
  return { ok: true };
});

// ── Provide primary screen source for Windows loopback audio capture ──
ipcMain.handle('audio:get-desktop-source', async () => {
  try {
    const sources = await desktopCapturer.getSources({ types: ['screen'] });
    if (!sources.length) {
      return { ok: false, error: 'No screen source found for system audio capture.' };
    }
    const primary = sources[0];
    return { ok: true, id: primary.id, name: primary.name };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to get desktop audio source.' };
  }
});

// ── Save audio blob sent from renderer (collision-safe filename) ──
let audioSaveSeq = 0;
ipcMain.handle('save-audio', async (_event, { arrayBuffer }: { arrayBuffer: ArrayBuffer }) => {
  try {
    audioSaveSeq += 1;
    const buf     = Buffer.from(arrayBuffer);
    const tmpFile = path.join(os.tmpdir(), `interview_audio_${Date.now()}_${audioSaveSeq}.webm`);
    fs.writeFileSync(tmpFile, buf);
    return { ok: true, filePath: tmpFile };
  } catch(e: any) {
    return { ok: false, error: e.message };
  }
});

// IPC window state management
ipcMain.on('resize', (_e, h: number) => {
  if (overlayWin) {
    const [w] = overlayWin.getSize();
    overlayWin.setSize(w, Math.min(Math.max(h, 48), 700));
  }
});
ipcMain.on('close', () => overlayWin && overlayWin.hide());
ipcMain.on('quit',  () => app.quit());

app.whenReady().then(async () => {
  await requestMicPermission();
  createOverlay();

  // Initialize the primary App Controller with persistent local storage under userData
  const dataDir = app.getPath('userData');
  new InterviewController({
    dataDir,
    sessionsFilePath: path.join(dataDir, 'sessions.json'),
  });
});

app.on('will-quit',         () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
