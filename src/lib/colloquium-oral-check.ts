/**
 * Пак 9, задача 63: проверка развёрнутого устного ответа коллоквиума.
 *
 * Эталон коллоквиума собран по шаблону `docs/COLLOQUIUM-ANSWER-FORMAT.md`:
 * блоки «## Коротко → ## Что это → ## Как устроено → ## Механизм → ## Цифры
 * → ## Зачем это нужно → ## Что путают». Рубрика `oral-rubric` оценивает
 * отдельные тезисы, а здесь проверяется ответ целиком:
 *   - какие блоки эталона прозвучали и какие пропущены;
 *   - сколько шагов механизма названо и в том ли они порядке;
 *   - сколько причинно-следственных связей названо;
 *   - что спросить у студента первым (уточняющий вопрос).
 *
 * Устный ответ — свободный текст или расшифровка речи, поэтому сравнение
 * идёт по смыслу тезисов через `evaluateOralAnswer`, а не по дословному
 * совпадению. Проверка честно показывает неопределённость: вердикт — это
 * покрытие блоков, а не экзаменационная оценка.
 */
import {
  evaluateOralAnswer,
  linksFromReference,
  pointsFromReference,
} from "./oral-rubric";
import type { OralLink } from "./oral-rubric";
import { orderErrors } from "./colloquium-content-check";

export type ReferenceBlock = {
  title: string;
  body: string;
  /** Тезисы блока — предложения/строки эталона. */
  points: string[];
  /** Нумерованные шаги механизма (строки «1) …», «2) …»). */
  steps: string[];
};

export type OralBlockCheck = {
  title: string;
  covered: boolean;
  /** Доля названных тезисов блока, 0..1. */
  share: number;
  hit: number;
  total: number;
};

export type OralStepCheck = { text: string; named: boolean };

export type ColloquiumOralResult = {
  blocks: OralBlockCheck[];
  missingBlocks: string[];
  steps: { total: number; named: number; missing: string[]; inOrder: boolean };
  links: { total: number; hit: number };
  /** Покрытие всех тезисов эталона, 0..1. */
  coverage: number;
  verdict: "pass" | "partial" | "fail";
  /** Разбор по-русски: что не прозвучало и что с этим делать. */
  feedback: string[];
  followUp: string | null;
};

/** Порог зачёта и частичного зачёта — как на сервере коллоквиума. */
export const ORAL_PASS_RATIO = 0.7;
export const ORAL_PARTIAL_RATIO = 0.35;

/** Подсказка, что должно быть в пропущенном блоке. */
export const BLOCK_HINTS: Record<string, string> = {
  "Коротко": "начните с прямого ответа одним-двумя предложениями",
  "Что это": "дайте определение и границы понятия",
  "Как устроено": "перечислите компоненты и их роль",
  "Механизм": "назовите шаги механизма по порядку",
  "Цифры": "назовите хотя бы одну величину с единицей",
  "Зачем это нужно": "объясните функциональный смысл",
  "Что путают": "скажите, что обычно путают",
};

const HEADING_RE = /^\s{0,3}#{2,4}\s+(.+?)\s*$/;
const STEP_RE = /^\s*(\d+)[).]\s+(.+?)\s*$/;

/**
 * Разбор эталона на блоки по заголовкам `##`. Текст без заголовков — один
 * блок «Ответ»: модуль не падает на старом формате эталона.
 */
export function parseReferenceBlocks(reference: string): ReferenceBlock[] {
  const raw = String(reference ?? "");
  if (!raw.trim()) return [];
  const blocks: ReferenceBlock[] = [];
  let title = "";
  let lines: string[] = [];

  const flush = () => {
    const body = lines.join("\n").trim();
    if (!title && !body) return;
    const steps: string[] = [];
    for (const line of body.split("\n")) {
      const match = STEP_RE.exec(line);
      if (match) steps.push(match[2].trim());
    }
    blocks.push({
      title: title || "Ответ",
      body,
      points: pointsFromReference(body, 6),
      steps,
    });
  };

  for (const line of raw.split(/\r?\n/)) {
    const heading = HEADING_RE.exec(line);
    if (heading) {
      flush();
      title = heading[1].trim();
      lines = [];
      continue;
    }
    lines.push(line);
  }
  flush();

  const filled = blocks.filter((block) => block.title !== "Ответ" || block.body.length > 0);
  if (filled.length === 0) {
    return [{ title: "Ответ", body: raw.trim(), points: pointsFromReference(raw, 8), steps: [] }];
  }
  return filled;
}

