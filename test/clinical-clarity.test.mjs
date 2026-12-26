import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Clinical clarity — контракт слоя `.cl-*` и производных токенов (волна 54+).
 *
 * Зачем: слой `.cl-*` жил только на главной (12 из 14 файлов — components/home),
 * `DESIGN_SYSTEM.md` его не знал, а `aero-glass` не получал blur для `.cl-*`
 * (в `@supports`-фолбэке получал — наборы правил были несимметричны). Этот тест
 * держит три вещи: классы и производные токены определены; стеклянные темы дают
 * `.cl-*` blur; разделы, переведённые на слой (первый — `/library`), не несут
 * сырую палитру; документ синхронен с CSS.
 */
const ROOT = process.cwd();
const css = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");
const doc = readFileSync(join(ROOT, "docs/design/DESIGN_SYSTEM.md"), "utf8");

const CL_CLASSES = [
  "cl-card",
  "cl-panel",
  "cl-sunk",
  "cl-btn",
  "cl-btn-primary",
  "cl-btn-secondary",
  "cl-btn-quiet",
  "cl-link",
  "cl-eyebrow",
];

const DERIVED_TOKENS = [
  "--hairline",
  "--hairline-strong",
  "--surface-sunk",
  "--surface-raised",
  "--track",
  "--primary-line",
];

test("globals.css: все 9 классов .cl-* определены", () => {
  for (const cls of CL_CLASSES) {
    assert.match(
      css,
      new RegExp(`\\.${cls}\\s*\\{`),
      `в globals.css нет определения .${cls}`,
    );
  }
});

test("globals.css: производные токены заданы в блоке :root + 6 тем", () => {
  const block = css.match(/:root,\s*\nhtml\[data-theme="classic-light"\][^{]*\{[^}]*--hairline:[^}]*\}/s);
  assert.ok(block, "не найден блок производных токенов (:root + classic-light …)");
  for (const token of DERIVED_TOKENS) {
    assert.match(block[0], new RegExp(`${token}\\s*:`), `в блоке производных токенов нет ${token}`);
  }
});

test("aero-glass: .cl-card/.cl-panel/.cl-sunk получают backdrop-filter, как и card", () => {
  const block = css.match(/html\[data-theme="aero-glass"\][^{]*\{[^}]*backdrop-filter[^}]*\}/s);
  assert.ok(block, "не найден blur-блок aero-glass");
  assert.match(
    block[0],
    /:is\(\.cl-card,\s*\.cl-panel,\s*\.cl-sunk\)/,
    "aero-glass: в blur-правиле нет :is(.cl-card, .cl-panel, .cl-sunk)",
  );
});

test("стеклянные темы aurora/medical/crystal: .cl-* в общем blur-правиле", () => {
  const block = css.match(/html\[data-theme="aurora-glass"\] \.card,[^{]*\{[^}]*backdrop-filter[^}]*\}/s);
  assert.ok(block, "не найден общий blur-блок aurora-glass");
  for (const theme of ["aurora-glass", "medical-glass", "crystal-glass"]) {
    assert.match(
      block[0],
      new RegExp(`html\\[data-theme="${theme}"\\]\\s*:is\\(\\.cl-card, \\.cl-panel, \\.cl-sunk\\)`),
      `в общем blur-правиле нет .cl-* для ${theme}`,
    );
  }
});

test("/library переведён на слой: .cl-card есть, сырой палитры нет", () => {
  const dir = join(ROOT, "src/components/library");
  const files = [
    ...readdirSync(dir)
      .filter((entry) => entry.endsWith(".tsx"))
      .map((entry) => join(dir, entry)),
    join(ROOT, "src/app/library/page.tsx"),
  ];
  const rawPalette = /(?:text|bg|border|from|to|via|ring)-(?:slate|indigo|red|emerald|rose|amber|gray)-\d/;
  const withLayer = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const hit = text.match(rawPalette);
    assert.equal(hit, null, `сырая палитра в ${file}: ${hit?.[0]}`);
    if (/(?:^|[\s"])cl-card(?:[\s"])/.test(text)) withLayer.push(file);
  }
  assert.ok(
    withLayer.length >= 5,
    `на .cl-card переведено ${withLayer.length} файлов /library, ожидалось ≥ 5`,
  );
});

test("/subjects переведён на слой: .cl-card есть, сырой палитры нет", () => {
  const rawPalette = /(?:text|bg|border|from|to|via|ring)-(?:slate|indigo|red|emerald|rose|amber|gray)-\d/;
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "__tests__" && entry.name !== "node_modules") walk(path);
      } else if (/\.tsx$/.test(entry.name) && !entry.name.includes(".test.")) {
        files.push(path);
      }
    }
  };
  walk(join(ROOT, "src/components/subjects"));
  walk(join(ROOT, "src/app/subjects"));
  assert.ok(files.length >= 40, `ожидалось ≥ 40 файлов /subjects, найдено ${files.length}`);
  let withLayer = 0;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const hit = text.match(rawPalette);
    assert.equal(hit, null, `сырая палитра в ${file}: ${hit?.[0]}`);
    if (/(?:^|[\s"])cl-card(?:[\s"])/.test(text)) withLayer += 1;
  }
  assert.ok(withLayer >= 3, `на .cl-card переведено ${withLayer} файлов /subjects, ожидалось ≥ 3`);
});

test("DESIGN_SYSTEM.md знает слой .cl-* и производные токены", () => {
  for (const cls of CL_CLASSES) {
    assert.ok(doc.includes(`.${cls}`), `DESIGN_SYSTEM.md не описывает .${cls}`);
  }
  for (const token of DERIVED_TOKENS) {
    assert.ok(doc.includes(token), `DESIGN_SYSTEM.md не описывает ${token}`);
  }
});
