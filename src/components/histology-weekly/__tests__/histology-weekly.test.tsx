import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  answersMatch,
  normalizeHistologyWeekly,
  parseCorrectIndexes,
  HISTOLOGY_WEEKLY_COLLECTION,
  HISTOLOGY_WEEKLY_URL,
  type HistologyWeeklySet,
} from "@/lib/histology-weekly";
import { HistologyWeeklyTests } from "../HistologyWeeklyTests";

const loadCollection = vi.hoisted(() => vi.fn());
vi.mock("@/lib/collectionContent", () => ({ loadCollection }));

/** Тот же формат, что у public/content/histology/tests-by-week.json. */
const FIXTURE: HistologyWeeklySet = {
  title: "Гистология — тесты по занятиям плана (18 недель, семестр 3)",
  semester: 3,
  weeks: [
    {
      num: 1,
      date_label: "04.09",
      lecture_id: "hist-00-gistotekhnika",
      lecture_title: "Введение в предмет. Цитология.",
      lab_title: "Основы гистологической техники.",
      topics: ["Цитология"],
      count: 3,
      choice_count: 2,
      open_count: 1,
      questions: [
        {
          id: "w01-001",
          kind: "choice",
          number: 1,
          text: "Содержимое клетки отделено от внешней среды:",
          options: ["сарколеммой", "кариолеммой", "плазмолеммой"],
          answer: "3",
        },
        {
          id: "w01-002",
          kind: "choice",
          number: 2,
          text: "Ацидофильные эндокриноциты аденогипофиза синтезируют:",
          options: ["соматотропин", "фоллитропин", "пролактин", "вазопрессин"],
          answer: "1,3",
        },
        {
          id: "w01-003",
          kind: "open",
          number: 3,
          text: "Морфологически цитоплазма включает в себя …",
          options: [],
          answer: "гиалоплазма, органеллы, включения",
        },
      ],
    },
    {
      num: 2,
      date_label: "11.09",
      lecture_id: "hist-01-citologiya-organelly",
      lecture_title: "Клетка. Структуры цитоплазмы.",
      lab_title: "Цитоплазма. Органеллы и включения.",
      topics: ["Цитоплазма"],
      count: 1,
      choice_count: 1,
      open_count: 0,
      questions: [
        {
          id: "w02-001",
          kind: "choice",
          number: 14,
          text: "Снаружи от плазмолеммы располагается:",
          options: ["кортикальный гель", "билипидный слой", "гликокаликс"],
          answer: "3",
        },
      ],
    },
  ],
};

beforeEach(() => {
  loadCollection.mockReset();
});

