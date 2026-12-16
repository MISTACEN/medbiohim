/**
 * Система источников и разрешения противоречий (задачи 93 и 110).
 *
 * Правило курса: если источники расходятся, студент видит ОБЕ позиции со
 * ссылками на источники, а приоритет отдаётся материалам курса (лекции и
 * методички), затем библиотеке, затем интернету. Если материалов мало (один
 * источник, нет курса или спор равных по весу), ответ честно помечается
 * `needsWebSearch` — значит, нужно искать подтверждение в интернете.
 *
 * Модуль чистый: ни сети, ни БД, ни форматирования UI — только решения,
 * которые проверяются тестом.
 */

/** Кто говорит: материал курса, методичка, библиотека или интернет. */
export type SourceAuthority = "course" | "methodical" | "library" | "web";

/** Вес источника внутри конфликта: курс всегда выше библиотеки и интернета. */
export const AUTHORITY_WEIGHT: Record<SourceAuthority, number> = {
  course: 50,
  methodical: 40,
  library: 25,
  web: 10,
};

export const AUTHORITY_LABELS: Record<SourceAuthority, string> = {
  course: "материалы курса",
  methodical: "методичка",
  library: "библиотека",
  web: "интернет",
};

/** Меньше двух независимых источников — это «мало материалов». */
export const MIN_SOURCES_FOR_ANSWER = 2;

/** Одно утверждение одного источника по теме. */
export type SourceStatement = {
  sourceId: string;
  title?: string | null;
  authority: SourceAuthority;
  /** Тема/спорный вопрос: по ней группируются утверждения. */
  topic?: string | null;
  /** Сама позиция источника — короткая формулировка. */
  statement: string;
  /** Дословная цитата/номер страницы, если есть. */
  quote?: string | null;
  /** Переопределение веса источника (например, «методичка кафедры новее»). */
  weight?: number | null;
};

/** Источник, поддерживающий позицию. */
export type PositionSource = {
  sourceId: string;
  title: string;
  authority: SourceAuthority;
  weight: number;
};

export type ConflictPosition = {
  /** Исходная формулировка позиции (первая встретившаяся). */
  statement: string;
  /** Нормализованный ключ: по нему позиции склеиваются. */
  normalized: string;
  sources: PositionSource[];
  /** Вес позиции — вес самого авторитетного её источника. */
  weight: number;
  /** Есть ли среди источников материалы курса или методичка. */
  isCourse: boolean;
};

export type ConflictResolution = {
  topic: string;
  positions: ConflictPosition[];
  /** Побеждающая позиция; null — если спор равных и приоритет не определён. */
  priority: ConflictPosition | null;
  conflict: boolean;
  needsWebSearch: boolean;
};

export type TopicComparison = ConflictResolution;

export type ConflictComparison = {
  topics: TopicComparison[];
  conflictTopics: string[];
  needsWebSearchTopics: string[];
};

/** Ключ сравнения формулировок: регистр, «ё», пунктуация и пробелы не важны. */
export function normalizeStatement(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTopic(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/\s+/g, " ")
    .trim();
}

function sourceWeight(statement: SourceStatement): number {
  const custom = Number(statement.weight);
  if (Number.isFinite(custom)) return Math.max(0, Math.min(100, custom));
  const authority = statement.authority;
  return AUTHORITY_WEIGHT[authority] ?? AUTHORITY_WEIGHT.library;
}

function isCourseAuthority(authority: SourceAuthority): boolean {
  return authority === "course" || authority === "methodical";
}

type PositionDraft = {
  position: ConflictPosition;
  firstIndex: number;
};

/**
 * Разрешает противоречия по одной теме.
 *
 * Возвращает все позиции (ни одна не отбрасывается), приоритет курса
 * (`priority`) и флаг `needsWebSearch`. Причины поиска в интернете:
 *  - нет ни одного утверждения;
 *  - независимый источник всего один (мало материалов);
 *  - спор равных по весу позиций (приоритет не определён);
 *  - среди источников нет ни курса, ни методички.
 */
