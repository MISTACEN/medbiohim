import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * QA-09: обход 110 маршрутов нашёл `/tests` без `h1`. Заголовок в вёрстке был —
 * `TestsPageHero` рисует `h1` «Тесты и банки вопросов», — но оболочка страницы
 * (`src/app/tests/page.tsx`) отдаёт его только после `authLoading` и при
 * наличии сессии; гость и первый кадр (SSR/Suspense) получали скелетоны и
 * карточку «Войдите» без заголовка первого уровня.
 *
 * Тест держит оболочку страницы: у каждого состояния /tests есть `h1`, а
 * загруженное состояние по-прежнему берёт заголовок из hero (единственный h1,
 * без дубля). Гейт читает исходник: у vitest `include` ограничен каталогом
 * `src/components`, а страница лежит в `src/app`.
 */
const ROOT = join(process.cwd(), "src");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

describe("QA-09: h1 на /tests", () => {
  const page = read("app/tests/page.tsx");

  it("ожидание сессии и гость получают заголовок первого уровня", () => {
    expect(page).toMatch(/authLoading[\s\S]*?<h1/);
    expect(page).toMatch(/!hasToken\(\)[\s\S]*?<h1/);
  });

  it("загруженное состояние берёт h1 из шапки раздела, а не второй свой", () => {
    const hero = read("components/tests-hub/catalog/TestsPageHero.tsx");
    expect(hero).toContain("<h1");
    // В оболочке только два h1 — для ожидания и для гостя; в загруженном
    // состоянии оболочка заголовок не рисует (иначе на странице два h1).
    // Считаем именно теги, а не любые упоминания в комментариях.
    expect(page.match(/<h1[\s>]/g)?.length).toBe(2);
  });
});
