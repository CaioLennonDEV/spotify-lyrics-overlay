const LYRICS_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LYRICS_NONE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_LYRICS_CACHE_ENTRIES = 500;
const DURATION_TOLERANCE_S = 5;

function parseLrc(text) {
  const lines = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const matches = Array.from(raw.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g));
    if (!matches.length) continue;
    const lyric = raw.replace(/\[[^\]]+\]/g, "").trim();
    for (const match of matches) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fraction = Number((match[3] || "0").padEnd(3, "0"));
      lines.push({ time: minutes * 60000 + seconds * 1000 + fraction, text: lyric });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

function isLikelyLyricMatch(track, data) {
  if (!data) return false;
  const returnedDuration = Number(data.duration || 0);
  if (returnedDuration && track.durationMs) {
    const expectedDuration = track.durationMs / 1000;
    if (Math.abs(returnedDuration - expectedDuration) > DURATION_TOLERANCE_S) return false;
  }
  return true;
}

function pickBestSearchResult(track, results) {
  if (!Array.isArray(results)) return null;
  const candidates = results.filter((item) => isLikelyLyricMatch(track, item) && (item.syncedLyrics || item.plainLyrics));
  return candidates.find((item) => item.syncedLyrics) || candidates[0] || null;
}

function buildLyricsResult(data) {
  if (data.syncedLyrics) {
    return { lines: parseLrc(data.syncedLyrics), plain: [], source: "synced" };
  }
  const plain = (data.plainLyrics || "").split(/\r?\n/).filter(Boolean);
  return { lines: [], plain, source: plain.length ? "plain" : "none" };
}

function getCachedLyrics(cache, trackId, now = Date.now()) {
  const entry = cache[trackId];
  if (!entry) return null;

  if (entry.result) {
    const maxAge = Number(entry.ttlMs || 0) || (entry.result.source === "none" ? LYRICS_NONE_TTL_MS : LYRICS_CACHE_TTL_MS);
    if (now - Number(entry.savedAt || 0) < maxAge) return entry.result;
  }

  delete cache[trackId];
  return null;
}

function putCachedLyrics(cache, trackId, result, ttlMs, now = Date.now()) {
  cache[trackId] = { savedAt: now, ttlMs, result };
  const entries = Object.entries(cache);
  if (entries.length > MAX_LYRICS_CACHE_ENTRIES) {
    entries
      .sort(([, a], [, b]) => Number(a?.savedAt || 0) - Number(b?.savedAt || 0))
      .slice(0, entries.length - MAX_LYRICS_CACHE_ENTRIES)
      .forEach(([key]) => delete cache[key]);
  }
  return cache;
}

module.exports = {
  LYRICS_CACHE_TTL_MS,
  LYRICS_NONE_TTL_MS,
  MAX_LYRICS_CACHE_ENTRIES,
  parseLrc,
  isLikelyLyricMatch,
  pickBestSearchResult,
  buildLyricsResult,
  getCachedLyrics,
  putCachedLyrics,
};
