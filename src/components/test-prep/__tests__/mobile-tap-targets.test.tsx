import { readFileSync } from "node:fs";
import { join } from "node:path";

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ChoiceAnswer } from "@/components/test-prep/ChoiceAnswer";
import { QuestionNavigator } from "@/components/test-prep/QuestionNavigator";
import { questionView } from "@/components/test-prep/view";

/**
 * Палец вместо курсора: точки касания на экране прохождения.
 *
 * Живой замер 390×844 (прод, банк «Оргхимия: 1.1», режим «Подготовка»):
 *   «Проверить ответ» 40 px, «Следующий» 40, «Назад» 42, номера карты 39,
 *   «Поматить для возврата» 30, «Сохранить и выйти»/«Завершить» 36,
 *   «Не понял вопрос — спросить ИИ» 30.
 * Норма — 44 px (min-h-11), уже принятая в проекте (AssignedTests, BankRow,
 * RouteFailure, RetestScreen).
 *
 * jsdom не считает высоты, поэтому проверяется контракт вёрстки: класс
 * `min-h-11` (2.75rem = 44 px) на каждой такой кнопке. Реальную высоту
 * подтверждает замер в браузере, записанный в отчёте.
 */

const options = [
  { key: "1", label: "Первый" },
  { key: "2", label: "Второй" },
  { key: "3", label: "Третий" },
];
const q = { id: "q-1", type: "mcq", text: "Выберите один", options, is_closed: true };

function viewOf(checked: Record<string, boolean>) {
  return questionView({
    q,
    questions: [q],
    idx: 0,
    answers: { "q-1": "1" },
    grading: {},
    checked,
    checking: {},
    experience: "prepare" as const,
  });
}

function pageStub(checked: Record<string, boolean>) {
  return {
    q,
    checked,
    experience: "prepare",
    answer: () => {},
    toggleOption: () => {},
  } as never;
}

describe("44 px: кнопки проверки и перехода", () => {
  it("«Проверить ответ» — не ниже 44 px и в липком ряду", () => {
    render(<ChoiceAnswer page={pageStub({})} view={viewOf({})} />);

    const cta = screen.getByRole("button", { name: "Проверить ответ" });
    expect(cta.className).toContain("min-h-11");
    expect(cta.closest("[data-cta-bar]")?.getAttribute("data-cta-bar")).toBe("sticky");
  });

  it("после проверки мёртвая кнопка «Проверить ответ» больше не занимает экран", () => {
    render(<ChoiceAnswer page={pageStub({ "q-1": true })} view={viewOf({ "q-1": true })} />);

    expect(screen.queryByRole("button", { name: /Проверить ответ|Сохранить ответ/ })).toBeNull();
    // Ряд действий после проверки — только «Назад / Следующий» в QuestionCard.
    expect(document.querySelector("[data-cta-bar]")).toBeNull();
  });
});

describe("44 px: карта вопросов", () => {
  const questions = Array.from({ length: 10 }, (_, i) => ({ id: `q-${i}`, text: `Вопрос ${i + 1}`, options }));

  function navPage() {
    return {
      questions,
      checked: {},
      marked: {},
      idx: 0,
      q: questions[0],
      setIdx: () => {},
      setMarked: () => {},
      grading: {},
      checking: {},
    } as never;
  }

  it("ячейки номеров и «Пометить для возврата» — не ниже 44 px", () => {
    render(<QuestionNavigator page={navPage()} view={{ hideNumbers: false }} />);

    const group = screen.getByRole("group", { name: "Номера вопросов" });
    const cells = within(group).getAllByRole("button");
    expect(cells.length).toBe(questions.length);
    for (const cell of cells) expect(cell.className).toContain("min-h-11");

    // На 390 px восемь колонок давали ячейку 39 px; шесть — 44+.
    expect(group.className).toContain("grid-cols-6");

    expect(screen.getByRole("button", { name: "Пометить для возврата" }).className).toContain("min-h-11");
  });
});

/**
 * Разметка навигации и шапки проверяется по исходнику: они рендерятся только
 * внутри полного контроллера прохождения, а классы — тот же контракт 44 px.
 */
const DIR = join(process.cwd(), "src", "components", "test-prep");
const TESTS_DIR = join(process.cwd(), "src", "components", "tests");
const readSource = (dir: string, name: string) => readFileSync(join(dir, name), "utf8");

describe("44 px: шапка прохождения и переходы", () => {
  it("«Назад», «Следующий», «Завершить тест» в QuestionCard", () => {
    const source = readSource(DIR, "QuestionCard.tsx");
    expect(source).toMatch(/onClick=\{\(\) => setIdx\(\(i\) => i - 1\)\}[\s\S]{0,120}min-h-11/);
    expect(source).toMatch(/className="btn-primary inline-flex min-h-11 items-center justify-center"/);
    expect(source.match(/min-h-11/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it("«Сохранить и выйти» и «Завершить/Сдать» в шапке", () => {
    const source = readSource(DIR, "RunHeader.tsx");
    expect(source).toContain("inline-flex h-11 w-11");
    expect(source).toMatch(/min-h-11 items-center rounded-xl border border-\[var\(--primary\)\]/);
  });

  it("экран контрольной попытки: те же 44 px и якорь вопроса", () => {
    const source = readSource(DIR, "AttemptRunner.tsx");
    expect(source).toContain('data-question-anchor=""');
    expect(source).toContain("useQuestionAnchor(q?.id)");
    expect(source.match(/min-h-11/g)?.length).toBeGreaterThanOrEqual(3);
  });

  it("вопрос помечен якорем, а прохождение возвращает к нему", () => {
    expect(readSource(DIR, "QuestionCard.tsx")).toContain('data-question-anchor=""');
    expect(readSource(DIR, "PreparationRunner.tsx")).toContain("useQuestionAnchor(currentId)");
  });

  it("«Пропустить и перейти дальше» — 44 px", () => {
    const source = readSource(DIR, "PreparationRunner.tsx");
    expect(source).toMatch(/inline-flex min-h-11 w-full items-center justify-center rounded-xl border/);
  });

  it("открытый ответ, пропуски и соответствия: та же норма и без мёртвой кнопки", () => {
    const source = readSource(DIR, "OtherAnswers.tsx");
    // Три формы ответа, три ряда действий — все через min-h-11.
    expect(source.match(/<SafeCtaBar/g)?.length).toBe(3);
    expect(source.match(/btn-primary inline-flex min-h-11 items-center justify-center/g)?.length).toBe(3);
    // После проверки ряд не рендерится (мёртвая кнопка не занимает экран).
    expect(source.match(/\{!checked\[q\.id\] && \(/g)?.length).toBe(3);
    // Поля ответа — тоже точки касания: select в соответствии был 38 px.
    expect(source).toContain('className="min-h-11 min-w-48 rounded-xl border p-2 text-sm"');
    expect(source).toContain('className="flex-1 min-h-11 rounded-xl border p-2.5 text-sm outline-none focus:border-indigo-400"');
  });

  it("«Не понял вопрос — спросить ИИ» — 44 px", () => {
    const source = readSource(TESTS_DIR, "ExplainWithAi.tsx");
    expect(source).toMatch(/inline-flex min-h-11 items-center gap-1\.5 rounded-full/);
  });
});