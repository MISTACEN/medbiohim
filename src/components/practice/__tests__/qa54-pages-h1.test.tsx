import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * QA54-H1-MISSING (волна 54): у /tools?tab=tutor, /practice и /homework
 * в состоянии ожидания сессии/гостя не было `h1`. Гость и первый кадр
 * (SSR/Suspense) получали скелетоны или карточку «Войдите» без заголовка
 * первого уровня. Здесь — исходный гейт по образцу QA-09: у каждого
 * состояния есть `h1`, а загруженное состояние не получает второй `h1`.
 */
const ROOT = join(process.cwd(), "src");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

describe("QA54: h1 на /tools, /practice, /homework", () => {
  it("/tools отдаёт sr-only h1 в любом состоянии", () => {
    const page = read("app/tools/page.tsx");
    expect(page.match(/<h1[\s>]/g)?.length).toBe(1);
    expect(page).toMatch(/<h1[^>]*className="sr-only"[^>]*>Инструменты — Медбиохим<\/h1>/);
  });

  it("/practice: ожидание сессии и гость получают h1, у вошедшего один видимый h1", () => {
    const view = read("components/practice/PracticeView.tsx");
    expect(view).toMatch(/authLoading[\s\S]*?<h1/);
    expect(view).toMatch(/!hasToken\(\)[\s\S]*?<h1/);
    // Два sr-only h1 в ветках ожидания/гостя + один видимый в шапке базы.
    expect(view.match(/<h1[\s>]/g)?.length).toBe(3);
    expect(view).toContain("База вопросов</h1>");
    // wave56: в compact-режиме (/tests?view=questions) у страницы уже есть свой h1,
    // поэтому оба sr-only h1 не выводятся — иначе в кадре загрузки два h1.
    expect(view.match(/\{!compact && <h1 className="sr-only">/g)?.length).toBe(2);
  });

  it("/homework: ожидание сессии получает h1, у гостя и вошедшего по одному h1", () => {
    const page = read("app/homework/page.tsx");
    expect(page).toMatch(/authLoading[\s\S]*?<h1/);
    // sr-only в ожидании + видимый у гостя + видимый у вошедшего.
    expect(page.match(/<h1[\s>]/g)?.length).toBe(3);
  });
});
