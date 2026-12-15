const test = require("node:test");
const assert = require("node:assert/strict");
const Crossword = require("../src/shared/crossword");

function wordsOf(grid) {
  const map = new Map(grid.cells.map((cell) => [`${cell.r},${cell.c}`, cell.ch]));
  const read = (dr, dc) => {
    const found = [];
    for (const cell of grid.cells) {
      const prev = `${cell.r - dr},${cell.c - dc}`;
      if (map.has(prev)) continue;
      let text = "";
      let r = cell.r;
      let c = cell.c;
      while (map.has(`${r},${c}`)) {
        text += map.get(`${r},${c}`);
        r += dr;
        c += dc;
      }
      if (text.length > 1) found.push(text);
    }
    return found;
  };
  return [...read(0, 1), ...read(1, 0)].sort();
}

test("retorna null sem palavras", () => {
  assert.equal(Crossword.build([]), null);
  assert.equal(Crossword.build(["...", "!!"]), null);
});

test("palavras com letra em comum se cruzam", () => {
  const grid = Crossword.build(["casa", "sol"]);
  assert.ok(grid.cells.some((cell) => cell.cross));
  assert.equal(grid.cells.length, 4 + 3 - 1);
  assert.deepEqual(wordsOf(grid), ["CASA", "SOL"]);
});

test("palavras sem letra em comum ficam separadas, sem sobreposição", () => {
  const grid = Crossword.build(["abc", "xyz"]);
  assert.equal(grid.cells.length, 6);
  assert.ok(grid.cells.every((cell) => !cell.cross));
  const positions = new Set(grid.cells.map((cell) => `${cell.r},${cell.c}`));
  assert.equal(positions.size, 6);
});

test("ignora pontuação, trata acentos e limita palavras", () => {
  const grid = Crossword.build(["Você,", "vê", "a", "b", "c", "d", "e", "f", "g", "h"]);
  assert.ok(grid.cells.length > 0);
  assert.ok(grid.cells.every((cell) => cell.r >= 0 && cell.c >= 0 && cell.r < grid.rows && cell.c < grid.cols));
  assert.ok(wordsOf(grid).includes("VOCÊ") || grid.cells.some((cell) => cell.ch === "Ê"));
});
