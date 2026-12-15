const { readJson, writeJson } = require("./store");
const { fetchWithTimeout, readResponseJson } = require("./http");
const core = require("./lyrics-core");

const LRCLIB = "https://lrclib.net/api";
const NONE_RESULT = () => ({ lines: [], plain: [], source: "none" });

async function save(cache, trackId, result, ttlMs) {
  core.putCachedLyrics(cache, trackId, result, ttlMs);
  await writeJson("lyrics-cache.json", cache);
}

async function fetchExact(track) {
  const params = new URLSearchParams({
    track_name: track.name,
    artist_name: track.firstArtist || track.artist,
  });
  if (track.album) params.set("album_name", track.album);
  if (track.durationMs) params.set("duration", String(Math.round(track.durationMs / 1000)));

  const response = await fetchWithTimeout(`${LRCLIB}/get?${params}`, { headers: { Accept: "application/json" } });
  if (!response.ok) return null;
  const data = await readResponseJson(response);
  return core.isLikelyLyricMatch(track, data) ? data : null;
}

async function fetchBySearch(track) {
  const params = new URLSearchParams({
    track_name: track.name,
    artist_name: track.firstArtist || track.artist,
  });
  const response = await fetchWithTimeout(`${LRCLIB}/search?${params}`, { headers: { Accept: "application/json" } });
  if (!response.ok) return null;
  return core.pickBestSearchResult(track, await readResponseJson(response));
}

async function getLyrics(track) {
  if (!track?.id) return NONE_RESULT();

  const cache = await readJson("lyrics-cache.json", {});
  const cached = core.getCachedLyrics(cache, track.id);
  if (cached) return cached;

  const data = (await fetchExact(track)) || (await fetchBySearch(track));
  if (!data) {
    const result = NONE_RESULT();
    await save(cache, track.id, result, core.LYRICS_NONE_TTL_MS);
    return result;
  }

  const result = core.buildLyricsResult(data);
  await save(cache, track.id, result, result.source === "none" ? core.LYRICS_NONE_TTL_MS : core.LYRICS_CACHE_TTL_MS);
  return result;
}

module.exports = { getLyrics };
