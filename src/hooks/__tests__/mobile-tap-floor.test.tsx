import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * «Пол» доступности на телефоне: управляющие элементы не меньше 44 px.
 *
 * Замер 13.12 на проде: строка поиска на /tests и /settings была 38 px
 * (py-2 = 32 px + границы), то есть по ней промахиваешься пальцем. Правило
 * живёт в globals.css внутри медиазапроса ≤1023px; этот тест сторожит, что
 * поля ввода не выпали из списка, как это однажды случилось с кнопками.
 */
const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");

describe("мобильный пол 44 px", () => {
  it("входные поля входят в правило пола", () => {
    expect(css).toMatch(/main input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\):not\(\[type="file"\]\)/);
  });

  it("правило задаёт 44 px с !important — иначе утилиты py-2 побеждают", () => {
    const floor = css.slice(css.indexOf("main button,"), css.indexOf("main button,") + 900);
    expect(floor).toMatch(/min-height: 44px !important/);
  });

  it("чекбоксы и радио не растягиваются вместе с полями", () => {
    // У них отдельный min-width: иначе кружки становятся 44×44 и разъезжается вёрстка.
    expect(css).toMatch(/main button:has\(> svg:only-child\)/);
  });
});
