/**
 * Разбор на лестницу подсказок: четыре шага вместо одной кнопки «Полный разбор».
 *
 * Разбор приходит либо семью разделами `##` (полный разбор ИИ), либо короткими
 * жирными подзаголовками. Парсер не привязан к одному формату: он находит
 * разделы по смыслу заголовка и складывает их в фиксированном порядке. Если
 * разбор не разбит на разделы, честный фолбэк — один текст целиком, а не
 * выдуманные шаги.
 */

export type HintStepId = "question" | "knowledge" | "solution" | "alternatives";

export type HintStep = {
  id: HintStepId;
  /** Название шага в интерфейсе, а не дословный заголовок модели. */
  title: string;
  body: string;
};

export type HintLadderPlan =
  | { mode: "steps"; steps: HintStep[]; rest: string }
  | { mode: "whole"; text: string };

export const HINT_STEP_TITLES: Record<HintStepId, string> = {
  question: "Что требует вопрос",
  knowledge: "Что нужно знать",
  solution: "Решение по шагам",
  alternatives: "Почему не другие",
};

const STEP_ORDER: HintStepId[] = ["question", "knowledge", "solution", "alternatives"];

function normalizeTitle(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[*_`#:—–-]+/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Заголовок разбора: `## …`, `**…**` или `__…__` в начале строки. */
function parseHeading(line: string): { title: string; rest: string } | null {
  const atx = /^\s{0,3}#{1,6}\s+(.+?)\s*$/.exec(line);
  if (atx) return { title: atx[1], rest: "" };
  const bold = /^\s*(?:\*\*|__)(.+?)(?:\*\*|__)(.*)$/.exec(line.replace(/\s+$/, ""));
  if (bold) {
    // `**Что требует вопрос** — найти механизм`: остаток строки — уже тело.
    return { title: bold[1], rest: bold[2].replace(/^[\s:—–-]+/, "") };
  }
  return null;
}

function stepForTitle(raw: string): HintStepId | null {
  const title = normalizeTitle(raw);
  if (!title) return null;
  if (title.includes("что требует") || title.includes("что нужно найти")) return "question";
  if (title.includes("что нужно знать") || title.includes("что знать")) return "knowledge";
  if (title.includes("решение") || title.includes("по шагам")) return "solution";
  if (
    title.includes("почему не другие") ||
    title.includes("почему не подходит") ||
    title.includes("почему остальные") ||
    title.includes("почему ответ из ключа")
  ) {
    return "alternatives";
  }
  return null;
}

function cleanBody(value: string): string {
  return String(value || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^[\s:—–-]+/, "")
    .trim();
}

/**
 * Разбирает текст разбора на шаги. Меньше двух найденных разделов — это не
 * лестница: возвращаем `whole`, чтобы студент увидел разбор одной кнопкой.
 */
export function buildHintLadderPlan(content: string): HintLadderPlan {
  const text = String(content || "").replace(/\r\n?/g, "\n").trim();
  if (!text) return { mode: "whole", text: "" };

  const sections = new Map<HintStepId, string[]>();
  let current: HintStepId | null = null;
  const restLines: string[] = [];

  for (const line of text.split("\n")) {
    const heading = parseHeading(line);
    if (heading) {
      const id = stepForTitle(heading.title);
      if (id) {
        current = id;
        // Один и тот же шаг может встретиться дважды (модель повторяет
        // заголовок) — берём первое вхождение, чтобы не дублировать подсказку.
        if (!sections.has(id)) sections.set(id, heading.rest ? [heading.rest] : []);
        continue;
      }
      // Чужой раздел («Типичная ошибка», «Источник») закрывает шаг и уходит
      // в дополнительный хвост после четвёртой подсказки.
      current = null;
      if (sections.size > 0) restLines.push(line);
      continue;
    }
    if (current) {
      sections.get(current)!.push(line);
    } else if (sections.size > 0) {
      restLines.push(line);
    }
  }

  const steps = STEP_ORDER.flatMap((id) => {
    const lines = sections.get(id);
    if (!lines) return [];
    const body = cleanBody(lines.join("\n"));
    if (!body) return [];
    return [{ id, title: HINT_STEP_TITLES[id], body }];
  });

  if (steps.length < 2) return { mode: "whole", text };
  return { mode: "steps", steps, rest: cleanBody(restLines.join("\n")) };
}
