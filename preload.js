const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("overlayApi", {
  startAuth: (clientId) => ipcRenderer.invoke("auth:start", clientId),
  disconnect: () => ipcRenderer.invoke("auth:disconnect"),
  authStatus: () => ipcRenderer.invoke("auth:status"),
  getPlayer: () => ipcRenderer.invoke("spotify:player"),
  getLyrics: (track) => ipcRenderer.invoke("lyrics:get", track),
  setClickThrough: (enabled) => ipcRenderer.invoke("window:set-click-through", enabled),
  setFullscreen: (enabled) => ipcRenderer.invoke("window:set-fullscreen", enabled),
  setPanelExpanded: (expanded) => ipcRenderer.invoke("window:panel-expanded", expanded),
  dragStart: () => ipcRenderer.invoke("window:drag-start"),
  dragEnd: () => ipcRenderer.invoke("window:drag-end"),
  quit: () => ipcRenderer.invoke("window:quit"),
  onAuthSuccess: (callback) => ipcRenderer.on("auth:success", callback),
  onAuthError: (callback) => ipcRenderer.on("auth:error", (_event, message) => callback(message)),
  onToggleLock: (callback) => ipcRenderer.on("lock:toggle", callback),
  onSetLock: (callback) => ipcRenderer.on("lock:set", (_event, locked) => callback(locked)),
  onShowToast: (callback) => ipcRenderer.on("toast:show", () => callback()),
  onOffsetChange: (callback) => ipcRenderer.on("offset:change", (_event, deltaMs) => callback(deltaMs)),
});
