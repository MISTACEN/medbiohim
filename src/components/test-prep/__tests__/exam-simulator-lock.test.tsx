import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * У-780: экзамен-симулятор — в контроле и на экзамене назад нельзя идти.
 * Блокировка одна на все входы (кнопка «Назад», навигатор, стрелки),
 * после сдачи снимается; таймер и автофиниш уже были (FA11).
 */
const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");

describe("экзамен-симулятор: без возврата назад", () => {
  it("блокировка объявлена для control/exam и только до сдачи", () => {
    const hook = read("src/components/test-prep/usePreparation.ts");
    expect(hook).toMatch(/const navLocked = \(experience === "control" \|\| experience === "exam"\) && stats == null;/);
    expect(hook).toMatch(/if \(navLocked && clamped < idx\) return;/);
    expect(hook).toMatch(/setIdx: navigateIndex,/);
    expect(hook).toMatch(/typeof nextIndex === "function" \? nextIndex\(idx\) : nextIndex/);
  });

  it("кнопка «Назад» отключена в контрольном режиме", () => {
    const card = read("src/components/test-prep/QuestionCard.tsx");
    expect(card).toContain("disabled={idx === 0 || page.navLocked}");
    expect(card).toContain("В контрольном режиме назад нельзя");
  });

  it("навигатор скрыт, вместо него пояснение", () => {
    const runner = read("src/components/test-prep/PreparationRunner.tsx");
    expect(runner).toContain("{page.navLocked ? (");
    expect(runner).toContain("Контрольный режим: вопросы идут по одному, вернуться назад нельзя.");
    const note = runner.indexOf("page.navLocked ?");
    const topic = runner.indexOf("<TopicNavigator page={page} />");
    expect(note).toBeGreaterThan(0);
    expect(topic).toBeGreaterThan(note);
  });
});
