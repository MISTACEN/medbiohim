/**
 * Система лабораторных работ (пак 7, стр. 50): `virtual`, `organic` и `experiment`.
 * Работа — этапы (теория → безопасность → протокол → опыт → расчёт → отчёт),
 * этап — чекпоинты с детерминированной проверкой. `evaluateLabWork` считает
 * процент, текущий этап и блокеры. Без DOM и сети.
 */

import type { OrganicLab } from "./organicLabs";
import { checkEquation, parseEquation, sideSubstanceKeys } from "./reaction-parse";

export type LabKind = "virtual" | "organic" | "experiment";

export type LabStageKind = "theory" | "safety" | "protocol" | "experiment" | "calculation" | "report";

export const LAB_STAGE_LABEL: Record<LabStageKind, string> = {
  theory: "Теория",
  safety: "Техника безопасности",
  protocol: "Протокол",
  experiment: "Опыт",
  calculation: "Расчёт",
  report: "Отчёт",
};

export type LabCheckpointKind = "confirm" | "single_choice" | "numeric" | "equation" | "text" | "ordering";

export type LabCheckpoint = {
  id: string;
  title: string;
  kind: LabCheckpointKind;
  prompt: string;
  /** Для single_choice. */
  options?: string[];
  /** Индекс верного варианта для single_choice. */
  correct?: number;
  /** Для numeric (число или строка), equation (скелет), text (фраза), ordering («1|2|3»). */
  answer?: string;
  /** Для text — обязательные слова; если не заданы, берутся из `answer`. */
  keywords?: string[];
  /** Абсолютный допуск для numeric. */
  tolerance?: number;
  /** Необязательный чекпоинт не блокирует зачёт этапа, но входит в процент. */
  required?: boolean;
};

export type LabStage = {
  id: string;
  title: string;
  kind: LabStageKind;
  checkpoints: LabCheckpoint[];
};

export type LabWork = {
  id: string;
  title: string;
  goal: string;
  kind: LabKind;
  stages: LabStage[];
};

export type LabRun = {
  workId: string;
  /** Ответы по id чекпоинта; пустая строка/отсутствие — не отвечено. */
  answers: Record<string, string>;
};

export type CheckpointStatus = "correct" | "incorrect" | "not-answered";

export type CheckpointOutcome = {
  checkpointId: string;
  status: CheckpointStatus;
  message: string;
};

export type StageProgress = {
  stageId: string;
  title: string;
  kind: LabStageKind;
  total: number;
  correct: number;
  passed: boolean;
  outcomes: CheckpointOutcome[];
};

export type LabStatus = "not_started" | "in_progress" | "passed";

export type LabProgress = {
  workId: string;
  status: LabStatus;
  percent: number;
  totalCheckpoints: number;
  correctCheckpoints: number;
  stages: StageProgress[];
  currentStageId: string | null;
  /** Что мешает зачёту — по строке на этап/чекпоинт. */
  blockers: string[];
};

const CONFIRM_WORDS = ["да", "подтверждаю", "ознакомлен", "ознакомлена", "ознакомлен(а)", "согласен", "согласна", "yes", "true", "1", "v", "✓"];
const STOP_WORDS = new Set([
  "это", "как", "что", "при", "для", "или", "его", "она", "они", "так", "все", "уже", "над", "под", "без", "через",
  "после", "перед", "между", "будет", "быть", "есть", "нет", "где", "когда", "только", "очень", "более", "менее",
  "также", "этот", "эта", "эти", "того", "чем", "тем", "него", "нее", "них", "свой", "свою", "свои", "можно", "нужно",
  "надо", "вот", "там", "тут", "уже", "ещё", "еще", "чтобы", "потому", "поэтому", "который", "которая", "которое",
  "которые", "включая", "например", "реакция", "реакции", "вещество", "вещества", "раствор", "раствора",
]);

