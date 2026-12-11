/**
 * PWA-оболочка: контракты `globals.css`, которые ломаются «на глаз».
 *
 * 1. `prefers-reduced-motion` — не только длительность: постинговые задержки
 *    списков (`animation-delay`) держали карточку невидимой ещё 90 мс.
 * 2. Полоса прокрутки на жестовых устройствах скрывается `scrollbar-width` /
 *    `::-webkit-scrollbar`, а НЕ `overflow: hidden` — `overflow` на body делает
 *    его скролл-контейнером и убивает `position: sticky` (липкий CTA теста).
 * 3. `overscroll-behavior` глушит pull-to-refresh и «резинку», не создавая
 *    скролл-контейнер.
 *
 * Геометрию в node не проверить, поэтому гейт держит сам текст правил; живое
 * поведение снимается замером в браузере (отчёт агента).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Якоря ниже содержат «\n». На Windows git выкладывает файл с CRLF, и сверка
// текста падала не из-за CSS, а из-за переводов строк (локально — падало,
// в CI на Linux — проходило). Поэтому сравниваем нормализованный текст.
const css = (await readFile(path.join(ROOT, "src/app/globals.css"), "utf8")).replace(/\r\n/g, "\n");

/**
 * Тело правила по якорю (селектор + начало содержимого). Якорь обязан быть
 * уникальным: в файле несколько `html {}`/`body {}`/`@media (pointer: coarse)`,
 * и по первому вхождению легко проверить не тот блок.
 */
function cssBlock(source, anchor) {
  const start = source.indexOf(anchor);
  if (start < 0) return "";
  const open = source.indexOf("{", start);
  if (open < 0) return "";
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    else if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  return "";
}

test("prefers-reduced-motion гасит и задержки анимаций, и переходы", () => {
  const block = cssBlock(css, "@media (prefers-reduced-motion: reduce)");
  assert.ok(block, "нет блока prefers-reduced-motion");
  for (const [rule, label] of [
    [/animation-duration:\s*\.?0*\.01ms\s*!important/, "animation-duration"],
    [/animation-delay:\s*0ms\s*!important/, "animation-delay"],
    [/animation-iteration-count:\s*1\s*!important/, "animation-iteration-count"],
    [/transition-duration:\s*\.?0*\.01ms\s*!important/, "transition-duration"],
    [/transition-delay:\s*0ms\s*!important/, "transition-delay"],
    [/scroll-behavior:\s*auto\s*!important/, "scroll-behavior"],
  ]) {
    assert.match(block, rule, `в reduced-motion нет правила ${label}`);
  }
  // Универсальный селектор — иначе Tailwind `animate-*` (pulse/spin/ping) проедет мимо.
  assert.match(block, /\*,\s*\*::before,\s*\*::after/, "правило должно бить по всем элементам и псевдоэлементам");
});

test("скроллбар скрывается без overflow: hidden и sticky не ломается", () => {
  const coarse = cssBlock(css, "@media (pointer: coarse) {\n  html {");
  assert.ok(coarse, "нет блока @media (pointer: coarse) со скрытием полосы");
  assert.match(coarse, /scrollbar-width:\s*none/, "полоса скрывается через scrollbar-width");
  assert.match(coarse, /html::-webkit-scrollbar\s*\{[^}]*width:\s*0/, "webkit-полоса скрыта нулевой шириной");

  const body = cssBlock(css, "body {\n  min-height: 100vh");
  assert.ok(body, "нет базового блока body");
  assert.match(body, /overflow-x:\s*clip/, "body обязан резать по горизонтали через clip");
  assert.doesNotMatch(css, /body\s*\{[^}]*overflow(?:-y)?:\s*hidden/, "overflow: hidden на body убивает position: sticky");
});

test("overscroll-behavior глушит жесты, но не создаёт скролл-контейнер", () => {
  const html = cssBlock(css, "html {\n  -webkit-text-size-adjust");
  assert.ok(html, "нет базового блока html");
  assert.match(html, /overscroll-behavior-y:\s*contain/, "нет overscroll-behavior-y на корне");
  assert.match(html, /overscroll-behavior-x:\s*none/, "горизонтальный свайп-назад должен остаться отключённым");
  assert.doesNotMatch(html, /overflow:\s*hidden/, "overflow: hidden на html ломает sticky так же, как на body");
});