function hintFor(title: string): string {
  return BLOCK_HINTS[title] ?? "раскройте этот блок эталона";
}

/**
 * Проверка развёрнутого устного ответа по блокам эталона.
 *
 * @param input.reference — эталон с заголовками `##` (или просто текст)
 * @param input.answer — ответ студента (текст или расшифровка речи)
 * @param input.topic — тема вопроса для уточняющего вопроса
 */
export function checkColloquiumOralAnswer(input: {
  reference: string;
  answer: string;
  topic?: string;
}): ColloquiumOralResult {
  const reference = String(input?.reference ?? "");
  const answer = String(input?.answer ?? "");
  const topic = String(input?.topic ?? "").trim();
  const blocks = parseReferenceBlocks(reference);

  const allPoints: string[] = [];
  let totalPoints = 0;
  let totalHit = 0;

  const blockChecks: OralBlockCheck[] = blocks.map((block) => {
    const points = block.points.slice(0, 6);
    const scored = evaluateOralAnswer(answer, { requiredPoints: points });
    totalPoints += points.length;
    totalHit += scored.hit.length;
    allPoints.push(...points);
    const share = points.length ? scored.hit.length / points.length : 1;
    return {
      title: block.title,
      covered: points.length > 0 && share >= 0.5,
      share,
      hit: scored.hit.length,
      total: points.length,
    };
  });

  const missingBlocks = blockChecks.filter((block) => block.total > 0 && !block.covered).map((block) => block.title);

  const mechanism = blocks.find((block) => block.title === "Механизм");
  const stepChecks: OralStepCheck[] = (mechanism?.steps ?? []).map((step) => ({
    text: step,
    named: evaluateOralAnswer(answer, { requiredPoints: [step] }).hit.length > 0,
  }));
  const namedSteps = stepChecks.filter((step) => step.named);
  // Порядок проверяется тем же правилом, что и в проверке по содержанию:
  // засчитываются только предложения, которые покрывают шаг целиком, а не
  // короткие пункты «Как устроено», похожие на шаг одним словом.
  const inOrder = stepChecks.length < 2 ? true : orderErrors(reference, answer).length === 0;

  const links: OralLink[] = linksFromReference(allPoints);
  const linkCheck = evaluateOralAnswer(answer, { requiredPoints: allPoints, links, topic });
  const coverage = totalPoints ? totalHit / totalPoints : 0;
  const verdict: ColloquiumOralResult["verdict"] =
    coverage >= ORAL_PASS_RATIO ? "pass" : coverage >= ORAL_PARTIAL_RATIO ? "partial" : "fail";

  const feedback: string[] = [];
  for (const title of missingBlocks) {
    feedback.push("Не прозвучал блок «" + title + "»: " + hintFor(title) + ".");
  }
  const missingSteps = stepChecks.filter((step) => !step.named).map((step) => step.text);
  if (stepChecks.length > 0) {
    if (missingSteps.length > 0) {
      feedback.push(
        "Шагов механизма названо " + namedSteps.length + " из " + stepChecks.length + ". Не хватило: " + missingSteps[0] + ".",
      );
    }
    if (namedSteps.length >= 2 && !inOrder) {
      feedback.push("Шаги механизма названы не по порядку: эталон ведёт от «" + namedSteps[0].text + "» к следующему шагу.");
    }
  }
  if (links.length > 0) {
    feedback.push("Причинно-следственных связей названо " + linkCheck.linksHit + " из " + links.length + ".");
  }
  if (feedback.length === 0) {
    feedback.push("Блоки эталона раскрыты — сверьте цифры и формулировки с карточкой.");
  }

  const firstMissingBlock = missingBlocks[0];
  const followUp = firstMissingBlock
    ? "В ответе нет блока «" + firstMissingBlock + "». " + hintFor(firstMissingBlock) + " — как это раскрыть в вашем вопросе?"
    : linkCheck.followUp;

  return {
    blocks: blockChecks,
    missingBlocks,
    steps: {
      total: stepChecks.length,
      named: namedSteps.length,
      missing: missingSteps,
      inOrder,
    },
    links: { total: links.length, hit: linkCheck.linksHit },
    coverage,
    verdict,
    feedback,
    followUp,
  };
}