describe("histology-weekly — проверка ответов и нормализация файла", () => {
  it("номера верных вариантов «1,4» → индексы; ответ засчитан только полным совпадением", () => {
    expect(parseCorrectIndexes("4", 5)).toEqual([3]);
    expect(parseCorrectIndexes("1,4", 5)).toEqual([0, 3]);
    expect(parseCorrectIndexes("9, 2", 3)).toEqual([1]);
    expect(parseCorrectIndexes("", 5)).toEqual([]);
    expect(answersMatch([0, 3], [3, 0])).toBe(true);
    expect(answersMatch([0], [0, 3])).toBe(false);
    expect(answersMatch([0, 1, 3], [0, 3])).toBe(false);
    expect(answersMatch([], [0])).toBe(false);
  });

  it("нормализация выбрасывает вопросы без вариантов/эталона и считает счётчики по себе", () => {
    const set = normalizeHistologyWeekly({
      title: "Набор",
      semester: 3,
      weeks: [
        {
          num: 2,
          questions: [
            { id: "b", kind: "choice", text: "Вопрос", options: ["а"], answer: "1" },
            { id: "bad", kind: "choice", text: "Битый", options: ["а"], answer: "7" },
            { id: "empty", kind: "open", text: "Без эталона", options: [], answer: "" },
          ],
        },
        { num: 1, questions: [{ id: "a", kind: "open", text: "Открытый", options: [], answer: "эталон" }] },
        { num: 3, questions: [] },
      ],
    });
    expect(set.weeks.map((week) => week.num)).toEqual([1, 2]);
    expect(set.weeks[1].count).toBe(1);
    expect(set.weeks[1].choice_count).toBe(1);
    expect(set.weeks[1].open_count).toBe(0);
    expect(set.weeks[0].questions[0].kind).toBe("open");
  });

  it("реальный файл проекта: 18 занятий, 668 вопросов, у каждого вопроса есть эталон", () => {
    const raw = JSON.parse(
      readFileSync(resolve(process.cwd(), "public/content/histology/tests-by-week.json"), "utf-8"),
    );
    const set = normalizeHistologyWeekly(raw);
    expect(set.weeks).toHaveLength(18);
    expect(set.weeks.reduce((sum, week) => sum + week.count, 0)).toBe(668);
    for (const week of set.weeks) {
      for (const question of week.questions) {
        expect(question.answer.length).toBeGreaterThan(0);
        if (question.kind === "choice") {
          expect(parseCorrectIndexes(question.answer, question.options.length).length).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe("HistologyWeeklyTests — секция «Тесты по занятиям»", () => {
  it("показывает занятия с числом вопросов и открывает тест занятия", async () => {
    loadCollection.mockResolvedValue(FIXTURE);
    render(<HistologyWeeklyTests />);

    expect(screen.getByRole("heading", { level: 2, name: "Тесты по занятиям" })).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId("histology-weekly-list")).toBeTruthy());
    expect(loadCollection).toHaveBeenCalledWith(
      HISTOLOGY_WEEKLY_COLLECTION,
      HISTOLOGY_WEEKLY_URL,
      expect.anything(),
    );

    expect(screen.getByTestId("weekly-summary").textContent).toContain("2 занятия · 4 вопроса с эталоном");
    const weekOne = screen.getByTestId("weekly-week-1");
    expect(within(weekOne).getByText(/закрытых 2 · открытых 1/)).toBeTruthy();

    fireEvent.click(screen.getByTestId("weekly-start-1"));
    expect(screen.getByTestId("histology-weekly-runner")).toBeTruthy();
    expect(screen.getByText("Содержимое клетки отделено от внешней среды:")).toBeTruthy();
    expect(screen.queryByTestId("histology-weekly-list")).toBeNull();

    fireEvent.click(screen.getByTestId("weekly-exit"));
    expect(screen.getByTestId("histology-weekly-list")).toBeTruthy();
  });

  it("прохождение: одиночный выбор, несколько верных и открытый вопрос дают итог", async () => {
    loadCollection.mockResolvedValue(FIXTURE);
    render(<HistologyWeeklyTests />);
    await waitFor(() => expect(screen.getByTestId("weekly-start-1")).toBeTruthy());
    fireEvent.click(screen.getByTestId("weekly-start-1"));

    // Вопрос 1: один верный вариант (3 → индекс 2).
    fireEvent.click(screen.getByTestId("weekly-option-0"));
    fireEvent.click(screen.getByTestId("weekly-check"));
    expect(screen.getByTestId("weekly-verdict").textContent).toContain("Неверно");
    expect(screen.getByTestId("weekly-verdict").textContent).toContain("плазмолеммой");
    fireEvent.click(screen.getByTestId("weekly-next"));

    // Вопрос 2: верны «1,3» — частичный выбор не засчитывается.
    expect(screen.getByText(/Выберите все верные варианты/)).toBeTruthy();
    fireEvent.click(screen.getByTestId("weekly-option-0"));
    fireEvent.click(screen.getByTestId("weekly-check"));
    expect(screen.getByTestId("weekly-verdict").textContent).toContain("Неверно");
    fireEvent.click(screen.getByTestId("weekly-next"));

    // Вопрос 3: открытый — эталон и самооценка.
    const referenceButton = screen.getByTestId("weekly-show-reference") as HTMLButtonElement;
    expect(referenceButton.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("weekly-open-answer"), {
      target: { value: "гиалоплазма, органеллы, включения" },
    });
    fireEvent.click(screen.getByTestId("weekly-show-reference"));
    expect(screen.getByTestId("weekly-reference").textContent).toContain("гиалоплазма, органеллы, включения");
    fireEvent.click(screen.getByTestId("weekly-next"));
    fireEvent.click(screen.getByTestId("weekly-self-ok"));

    fireEvent.click(screen.getByTestId("weekly-next"));
    const result = screen.getByTestId("histology-weekly-result");
    expect(result.textContent).toContain("1 / 3");

    fireEvent.click(screen.getByTestId("weekly-restart"));
    expect(screen.getByText("Содержимое клетки отделено от внешней среды:")).toBeTruthy();
  });

  it("ошибка загрузки: сообщение и «Повторить» перечитывают набор", async () => {
    loadCollection.mockRejectedValueOnce(new Error("Материал не загрузился."));
    render(<HistologyWeeklyTests />);

    await waitFor(() => expect(screen.getByTestId("weekly-retry")).toBeTruthy());
    expect(screen.getByText("Материал не загрузился.")).toBeTruthy();
    expect(screen.queryByTestId("histology-weekly-list")).toBeNull();

    loadCollection.mockResolvedValueOnce(FIXTURE);
    fireEvent.click(screen.getByTestId("weekly-retry"));
    await waitFor(() => expect(screen.getByTestId("histology-weekly-list")).toBeTruthy());
    expect(loadCollection).toHaveBeenCalledTimes(2);
  });
});
