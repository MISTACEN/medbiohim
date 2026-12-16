import { describe, expect, it } from "vitest";

import {
  buildOrganicLabWork,
  checkLabCheckpoint,
  createLabRun,
  evaluateLabWork,
  labCatalog,
  keywordsFromText,
  nextLabCheckpoint,
  virtualLabWork,
} from "@/lib/chemistry/lab-course";
import { ORGANIC_LABS } from "@/lib/chemistry/organicLabs";

describe("проверка чекпоинтов лабораторной", () => {
  it("понимает подтверждение, выбор буквы и числа с допуском", () => {
    expect(checkLabCheckpoint({ id: "c", title: "Т", kind: "confirm", prompt: "?" }, "подтверждаю").status).toBe("correct");
    expect(checkLabCheckpoint({ id: "c", title: "Т", kind: "confirm", prompt: "?" }, "нет").status).toBe("incorrect");

    const choice = { id: "q", title: "Т", kind: "single_choice" as const, prompt: "?", options: ["вода", "спирт", "кислота"], correct: 1 };
    expect(checkLabCheckpoint(choice, "Б").status).toBe("correct");
    expect(checkLabCheckpoint(choice, "спирт").status).toBe("correct");
    expect(checkLabCheckpoint(choice, "3").status).toBe("incorrect");
    expect(checkLabCheckpoint(choice, "кислота").message).toMatch(/Правильный: «спирт»/);

    const numeric = { id: "n", title: "Т", kind: "numeric" as const, prompt: "?", answer: "20", tolerance: 0.5 };
    expect(checkLabCheckpoint(numeric, "20,2 мл").status).toBe("correct");
    expect(checkLabCheckpoint(numeric, "25").message).toMatch(/Получилось 25, ожидалось 20/);
    expect(checkLabCheckpoint(numeric, "").status).toBe("not-answered");
  });

  it("проверяет уравнение реакции по балансу и составу", () => {
    const equation = { id: "e", title: "Т", kind: "equation" as const, prompt: "?", answer: "H2 + O2 -> H2O" };
    expect(checkLabCheckpoint(equation, "2H2 + O2 -> 2H2O").status).toBe("correct");
    expect(checkLabCheckpoint(equation, "H2 + O2 -> H2O").message).toMatch(/не уравнено/);
    expect(checkLabCheckpoint(equation, "H2 + O2 -> H2O2").message).toMatch(/вещества не те/);
  });

  it("проверяет текст по ключевым словам и порядок действий", () => {
    const text = { id: "t", title: "Т", kind: "text" as const, prompt: "?", answer: "Раствор краснеет, выделяется углекислый газ" };
    expect(checkLabCheckpoint(text, "Раствор краснеет, выделяется углекислый газ").status).toBe("correct");
    expect(checkLabCheckpoint(text, "Ничего не видно").message).toMatch(/не хватает/);

    const ordering = { id: "o", title: "Т", kind: "ordering" as const, prompt: "?", answer: "налить|нагреть|охладить" };
    expect(checkLabCheckpoint(ordering, "налить → нагреть → охладить").status).toBe("correct");
    expect(checkLabCheckpoint(ordering, "нагреть → налить → охладить").status).toBe("incorrect");
  });

  it("извлекает значимые ключевые слова из длинного эталона", () => {
    const keywords = keywordsFromText("Универсальный индикатор в растворе кислоты краснеет, реакция обратима");
    expect(keywords.length).toBeGreaterThan(0);
    expect(keywords.join(" ")).toMatch(/индикатор|растворе|кислоты|краснеет|обратима/);
  });
});

describe("прогресс виртуальной лабораторной работы", () => {
  it("новичок — not_started, без ответов процент нулевой", () => {
    const work = virtualLabWork("titration");
    const progress = evaluateLabWork(work, createLabRun(work.id));
    expect(progress.status).toBe("not_started");
    expect(progress.percent).toBe(0);
    expect(progress.currentStageId).toBe("theory");
    expect(progress.blockers.length).toBeGreaterThan(0);
  });

  it("проходит все этапы и становится passed после верных ответов", () => {
    const work = virtualLabWork("titration");
    const run = createLabRun(work.id);
    run.answers["theory-confirm"] = "да";
    run.answers["safety-confirm"] = "подтверждаю";
    let progress = evaluateLabWork(work, run);
    expect(progress.status).toBe("in_progress");
    expect(progress.percent).toBe(50);
    expect(progress.currentStageId).toBe("calculation");

    run.answers["calculation-answer"] = "20 мл";
    run.answers["report-conclusion"] = "В точке эквивалентности pH определяется гидролизом соли, индикатор выбирают по скачку pH.";
    progress = evaluateLabWork(work, run);
    expect(progress.status).toBe("passed");
    expect(progress.percent).toBe(100);
    expect(progress.correctCheckpoints).toBe(progress.totalCheckpoints);
    expect(progress.currentStageId).toBeNull();
    expect(progress.blockers).toEqual([]);
    expect(nextLabCheckpoint(work, run)).toBeNull();
  });

  it("оставляет блокер на неверном расчёте и подсказывает следующий шаг", () => {
    const work = virtualLabWork("titration");
    const run = createLabRun(work.id);
    run.answers["theory-confirm"] = "да";
    run.answers["safety-confirm"] = "да";
    run.answers["calculation-answer"] = "25";
    run.answers["report-conclusion"] = "точка эквивалентности индикатор скачок";
    const progress = evaluateLabWork(work, run);
    expect(progress.status).toBe("in_progress");
    expect(progress.stages.find((stage) => stage.stageId === "calculation")?.passed).toBe(false);
    expect(progress.blockers.join(" ")).toMatch(/Расчёт: не сдано 1 из 1/);
    expect(nextLabCheckpoint(work, run)?.checkpoint.id).toBe("calculation-answer");
  });
});

describe("система охватывает опыты методички", () => {
  it("адаптирует опыт органической химии в этапы с чекпоинтами", () => {
    const sample = ORGANIC_LABS[0];
    const work = buildOrganicLabWork(sample);
    expect(work.id).toBe(`organic-${sample.id}`);
    expect(work.kind).toBe("organic");
    expect(work.stages.map((stage) => stage.kind)).toEqual(
      expect.arrayContaining(["theory", "experiment", "report"]),
    );
    expect(work.stages[0].checkpoints.some((cp) => cp.kind === "equation")).toBe(true);

    const run = createLabRun(work.id);
    run.answers["theory-goal"] = "да";
    const reaction = work.stages[0].checkpoints.find((cp) => cp.kind === "equation");
    if (reaction) run.answers[reaction.id] = sample.reactions[0];
    const experiment = work.stages.find((stage) => stage.kind === "experiment");
    for (const cp of experiment?.checkpoints ?? []) run.answers[cp.id] = cp.answer ?? "да";
    for (const stage of work.stages) {
      for (const cp of stage.checkpoints) {
        if (!run.answers[cp.id]) run.answers[cp.id] = cp.kind === "confirm" ? "да" : cp.answer ?? "";
      }
    }
    const progress = evaluateLabWork(work, run);
    expect(progress.status).toBe("passed");
    expect(progress.percent).toBe(100);
  });

  it("каталог содержит все виртуальные работы и все опыты из organicLabs", () => {
    const catalog = labCatalog(ORGANIC_LABS);
    expect(catalog.filter((lab) => lab.kind === "virtual")).toHaveLength(5);
    expect(catalog.filter((lab) => lab.kind === "organic")).toHaveLength(ORGANIC_LABS.length);
    const ids = new Set(catalog.map((lab) => lab.id));
    expect(ids.size).toBe(catalog.length);
  });
});
