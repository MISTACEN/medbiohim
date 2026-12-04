import { describe, expect, it } from "vitest";

import { CHAIN, COMPONENTS, CONTRIBUTION } from "../content";

/**
 * Страница «Как устроен сайт» рассказывает о внутренностях — значит, тест
 * обязан следить, чтобы туда не попали секреты и приватные адреса, а цепочка
 * запроса шла в правильном порядке.
 */
describe("tech: содержание страницы", () => {
  it("цепочка идёт от браузера к базе и не пустая", () => {
    expect(CHAIN.length).toBeGreaterThanOrEqual(4);
    expect(CHAIN[0].title.toLowerCase()).toContain("браузер");
    expect(CHAIN[CHAIN.length - 1].text.toLowerCase()).toContain("postgres");
    for (const step of CHAIN) expect(step.text.trim().length).toBeGreaterThan(20);
  });

  it("правила называют серверную проверку прав и источник истины", () => {
    const text = COMPONENTS.map((c) => `${c.title} ${c.text}`).join(" ").toLowerCase();
    expect(text).toContain("сервер");
    expect(text).toContain("источник истины");
  });

  it("нет ключей, токенов и приватных адресов", () => {
    const text = JSON.stringify([CHAIN, COMPONENTS, CONTRIBUTION]);
    expect(text).not.toMatch(/AIza[0-9A-Za-z_-]{10,}|sk-[A-Za-z0-9]{10,}|eyJ[A-Za-z0-9_-]{10,}/);
    expect(text).not.toMatch(/supabase\.co|workers\.dev|vercel\.app/i);
    expect(text).not.toMatch(/DB_URL|SERVICE_KEY|SECRET/);
  });

  it("советы по помощи не обещают лишнего", () => {
    expect(CONTRIBUTION.length).toBeGreaterThanOrEqual(3);
    for (const item of CONTRIBUTION) expect(item.trim().length).toBeGreaterThan(20);
  });
});
