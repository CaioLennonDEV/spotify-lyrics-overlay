const FONT_FAMILIES = {
  padrao: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
  segoe: '"Segoe UI", sans-serif',
  arial: "Arial, Helvetica, sans-serif",
  impact: 'Impact, "Arial Narrow Bold", sans-serif',
  bahnschrift: 'Bahnschrift, "Segoe UI", sans-serif',
  trebuchet: '"Trebuchet MS", sans-serif',
  verdana: "Verdana, Geneva, sans-serif",
  georgia: "Georgia, serif",
  times: '"Times New Roman", serif',
  consolas: 'Consolas, "Courier New", monospace',
  comic: '"Comic Sans MS", "Comic Sans", cursive',
};
const COLOR_MODES = ["single", "words", "rows", "random", "hero"];
const ANIMATIONS = ["kinetic", "typewriter", "fade", "slide", "slideup", "zoom", "blur", "none"];
const TOAST_ALIGNS = ["left", "center", "right"];

const STYLE_SCHEMA = {
  fontFamily: { type: "enum", options: Object.keys(FONT_FAMILIES), def: "padrao" },
  fontSize: { type: "number", min: 20, max: 56, def: 38 },
  nextFontSize: { type: "number", min: 12, max: 40, def: 23 },
  uppercase: { type: "bool", def: true },
  crossword: { type: "bool", def: false },
  color: { type: "color", def: "#f6fff8" },
  accentColor: { type: "color", def: "#ffd60a" },
  nextColor: { type: "color", def: "#a6ada8" },
  colorMode: { type: "enum", options: COLOR_MODES, def: "single" },
  animation: { type: "enum", options: ANIMATIONS, def: "kinetic" },
  animSpeed: { type: "number", min: 0.5, max: 2, def: 1 },
  glowSize: { type: "number", min: 0, max: 24, def: 0 },
  glowColor: { type: "color", def: "#ffd60a" },
  liquidGlass: { type: "bool", def: false },
  toastSeconds: { type: "number", min: 1, max: 10, def: 3.5 },
  toastAlign: { type: "enum", options: TOAST_ALIGNS, def: "left" },
};

const setup = document.querySelector("#setup");
const lyricsView = document.querySelector("#lyricsView");
const clientIdInput = document.querySelector("#clientId");
const connectButton = document.querySelector("#connect");
const quitSetupButton = document.querySelector("#quitSetup");
const setupStatus = document.querySelector("#setupStatus");
const trackTitle = document.querySelector("#trackTitle");
const trackArtist = document.querySelector("#trackArtist");
const trackToast = document.querySelector("#trackToast");
const offsetMinus = document.querySelector("#offsetMinus");
const offsetPlus = document.querySelector("#offsetPlus");
const offsetValue = document.querySelector("#offsetValue");
let trackToastTimer = null;
const lyrics = document.querySelector("#lyrics");
const lockToggle = document.querySelector("#lockToggle");
const unlockButton = document.querySelector("#unlockButton");
const styleToggle = document.querySelector("#styleToggle");
const stylePanel = document.querySelector("#stylePanel");
const resetStyleButton = document.querySelector("#resetStyle");
const lineModeToggle = document.querySelector("#lineModeToggle");
const fullscreenToggle = document.querySelector("#fullscreenToggle");
const disconnectButton = document.querySelector("#disconnect");
const quitButton = document.querySelector("#quit");

const state = {
  track: null,
  lyrics: null,
  trackStartedAt: 0,
  progressAtStart: 0,
  lastProgressMs: 0,
  locked: false,
  lineMode: localStorage.getItem("lyrics_line_mode") || "two",
  fullscreen: false,
  renderedCurrent: "",
  renderedNext: "",
  lyricsTrackId: null,
  offsetMs: 0,
  pollTimer: null,
  renderTimer: null,
  pollInFlight: false,
  requestSeq: 0,
  style: loadStyleSettings(),
};

init();

connectButton.addEventListener("click", async () => {
  setupStatus.textContent = "Abrindo a autorização do Spotify...";
  try {
    await window.overlayApi.startAuth(clientIdInput.value.trim());
  } catch (err) {
    setupStatus.textContent = err.message;
  }
});

quitSetupButton.addEventListener("click", () => window.overlayApi.quit());
quitButton.addEventListener("click", () => window.overlayApi.quit());

