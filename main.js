const { app, ipcMain, globalShortcut } = require("electron");
const auth = require("./src/main/auth");
const { getPlayer } = require("./src/main/spotify");
const { getLyrics } = require("./src/main/lyrics");
const windows = require("./src/main/windows");

ipcMain.handle("auth:start", (_event, clientId) => auth.startAuth(clientId));
ipcMain.handle("auth:disconnect", auth.disconnect);
ipcMain.handle("auth:status", auth.authStatus);
ipcMain.handle("spotify:player", getPlayer);
ipcMain.handle("lyrics:get", (_event, track) => getLyrics(track));
ipcMain.handle("window:set-click-through", (_event, enabled) => windows.setMainClickThrough(Boolean(enabled)));
ipcMain.handle("window:set-fullscreen", (_event, enabled) => windows.setFullscreen(Boolean(enabled)));
ipcMain.handle("window:panel-expanded", (_event, expanded) => windows.setPanelExpanded(Boolean(expanded)));
ipcMain.handle("window:drag-start", windows.startWindowDrag);
ipcMain.handle("window:drag-end", windows.stopWindowDrag);
ipcMain.handle("window:quit", windows.quitApp);
ipcMain.handle("lock-button:unlock", windows.unlockFromButton);

app.whenReady().then(async () => {
  await windows.createWindow();
  windows.createTray();
  windows.registerShortcuts();
});

app.on("will-quit", () => {
  windows.markQuitting();
  windows.stopUnlockHover();
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
