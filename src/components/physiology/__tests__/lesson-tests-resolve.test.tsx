import { readFileSync } from "node:fs";
import path from "node:path";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PhysiologyPractice from "@/components/physiology/PhysiologyPractice";

/**
 * Тесты занятия: меню хранит только адрес группы (банк + диапазон номеров),
 * а не вопросы. Раньше карточка показывала «0 вопросов», а «Начать» открывал
 * пустой прогон. Здесь проверяем на реальном контенте, что срез собирается.
 */

const CONTENT = path.resolve(process.cwd(), "public", "content", "physiology");

function readJson(name: string) {
  return JSON.parse(readFileSync(path.join(CONTENT, `${name}.json`), "utf-8"));
}

function collectionResponse(key: string, doc: unknown) {
  return new Response(
    JSON.stringify({
      ok: true,
      data: { collection: { key, metadata: { rest: {}, source_keys: [] } }, items: [{ data: doc }] },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      const url = typeof input === "string" ? input : String((input as { url?: string }).url ?? "");
      // MIGRATE-15 W1: loadCollection читает наборы из API content-collections, статики больше нет.
      const key = decodeURIComponent(url).match(/\/content-collections\/physiology:([\w-]+)/);
      if (key) return collectionResponse(`physiology:${key[1]}`, readJson(key[1]));
      const match = url.match(/\/content\/physiology\/([\w-]+)\.json/);
      if (match) return { ok: true, status: 200, json: async () => readJson(match[1]) };
      return { ok: false, status: 404, json: async () => ({}) };
    }),
  );
});

function buttonContaining(needle: string): HTMLElement {
  const found = screen.getAllByRole("button").find((button) => (button.textContent || "").includes(needle));
  if (!found) throw new Error(`Кнопка не найдена: ${needle}`);
  return found;
}

describe("тесты занятия собираются из срезов банка", () => {
  it("кровь: первое занятие показывает свои 84 вопроса, а не ноль", async () => {
    const manual = readJson("krov-endokrin");
    const lesson = manual.lessons[0] as {
      title: string;
      tests: Array<{ bank: number; from: number; to: number }>;
    };
    expect(lesson.tests.length, "у первого занятия крови нет тестовых групп").toBeGreaterThan(0);

    const bank = manual.banks[lesson.tests[0].bank];
    const expected = bank.questions.filter(
      (question: { number: number }) =>
        question.number >= lesson.tests[0].from && question.number <= lesson.tests[0].to,
    ).length;
    expect(expected).toBeGreaterThan(50);

    render(<PhysiologyPractice />);
    await waitFor(() => expect(screen.getAllByRole("button").length).toBeGreaterThan(3), { timeout: 15000 });
    fireEvent.click(buttonContaining("крови и эндокринной"));
    await waitFor(() => expect(screen.getByText(lesson.title)).toBeInTheDocument(), { timeout: 15000 });
    fireEvent.click(buttonContaining(lesson.title.slice(0, 24)));

    // Заголовок раздела тестов + карточка группы с реальным числом вопросов.
    await waitFor(() => expect(screen.getByText(/Тесты занятия/)).toBeInTheDocument(), { timeout: 15000 });
    const card = screen
      .getAllByRole("article")
      .find((node) => /вопрос/.test(node.textContent || "") && !/^0 вопрос/.test((node.textContent || "").trim()));
    expect(card, "карточка теста занятия не нашлась").toBeTruthy();
    expect(card!.textContent).toContain(`${expected}`);
    expect(card!.textContent).not.toMatch(/^0 вопрос/);
  });
});
