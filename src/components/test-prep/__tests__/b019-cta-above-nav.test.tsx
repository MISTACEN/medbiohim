import { readFileSync } from "node:fs";
import { join } from "node:path";

import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AttemptRunner } from "@/components/test-prep/AttemptRunner";
import type { AttemptRunnerController } from "@/components/test-prep/useAttemptRunner";

/**
 * B-019: на телефоне 390x844 кнопка «Проверить ответ» оказывалась в полосе
 * фиксированного нижнего меню AppShell (729-799), `elementFromPoint(центр
 * кнопки)` возвращал NAV, тап открывал /study — студент выходил из теста, не
 * отправив ответ.
 *
 * jsdom не считает геометрию: у элементов нет layout, getBoundingClientRect
 * возвращает нули, поэтому координаты проверить нельзя. Проверяем контракт
 * вёрстки, который эту геометрию задаёт:
 *   - страница попытки помечена `data-attempt-page` и берёт безопасный отступ
 *     снизу из своего CSS-модуля;
 *   - CTA лежит в ряду `data-cta-bar="sticky"`, который на телефоне встаёт на
 *     `bottom: calc(высота меню + 8px)` — то есть ВЫШЕ меню, а не под ним;
 *   - высота меню в CSS считается той же формулой, что в MobileNav, включая
 *     env(safe-area-inset-bottom), иначе на iPhone с домашней полосой останется
 *     те же 30-40px перекрытия.
 * Живую геометрию (390x844, elementFromPoint) тест не подменяет — она
 * проверяется на устройстве/в браузере.
 */
// Файлы читаем от корня репозитория: в vitest import.meta.url — http-URL,
// fileURLToPath на нём падает.
const COMPONENT_DIR = join(process.cwd(), "src", "components", "test-prep");
const readSource = (name: string) => readFileSync(join(COMPONENT_DIR, name), "utf8");
const css = readSource("attempt-safe-area.module.css");

const question = {
  id: "q1",
  text: "Вопрос",
  options: [{ key: "А", label: "Первый" }, { key: "Б", label: "Второй" }],
  is_closed: true,
};

function page(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    loading: false,
    error: "",
    finished: null,
    questions: [question],
    q: question,
    idx: 0,
    setIdx: vi.fn(),
    answers: { q1: "А" },
    setAnswers: vi.fn(),
    checked: {},
    entries: [
      { option: { key: "А", label: "Первый" }, key: "А", index: 0, displayLetter: "А" },
      { option: { key: "Б", label: "Второй" }, key: "Б", index: 1, displayLetter: "Б" },
    ],
    isClosed: true,
    isMulti: false,
    selectedKeys: ["А"],
    gradingRow: undefined,
    answeredCount: 0,
    chosenText: "Первый",
    correctText: "",
    subjectSlug: "",
    busy: false,
    toggle: vi.fn(),
    answer: vi.fn(),
    finish: vi.fn(),
    ...overrides,
  } as unknown as AttemptRunnerController;
}

describe("B-019: CTA не под нижней навигацией", () => {
  // 13.12: портал включается только на телефоне (`matchMedia`), на ПК бар
  // остаётся в карточке. jsdom matchMedia нет — подставляем телефон.
  beforeEach(() => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("max-width"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    }));
  });
  afterEach(() => vi.unstubAllGlobals());
  it("«Проверить ответ» лежит в липком ряду внутри защищённого контейнера", () => {
    render(<AttemptRunner page={page()} />);

    const cta = screen.getByRole("button", { name: /Проверить ответ/ });
    const bar = cta.closest("[data-cta-bar]");

    expect(bar).not.toBeNull();
    expect(bar?.getAttribute("data-cta-bar")).toBe("sticky");
    // 13.12: бар уезжает в body порталом — иначе `position: fixed` считается от
    // карточки с transform и уходит за экран. Значит бар не внутри страницы
    // попытки, а в body, и рядом с ним должна быть распорка в потоке.
    expect(bar?.closest("[data-attempt-page]")).toBeNull();
    expect(bar?.parentElement).toBe(document.body);
    const container = document.querySelector("[data-attempt-page]");
    expect(container).not.toBeNull();
    expect(container?.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("контейнер попытки задаёт безопасный отступ снизу от высоты меню", () => {
    expect(css).toContain("--bottom-nav-height: calc(62px + max(8px, env(safe-area-inset-bottom)))");
    expect(css).toContain("--bottom-nav-safe: calc(var(--bottom-nav-height) + 8px)");
    // Специфичность выше tailwind-утилит p-4/p-6, иначе shorthand перетрёт отступ.
    expect(css).toMatch(/section\.attemptPage,\s*div\.attemptPage\s*\{[^}]*padding-bottom/);
    expect(css).toContain("scroll-margin-bottom: var(--bottom-nav-safe)");
  });

  it("ряд стоит ВЫШЕ меню и не перекрывает его", () => {
    // 13.12: sticky срабатывает только после прокрутки до естественной позиции
    // бара — в начале карточки нижние 9 px кнопки уходили под меню (замер:
    // кнопка 738–782, меню с 773). Поэтому бар фиксирован.
    expect(css).toMatch(/\.ctaBarActive\s*\{[^}]*position: fixed/);
    // bottom = высота меню + просвет: бар стоит над полосой навигации.
    expect(css).toMatch(/\.ctaBarActive\s*\{[^}]*bottom: var\(--bottom-nav-safe, 8px\)/);
    // Ниже меню (z-50) и выше контента карточки (z-20 у липкой шапки).
    expect(css).toMatch(/\.ctaBarActive\s*\{[^}]*z-index: 40/);
    // Фиксированный бар вынут из потока — отступ снизу страницы обязан
    // резервировать его высоту, иначе последний ответ уедет под бар.
    expect(css).toMatch(/--cta-bar-height/);
  });

  it("защищены обе точки входа: попытка и подготовка", () => {
    const prep = readSource("PreparationRunner.tsx");
    const attempt = readSource("AttemptRunner.tsx");
    for (const source of [prep, attempt]) {
      expect(source).toContain("styles.attemptPage");
      expect(source).toContain("data-attempt-page");
    }
    // Разные типы вопросов (выбор, пропуски, соответствия, текст) — все CTA через бар.
    const choice = readSource("ChoiceAnswer.tsx");
    const other = readSource("OtherAnswers.tsx");
    expect(choice).toContain("<SafeCtaBar");
    expect(other.match(/<SafeCtaBar/g)?.length).toBe(3);
  });

  it("глобальный мобильный CSS не делает body скролл-контейнером (иначе sticky мёртв)", () => {
    // Аудит 09.12: `html, body { overflow-x: hidden }` в мобильном медиа
    // превращал body в scroll-container, и position: sticky переставал липнуть
    // вообще — CTA уезжал под нижнее меню, хотя CSS бара был верный.
    const globals = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");
    const mobile = globals.slice(globals.indexOf("@media (max-width: 1023px)"));
    const block = mobile.slice(0, mobile.indexOf("@media", 1) === -1 ? undefined : mobile.indexOf("@media", 1));
    expect(block).not.toMatch(/html\s*,\s*body\s*\{[^}]*overflow-x:\s*hidden/);
    expect(block).toMatch(/body\s*\{[^}]*overflow-x:\s*clip/);
  });
});