disconnectButton.addEventListener("click", async () => {
  await window.overlayApi.disconnect();
  showSetup();
});

lockToggle.addEventListener("click", async () => {
  await setLocked(!state.locked);
});

unlockButton.addEventListener("click", async () => {
  await setLocked(false);
});

lineModeToggle.addEventListener("click", () => {
  state.lineMode = state.lineMode === "two" ? "one" : "two";
  localStorage.setItem("lyrics_line_mode", state.lineMode);
  applyLineMode();
  renderSyncedLyrics();
});

fullscreenToggle.addEventListener("click", async () => {
  state.fullscreen = await window.overlayApi.setFullscreen(!state.fullscreen);
  document.body.classList.toggle("is-fullscreen", state.fullscreen);
  fullscreenToggle.textContent = state.fullscreen ? "Normal" : "Tela cheia";
  if (state.fullscreen && !state.locked) {
    await setLocked(true);
  } else if (!state.fullscreen && state.locked) {
    await setLocked(false);
  }
  state.renderedCurrent = "";
  state.renderedNext = "";
  renderSyncedLyrics();
});

styleToggle.addEventListener("click", () => {
  stylePanel.classList.toggle("is-hidden");
  window.overlayApi.setPanelExpanded(!stylePanel.classList.contains("is-hidden"));
});

bindStyleControls();

offsetMinus.addEventListener("click", () => changeOffset(-250));
offsetPlus.addEventListener("click", () => changeOffset(250));

resetStyleButton.addEventListener("click", () => {
  state.style = defaultStyleSettings();
  saveStyleSettings();
  applyStyleSettings();
});

document.addEventListener("mousedown", (event) => {
  if (event.button !== 0 || state.locked || state.fullscreen) return;
  if (event.target.closest("button, input, select, label, output, .style-panel")) return;
  window.overlayApi.dragStart();
});
window.addEventListener("mouseup", () => window.overlayApi.dragEnd());
window.addEventListener("blur", () => window.overlayApi.dragEnd());

window.addEventListener("resize", () => {
  window.requestAnimationFrame(applyMarqueeIfNeeded);
});

window.overlayApi.onAuthSuccess(() => {
  setupStatus.textContent = "";
  showLyrics();
});

window.overlayApi.onAuthError((message) => {
  setupStatus.textContent = message;
});

window.overlayApi.onToggleLock(() => {
  setLocked(!state.locked);
});

window.overlayApi.onShowToast(() => showTrackToast(state.track));
window.overlayApi.onOffsetChange((deltaMs) => changeOffset(deltaMs));

window.overlayApi.onSetLock((locked) => {
  setLocked(Boolean(locked));
});

async function init() {
  applyLineMode();
  applyStyleSettings();
  const status = await window.overlayApi.authStatus();
  clientIdInput.value = status.clientId || "";
  if (status.connected) showLyrics();
  else showSetup();
}

function showSetup() {
  stopPolling();
  resetPlaybackState();
  setup.classList.remove("is-hidden");
  lyricsView.classList.add("is-hidden");
}

function showLyrics() {
  setup.classList.add("is-hidden");
  lyricsView.classList.remove("is-hidden");
  startPolling();
}

function startPolling() {
  if (state.pollTimer || state.renderTimer) return;
  pollPlayer();
  state.pollTimer = window.setInterval(pollPlayer, 2500);
  state.renderTimer = window.setInterval(renderSyncedLyrics, 300);
}

function stopPolling() {
  if (state.pollTimer) window.clearInterval(state.pollTimer);
  if (state.renderTimer) window.clearInterval(state.renderTimer);
  state.pollTimer = null;
  state.renderTimer = null;
  state.pollInFlight = false;
  state.requestSeq += 1;
}

function showTrackToast(track) {
  if (!trackToast || !track?.name) return;
  if (trackToastTimer) {
    clearTimeout(trackToastTimer);
    trackToastTimer = null;
  }
  trackToast.textContent = track.artist ? `${track.name} — ${track.artist}` : track.name;
  trackToast.classList.remove("is-hidden");
  trackToastTimer = setTimeout(() => {
    trackToast.classList.add("is-hidden");
    trackToastTimer = null;
  }, state.style.toastSeconds * 1000);
}

