/**
 * Объяснение сложных тем (пак 17, стр. 111).
 *
 * «Объяснить вопрос» уже есть (`explainPrompt` + `/ai/explain`), но тема — не
 * вопрос: у неё нет вариантов и эталона, зато есть глубина. Здесь две чистые
 * части, которые можно проверить без сети:
 *
 *  - `buildTopicExplainPrompt` — промпт с фиксированной структурой разделов
 *    (суть → по шагам → аналогия → типичные ошибки → самопроверка) и глубиной,
 *    выбранной по статистике ошибок темы (`pickExplainDepth`): чем хуже знает
 *    тему группа, тем подробнее разбор;
 *  - `parseTopicExplain` — разбор ответа модели на эти же разделы, чтобы
 *    клиент показывал шаги, ошибки и вопросы самопроверки по отдельности,
 *    а не один простыней текста.
 *
 * Блок детерминированный: тот же вход — тот же промпт, значит объяснение
 * можно кэшировать и переиспользовать между студентами.
 */

export type TopicExplainLevel = "base" | "standard" | "deep";

export type TopicExplainSource = { title?: string | null; section?: string | null };

export type TopicExplainInput = {
  subject?: string | null;
  topic: string;
  level?: TopicExplainLevel;
  /** Что у группы/студента горит: частые ошибки, путаные термины. */
  weakPoints?: string[] | null;
  /** Источники курса (методичка, лекция) — по ним модель ссылается. */
  sources?: TopicExplainSource[] | null;
};

export type TopicExplain = {
  summary: string;
  steps: string[];
  analogy: string;
  mistakes: string[];
  selfCheck: string[];
};

export const TOPIC_EXPLAIN_LIMITS = { topic: 160, subject: 120, weakPoint: 120, sources: 5 } as const;

/** Канонические разделы ответа: заголовок в промпте → поле результата. */
export const TOPIC_EXPLAIN_SECTIONS: { key: keyof TopicExplain; heading: string; hint: string }[] = [
  { key: "summary", heading: "Суть", hint: "1–2 предложения: что это и зачем нужно." },
  { key: "steps", heading: "По шагам", hint: "3–7 нумерованных шагов от простого к сложному." },
  { key: "analogy", heading: "Аналогия", hint: "Одна бытовая аналогия, не искажающая факты." },
  { key: "mistakes", heading: "Типичные ошибки", hint: "2–4 пункта: что путают и как проверить себя." },
  { key: "selfCheck", heading: "Самопроверка", hint: "2–3 вопроса с коротким ответом в скобках." },
];

const LEVEL_LABEL: Record<TopicExplainLevel, string> = {
  base: "коротко, для первого знакомства",
  standard: "обычный разбор для подготовки к занятию",
  deep: "подробно, для разбора после ошибок на тесте",
};

function clean(value: unknown, limit: number): string {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  return text.slice(0, Math.max(0, limit - 1)).trimEnd() + "…";
}

/**
 * Глубина объяснения по статистике темы.
 *
 * Тема «сложная», если студент (или группа) в ней недавно ошибался: нет
 * попыток — стандартный разбор, доля ошибок ≥ 50% — подробный. Порог 25%
 * отделяет «забыл деталь» от «не понимает».
 */
export function pickExplainDepth(stats: { failRate?: number | null; attempts?: number | null } | null | undefined): TopicExplainLevel {
  const attempts = Number(stats?.attempts ?? 0);
  const failRate = Number(stats?.failRate ?? 0);
  if (!Number.isFinite(failRate) || failRate <= 0) return "standard";
  if (failRate >= 0.5 && attempts >= 3) return "deep";
  return failRate >= 0.25 ? "standard" : "base";
}

