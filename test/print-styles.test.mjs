import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** У-785: печатные стили без полей и подключение в layout. */
const ROOT = process.cwd();

test("layout.tsx импортирует print.css", () => {
  const content = readFileSync(join(ROOT, "src/app/layout.tsx"), "utf8");
  assert.match(content, /import\s+["']\.\/print\.css["'];?/);
});

test("print.css: @page без полей и @media print", () => {
  const css = readFileSync(join(ROOT, "src/app/print.css"), "utf8");
  assert.match(css, /@media\s+print\s*\{/);
  assert.match(css, /@page\s*\{[^}]*margin:\s*0\s*;[^}]*\}/);
});

test("print.css скрывает обвязку, но не все button (варианты ответов остаются)", () => {
  const css = readFileSync(join(ROOT, "src/app/print.css"), "utf8");
  assert.match(css, /\.no-print/);
  assert.match(css, /\[data-print=["']hide["']\]/);
  assert.match(css, /\bheader\b/);
  assert.match(css, /\bnav\b/);
  assert.match(css, /\baside\b/);
  assert.doesNotMatch(css, /button\s*:\s*not\(/);
  assert.doesNotMatch(css, /(^|[,{\s])button\s*[,{]/m);
});

test("print.css: белый фон, без теней/скруглений, разрыв страниц и полная ширина", () => {
  const css = readFileSync(join(ROOT, "src/app/print.css"), "utf8");
  assert.match(css, /background:\s*(white|#fff(?:fff)?)\s*!important/i);
  assert.match(css, /color:\s*(black|#000(?:000)?)\s*!important/i);
  assert.match(css, /box-shadow:\s*none/);
  assert.match(css, /border-radius:\s*0/);
  assert.match(css, /\.print-break-avoid\s*\{[^}]*break-inside:\s*avoid/);
  assert.match(css, /\bmain\b/);
  assert.match(css, /\.container/);
  assert.match(css, /max-width:\s*none\s*!important/);
  assert.match(css, /padding:\s*0\s*!important/);
});