function offsetStorageKey(trackId) {
  return `lyrics_offset:${trackId}`;
}

function loadOffset(trackId) {
  const value = Number(localStorage.getItem(offsetStorageKey(trackId)));
  return Number.isFinite(value) ? clampNumber(value, -30000, 30000) : 0;
}

function updateOffsetLabel() {
  const seconds = (state.offsetMs / 1000).toFixed(2).replace(".", ",");
  offsetValue.textContent = `${state.offsetMs > 0 ? "+" : ""}${seconds} s`;
}

function changeOffset(deltaMs) {
  if (!state.track) return;
  state.offsetMs = clampNumber(state.offsetMs + deltaMs, -30000, 30000);
  if (state.offsetMs === 0) localStorage.removeItem(offsetStorageKey(state.track.id));
  else localStorage.setItem(offsetStorageKey(state.track.id), String(state.offsetMs));
  updateOffsetLabel();
  renderSyncedLyrics();
}

function hideTrackToast() {
  if (trackToastTimer) {
    clearTimeout(trackToastTimer);
    trackToastTimer = null;
  }
  if (trackToast) {
    trackToast.classList.add("is-hidden");
  }
}

function resetPlaybackState() {
  hideTrackToast();
  state.offsetMs = 0;
  updateOffsetLabel();
  state.track = null;
  state.lyrics = null;
  state.lyricsTrackId = null;
  state.trackStartedAt = 0;
  state.progressAtStart = 0;
  state.lastProgressMs = 0;
  state.renderedCurrent = "";
  state.renderedNext = "";
}

async function pollPlayer() {
  if (state.pollInFlight) return;
  state.pollInFlight = true;
  const seq = (state.requestSeq += 1);

  try {
    const track = await window.overlayApi.getPlayer();
    if (seq !== state.requestSeq) return;

    if (!track) {
      resetPlaybackState();
      trackTitle.textContent = "Aguardando o Spotify";
      trackArtist.textContent = "Toque uma música no Spotify.";
      renderLines("Nenhuma música tocando", "");
      return;
    }

    const changed = state.track?.id !== track.id;
    const resumed = !changed && state.track && !state.track.isPlaying && track.isPlaying;
    const previousProgress = currentProgress();
    state.track = track;
    if (changed) {
      state.offsetMs = loadOffset(track.id);
      updateOffsetLabel();
    }
    syncProgress(track, changed, previousProgress);
    trackTitle.textContent = track.name;
    trackArtist.textContent = track.artist;
    if (changed || resumed) {
      showTrackToast(track);
    }

    const needsLyrics = changed || !state.lyrics || state.lyricsTrackId !== track.id;
    if (needsLyrics) {
      state.lyrics = null;
      state.lyricsTrackId = null;
      state.renderedCurrent = "";
      state.renderedNext = "";
      renderLines("Carregando letra...", "");
      const lyricsResult = await window.overlayApi.getLyrics(track);
      if (seq !== state.requestSeq || state.track?.id !== track.id) return;
      state.lyrics = lyricsResult;
      state.lyricsTrackId = track.id;
      renderSyncedLyrics();
    }
  } catch (err) {
    if (state.track) {
      trackArtist.textContent = err.message || "Spotify indisponível; tentando novamente...";
    } else {
      renderLines(err.message || "Spotify indisponível; tentando novamente...", "");
    }
  } finally {
    if (seq === state.requestSeq) state.pollInFlight = false;
  }
}

function currentProgress() {
  if (!state.track) return 0;
  if (!state.track.isPlaying) return state.track.progressMs;
  return state.progressAtStart + (Date.now() - state.trackStartedAt);
}

function syncProgress(track, changed, previousProgress) {
  const now = Date.now();
  if (changed) {
    state.trackStartedAt = now;
    state.progressAtStart = track.progressMs;
    state.lastProgressMs = track.progressMs;
    return;
  }

  if (!track.isPlaying) {
    state.trackStartedAt = now;
    state.progressAtStart = track.progressMs;
    state.lastProgressMs = track.progressMs;
    return;
  }

  const spotifyProgress = track.progressMs || 0;
  const localProgress = Math.max(previousProgress || 0, state.lastProgressMs || 0);
  const backwardsJump = localProgress - spotifyProgress;
  const forwardsJump = spotifyProgress - localProgress;

  if (backwardsJump > 3000 || forwardsJump > 3000) {
    state.trackStartedAt = now;
    state.progressAtStart = spotifyProgress;
    state.lastProgressMs = spotifyProgress;
    return;
  }

  const stableProgress = Math.max(localProgress, spotifyProgress);
  state.trackStartedAt = now;
  state.progressAtStart = stableProgress;
  state.lastProgressMs = stableProgress;
}

