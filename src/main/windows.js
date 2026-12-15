const { BrowserWindow, screen, Tray, Menu, nativeImage, globalShortcut, app } = require("electron");
const path = require("node:path");
const { readJson, writeJson } = require("./store");

const ROOT = path.join(__dirname, "..", "..");

let mainWindow = null;
let unlockWindow = null;
let tray = null;
let unlockPollTimer = null;
let savedWindowBounds = null;
let boundsSaveTimer = null;
let isQuitting = false;

function appFile(...segments) {
  return path.join(ROOT, ...segments);
}

function getMainWindow() {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

function sendToMainWindow(channel, ...args) {
  getMainWindow()?.webContents.send(channel, ...args);
}

function markQuitting() {
  isQuitting = true;
}

function quitApp() {
  isQuitting = true;
  app.quit();
}

function isVisibleOnSomeDisplay(bounds) {
  return screen.getAllDisplays().some(({ workArea }) => {
    return (
      bounds.x + 80 < workArea.x + workArea.width &&
      bounds.x + bounds.width - 80 > workArea.x &&
      bounds.y + 40 < workArea.y + workArea.height &&
      bounds.y + bounds.height - 40 > workArea.y
    );
  });
}

function scheduleBoundsSave() {
  if (savedWindowBounds || panelPrevBounds) return; // Sem salvar em tela cheia ou com o painel aberto.
  clearTimeout(boundsSaveTimer);
  boundsSaveTimer = setTimeout(() => {
    const win = getMainWindow();
    if (win && !savedWindowBounds && !panelPrevBounds) writeJson("window-state.json", win.getBounds()).catch(() => {});
  }, 400);
}

async function createWindow() {
  const saved = await readJson("window-state.json", null);
  const validSaved =
    saved && [saved.x, saved.y, saved.width, saved.height].every(Number.isFinite) && isVisibleOnSomeDisplay(saved)
      ? saved
      : null;

  mainWindow = new BrowserWindow({
    width: validSaved?.width || 900,
    height: validSaved?.height || 220,
    ...(validSaved ? { x: validSaved.x, y: validSaved.y } : {}),
    minWidth: 420,
    minHeight: 150,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    resizable: true,
    icon: appFile("assets", "icon.png"),
    webPreferences: {
      preload: path.join(ROOT, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, "screen-saver");
  mainWindow.loadFile(appFile("index.html"));
  mainWindow.on("move", scheduleBoundsSave);
  mainWindow.on("resize", scheduleBoundsSave);
  mainWindow.on("close", (event) => {
    if (isQuitting) return;
    event.preventDefault();
    mainWindow.hide();
  });
  mainWindow.on("closed", () => {
    stopUnlockHover();
    mainWindow = null;
  });
  createUnlockWindow();
}

function createTray() {
  if (tray) return;
  const icon = nativeImage.createFromPath(appFile("assets", "icon.png")).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip("Spotify Lyrics Overlay");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Mostrar / Ocultar", click: toggleMainWindow },
      { type: "separator" },
      { label: "Sair", click: quitApp },
    ]),
  );
  tray.on("click", toggleMainWindow);
}

function toggleMainWindow() {
  const win = getMainWindow();
  if (!win) return;
  if (win.isVisible()) {
    win.hide();
    return;
  }
  win.show();
  win.focus();
  win.setAlwaysOnTop(true, "screen-saver");
}

const UNLOCK_HTML = `
<!doctype html>
<html>
  <head>
    <style>
      html, body { width: 100%; height: 100%; margin: 0; background: transparent; overflow: hidden; font-family: system-ui, sans-serif; }
      button { position: relative; width: 38px; height: 38px; margin: 4px; border: 1px solid rgba(255,255,255,.18); border-radius: 8px; background: rgba(5,8,6,.42); backdrop-filter: blur(12px); cursor: pointer; }
      button::before { content: ""; position: absolute; left: 50%; top: 19px; width: 14px; height: 11px; border: 2px solid rgba(246,255,248,.78); border-radius: 3px; transform: translateX(-50%); }
      button::after { content: ""; position: absolute; left: 50%; top: 8px; width: 13px; height: 13px; border: 2px solid rgba(246,255,248,.78); border-bottom: 0; border-radius: 10px 10px 0 0; transform: translateX(-50%); }
      button:hover { background: rgba(30,215,96,.25); }
    </style>
  </head>
  <body>
    <button title="Destravar"></button>
    <script>document.querySelector("button").addEventListener("click", () => window.unlockApi.unlock());</script>
  </body>
</html>`;

function createUnlockWindow() {
  unlockWindow = new BrowserWindow({
    width: 46,
    height: 46,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    show: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(ROOT, "unlock-preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  unlockWindow.setAlwaysOnTop(true, "screen-saver");
  unlockWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(UNLOCK_HTML)}`);
  unlockWindow.on("closed", () => {
    unlockWindow = null;
  });
}

function setMainClickThrough(enabled) {
  const win = getMainWindow();
  if (!win) return;
  win.setIgnoreMouseEvents(enabled, { forward: true });
  if (enabled) {
    startUnlockHover();
  } else {
    stopUnlockHover();
    if (unlockWindow && !unlockWindow.isDestroyed()) unlockWindow.hide();
  }
}

function unlockFromButton() {
  getMainWindow()?.setIgnoreMouseEvents(false);
  stopUnlockHover();
  if (unlockWindow && !unlockWindow.isDestroyed()) unlockWindow.hide();
  sendToMainWindow("lock:set", false);
}

function startUnlockHover() {
  stopUnlockHover();
  unlockPollTimer = setInterval(() => {
    const win = getMainWindow();
    if (!win || !unlockWindow || unlockWindow.isDestroyed()) {
      stopUnlockHover();
      return;
    }
    const point = screen.getCursorScreenPoint();
    const bounds = win.getBounds();
    const inside =
      point.x >= bounds.x && point.x <= bounds.x + bounds.width && point.y >= bounds.y && point.y <= bounds.y + bounds.height;

    if (inside) {
      unlockWindow.setBounds({ x: bounds.x + bounds.width - 58, y: bounds.y + 12, width: 46, height: 46 });
      if (!unlockWindow.isVisible()) unlockWindow.showInactive();
    } else if (unlockWindow.isVisible()) {
      unlockWindow.hide();
    }
  }, 120);
}

function stopUnlockHover() {
  if (!unlockPollTimer) return;
  clearInterval(unlockPollTimer);
  unlockPollTimer = null;
}

function setFullscreen(enabled) {
  const win = getMainWindow();
  if (!win) return false;
  if (enabled) {
    if (!savedWindowBounds) savedWindowBounds = win.getBounds();
    win.setBounds(screen.getDisplayMatching(savedWindowBounds).workArea);
    return true;
  }
  if (savedWindowBounds) {
    win.setBounds(savedWindowBounds);
    savedWindowBounds = null;
  }
  return false;
}

let dragTimer = null;
let panelPrevBounds = null;
const PANEL_MIN_HEIGHT = 470;

function setPanelExpanded(expanded) {
  const win = getMainWindow();
  if (!win || savedWindowBounds) return;
  if (expanded) {
    const bounds = win.getBounds();
    if (bounds.height >= PANEL_MIN_HEIGHT) return;
    panelPrevBounds = bounds;
    const workArea = screen.getDisplayMatching(bounds).workArea;
    const height = Math.min(PANEL_MIN_HEIGHT, workArea.height);
    const y = Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - height));
    win.setBounds({ ...bounds, y, height });
  } else if (panelPrevBounds) {
    const current = win.getBounds();
    win.setBounds({ ...current, height: panelPrevBounds.height, y: panelPrevBounds.y });
    panelPrevBounds = null;
    scheduleBoundsSave();
  }
}

function startWindowDrag() {
  const win = getMainWindow();
  if (!win || savedWindowBounds) return;
  stopWindowDrag();
  const start = screen.getCursorScreenPoint();
  const bounds = win.getBounds();
  dragTimer = setInterval(() => {
    const current = getMainWindow();
    if (!current) {
      stopWindowDrag();
      return;
    }
    const point = screen.getCursorScreenPoint();
    current.setBounds({
      x: bounds.x + point.x - start.x,
      y: bounds.y + point.y - start.y,
      width: bounds.width,
      height: bounds.height,
    });
  }, 16);
}

function stopWindowDrag() {
  if (!dragTimer) return;
  clearInterval(dragTimer);
  dragTimer = null;
}

function registerShortcuts() {
  const shortcuts = {
    "Control+Alt+L": ["lock:toggle"],
    "Control+Alt+T": ["toast:show"],
    "Control+Alt+Left": ["offset:change", -250],
    "Control+Alt+Right": ["offset:change", 250],
  };
  for (const [accelerator, args] of Object.entries(shortcuts)) {
    globalShortcut.register(accelerator, () => sendToMainWindow(...args));
  }
}

module.exports = {
  createWindow,
  createTray,
  registerShortcuts,
  sendToMainWindow,
  setMainClickThrough,
  setFullscreen,
  setPanelExpanded,
  startWindowDrag,
  stopWindowDrag,
  unlockFromButton,
  stopUnlockHover,
  markQuitting,
  quitApp,
};
