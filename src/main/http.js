const { net } = require("electron");

const REQUEST_TIMEOUT_MS = 10000;

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await net.fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error("A requisição demorou demais. Verifique sua conexão.");
    }
    console.error("Falha de rede:", url, err);
    throw new Error("Sem conexão com o Spotify/LRCLIB (internet, proxy ou firewall?).");
  } finally {
    clearTimeout(timeout);
  }
}

async function readResponseJson(response) {
  return response.json().catch(() => null);
}

module.exports = { fetchWithTimeout, readResponseJson };