/** Промпт «объясни тему» по разделам. Вход без темы → пустая строка. */
export function buildTopicExplainPrompt(input: TopicExplainInput | null | undefined): string {
  const topic = clean(input?.topic, TOPIC_EXPLAIN_LIMITS.topic);
  if (!topic) return "";
  const subject = clean(input?.subject, TOPIC_EXPLAIN_LIMITS.subject);
  const level: TopicExplainLevel = input?.level && input.level in LEVEL_LABEL ? input.level : "standard";
  const weakPoints = (input?.weakPoints || []).map((point) => clean(point, TOPIC_EXPLAIN_LIMITS.weakPoint)).filter(Boolean).slice(0, 5);
  const sources = (input?.sources || [])
    .map((source) => {
      const title = clean(source?.title, 160);
      const section = clean(source?.section, 120);
      if (!title) return "";
      return section ? `${title} (${section})` : title;
    })
    .filter(Boolean)
    .slice(0, TOPIC_EXPLAIN_LIMITS.sources);

  const lines: string[] = [
    `Объясни тему «${topic}»${subject ? ` по предмету «${subject}»` : ""}. Глубина: ${LEVEL_LABEL[level]}.`,
    "Отвечай строго по разделам ниже, каждый раздел начинай с заголовка `## ` — другого формата клиент не разберёт.",
  ];
  for (const section of TOPIC_EXPLAIN_SECTIONS) lines.push(`## ${section.heading}`, section.hint);
  if (weakPoints.length) lines.push(`В первую очередь разбери, где путаются: ${weakPoints.join("; ")}.`);
  if (sources.length) lines.push(`Опирайся на источники курса: ${sources.join("; ")}. Ссылайся на них по названию; разделы, которых там нет, не придумывай.`);
  else lines.push("Источников курса не передано — не придумывай авторов, издания, страницы и проценты.");
  lines.push("Формулы (если есть) — юникодом: C₂H₅OH, H₃O⁺, sp², π, σ, ⇌, →. Без LaTeX.");
  return lines.join("\n");
}

const SECTION_BY_TITLE: Record<string, keyof TopicExplain> = {
  суть: "summary",
  главное: "summary",
  коротко: "summary",
  "в двух словах": "summary",
  "по шагам": "steps",
  шаги: "steps",
  разбор: "steps",
  механизм: "steps",
  аналогия: "analogy",
  пример: "analogy",
  метафора: "analogy",
  "типичные ошибки": "mistakes",
  ошибки: "mistakes",
  "частые ошибки": "mistakes",
  самопроверка: "selfCheck",
  "проверь себя": "selfCheck",
  вопросы: "selfCheck",
};

function sectionKey(title: string): keyof TopicExplain | null {
  const normalized = title
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return SECTION_BY_TITLE[normalized] || null;
}

function stripBullet(line: string): string {
  return line
    .replace(/^\s*(?:[-–—•*]|\d{1,2}[.)])\s+/, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .trim();
}

/**
 * Ответ модели → разделы.
 *
 * Заголовки — `## Название` (или `**Название**` отдельной строкой). Пункты
 * списка очищаются от нумерации и маркеров; свободный текст (суть, аналогия)
 * склеивается в одну строку. Если заголовков нет вовсе — весь текст становится
 * «сутью», чтобы клиент не потерял ответ; неизвестные разделы отбрасываются.
 */
export function parseTopicExplain(text: string | null | undefined): TopicExplain {
  const result: TopicExplain = { summary: "", steps: [], analogy: "", mistakes: [], selfCheck: [] };
  const source = String(text ?? "").replace(/\r\n/g, "\n");
  if (!source.trim()) return result;

  const blocks: { key: keyof TopicExplain; lines: string[] }[] = [];
  let current: { key: keyof TopicExplain; lines: string[] } | null = null;
  let sawKnownHeading = false;

  for (const rawLine of source.split("\n")) {
    const line = rawLine.trim();
    const heading = /^#{2,4}\s+(.+?)\s*$/.exec(line) || /^\*\*([^*]{2,60})\*\*$/.exec(line);
    if (heading) {
      const key = sectionKey(heading[1]);
      if (key) {
        sawKnownHeading = true;
        current = { key, lines: [] };
        blocks.push(current);
      } else {
        current = null;
      }
      continue;
    }
    if (current) current.lines.push(line);
  }

  if (!sawKnownHeading) {
    result.summary = clean(source, 2000);
    return result;
  }

  for (const block of blocks) {
    const items = block.lines.map(stripBullet).filter(Boolean);
    if (block.key === "summary" || block.key === "analogy") {
      const joined = clean(items.join(" "), 2000);
      if (!result[block.key]) result[block.key] = joined;
    } else if (block.key === "steps") {
      result.steps.push(...items);
    } else if (block.key === "mistakes") {
      result.mistakes.push(...items);
    } else if (block.key === "selfCheck") {
      result.selfCheck.push(...items);
    }
  }
  return result;
}

/** Есть ли в разборе хоть что-то, что можно показать (а не пустой каркас). */
export function hasTopicExplain(explain: TopicExplain | null | undefined): boolean {
  if (!explain) return false;
  return Boolean(explain.summary.trim() || explain.analogy.trim() || explain.steps.length || explain.mistakes.length || explain.selfCheck.length);
}
