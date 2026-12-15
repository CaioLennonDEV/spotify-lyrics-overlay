const http = require("node:http");
const crypto = require("node:crypto");
const { shell } = require("electron");
const { readJson, writeJson, removeFile } = require("./store");
const { fetchWithTimeout, readResponseJson } = require("./http");
const { sendToMainWindow } = require("./windows");

const SPOTIFY_AUTH_URL = "https://accounts.spotify.com/authorize";
const SPOTIFY_TOKEN_URL = "https://accounts.spotify.com/api/token";
const REDIRECT_URI = "http://127.0.0.1:8766/callback";
const SCOPES = ["user-read-currently-playing", "user-read-playback-state"];

let authServer = null;
let pkceVerifier = "";

function randomString(length) {
  return crypto.randomBytes(length).toString("base64url").slice(0, length);
}

function sha256Base64Url(value) {
  return crypto.createHash("sha256").update(value).digest("base64url");
}

async function stopAuthServer() {
  if (!authServer) return;
  const server = authServer;
  authServer = null;
  await new Promise((resolve) => server.close(resolve));
}

async function startAuth(clientId) {
  if (!clientId) throw new Error("O Client ID é obrigatório.");
  await writeJson("config.json", { clientId });

  pkceVerifier = randomString(96);
  const codeChallenge = sha256Base64Url(pkceVerifier);

  await stopAuthServer();
  authServer = http.createServer(async (req, res) => {
    const url = new URL(req.url, REDIRECT_URI);
    if (url.pathname !== "/callback") {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const code = url.searchParams.get("code");
    const error = url.searchParams.get("error");
    if (error || !code) {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(error || "Código ausente");
      sendToMainWindow("auth:error", error || "Código de autorização ausente.");
      return;
    }

    try {
      await exchangeCode(clientId, code);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end("<h1>Spotify conectado</h1><p>Você já pode fechar esta aba.</p>");
      sendToMainWindow("auth:success");
    } catch (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end(err.message);
      sendToMainWindow("auth:error", err.message);
    } finally {
      await stopAuthServer();
    }
  });

  await new Promise((resolve, reject) => {
    authServer.once("error", reject);
    authServer.listen(8766, "127.0.0.1", resolve);
  });

  const authUrl = new URL(SPOTIFY_AUTH_URL);
  authUrl.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    scope: SCOPES.join(" "),
    redirect_uri: REDIRECT_URI,
    code_challenge_method: "S256",
    code_challenge: codeChallenge,
  }).toString();

  await shell.openExternal(authUrl.toString());
}

async function exchangeCode(clientId, code) {
  const response = await fetchWithTimeout(SPOTIFY_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: pkceVerifier,
    }),
  });

  const data = await readResponseJson(response);
  if (!response.ok) throw new Error(data?.error_description || data?.error || "Falha ao trocar o código pelo token.");
  if (!data?.access_token) throw new Error("O Spotify não retornou um token de acesso.");
  await storeToken(data);
}

async function storeToken(data) {
  const current = await readJson("token.json", {});
  await writeJson("token.json", {
    access_token: data.access_token,
    refresh_token: data.refresh_token || current.refresh_token,
    expires_at: Date.now() + Number(data.expires_in || 3600) * 1000,
  });
}

function getConfig() {
  return readJson("config.json", {});
}

async function getToken() {
  const token = await readJson("token.json", null);
  if (!token) return null;
  if (Date.now() < token.expires_at - 60000) return token;

  const { clientId } = await getConfig();
  if (!clientId || !token.refresh_token) return null;

  const response = await fetchWithTimeout(SPOTIFY_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: token.refresh_token,
      client_id: clientId,
    }),
  });

  const data = await readResponseJson(response);
  if (!response.ok) {
    if (response.status === 400 || response.status === 401 || data?.error === "invalid_grant") {
      await removeFile("token.json");
    }
    throw new Error(data?.error_description || data?.error || "Não foi possível renovar o token do Spotify.");
  }

  if (!data?.access_token) throw new Error("O Spotify não retornou um token de acesso.");
  await storeToken(data);
  return readJson("token.json", null);
}

async function authStatus() {
  const config = await getConfig();
  const token = await readJson("token.json", null);
  return { connected: Boolean(token), clientId: config.clientId || "" };
}

async function disconnect() {
  await removeFile("token.json");
  return true;
}

module.exports = { startAuth, getToken, authStatus, disconnect };