function renderSyncedLyrics() {
  if (!state.track || !state.lyrics) return;
  if (state.lyricsTrackId && state.lyricsTrackId !== state.track.id) return;

  if (state.lyrics.source === "plain") {
    renderLines("Letra sem sincronia", state.lyrics.plain[0] || "");
    return;
  }

  if (state.lyrics.source !== "synced" || !state.lyrics.lines.length) {
    renderLines("Letra não encontrada", "");
    return;
  }

  const progress = currentProgress() + 250 + state.offsetMs;
  let activeIndex = -1;
  for (let i = 0; i < state.lyrics.lines.length; i += 1) {
    if (state.lyrics.lines[i].time <= progress) activeIndex = i;
    else break;
  }

  const current = state.lyrics.lines[activeIndex]?.text || "";
  const next = state.lyrics.lines[activeIndex + 1]?.text || "";
  const currentDuration = getLyricLineDuration(activeIndex);
  const nextDuration = getLyricLineDuration(activeIndex + 1);
  renderLines(current || "♪ ♫ ♪", next, currentDuration, nextDuration);
}

function renderLines(current, next, currentDuration = 0, nextDuration = 0) {
  const nextText = state.lineMode === "two" ? next : "";
  if (state.renderedCurrent === current && state.renderedNext === nextText) return;
  state.renderedCurrent = current;
  state.renderedNext = nextText;

  lyrics.innerHTML = "";
  lyrics.append(createLyricLine("line current scroll-line", current, currentDuration));

  if (state.lineMode === "two") {
    lyrics.append(createLyricLine("line next scroll-line", next, nextDuration));
  }
  window.requestAnimationFrame(applyMarqueeIfNeeded);
}

function getDeterministicPlacement(text) {
  const seed = `${state.track?.id || ""}|${text || ""}`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const abs = Math.abs(hash);

  if (state.fullscreen) {
    const positions = [
      "pos-top-left",
      "pos-top-center",
      "pos-top-right",
      "pos-mid-left",
      "pos-mid-center",
      "pos-mid-right",
      "pos-bot-left",
      "pos-bot-center",
      "pos-bot-right",
    ];
    const tilts = [-4, -2, 0, 2, 4, -3, 3];
    return {
      className: positions[abs % positions.length],
      tilt: `${tilts[(abs >> 4) % tilts.length]}deg`,
    };
  }

  const alignments = ["align-left", "align-center", "align-right"];
  return {
    className: alignments[abs % alignments.length],
    tilt: "0deg",
  };
}

