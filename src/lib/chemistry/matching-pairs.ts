/**
 * Задания на соответствие для химии (пак 7, стр. 49).
 *
 * В методичках блоки выглядят так:
 *
 *   left:  ["Окончание (заместительная номенклатура)", "1. -аль", "2. -оат"]
 *   right: ["Класс соединений", "А. карбоновая кислота", "Б. амин", "В. альдегид"]
 *
 * То есть первая строка каждой колонки — заголовок, а пункты пронумерованы
 * цифрами слева и буквами справа. Штатная проверка соответствий сравнивала
 * строки «в лоб» по порядку; здесь строится нормальная модель задания:
 * пункты с идентификаторами, банк правых вариантов (буквы не обязаны идти по
 * порядку и могут повторяться, если задание это допускает), проверка каждой
 * пары с частичным зачётом и разбором «где именно ошибся».
 *
 * Модуль без импортов и алиасов — его можно звать из скриптов и тестов.
 */

export type MatchingItem = {
  /** Идентификатор левого пункта: номер из книги («1», «2») или pos-N. */
  id: string;
  label: string;
};

export type MatchingOption = {
  /** Буква правого варианта («А», «Б», …) или авто-буква. */
  id: string;
  label: string;
};

export type ParsedMatchingBlock = {
  leftTitle: string | null;
  rightTitle: string | null;
  items: MatchingItem[];
  options: MatchingOption[];
  /** Можно ли выбирать один правый вариант для нескольких левых. */
  allowReuse: boolean;
};

export type MatchingTask = ParsedMatchingBlock & {
  /** Эталон: id левого пункта → id правого варианта. */
  expected: Record<string, string>;
};

export type MatchingPairOutcome = {
  leftId: string;
  leftLabel: string;
  given: string | null;
  givenLabel: string | null;
  expected: string;
  expectedLabel: string;
  ok: boolean;
  /** Пояснение, почему пара не зачтена (что выбрано и что верно). */
  message: string;
};

export type MatchingGrade = {
  correct: boolean;
  score: number;
  percent: number;
  total: number;
  hits: number;
  pairs: MatchingPairOutcome[];
  errors: string[];
  feedback: string;
};

const CYRILLIC_LETTERS = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЭЮЯ";

/** Нормализация подписи: регистр, ё, пунктуация, пробелы, дефисы. */
export function normalizeMatchLabel(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[—–−]/g, "-")
    .replace(/[^\p{L}\p{N}\s-]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function asTextList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item ?? "").trim()).filter(Boolean);
}

function isLeftNumbered(entry: string): RegExpMatchArray | null {
  return entry.match(/^(\d+)\s*[.)]\s*(.+)$/);
}

function isRightLettered(entry: string): RegExpMatchArray | null {
  return entry.match(/^([А-ЯЁA-Z])\s*[.)]\s*(.+)$/);
}

function autoLetters(count: number): string[] {
  const letters: string[] = [];
  for (let index = 0; index < count; index += 1) {
    letters.push(index < CYRILLIC_LETTERS.length ? CYRILLIC_LETTERS[index] : String(index + 1));
  }
  return letters;
}

/**
 * Разбирает сырой блок «левая колонка / правая колонка» из методички.
 * Заголовки (строки без номера/буквы до первого пункта) выносятся в
 * `leftTitle`/`rightTitle`, номера и буквы — в идентификаторы.
 */
