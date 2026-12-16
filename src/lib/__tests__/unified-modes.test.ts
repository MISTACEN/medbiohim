import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  ALL_CAPABILITIES,
  EXPERIENCES,
  MODE_CAPABILITIES,
  MODE_META,
  capabilitiesOf,
  diffCapabilities,
  modeCards,
  supports,
  unionCapabilities,
} from "@/lib/test-prep/unified-modes";

/**
 * Пак 5, стр. 39: объединение тренажёра и экзамена без потери функций.
 * Матрица возможностей сверяется с кодом, который реально исполняет правило:
 * поменяли поведение режима — тест потребует поменять и матрицу.
 */
const source = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("единый реестр режимов: матрица совпадает с кодом", () => {
  const view = source("src/components/test-prep/view.ts");
  const navLock = source("src/lib/test-prep/nav-lock.ts");
  const card = source("src/components/test-prep/QuestionCard.tsx");
  const runner = source("src/components/test-prep/PreparationRunner.tsx");
  const preparation = source("workers/api/src/routes/preparation.ts");

  it("все четыре режима и их подписи на месте", () => {
    const picker = source("src/components/test-prep/PreparationModePicker.tsx");
    expect([...EXPERIENCES]).toEqual(["prepare", "solve", "control", "exam"]);
    expect(MODE_META.map((meta) => meta.id)).toEqual([...EXPERIENCES]);
    for (const meta of MODE_META) {
      expect(view).toMatch(new RegExp(`\\b${meta.id}:`));
      expect(picker).toContain(`id: "${meta.id}"`);
      expect(picker).toContain(`title: "${meta.title}"`);
    }
  });

  it("мгновенный вердикт и разбор — только у тренировки", () => {
    expect(view).toContain('const revealAnswers = experience === "prepare";');
    expect(runner).toContain('const canExplain = experience === "prepare"');
    expect(supports("prepare", "instantVerdict")).toBe(true);
    expect(supports("prepare", "explanation")).toBe(true);
    for (const mode of ["solve", "control", "exam"] as const) {
      expect(supports(mode, "instantVerdict"), mode).toBe(false);
      expect(supports(mode, "explanation"), mode).toBe(false);
    }
  });

  it("ИИ-подсказка до ответа есть везде, кроме экзамена", () => {
    expect(view).toContain('return experience !== "exam" && !checked;');
    for (const mode of EXPERIENCES) {
      expect(supports(mode, "aiClarify"), mode).toBe(mode !== "exam");
    }
  });

  it("строгие режимы: назад нельзя, таймер обязателен", () => {
    expect(navLock).toContain('experience === "control" || experience === "exam"');
    expect(preparation).toContain('session.experience === "control" || session.experience === "exam"');
    for (const mode of ["control", "exam"] as const) {
      expect(supports(mode, "navLock"), mode).toBe(true);
      expect(supports(mode, "timerRequired"), mode).toBe(true);
    }
    for (const mode of ["prepare", "solve"] as const) {
      expect(supports(mode, "navLock"), mode).toBe(false);
      expect(supports(mode, "timerRequired"), mode).toBe(false);
    }
  });

  it("скрытые номера — только экзамен; «Следующий» ждёт ответа — только тренировка", () => {
    expect(view).toContain('const hideNumbers = experience === "exam";');
    expect(card).toContain('disabled={experience === "prepare" && !page.checked[q.id]}');
    expect(supports("exam", "hideNumbers")).toBe(true);
    expect(supports("control", "hideNumbers")).toBe(false);
    expect(supports("prepare", "answerBeforeNext")).toBe(true);
    expect(supports("exam", "answerBeforeNext")).toBe(false);
  });

  it("неизвестный режим — как тренировка", () => {
    expect(capabilitiesOf("nope")).toEqual(MODE_CAPABILITIES.prepare);
    expect(capabilitiesOf(undefined)).toEqual(MODE_CAPABILITIES.prepare);
  });
});

describe("объединение без потери функций", () => {
  it("каждая возможность матрицы есть хотя бы в одном режиме", () => {
    expect(unionCapabilities([...EXPERIENCES])).toEqual([...ALL_CAPABILITIES]);
  });

  it("карточки режимов отдаются копией, без мутации реестра", () => {
    const cards = modeCards();
    expect(cards.map((card) => card.id)).toEqual([...EXPERIENCES]);
    cards[0].title = "испорчено";
    expect(MODE_META[0].title).toBe("Подготовка");
  });

  it("слияние тренажёра и экзамена: экзамен ничего не теряет, кроме подсказок тренировки", () => {
    // Экзамен сохраняет всё строгое (номера, блокировку, таймер, ведомость)…
    expect(diffCapabilities("prepare", "exam")).toEqual(
      expect.arrayContaining(["hideNumbers", "navLock", "timerRequired", "gradedRun"]),
    );
    // …а тренировка — всё, чего в экзамене нет (это и есть «функции тренажёра»).
    expect(diffCapabilities("exam", "prepare")).toEqual(
      expect.arrayContaining(["instantVerdict", "explanation", "aiClarify", "inlineStructures", "answerBeforeNext"]),
    );
  });

  it("в строгих режимах не остаётся ни одной возможности тренировки-подсказки", () => {
    for (const mode of ["control", "exam"] as const) {
      for (const capability of ["instantVerdict", "explanation", "inlineStructures", "answerBeforeNext"] as const) {
        expect(supports(mode, capability), `${mode}.${capability}`).toBe(false);
      }
    }
  });
});