function createLyricLine(className, text, duration = 0) {
  const line = document.createElement("div");
  const isCurrent = className.includes("current");
  if (isCurrent) {
    const placement = getDeterministicPlacement(text);
    line.className = `${className} ${placement.className}`;
    line.style.setProperty("--ig-tilt", placement.tilt);
  } else {
    line.className = className;
  }
  line.dataset.duration = String(duration || 0);
  const span = document.createElement("span");
  span.className = "line-text";

  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) {
    span.textContent = text;
  } else if (isCurrent && state.style.crossword && window.Crossword) {
    const grid = window.Crossword.build(words);
    if (grid) {
      const gridEl = document.createElement("span");
      gridEl.className = "crossword-grid";
      gridEl.style.setProperty("--cw-cols", String(grid.cols));
      gridEl.style.setProperty("--cw-rows", String(grid.rows));
      grid.cells.forEach((cell) => {
        const cellEl = document.createElement("span");
        cellEl.className = cell.cross ? "cross-cell is-cross" : "cross-cell";
        cellEl.textContent = cell.ch;
        cellEl.style.gridRowStart = String(cell.r + 1);
        cellEl.style.gridColumnStart = String(cell.c + 1);
        cellEl.style.setProperty("--cw-delay", `${cell.order * 35}ms`);
        gridEl.append(cellEl);
      });
      span.append(gridEl);
    } else {
      span.textContent = text;
    }
  } else {
    const activeWindowMs =
      duration > 0 ? Math.min(Math.max(duration * 0.72, 400), 6000) : words.length * 90;
    const totalChars = words.reduce((sum, w) => sum + Math.max(w.length, 2), 0);
    let elapsedMs = 0;

    const isCurrent = className.includes("current");
    const rows = isCurrent ? splitIntoInstagramRows(words) : [words];

    rows.forEach((rowWords, rowIndex) => {
      const rowEl = document.createElement("span");
      rowEl.className = isCurrent
        ? `ig-row ${rowIndex === 0 ? "ig-row-hero" : "ig-row-sub"}`
        : "ig-row";

      rowWords.forEach((word, wordIndex) => {
        const token = document.createElement("span");
        token.className = "word-token";
        token.textContent = word;
        if (isCurrent && wordTone(rowIndex, rowIndex * 3 + wordIndex, word)) token.classList.add("accent");

        const globalIndex = rowIndex * 3 + wordIndex;
        const rot = (globalIndex % 2 === 0 ? -1 : 1) * (2 + (globalIndex % 3) * 1.5);
        const peak = globalIndex % 3 === 0 ? 1.12 : 1.06;
        token.style.setProperty("--token-delay", `${Math.round(elapsedMs)}ms`);
        token.style.setProperty("--token-rot", `${rot}deg`);
        token.style.setProperty("--token-peak", String(peak));
        token.style.setProperty("--token-y", `${14 + (globalIndex % 3) * 4}px`);

        const wordWeight = Math.max(word.length, 2) / totalChars;
        elapsedMs += activeWindowMs * wordWeight;

        rowEl.append(token);
        if (wordIndex < rowWords.length - 1) {
          rowEl.append(document.createTextNode(" "));
        }
      });

      span.append(rowEl);
    });
  }

  line.append(span);
  return line;
}

function splitIntoInstagramRows(words) {
  if (words.length <= 1) return [words];
  if (words.length === 2) return [[words[0]], [words[1]]];
  if (words.length <= 4) {
    const splitAt = Math.ceil(words.length * 0.65);
    return [words.slice(0, splitAt), words.slice(splitAt)];
  }
  const first = Math.ceil(words.length * 0.35);
  const second = Math.ceil(words.length * 0.68);
  return [words.slice(0, first), words.slice(first, second), words.slice(second)];
}

async function setLocked(locked) {
  state.locked = locked;
  document.body.classList.toggle("is-locked", state.locked);
  unlockButton.classList.add("is-hidden");
  lockToggle.textContent = state.locked ? "Destravar" : "Travar";
  await window.overlayApi.setClickThrough(state.locked);
}

function applyLineMode() {
  document.body.classList.toggle("one-line-mode", state.lineMode === "one");
  lineModeToggle.textContent = state.lineMode === "two" ? "2 linhas" : "1 linha";
  state.renderedCurrent = "";
  state.renderedNext = "";
}

function sanitizeSetting(spec, value) {
  switch (spec.type) {
    case "number": {
      const number = Number(value);
      return Number.isFinite(number) && value !== null && value !== "" ? clampNumber(number, spec.min, spec.max) : spec.def;
    }
    case "color":
      return normalizeColor(value, spec.def);
    case "bool":
      return typeof value === "boolean" ? value : spec.def;
    default:
      return spec.options.includes(value) ? value : spec.def;
  }
}

function defaultStyleSettings() {
  return Object.fromEntries(Object.entries(STYLE_SCHEMA).map(([key, spec]) => [key, spec.def]));
}

function loadStyleSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem("lyrics_style") || "{}") || {};
  } catch {
    saved = {};
  }
  return Object.fromEntries(Object.entries(STYLE_SCHEMA).map(([key, spec]) => [key, sanitizeSetting(spec, saved[key])]));
}

function saveStyleSettings() {
  localStorage.setItem("lyrics_style", JSON.stringify(state.style));
}