export function parseMatchingBlock(leftRaw: unknown, rightRaw: unknown, options: { allowReuse?: boolean } = {}): ParsedMatchingBlock {
  const leftEntries = asTextList(leftRaw);
  const rightEntries = asTextList(rightRaw);

  let leftTitle: string | null = null;
  const items: MatchingItem[] = [];
  let seenNumbered = false;
  for (const entry of leftEntries) {
    const match = isLeftNumbered(entry);
    if (match) {
      seenNumbered = true;
      items.push({ id: String(Number(match[1])), label: match[2].trim() });
    } else if (!seenNumbered) {
      leftTitle = leftTitle ? `${leftTitle} ${entry}` : entry;
    } else {
      // Продолжение предыдущего пункта (перенос строки в методичке).
      const last = items[items.length - 1];
      if (last) last.label = `${last.label} ${entry}`.trim();
    }
  }
  if (!seenNumbered) {
    leftTitle = null;
    leftEntries.forEach((entry, index) => items.push({ id: `pos-${index + 1}`, label: entry }));
  }

  let rightTitle: string | null = null;
  const rightOptions: MatchingOption[] = [];
  let seenLettered = false;
  for (const entry of rightEntries) {
    const match = isRightLettered(entry);
    if (match) {
      seenLettered = true;
      rightOptions.push({ id: match[1].toUpperCase(), label: match[2].trim() });
    } else if (!seenLettered) {
      rightTitle = rightTitle ? `${rightTitle} ${entry}` : entry;
    } else {
      const last = rightOptions[rightOptions.length - 1];
      if (last) last.label = `${last.label} ${entry}`.trim();
    }
  }
  if (!seenLettered) {
    rightTitle = null;
    const letters = autoLetters(rightEntries.length);
    rightEntries.forEach((entry, index) => rightOptions.push({ id: letters[index], label: entry }));
  }

  return {
    leftTitle,
    rightTitle,
    items,
    options: rightOptions,
    allowReuse: options.allowReuse !== false,
  };
}

/** Находит правый вариант по букве, подписи или номеру (1-based). */
export function resolveRightOption(task: ParsedMatchingBlock, raw: unknown): MatchingOption | null {
  const token = String(raw ?? "").trim();
  if (!token) return null;
  const upper = token.toUpperCase();
  const byId = task.options.find((option) => option.id.toUpperCase() === upper);
  if (byId) return byId;
  if (/^\d+$/.test(token)) {
    const index = Number(token) - 1;
    if (index >= 0 && index < task.options.length) return task.options[index];
    return null;
  }
  const normalized = normalizeMatchLabel(token);
  const byLabel = task.options.find((option) => normalizeMatchLabel(option.label) === normalized);
  return byLabel ?? null;
}