export function resolveConflicts(sources: readonly SourceStatement[]): ConflictResolution {
  const drafts = new Map<string, PositionDraft>();
  const allSourceIds = new Set<string>();
  let topicLabel = "";

  sources.forEach((source, index) => {
    if (!source) return;
    const sourceId = String(source.sourceId ?? "").trim();
    const normalized = normalizeStatement(source.statement);
    if (!sourceId || !normalized) return;
    if (!topicLabel && String(source.topic ?? "").trim()) topicLabel = String(source.topic).trim();
    allSourceIds.add(sourceId);

    const authority: SourceAuthority = source.authority in AUTHORITY_WEIGHT ? source.authority : "library";
    const weight = sourceWeight(source);
    let draft = drafts.get(normalized);
    if (!draft) {
      draft = {
        firstIndex: index,
        position: {
          statement: String(source.statement).trim(),
          normalized,
          sources: [],
          weight,
          isCourse: isCourseAuthority(authority),
        },
      };
      drafts.set(normalized, draft);
    }

    const position = draft.position;
    const existing = position.sources.find((item) => item.sourceId === sourceId);
    if (existing) {
      if (weight > existing.weight) existing.weight = weight;
    } else {
      position.sources.push({
        sourceId,
        title: String(source.title ?? "").trim() || sourceId,
        authority,
        weight,
      });
    }
    position.weight = Math.max(position.weight, weight);
    if (isCourseAuthority(authority)) position.isCourse = true;
  });

  const sorted = [...drafts.values()].sort((a, b) => {
    if (b.position.weight !== a.position.weight) return b.position.weight - a.position.weight;
    if (b.position.sources.length !== a.position.sources.length) {
      return b.position.sources.length - a.position.sources.length;
    }
    if (a.position.isCourse !== b.position.isCourse) return a.position.isCourse ? -1 : 1;
    return a.firstIndex - b.firstIndex;
  });

  const positions = sorted.map((draft) => draft.position);
  const conflict = positions.length > 1;
  // Приоритет есть только при строгом преимуществе верхней позиции: равный вес
  // спорящих позиций означает, что курс не даёт ответа, кто прав.
  const priority =
    positions.length > 0 && (positions.length === 1 || positions[0].weight > positions[1].weight)
      ? positions[0]
      : null;
  const hasCourseSource = [...allSourceIds].length > 0 &&
    sources.some(
      (source) =>
        source &&
        String(source.sourceId ?? "").trim() &&
        normalizeStatement(source.statement) &&
        isCourseAuthority(source.authority in AUTHORITY_WEIGHT ? source.authority : "library"),
    );
  const needsWebSearch =
    positions.length === 0 ||
    allSourceIds.size < MIN_SOURCES_FOR_ANSWER ||
    (conflict && priority === null) ||
    !hasCourseSource;

  return {
    topic: topicLabel,
    positions,
    priority,
    conflict,
    needsWebSearch,
  };
}

/**
 * Сопоставление противоречащих источников по всем темам (задача 110).
 * Возвращает темы, где есть спор, и темы, где материалов мало.
 */
export function compareSources(sources: readonly SourceStatement[]): ConflictComparison {
  const byTopic = new Map<string, SourceStatement[]>();
  for (const source of sources ?? []) {
    if (!source) continue;
    const key = normalizeTopic(source.topic) || "__default__";
    const list = byTopic.get(key) ?? [];
    list.push(source);
    byTopic.set(key, list);
  }

  const topics: TopicComparison[] = [];
  for (const list of byTopic.values()) {
    const resolution = resolveConflicts(list);
    // Пустая тема без единого валидного утверждения не попадает в отчёт.
    if (resolution.positions.length === 0) continue;
    topics.push(resolution);
  }

  topics.sort((a, b) => {
    if (a.conflict !== b.conflict) return a.conflict ? -1 : 1;
    if (a.needsWebSearch !== b.needsWebSearch) return a.needsWebSearch ? -1 : 1;
    return a.topic.localeCompare(b.topic, "ru");
  });

  return {
    topics,
    conflictTopics: topics.filter((item) => item.conflict).map((item) => item.topic || "общая тема"),
    needsWebSearchTopics: topics
      .filter((item) => item.needsWebSearch)
      .map((item) => item.topic || "общая тема"),
  };
}

function positionLine(position: ConflictPosition, index: number): string {
  const refs = position.sources
    .map((source) => `${AUTHORITY_LABELS[source.authority]} «${source.title}»`)
    .join(", ");
  return `  ${index}. ${position.statement} — (${refs})`;
}

/**
 * Текст для system-prompt тьютора: как вести себя со спорными источниками.
 * Пустая строка — спорить не о чем и искать в интернете не нужно.
 */
export function formatConflictContext(comparison: ConflictComparison): string {
  const relevant = comparison.topics.filter((item) => item.conflict || item.needsWebSearch);
  if (!relevant.length) return "";

  const lines: string[] = [
    "Спорные источники. Если источники расходятся:",
    "— покажи студенту обе (все) позиции, не скрывай противоречие;",
    "— назови источник каждой позиции;",
    "— приоритет отдавай материалам курса и методичкам, затем библиотеке, затем интернету;",
    "— если материалов мало или приоритет не определён — скажи об этом прямо и предложи поискать подтверждение в интернете.",
    "",
  ];

  for (const topic of relevant) {
    lines.push(`Тема: ${topic.topic || "общая тема"}.`);
    topic.positions.forEach((position, index) => lines.push(positionLine(position, index + 1)));
    if (topic.priority) {
      lines.push(`Приоритет (курс): «${topic.priority.statement}».`);
    } else if (topic.conflict) {
      lines.push("Приоритет не определён: покажи позиции равноправно.");
    }
    if (topic.needsWebSearch) {
      lines.push("Материалов мало: сообщи об этом и предложи поиск в интернете.");
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}
