import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * B-156: приглушённый текст (--muted) обязан проходить AA (4.5:1) на фоне
 * своей же темы. В четырёх светлых стеклянных темах было 3.51–3.70 — так
 * покрашены подписи, неактивные вкладки и пояснения.
 *
 * decision 2026-12-03: темним сам цвет, а не ставим полужирный — вес шрифта
 * в теме задаёт компонент, а токен должен быть контрастным в любом месте.
 */
const ROOT = path.resolve(import.meta.dirname, "..");

function luminance(hex) {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Блоки-темы: тело селектора с html[data-theme="…"] и его объявления. */
function themeBlocks(css) {
  const out = [];
  const re = /([^{}]*html\[data-theme="[^"]+"\][^{}]*)\{/g;
  let m;
  while ((m = re.exec(css))) {
    let depth = 1;
    let i = re.lastIndex;
    while (i < css.length && depth > 0) {
      if (css[i] === "{") depth += 1;
      else if (css[i] === "}") depth -= 1;
      i += 1;
    }
    const name = /html\[data-theme="([^"]+)"/.exec(m[1])?.[1] ?? "?";
    out.push({ name, body: css.slice(re.lastIndex, i - 1) });
  }
  return out;
}

test("--muted проходит AA 4.5:1 на фоне своей темы", async () => {
  const css = await readFile(path.join(ROOT, "src/app/globals.css"), "utf8");
  const blocks = themeBlocks(css);
  assert.ok(blocks.length >= 5, `ожидалось ≥5 тем, найдено ${blocks.length}`);
  const failures = [];
  for (const { name, body } of blocks) {
    const muted = /--muted:\s*(#[0-9a-fA-F]{6})/.exec(body)?.[1];
    const bg = /--background:\s*(#[0-9a-fA-F]{6})/.exec(body)?.[1];
    if (!muted || !bg) continue;
    const ratio = contrast(muted, bg);
    if (ratio < 4.5) failures.push(`${name}: --muted ${muted} на ${bg} = ${ratio.toFixed(2)}`);
  }
  assert.deepEqual(failures, [], `низкий контраст приглушённого текста:\n${failures.join("\n")}`);
});