function normalize(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (digit) => String("₀₁₂₃₄₅₆₇₈₉".indexOf(digit)))
    .replace(/[^\p{L}\p{N}+-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Ключевые слова из длинного эталона: самые длинные значимые слова. */
export function keywordsFromText(text: string, limit = 3): string[] {
  const words = normalize(text)
    .split(" ")
    .filter((word) => word.length >= 5 && !STOP_WORDS.has(word) && !/^\d+$/.test(word));
  const unique: string[] = [];
  for (const word of words) {
    if (!unique.includes(word)) unique.push(word);
  }
  unique.sort((a, b) => b.length - a.length);
  return unique.slice(0, limit);
}

/** Подстановка по корню: «точка эквивалентности» найдётся в «точке эквивалентности». */
function containsToken(haystack: string, needle: string): boolean {
  const parts = String(needle ?? "")
    .split(" ")
    .filter(Boolean);
  if (!parts.length) return true;
  return parts.every((part) => {
    if (haystack.includes(part)) return true;
    if (part.length < 5) return false;
    const stem = part.slice(0, 4);
    return haystack.includes(stem);
  });
}

function parseNumber(raw: string): number | null {
  const cleaned = String(raw ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(\d)\s+(\d)/g, "$1$2");
  const match = cleaned.match(/-?\d+(?:[.,]\d+)?(?:[eE][+-]?\d+)?/);
  if (!match) return null;
  const value = Number(match[0].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

function formatRu(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3))).replace(".", ",");
}

function optionIndex(raw: string, options: string[]): number {
  const token = String(raw ?? "").trim();
  if (!token) return -1;
  const upper = token.toUpperCase();
  const cyrillic = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЭЮЯ";
  const latin = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  if (upper.length === 1) {
    const cyr = cyrillic.indexOf(upper);
    if (cyr >= 0 && cyr < options.length) return cyr;
    const lat = latin.indexOf(upper);
    if (lat >= 0 && lat < options.length) return lat;
  }
  if (/^\d+$/.test(token)) {
    const asNumber = Number(token);
    if (asNumber >= 1 && asNumber <= options.length) return asNumber - 1;
    if (asNumber === 0 && options.length) return 0;
  }
  const target = normalize(token);
  const byLabel = options.findIndex((option) => normalize(option) === target);
  if (byLabel >= 0) return byLabel;
  return options.findIndex((option) => normalize(option).includes(target) && target.length >= 3);
}

/** Проверяет один чекпоинт. Никогда не бросает исключений. */
export function checkLabCheckpoint(checkpoint: LabCheckpoint, raw: unknown): CheckpointOutcome {
  const value = raw == null ? "" : String(raw).trim();
  const base = { checkpointId: checkpoint.id };
  if (!value) {
    return { ...base, status: "not-answered", message: "Ответ не дан." };
  }
  switch (checkpoint.kind) {
    case "confirm": {
      const ok = CONFIRM_WORDS.includes(normalize(value));
      return {
        ...base,
        status: ok ? "correct" : "incorrect",
        message: ok ? "Отмечено." : "Подтвердите действие словом «да» или «подтверждаю».",
      };
    }
    case "single_choice": {
      const options = checkpoint.options ?? [];
      const index = optionIndex(value, options);
      if (index < 0) {
        return { ...base, status: "incorrect", message: "Выбранный вариант не найден среди предложенных." };
      }
      const ok = index === checkpoint.correct;
      return {
        ...base,
        status: ok ? "correct" : "incorrect",
        message: ok ? "Верно." : `Неверный вариант. Правильный: «${options[checkpoint.correct ?? 0] ?? "—"}».`,
      };
    }
    case "numeric": {
      const expected = parseNumber(checkpoint.answer ?? "");
      if (expected === null) return { ...base, status: "incorrect", message: "В эталоне не задано число." };
      const actual = parseNumber(value);
      if (actual === null) {
        return { ...base, status: "incorrect", message: "Не удалось прочитать число из ответа." };
      }
      const tolerance =
        typeof checkpoint.tolerance === "number" && checkpoint.tolerance >= 0
          ? checkpoint.tolerance
          : Math.max(0.01, Math.abs(expected) * 0.005);
      const ok = Math.abs(actual - expected) <= tolerance + 1e-12;
      return {
        ...base,
        status: ok ? "correct" : "incorrect",
        message: ok
          ? "Число верно."
          : `Получилось ${formatRu(actual)}, ожидалось ${formatRu(expected)} (допуск ±${formatRu(tolerance)}).`,
      };
    }
    case "equation": {
      const check = checkEquation(value);
      if (!check.ok) {
        return {
          ...base,
          status: "incorrect",
          message: check.parsed ? `${check.message}.` : `Уравнение не разобрать: ${check.problems.join("; ")}.`,
        };
      }
      const expected = parseEquation(checkpoint.answer ?? "").parsed;
      if (expected && check.parsed) {
        const expectedSide = `${sideSubstanceKeys(expected.reactants).join("+")}->${sideSubstanceKeys(expected.products).join("+")}`;
        const givenSide = `${sideSubstanceKeys(check.parsed.reactants).join("+")}->${sideSubstanceKeys(check.parsed.products).join("+")}`;
        if (expectedSide !== givenSide) {
          return { ...base, status: "incorrect", message: "Уравнение уравнено, но вещества не те, что в опыте." };
        }
      }
      return { ...base, status: "correct", message: "Уравнение верно." };
    }
    case "text": {
      const hay = normalize(value);
      const keywords = (checkpoint.keywords?.length ? checkpoint.keywords : checkpoint.answer ? keywordsFromText(checkpoint.answer) : [])
        .map((word) => normalize(word))
        .filter(Boolean);
      if (!keywords.length) {
        const ok = normalize(checkpoint.answer ?? "") === hay;
        return { ...base, status: ok ? "correct" : "incorrect", message: ok ? "Ответ верен." : "Ответ не совпадает с эталоном." };
      }
      const missing = keywords.filter((word) => !containsToken(hay, word));
      return {
        ...base,
        status: missing.length ? "incorrect" : "correct",
        message: missing.length
          ? `В ответе не хватает: ${missing.map((word) => `«${word}»`).join(", ")}.`
          : "Ответ содержит обязательные элементы.",
      };
    }
    case "ordering": {
      const expected = String(checkpoint.answer ?? "")
        .split(/[|;]+/)
        .map((part) => normalize(part))
        .filter(Boolean);
      const given = value
        .split(/[|;,\n]+|\s*->\s*|\s*→\s*/)
        .map((part) => normalize(part))
        .filter(Boolean);
      if (!expected.length) return { ...base, status: "incorrect", message: "В эталоне не задан порядок." };
      const matches =
        given.length === expected.length &&
        expected.every((part, index) => {
          const actual = given[index];
          if (actual === part) return true;
          if (/^\d+$/.test(actual) && /^\d+$/.test(part)) return Number(actual) === Number(part);
          return optionIndex(actual, expected) === index || optionIndex(part, given) === index;
        });
      return {
        ...base,
        status: matches ? "correct" : "incorrect",
        message: matches ? "Порядок верен." : "Порядок не совпадает с эталоном — проверьте последовательность операций.",
      };
    }
    default:
      return { ...base, status: "incorrect", message: "Неизвестный вид чекпоинта." };
  }
}

export function createLabRun(workId: string): LabRun {
  return { workId, answers: {} };
}

/** Все чекпоинты работы по порядку этапов. */
export function labCheckpoints(work: LabWork): Array<{ stage: LabStage; checkpoint: LabCheckpoint }> {
  const result: Array<{ stage: LabStage; checkpoint: LabCheckpoint }> = [];
  for (const stage of work.stages) {
    for (const checkpoint of stage.checkpoints) result.push({ stage, checkpoint });
  }
  return result;
}

/** Первый чекпоинт, который ещё не сдан верно (для интерфейса «дальше»). */
export function nextLabCheckpoint(work: LabWork, run: LabRun): { stage: LabStage; checkpoint: LabCheckpoint } | null {
  for (const item of labCheckpoints(work)) {
    const outcome = checkLabCheckpoint(item.checkpoint, run.answers[item.checkpoint.id]);
    if (outcome.status !== "correct") return item;
  }
  return null;
}

/** Считает прогресс по работе: процент, этапы, текущий этап и блокеры. */
export function evaluateLabWork(work: LabWork, run: LabRun): LabProgress {
  const stages: StageProgress[] = work.stages.map((stage) => {
    const outcomes = stage.checkpoints.map((checkpoint) =>
      checkLabCheckpoint(checkpoint, run.answers[checkpoint.id]),
    );
    const required = stage.checkpoints.filter((checkpoint) => checkpoint.required !== false);
    const passed = required.every((checkpoint) => {
      const outcome = outcomes.find((item) => item.checkpointId === checkpoint.id);
      return outcome?.status === "correct";
    });
    return {
      stageId: stage.id,
      title: stage.title,
      kind: stage.kind,
      total: stage.checkpoints.length,
      correct: outcomes.filter((item) => item.status === "correct").length,
      passed,
      outcomes,
    };
  });

  const all = labCheckpoints(work);
  const totalCheckpoints = all.length;
  let correctCheckpoints = 0;
  for (const item of all) {
    if (checkLabCheckpoint(item.checkpoint, run.answers[item.checkpoint.id]).status === "correct") {
      correctCheckpoints += 1;
    }
  }
  const percent = totalCheckpoints ? Math.round((correctCheckpoints / totalCheckpoints) * 100) : 0;
  const anyAnswered = all.some((item) => String(run.answers[item.checkpoint.id] ?? "").trim().length > 0);
  const allPassed = stages.every((stage) => stage.passed) && (totalCheckpoints === 0 || correctCheckpoints === totalCheckpoints);
  const status: LabStatus = !anyAnswered ? "not_started" : allPassed ? "passed" : "in_progress";
  const currentStage = work.stages.find((stage) => {
    const progress = stages.find((item) => item.stageId === stage.id);
    return progress ? !progress.passed : false;
  });

  const blockers: string[] = [];
  for (const stage of work.stages) {
    const progress = stages.find((item) => item.stageId === stage.id);
    if (!progress || progress.passed) continue;
    const failed = progress.outcomes.filter((item) => item.status !== "correct");
    blockers.push(
      `${stage.title}: не сдано ${failed.length} из ${progress.total}` +
        (failed.length ? ` (${failed.map((item) => stage.checkpoints.find((cp) => cp.id === item.checkpointId)?.title ?? item.checkpointId).join(", ")})` : ""),
    );
  }

  return {
    workId: work.id,
    status,
    percent,
    totalCheckpoints,
    correctCheckpoints,
    stages,
    currentStageId: currentStage?.id ?? null,
    blockers,
  };
}

/** Адаптер опыта из методички в общую систему лабораторных работ. */
export function buildOrganicLabWork(lab: OrganicLab): LabWork {
  const stages: LabStage[] = [];
  const theory: LabCheckpoint[] = [
    {
      id: "theory-goal",
      title: "Цель и суть опыта",
      kind: "confirm",
      prompt: `${lab.goal}\n\nОтметьте, что разобрались с целью опыта.`,
    },
  ];
  if (lab.reactions.length) {
    theory.push({
      id: "theory-reaction",
      title: "Уравнение реакции",
      kind: "equation",
      prompt: "Напишите уравнение реакции опыта (без коэффициентов или с ними).",
      answer: lab.reactions[0],
    });
  }
  stages.push({ id: "theory", title: LAB_STAGE_LABEL.theory, kind: "theory", checkpoints: theory });

  if (lab.safety) {
    stages.push({
      id: "safety",
      title: LAB_STAGE_LABEL.safety,
      kind: "safety",
      checkpoints: [
        {
          id: "safety-confirm",
          title: "Техника безопасности",
          kind: "confirm",
          prompt: `${lab.safety}\n\nПодтвердите, что ознакомлены с правилами.`,
        },
      ],
    });
  }

  const experiment: LabCheckpoint[] = [];
  if (lab.observation) {
    experiment.push({
      id: "experiment-observation",
      title: "Наблюдение",
      kind: "text",
      prompt: "Что видно в пробирке? Опишите наблюдение.",
      answer: lab.observation,
      keywords: keywordsFromText(lab.observation, 3),
    });
  }
  if (lab.questions.length) {
    experiment.push({
      id: "experiment-question",
      title: "Вывод",
      kind: "text",
      prompt: lab.questions[0].question,
      answer: lab.questions[0].answer,
      keywords: keywordsFromText(lab.questions[0].answer, 3),
    });
  }
  if (!experiment.length) {
    experiment.push({
      id: "experiment-confirm",
      title: "Опыт выполнен",
      kind: "confirm",
      prompt: `Выполните опыт «${lab.title}» и подтвердите.`,
    });
  }
  stages.push({ id: "experiment", title: LAB_STAGE_LABEL.experiment, kind: "experiment", checkpoints: experiment });
  stages.push({
    id: "report",
    title: LAB_STAGE_LABEL.report,
    kind: "report",
    checkpoints: [
      {
        id: "report-confirm",
        title: "Отчёт оформлен",
        kind: "confirm",
        prompt: "Запишите наблюдение, уравнение и вывод в отчёт. Подтвердите, что отчёт сдан.",
      },
    ],
  });

  return {
    id: `organic-${lab.id}`,
    title: `Опыт ${lab.id}. ${lab.title}`,
    goal: lab.goal,
    kind: "organic",
    stages,
  };
}

export type VirtualLabId = "titration" | "electrochemistry" | "spectroscopy" | "conductometry" | "stoichiometry";

export const VIRTUAL_LAB_IDS: VirtualLabId[] = ["titration", "electrochemistry", "spectroscopy", "conductometry", "stoichiometry"];

const VIRTUAL_LAB_BLUEPRINT: Record<
  VirtualLabId,
  { title: string; goal: string; calculation: string; answer: string; tolerance?: number; conclusion: string; keywords: string[] }
> = {
  titration: {
    title: "Титрование",
    goal: "Определить точку эквивалентности и выбрать индикатор по кривой pH.",
    calculation: "Сколько мл 0,1 М NaOH нужно на 20 мл 0,1 М HCl?",
    answer: "20",
    tolerance: 0.2,
    conclusion: "В точке эквивалентности pH определяется гидролизом соли; индикатор подбирают по скачку pH.",
    keywords: ["точка эквивалентности", "индикатор", "скачок"],
  },
  electrochemistry: {
    title: "Электрохимия",
    goal: "Рассчитать ЭДС гальванического элемента по стандартным потенциалам.",
    calculation: "Чему равна стандартная ЭДС элемента Даниэля—Якоби (Zn|Zn2+ || Cu2+|Cu), В?",
    answer: "1.1",
    tolerance: 0.05,
    conclusion: "ЭДС равна разности потенциалов катода и анода; реакция идёт самопроизвольно при ЭДС > 0.",
    keywords: ["эдс", "катод", "анод"],
  },
  spectroscopy: {
    title: "Спектроскопия",
    goal: "Применить закон Бугера—Ламберта—Бера к оптической плотности раствора.",
    calculation: "A = 0,50 при ε = 100 л/(моль·см) и l = 1 см. Чему равна концентрация, моль/л?",
    answer: "0.005",
    tolerance: 0.0005,
    conclusion: "Концентрацию находят по закону Бугера—Ламберта—Бера: A = ε·l·c.",
    keywords: ["бугера", "концентрация", "оптическая плотность"],
  },
  conductometry: {
    title: "Кондуктометрия",
    goal: "Связать электропроводность раствора с концентрацией и подвижностью ионов.",
    calculation: "Сопротивление ячейки 100 Ом, константа ячейки 0,5 см⁻¹. Чему равна удельная проводимость, См/см?",
    answer: "0.005",
    tolerance: 0.0005,
    conclusion: "Удельная проводимость растёт с концентрацией до максимума, затем падает из-за межионного взаимодействия.",
    keywords: ["проводимость", "концентрация", "ячейка"],
  },
  stoichiometry: {
    title: "Стехиометрия",
    goal: "Рассчитать массу продукта по уравнению реакции и массе реагента.",
    calculation: "Сколько граммов воды образуется при полном сгорании 4 г водорода? (H2 + O2 -> H2O)",
    answer: "35.75",
    tolerance: 0.5,
    conclusion: "Массу продукта считают через количество вещества и коэффициенты уравнения.",
    keywords: ["количество вещества", "коэффициент", "масса"],
  },
};

/** Виртуальная лабораторная работа строится по единому каркасу этапов. */
export function virtualLabWork(id: VirtualLabId): LabWork {
  const blueprint = VIRTUAL_LAB_BLUEPRINT[id];
  return {
    id: `virtual-${id}`,
    title: `Виртуальная работа: ${blueprint.title}`,
    goal: blueprint.goal,
    kind: "virtual",
    stages: [
      {
        id: "theory",
        title: LAB_STAGE_LABEL.theory,
        kind: "theory",
        checkpoints: [
          {
            id: "theory-confirm",
            title: "Теория изучена",
            kind: "confirm",
            prompt: `${blueprint.goal}\n\nПодтвердите, что изучили теорию и формулу расчёта.`,
          },
        ],
      },
      {
        id: "safety",
        title: LAB_STAGE_LABEL.safety,
        kind: "safety",
        checkpoints: [
          {
            id: "safety-confirm",
            title: "Правила работы",
            kind: "confirm",
            prompt: "Работайте с реактивами в перчатках и очках, проливы нейтрализуйте. Подтвердите.",
          },
        ],
      },
      {
        id: "calculation",
        title: LAB_STAGE_LABEL.calculation,
        kind: "calculation",
        checkpoints: [
          {
            id: "calculation-answer",
            title: "Расчёт",
            kind: "numeric",
            prompt: blueprint.calculation,
            answer: blueprint.answer,
            tolerance: blueprint.tolerance,
          },
        ],
      },
      {
        id: "report",
        title: LAB_STAGE_LABEL.report,
        kind: "report",
        checkpoints: [
          {
            id: "report-conclusion",
            title: "Вывод",
            kind: "text",
            prompt: "Сформулируйте вывод по работе.",
            answer: blueprint.conclusion,
            keywords: blueprint.keywords,
          },
        ],
      },
    ],
  };
}

/** Полный каталог: виртуальные работы + все опыты методички. */
export function labCatalog(organicLabs: OrganicLab[]): LabWork[] {
  return [...VIRTUAL_LAB_IDS.map((id) => virtualLabWork(id)), ...organicLabs.map((lab) => buildOrganicLabWork(lab))];
}