function splitRawTokens(raw: string): string[] {
  const text = raw.trim();
  if (!text) return [];
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed.map((item) => String(item ?? "").trim());
    } catch {
      // не JSON — режем дальше
    }
  }
  return text
    .split(/\s*(?:\||;|,|\r?\n)\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export type RawMatchingAnswer =
  | string
  | string[]
  | Record<string, string | number | null | undefined>
  | null
  | undefined;

/**
 * Приводит ответ к виду «id левого пункта → сырой токен правого варианта».
 * Понимает три формы:
 *  - массив/строка в порядке левых пунктов: ["Б","В","А"] или "Б|В|А";
 *  - явные пары: "1-Б; 2-В";
 *  - объект: { "1": "Б", "2": "В" }.
 */
export function answerToTokenMap(task: ParsedMatchingBlock, raw: RawMatchingAnswer): Record<string, string> {
  const result: Record<string, string> = {};
  if (raw == null) return result;
  if (Array.isArray(raw)) {
    task.items.forEach((item, index) => {
      const token = String(raw[index] ?? "").trim();
      if (token) result[item.id] = token;
    });
    return result;
  }
  if (typeof raw === "object") {
    for (const [key, value] of Object.entries(raw)) {
      if (value == null) continue;
      const resolvedKey = task.items.find((item) => item.id === key)?.id ?? key;
      const token = String(value).trim();
      if (token) result[resolvedKey] = token;
    }
    return result;
  }
  const text = String(raw).trim();
  if (!text) return result;
  // Явные пары «1-Б; 2-В» / «1: Б, 2: В».
  const pairPattern = /^\s*\d+\s*[-–:=]\s*[^;,\n]+(\s*[;,\n]\s*\d+\s*[-–:=]\s*[^;,\n]+)*$/;
  if (pairPattern.test(text)) {
    for (const part of text.split(/[;,\n]+/)) {
      const pair = part.match(/^\s*(\d+)\s*[-–:=]\s*(.+?)\s*$/);
      if (!pair) continue;
      const item = task.items.find((entry) => entry.id === String(Number(pair[1])));
      if (item) result[item.id] = pair[2].trim();
    }
    return result;
  }
  const tokens = splitRawTokens(text);
  task.items.forEach((item, index) => {
    const token = String(tokens[index] ?? "").trim();
    if (token) result[item.id] = token;
  });
  return result;
}

/**
 * Строит задание с эталоном. `rawAnswer` — ключ из книги в любой форме,
 * которую понимает `answerToTokenMap`; `problems` перечисляет, что не удалось
 * сопоставить, не бросая исключений.
 */
export function buildMatchingTask(
  leftRaw: unknown,
  rightRaw: unknown,
  rawAnswer: RawMatchingAnswer,
  options: { allowReuse?: boolean } = {},
): { task: MatchingTask; problems: string[] } {
  const block = parseMatchingBlock(leftRaw, rightRaw, options);
  const tokenMap = answerToTokenMap(block, rawAnswer);
  const expected: Record<string, string> = {};
  const problems: string[] = [];
  for (const item of block.items) {
    const token = tokenMap[item.id];
    if (!token) {
      problems.push(`Для пункта «${item.label}» не указан правый вариант`);
      continue;
    }
    const option = resolveRightOption(block, token);
    if (!option) {
      problems.push(`Правый вариант «${token}» для пункта «${item.label}» не найден среди вариантов`);
      continue;
    }
    expected[item.id] = option.id;
  }
  return { task: { ...block, expected }, problems };
}

function expectedUsesReuse(task: MatchingTask): boolean {
  const ids = Object.values(task.expected);
  return new Set(ids).size < ids.length;
}

/**
 * Проверяет ответ. `given` — в любой форме из `RawMatchingAnswer`.
 * Частичный зачёт: каждая верная пара даёт долю; при `allowReuse: false`
 * повторное использование варианта (если эталон сам его не повторяет)
 * засчитывается как ошибка с пояснением.
 */
export function gradeMatching(task: MatchingTask, given: RawMatchingAnswer): MatchingGrade {
  const tokenMap = answerToTokenMap(task, given);
  const reuseAllowed = task.allowReuse || expectedUsesReuse(task);
  const used = new Map<string, string>();
  const pairs: MatchingPairOutcome[] = [];
  const errors: string[] = [];

  for (const item of task.items) {
    const expectedId = task.expected[item.id] ?? "";
    const expectedOption = task.options.find((option) => option.id === expectedId);
    const token = tokenMap[item.id];
    const givenOption = token ? resolveRightOption(task, token) : null;
    const givenId = givenOption?.id ?? null;
    let ok = givenId !== null && givenId === expectedId;
    let message: string;

    if (!token) {
      message = `Нет ответа для «${item.label}»`;
    } else if (!givenOption) {
      message = `Вариант «${token}» не найден в правой колонке`;
    } else if (givenId && !reuseAllowed && used.has(givenId)) {
      ok = false;
      message = `Вариант «${givenOption.id}» уже использован в пункте «${used.get(givenId)}» — повторы здесь не допускаются`;
    } else if (!ok) {
      message = `Выбрано «${givenOption.label}», верно «${expectedOption?.label ?? "—"}»`;
    } else {
      message = "Верно";
    }

    if (givenId && ok) used.set(givenId, item.id);

    if (!ok) errors.push(`${item.label}: ${message}`);
    pairs.push({
      leftId: item.id,
      leftLabel: item.label,
      given: givenId,
      givenLabel: givenOption?.label ?? null,
      expected: expectedId,
      expectedLabel: expectedOption?.label ?? "",
      ok,
      message,
    });
  }

  const total = pairs.length;
  const hits = pairs.filter((pair) => pair.ok).length;
  const score = total ? hits / total : 0;
  const correct = total > 0 && hits === total;
  const feedback = !total
    ? "В задании нет пунктов для сопоставления."
    : correct
      ? `Все пары верны (${total} из ${total}).`
      : `Верно ${hits} из ${total} пар. ${errors.length ? `Ошибки: ${errors.join("; ")}.` : ""}`.trim();
  return {
    correct,
    score,
    percent: Math.round(score * 100),
    total,
    hits,
    pairs,
    errors,
    feedback,
  };
}
