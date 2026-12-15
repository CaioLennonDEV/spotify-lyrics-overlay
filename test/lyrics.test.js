const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("../src/main/lyrics-core");

test("parseLrc lê minutos, segundos e frações", () => {
  const lines = core.parseLrc("[00:01.50] Olá\n[01:02.5] Mundo\n[00:03] Sem fração");
  assert.deepEqual(lines, [
    { time: 1500, text: "Olá" },
    { time: 3000, text: "Sem fração" },
    { time: 62500, text: "Mundo" },
  ]);
});

test("parseLrc suporta vários timestamps na mesma linha e ignora metadados", () => {
  const lines = core.parseLrc("[ar:Artista]\n[00:10.00][00:20.00] Refrão");
  assert.deepEqual(lines, [
    { time: 10000, text: "Refrão" },
    { time: 20000, text: "Refrão" },
  ]);
});

test("isLikelyLyricMatch respeita a tolerância de 5 s", () => {
  const track = { durationMs: 200000 };
  assert.equal(core.isLikelyLyricMatch(track, { duration: 204 }), true);
  assert.equal(core.isLikelyLyricMatch(track, { duration: 210 }), false);
  assert.equal(core.isLikelyLyricMatch(track, null), false);
  assert.equal(core.isLikelyLyricMatch(track, {}), true);
});

test("pickBestSearchResult prefere letra sincronizada com duração compatível", () => {
  const track = { durationMs: 180000 };
  const results = [
    { id: 1, duration: 300, syncedLyrics: "[00:01.00] x" },
    { id: 2, duration: 180, plainLyrics: "a\nb" },
    { id: 3, duration: 181, syncedLyrics: "[00:01.00] y" },
  ];
  assert.equal(core.pickBestSearchResult(track, results).id, 3);
  assert.equal(core.pickBestSearchResult(track, [results[0]]), null);
  assert.equal(core.pickBestSearchResult(track, null), null);
});

test("buildLyricsResult classifica synced, plain e none", () => {
  assert.equal(core.buildLyricsResult({ syncedLyrics: "[00:01.00] a" }).source, "synced");
  assert.deepEqual(core.buildLyricsResult({ plainLyrics: "a\n\nb" }).plain, ["a", "b"]);
  assert.equal(core.buildLyricsResult({}).source, "none");
});

test("cache expira conforme o TTL", () => {
  const cache = {};
  core.putCachedLyrics(cache, "t1", { source: "synced" }, 1000, 0);
  assert.deepEqual(core.getCachedLyrics(cache, "t1", 500), { source: "synced" });
  assert.equal(core.getCachedLyrics(cache, "t1", 1500), null);
  assert.equal("t1" in cache, false);
});

test("cache remove as entradas mais antigas acima do limite", () => {
  const cache = {};
  for (let i = 0; i < core.MAX_LYRICS_CACHE_ENTRIES + 3; i += 1) {
    core.putCachedLyrics(cache, `t${i}`, { source: "none" }, 1000, i);
  }
  assert.equal(Object.keys(cache).length, core.MAX_LYRICS_CACHE_ENTRIES);
  assert.equal("t0" in cache, false);
  assert.equal(`t${core.MAX_LYRICS_CACHE_ENTRIES + 2}` in cache, true);
});
