import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * B-019 / B-124: на телефоне фиксированное нижнее меню накрывает главную
 * кнопку экрана, и тап уводит из задания. Контракт держится в двух местах:
 * globals.css (класс-запас + липкий ряд) и компонент, который их включает.
 * Геометрию в jsdom не проверить, поэтому гейт проверяет контракт классов.
 */
const ROOT = path.resolve(import.meta.dirname, "..");

test("globals.css задаёт запас под меню и липкий ряд действий", async () => {
  const css = await readFile(path.join(ROOT, "src/app/globals.css"), "utf8");
  assert.match(css, /\.page-above-nav\s*\{[^}]*padding-bottom/, "нет .page-above-nav с padding-bottom");
  assert.match(css, /\.cta-above-nav\s*\{[^}]*position:\s*sticky/, "нет .cta-above-nav со sticky");
  assert.match(css, /--bottom-nav-height:\s*calc\(62px \+ max\(8px,\s*env\(safe-area-inset-bottom\)\)\)/,
    "высота меню должна считаться той же формулой, что в MobileNav");
});

test("тренажёр препаратов крови включает запас под меню", async () => {
  const src = await readFile(path.join(ROOT, "src/components/trainers/BloodPreparationTrainer.tsx"), "utf8");
  assert.match(src, /page-above-nav/, "страница тренажёра должна иметь запас под меню");
  assert.match(src, /cta-above-nav/, "ряд «Проверить» должен липнуть над меню");
});
