import { readFileSync } from "node:fs";
import path from "node:path";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PhysiologyPractice from "@/components/physiology/PhysiologyPractice";
import TestRunner from "@/components/physiology/TestRunner";

/**
 * Проверка на настоящем контенте: страница читает те же JSON, что и прод,
 * поэтому тест ловит расхождение «данные есть — UI не показывает».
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
      const url = typeof input === "string" ? input : String((input as { url?: string })?.url ?? "");
      // MIGRATE-15 W1: loadCollection читает наборы из API content-collections, статики больше нет.
      const key = decodeURIComponent(url).match(/\/content-collections\/physiology:([\w-]+)/);
      if (key) return collectionResponse(`physiology:${key[1]}`, readJson(key[1]));
      const match = url.match(/\/content\/physiology\/([\w-]+)\.json/);
      if (match) {
        return { ok: true, status: 200, json: async () => readJson(match[1]) };
      }
      // Лекции и прочие API в тесте не нужны — практикум работает без них.
      return { ok: false, status: 404, json: async () => ({}) };
    }),
  );
});

/**
 * Заголовок раздела встречается дважды — в карточке и в списке скачивания,
 * поэтому ищем кнопку-карточку, а не просто текст с совпадением.
 */
function buttonContaining(needle: string): HTMLElement {
  const found = screen.getAllByRole("button").find((button) => (button.textContent || "").includes(needle));
  if (!found) throw new Error(`Кнопка не найдена: ${needle}`);
  return found;
}

describe("PhysiologyPractice на реальном контенте", () => {
  it("доходит до занятия и раскрывает разбор к ситуационной задаче", async () => {
    const manual = readJson("krov-endokrin");
    const lesson = manual.lessons.find(
      (item: { situational: unknown[] }) =>
        typeof item.situational[0] === "object" && Boolean((item.situational[0] as { answer?: string }).answer),
    );
    expect(lesson, "в сборнике крови нет занятия с разбором ситуационной задачи").toBeTruthy();
    const first = lesson.situational[0] as { text: string; answer: string };

    render(<PhysiologyPractice />);

    // 1. Хаб: открываем сборник крови и эндокринной системы.
    await waitFor(() => expect(screen.getAllByRole("button").length).toBeGreaterThan(3), { timeout: 15000 });
    fireEvent.click(buttonContaining("крови и эндокринной"));

    // 2. Оглавление сборника: открываем занятие.
    await waitFor(() => expect(screen.getByText(lesson.title)).toBeInTheDocument(), { timeout: 15000 });
    fireEvent.click(buttonContaining(lesson.title.slice(0, 24)));

    // 3. Вкладка ситуационных задач.
    await waitFor(() => expect(screen.getByText(/Ситуационные/)).toBeInTheDocument(), { timeout: 15000 });
    fireEvent.click(screen.getByText(/Ситуационные/));

    // 4. «Показать разбор» раскрывает ответ из методички; до клика он скрыт.
    //    Проверяем именно видимость: textContent видит и содержимое закрытого <details>.
    const toggles = await screen.findAllByText("Показать разбор", {}, { timeout: 15000 });
    expect(toggles.length).toBeGreaterThan(0);
    const answerNodes = await screen.findAllByText((_, node) =>
      Boolean(node && node.textContent && node.textContent.includes(first.answer.slice(0, 40)) && node.children.length === 0),
    );
    expect(answerNodes.length).toBeGreaterThan(0);
    expect(answerNodes[0]).not.toBeVisible();

    fireEvent.click(toggles[0]);
    await waitFor(() => expect(answerNodes[0]).toBeVisible());
  }, 60000);

  it("показывает протокол практической работы", async () => {
    const manual = readJson("krov-endokrin");
    const lesson = manual.lessons.find((item: { practical: unknown[] }) =>
      (item.practical as { protocol?: string }[]).some((work) => Boolean(work.protocol)),
    );
    expect(lesson, "в сборнике крови нет практической работы с протоколом").toBeTruthy();
    const work = (lesson.practical as { protocol?: string }[]).find((item) => Boolean(item.protocol))!;

    render(<PhysiologyPractice />);
    await waitFor(() => expect(screen.getAllByRole("button").length).toBeGreaterThan(3), { timeout: 15000 });
    fireEvent.click(buttonContaining("крови и эндокринной"));
    await waitFor(() => expect(screen.getByText(lesson.title)).toBeInTheDocument(), { timeout: 15000 });
    fireEvent.click(buttonContaining(lesson.title.slice(0, 24)));

    const practicalTab = await screen.findByText(/Практические/);
    fireEvent.click(practicalTab);

    const summary = await screen.findAllByText("Протокол и вывод", {}, { timeout: 15000 });
    expect(summary.length).toBeGreaterThan(0);
    const protocolNodes = await screen.findAllByText((_, node) =>
      Boolean(node && node.textContent && node.textContent.includes(work.protocol!.slice(0, 50)) && node.children.length === 0),
    );
    expect(protocolNodes.length).toBeGreaterThan(0);
    expect(protocolNodes[0]).not.toBeVisible();

    fireEvent.click(summary[0]);
    await waitFor(() => expect(protocolNodes[0]).toBeVisible());
  }, 60000);
});

describe("TestRunner показывает разбор после проверки", () => {
  it("объясняет, почему вариант верен", async () => {
    const group = {
      title: "Банк",
      questions: [
        {
          number: 1,
          text: "Объём крови у взрослого человека в литрах",
          options: ["1–2", "4–6", "8–10"],
          answer: "2",
          explanation: "Объём крови взрослого человека 4–6 л.",
        },
      ],
    };

    render(<TestRunner group={group} onExit={() => {}} />);

    fireEvent.click(await screen.findByText("4–6"));
    expect(document.body.textContent).not.toContain("Объём крови взрослого человека 4–6 л.");

    fireEvent.click(await screen.findByText(/Проверить|Показать ответ/));

    await waitFor(() => {
      expect(document.body.textContent).toContain("Разбор");
      expect(document.body.textContent).toContain("Объём крови взрослого человека 4–6 л.");
    });
  });
});
