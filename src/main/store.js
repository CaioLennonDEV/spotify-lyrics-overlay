const { app } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");

function userFile(name) {
  return path.join(app.getPath("userData"), name);
}

async function readJson(name, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(userFile(name), "utf8"));
  } catch {
    return fallback;
  }
}

async function writeJson(name, data) {
  await fs.mkdir(app.getPath("userData"), { recursive: true });
  await fs.writeFile(userFile(name), JSON.stringify(data, null, 2), "utf8");
}

async function removeFile(name) {
  try {
    await fs.unlink(userFile(name));
  } catch {
    // Já removido.
  }
}

module.exports = { userFile, readJson, writeJson, removeFile };
