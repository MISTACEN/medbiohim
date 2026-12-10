/**
 * Стражи мобильной доступности: тап-таргет 44 px.
 *
 * Проверка живьём 11.12.2026 (390×844, прод) показала: промахивается палец по
 * крошкам (24 px), чипам длительности (40 px), «Скрыть ответы» (38), select темы
 * (38), кнопкам расписания (38×38). Такие вещи возвращаются при следующей же
 * правке вёрстки, если их не сторожить.
 *
 * Проверки текстовые (как остальные контракты проекта): дешёвые, без браузера,
 * ловят именно ту регрессию, из-за которой пол перестанет работать — утилиты
 * вида `min-h-10` перебивают `min-height` без `!important`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (...parts) => readFileSync(join(ROOT, ...parts), "utf8");

test("globals.css держит пол 44 px для управляющих элементов на телефоне", () => {
  const css = read("src", "app", "globals.css");
  // Пол обязан жить в мобильном медиа-блоке и обязан быть !important:
  // иначе утилита .min-h-10 (специфичность класса) побеждает.
  const mediaIndex = css.indexOf("@media (max-width: 1023px)");
  assert.ok(mediaIndex > 0, "нет мобильного медиа-блока");
  const block = css.slice(mediaIndex);
  for (const selector of [
    "header button",
    'header a[class*="rounded"]',
    "main button",
    'main [role="button"]',
    "main select",
    'main a[class*="flex"]',
    'main a[class*="rounded"]',
  ]) {
    assert.ok(block.includes(selector), `в поле 44 px нет селектора ${selector}`);
  }
  assert.match(block, /min-height:\s*44px\s*!important/, "пол 44 px должен быть !important");
});

test("кнопочные классы темы не ниже 44 px без медиа-запроса", () => {
  const css = read("src", "app", "globals.css");
  for (const cls of [".btn-primary", ".btn-secondary", ".btn-pill", ".btn-danger"]) {
    const start = css.indexOf(`${cls} {`);
    assert.ok(start > 0, `нет класса ${cls}`);
    const line = css.slice(start, css.indexOf("}", start));
    assert.ok(line.includes("min-h-11"), `${cls} без min-h-11 — на телефоне будет 38 px`);
  }
});

test("крошки не мельче 44 px на телефоне и остаются компактными на десктопе", () => {
  const src = read("src", "components", "layout", "Breadcrumbs.tsx");
  assert.ok(src.includes("min-h-11"), "крошки потеряли мобильную высоту 44 px");
  assert.ok(src.includes("sm:min-h-6"), "крошки потеряли компактный десктопный вид");
});

test("нижнее меню учтено в отступах контента", () => {
  const shell = read("src", "components", "layout", "AppShell.tsx");
  assert.ok(shell.includes("--bottom-nav-safe"), "AppShell не оставляет место под нижнее меню");
  const css = read("src", "app", "globals.css");
  assert.match(css, /scroll-padding-bottom:\s*var\(--bottom-nav-safe\)/);
});
