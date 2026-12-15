/* Gera uma grade de "palavra cruzada" a partir de uma lista de palavras.
 * Funciona no navegador (window.Crossword) e no Node (module.exports). */
(function (root) {
  const baseKey = (ch) => ch.normalize("NFD").replace(/\p{M}/gu, "");

  function toChars(word) {
    return Array.from(String(word).toUpperCase()).filter((ch) => /[\p{L}\p{N}]/u.test(ch));
  }

  function build(words, options = {}) {
    const maxWords = options.maxWords || 7;
    const items = words
      .map((word) => toChars(word))
      .filter((chars) => chars.length)
      .slice(0, maxWords)
      .map((chars) => ({ chars, keys: chars.map(baseKey) }));
    if (!items.length) return null;

    const ordered = items.slice().sort((a, b) => b.chars.length - a.chars.length);
    const cells = new Map();
    const placed = [];
    let sequence = 0;
    const id = (r, c) => `${r},${c}`;

    function check(item, r, c, dir) {
      const dr = dir === "v" ? 1 : 0;
      const dc = dir === "h" ? 1 : 0;
      const n = item.keys.length;
      if (cells.has(id(r - dr, c - dc)) || cells.has(id(r + dr * n, c + dc * n))) return -1;
      let crossings = 0;
      for (let k = 0; k < n; k += 1) {
        const pr = r + dr * k;
        const pc = c + dc * k;
        const cell = cells.get(id(pr, pc));
        if (cell) {
          if (cell.key !== item.keys[k] || cell.dirs.has(dir)) return -1;
          crossings += 1;
        } else if (cells.has(id(pr + dc, pc + dr)) || cells.has(id(pr - dc, pc - dr))) {
          return -1;
        }
      }
      return crossings;
    }

    function bounds(extra) {
      let minR = Infinity;
      let maxR = -Infinity;
      let minC = Infinity;
      let maxC = -Infinity;
      const add = (r, c) => {
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minC = Math.min(minC, c);
        maxC = Math.max(maxC, c);
      };
      for (const key of cells.keys()) {
        const [r, c] = key.split(",").map(Number);
        add(r, c);
      }
      if (extra) {
        const dr = extra.dir === "v" ? 1 : 0;
        const dc = extra.dir === "h" ? 1 : 0;
        add(extra.r, extra.c);
        add(extra.r + dr * (extra.n - 1), extra.c + dc * (extra.n - 1));
      }
      return { minR, maxR, minC, maxC, area: (maxR - minR + 1) * (maxC - minC + 1) };
    }

    function place(item, r, c, dir) {
      const dr = dir === "v" ? 1 : 0;
      const dc = dir === "h" ? 1 : 0;
      item.chars.forEach((ch, k) => {
        const key = id(r + dr * k, c + dc * k);
        const existing = cells.get(key);
        if (existing) {
          existing.cross = true;
          existing.dirs.add(dir);
        } else {
          cells.set(key, { ch, key: item.keys[k], cross: false, dirs: new Set([dir]), order: sequence });
          sequence += 1;
        }
      });
      placed.push({ item, r, c, dir });
    }

    place(ordered[0], 0, 0, "h");

    for (const item of ordered.slice(1)) {
      let best = null;
      for (const p of placed) {
        const dir = p.dir === "h" ? "v" : "h";
        for (let i = 0; i < item.keys.length; i += 1) {
          for (let j = 0; j < p.item.keys.length; j += 1) {
            if (item.keys[i] !== p.item.keys[j]) continue;
            const r = p.dir === "h" ? p.r - i : p.r + j;
            const c = p.dir === "h" ? p.c + j : p.c - i;
            const crossings = check(item, r, c, dir);
            if (crossings < 1) continue;
            const { area } = bounds({ r, c, dir, n: item.keys.length });
            if (!best || area < best.area || (area === best.area && crossings > best.crossings)) {
              best = { r, c, dir, area, crossings };
            }
          }
        }
      }

      if (!best) {
        const box = bounds();
        const below = { r: box.maxR + 2, c: box.minC, dir: "h", n: item.keys.length };
        const right = { r: box.minR, c: box.maxC + 2, dir: "v", n: item.keys.length };
        const pick = bounds(below).area <= bounds(right).area ? below : right;
        best = { r: pick.r, c: pick.c, dir: pick.dir };
      }
      place(item, best.r, best.c, best.dir);
    }

    const box = bounds();
    return {
      rows: box.maxR - box.minR + 1,
      cols: box.maxC - box.minC + 1,
      cells: Array.from(cells.entries()).map(([key, cell]) => {
        const [r, c] = key.split(",").map(Number);
        return { r: r - box.minR, c: c - box.minC, ch: cell.ch, cross: cell.cross, order: cell.order };
      }),
    };
  }

  const api = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Crossword = api;
})(globalThis);