function bindStyleControls() {
  document.querySelectorAll("[data-setting]").forEach((control) => {
    const key = control.dataset.setting;
    const spec = STYLE_SCHEMA[key];
    if (!spec) return;
    const eventName = control.tagName === "SELECT" || control.type === "checkbox" ? "change" : "input";
    control.addEventListener(eventName, () => {
      const raw = spec.type === "bool" ? control.checked : control.value;
      state.style[key] = sanitizeSetting(spec, raw);
      saveStyleSettings();
      applyStyleSettings();
      if (["animation", "colorMode", "uppercase", "animSpeed", "crossword"].includes(key)) {
        state.renderedCurrent = "";
        state.renderedNext = "";
        renderSyncedLyrics();
      }
    });
  });
}

function applyStyleSettings() {
  const style = state.style;
  const root = document.documentElement.style;
  root.setProperty("--lyrics-size", `${style.fontSize}px`);
  root.setProperty("--lyrics-next-size", `${style.nextFontSize}px`);
  root.setProperty("--text", style.color);
  root.setProperty("--accent-text", style.accentColor);
  root.setProperty("--muted", style.nextColor);
  root.setProperty("--lyrics-font", FONT_FAMILIES[style.fontFamily]);
  root.setProperty("--anim-speed", String(style.animSpeed));
  root.setProperty("--line-transform", style.uppercase ? "uppercase" : "none");
  root.setProperty(
    "--lyrics-glow",
    style.glowSize > 0
      ? `0 0 ${style.glowSize}px ${style.glowColor}, 0 0 ${Math.round(style.glowSize * 1.8)}px ${style.glowColor}`
      : "0 0 0 transparent",
  );
  document.body.classList.toggle("liquid-glass", style.liquidGlass);

  ANIMATIONS.forEach((name) => document.body.classList.toggle(`anim-${name}`, style.animation === name));

  document.querySelectorAll("[data-setting]").forEach((control) => {
    const value = style[control.dataset.setting];
    if (control.type === "checkbox") control.checked = Boolean(value);
    else control.value = String(value);
  });

  trackToast.style.alignSelf = { left: "flex-start", center: "center", right: "flex-end" }[style.toastAlign];
  window.requestAnimationFrame(applyMarqueeIfNeeded);
}

function wordTone(rowIndex, globalIndex, word) {
  const mode = state.style.colorMode;
  if (mode === "words") return globalIndex % 2 === 1;
  if (mode === "rows") return rowIndex % 2 === 1;
  if (mode === "hero") return rowIndex === 0;
  if (mode === "random") {
    let hash = 2166136261;
    const seed = `${state.track?.id || ""}|${word}|${globalIndex}`;
    for (let i = 0; i < seed.length; i += 1) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return Math.abs(hash) % 3 === 0;
  }
  return false;
}


function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function normalizeColor(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(value || "") ? value.toLowerCase() : fallback;
}

function applyMarqueeIfNeeded() {
  document.querySelectorAll(".scroll-line").forEach((line) => {
    line.classList.remove("is-marquee");
    line.style.removeProperty("--scroll-distance");
    line.style.removeProperty("--scroll-duration");

    const text = line.querySelector(".line-text");
    if (!text) return;
    const overflow = text.scrollWidth - line.clientWidth;
    if (overflow <= 8) return;

    const distance = overflow + 28;
    const available = Number(line.dataset.duration || 0);
    const byDistance = distance / 36;
    const byLyricTime = available > 0 ? Math.max(1.8, available / 1000 - 0.35) : byDistance;
    const duration = Math.max(1.8, Math.min(byDistance, byLyricTime, 16));
    const delay = available > 0 ? Math.max(0.25, Math.min(0.9, available / 1000 * 0.16)) : 0.75;
    line.style.setProperty("--scroll-distance", `${distance}px`);
    line.style.setProperty("--scroll-duration", `${duration}s`);
    line.style.setProperty("--scroll-delay", `${delay}s`);
    text.style.setProperty("--scroll-distance", `${distance}px`);
    text.style.setProperty("--scroll-duration", `${duration}s`);
    text.style.setProperty("--scroll-delay", `${delay}s`);
    line.classList.add("is-marquee");
  });
}

function getLyricLineDuration(index) {
  if (!state.lyrics?.lines?.length || index < 0) return 0;
  const current = state.lyrics.lines[index];
  const next = state.lyrics.lines[index + 1];
  if (!current || !next) return 4500;
  return Math.max(1200, next.time - current.time);
}
