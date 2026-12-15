const { removeFile } = require("./store");
const { fetchWithTimeout, readResponseJson } = require("./http");
const { getToken } = require("./auth");

const SPOTIFY_API = "https://api.spotify.com/v1";

async function spotifyGet(pathname) {
  const token = await getToken();
  if (!token) return null;

  const response = await fetchWithTimeout(`${SPOTIFY_API}${pathname}`, {
    headers: { Authorization: `Bearer ${token.access_token}` },
  });

  if (response.status === 204 || response.status === 404) return null;
  if (response.status === 401) await removeFile("token.json");
  if (!response.ok) {
    const data = await readResponseJson(response);
    throw new Error(data?.error?.message || "A requisição ao Spotify falhou.");
  }
  return readResponseJson(response);
}

function normalizeTrack(player) {
  const item = player?.item;
  if (!item || item.type !== "track") return null;
  return {
    id: item.id,
    name: item.name,
    artist: item.artists?.map((artist) => artist.name).join(", ") || "",
    firstArtist: item.artists?.[0]?.name || "",
    album: item.album?.name || "",
    durationMs: item.duration_ms || 0,
    progressMs: player.progress_ms || 0,
    isPlaying: Boolean(player.is_playing),
  };
}

async function getPlayer() {
  return normalizeTrack(await spotifyGet("/me/player"));
}

module.exports = { getPlayer, normalizeTrack };
