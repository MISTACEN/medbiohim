/** Static physiology practice content, generated from the department manuals
 *  by tools/physiology/build_content.py into public/content/physiology. */

import { loadCollection } from "./collectionContent";

export type PhysiologyQuestion = {
  number: number;
  text: string;
  /** Варианты выбора. У заданий на соответствие их нет — там `match`. */
  options: string[];
  answer: string;
  /** Разбор из документа: почему верен этот вариант. */
  explanation?: string;
  /** Краткая суть разбора — одна фраза для повторения. */
  short?: string;
  /** Задание «Установите соответствие»: левый столбец и общие варианты справа. */
  match?: PhysiologyMatch;
  /** Ключ восстановлен редакцией (в сборнике пропущен) — не эталон кафедры. */
  restored?: boolean;
};

export type PhysiologyMatch = {
  /** Заголовки столбцов из методички: «Гормоны» / «Секретируются железами». */
  headers?: [string, string];
  /** Утверждения «А», «Б», … */
  left: string[];
  /** Общие для всех утверждений пронумерованные варианты. */
  right: string[];
};

export type PhysiologyTestGroup = {
  title: string;
  questions: PhysiologyQuestion[];
  /**
   * Привязка к занятию хранит адрес группы, а не сами вопросы: `bank` — индекс
   * банка методички, `from`/`to` — номера вопросов включительно. Так состав
   * банков не дублируется в данных, а срез собирается в UI.
   */
  bank?: number;
  from?: number;
  to?: number;
  subsection?: number;
};

/**
 * Позиция для самоподготовки: контрольный вопрос, учебная или ситуационная
 * задача. Пока разбора нет — это просто строка; после импорта разборов из
 * методички позиция становится объектом с подробным ответом и краткой сутью.
 */
export type PhysiologyItem =
  | string
  | {
      text: string;
      /** Подробный разбор из документа (блок «Ответ» / «Решение»). */
      answer?: string;
      /** Краткая суть для повторения (блок «Кратко»). */
      short?: string;
      /**
       * Разбор подобран из смежного вопроса темы: в самой методичке ответ
       * для этой позиции стоял у другого задания.
       */
      restored?: boolean;
    };

export type PhysiologyPractical = {
  number: number;
  title: string;
  body: string[];
  /** «Протокол и вывод» из методички: что должно получиться в работе. */
  protocol?: string;
  /** Краткая суть протокола. */
  short?: string;
};

export type PhysiologyLesson = {
  number: number;
  id: string;
  title: string;
  actuality: string;
  goals: string;
  questions: PhysiologyItem[];
  tasks: PhysiologyItem[];
  practical: PhysiologyPractical[];
  situational: PhysiologyItem[];
  essays: string[];
  notes: string[];
  tests: PhysiologyTestGroup[];
};

export type PhysiologySubsection = {
  title: string;
  /** Границы включительно по номеру вопроса внутри банка. */
  from: number;
  to: number;
};

export type PhysiologyBank = {
  title: string;
  questions: PhysiologyQuestion[];
  /** Необязательные подразделы: каждый можно пройти отдельно. */
  subsections?: PhysiologySubsection[];
};

export type PhysiologyManual = {
  slug: string;
  title: string;
  subtitle: string;
  semester: number;
  year: number;
  hours: number;
  source: { file: string; url: string; title: string };
  sections: { number: number; title: string; lesson_ids: string[] }[];
  lessons: PhysiologyLesson[];
  banks: PhysiologyBank[];
  /** Занятие-коллоквиум: выносится отдельным блоком и собирает тесты всей методички. */
  final_lesson_id?: string;
  stats: { lessons: number; groups: number; questions: number; answered: number };
};

export type PhysiologyManualSummary = {
  slug: string;
  title: string;
  subtitle: string;
  semester: number;
  hours: number;
  file: string;
  source_url: string;
};

export type PhysiologyIndex = {
  subject: string;
  manuals: PhysiologyManualSummary[];
  reference: { title: string; author: string; url: string };
};

const cache = new Map<string, PhysiologyManual>();

export async function loadPhysiologyIndex(): Promise<PhysiologyIndex> {
  return loadCollection<PhysiologyIndex>("physiology:index", "/content/physiology/index.json");
}

export async function loadPhysiologyManual(slug: string): Promise<PhysiologyManual> {
  const cached = cache.get(slug);
  if (cached) return cached;
  const manual = await loadCollection<PhysiologyManual>(
    `physiology:${slug}`,
    `/content/physiology/${slug}.json`,
  );
  cache.set(slug, manual);
  return manual;
}

export function answersAsSet(answer: string): number[] {
  return answer
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isInteger(value) && value > 0)
    .sort((a, b) => a - b);
}

export function isCorrect(picks: number[], answer: string): boolean {
  const expected = answersAsSet(answer);
  const chosen = [...picks].sort((a, b) => a - b);
  return expected.length > 0 && expected.length === chosen.length && expected.every((value, index) => value === chosen[index]);
}

/** Ответ в том порядке, в каком он напечатан в методичке: «4,1,2,5» → [4,1,2,5]. */
export function answersInOrder(answer: string): number[] {
  const parts = (answer || "")
    .trim()
    .split(/[,\s]+/)
    .filter(Boolean);
  // В методичках цепочку иногда печатают слитно: «3651427». Вариантов в задании
  // не больше девяти, поэтому трёхзначное число — точно не номер варианта.
  if (parts.length === 1 && /^\d{3,}$/.test(parts[0])) {
    return parts[0].split("").map(Number);
  }
  return parts
    .map((part) => Number(part))
    .filter((value) => Number.isInteger(value) && value > 0);
}

const ORDERING_STEM =
  /(расположи|распредел|расстав|(укажите|установите)\s+(правильную\s+)?последовательность|в\s+правильном\s+порядке|в\s+следующем\s+порядке)/i;

/**
 * Задание на упорядочивание: в формулировке просят расположить элементы,
 * а эталон состоит из трёх и более номеров. Одиночный ответ вида «2» на вопрос
 * «правильная последовательность … определяется» упорядочиванием не является.
 */
export function isOrderingQuestion(text: string, answer: string): boolean {
  return ORDERING_STEM.test(text || "") && answersInOrder(answer).length >= 3;
}

/** Порядок важен: сравниваем позиции один в один, а не множества. */
export function isCorrectOrder(picks: number[], answer: string): boolean {
  const expected = answersInOrder(answer);
  return (
    expected.length >= 2 &&
    expected.length === picks.length &&
    expected.every((value, index) => value === picks[index])
  );
}

/** Буквы левого столбца в порядке методички. */
export const MATCH_LETTERS = "АБВГДЕЖЗИК";

/**
 * Ключ соответствия из методички: «А-1, Б-4» → { А: [1], Б: [4] }.
 * Встречаются слитные записи без запятой («А-34, Б-5») и без пробела
 * («А-25, Б1») — там цифры читаются по одной.
 */
export function matchAnswerMap(answer: string): Record<string, number[]> {
  const map: Record<string, number[]> = {};
  const pattern = /([А-ЯЁ])\s*[-–—:.]?\s*([0-9][0-9,\s]*)/g;
  for (const found of (answer || "").matchAll(pattern)) {
    const letter = found[1];
    const digits = found[2]
      .replace(/[^0-9]/g, "")
      .split("")
      .map(Number)
      .filter((value) => value > 0);
    if (digits.length) map[letter] = [...new Set(digits)].sort((a, b) => a - b);
  }
  return map;
}

export function isMatchQuestion(
  question: PhysiologyQuestion | undefined
): question is PhysiologyQuestion & { match: PhysiologyMatch } {
  return Boolean(question?.match && question.match.left.length >= 2 && question.match.right.length >= 2);
}

/** Сверка соответствия: у каждой буквы набор номеров сравнивается как множество. */
export function isCorrectMatch(picks: Record<string, number[]>, answer: string): boolean {
  const expected = matchAnswerMap(answer);
  const letters = Object.keys(expected);
  if (!letters.length) return false;
  return letters.every((letter) => {
    const chosen = [...(picks[letter] ?? [])].sort((a, b) => a - b);
    const want = expected[letter];
    return chosen.length === want.length && chosen.every((value, index) => value === want[index]);
  });
}

/** Есть ли машиночитаемый ключ: у соответствий ответ записан буквами. */
export function hasGradedAnswer(question: PhysiologyQuestion): boolean {
  if (isMatchQuestion(question)) return Object.keys(matchAnswerMap(question.answer || "")).length >= 2;
  return answersAsSet(question.answer || "").length > 0;
}

export function groupHasAnswers(group: PhysiologyTestGroup): boolean {
  return group.questions.some((question) => question.answer);
}

/** Текст позиции: строка или объект с разбором. */
export function itemText(item: PhysiologyItem): string {
  return typeof item === "string" ? item : item.text;
}

/** Разбор позиции (если он есть в контенте). */
export function itemAnswer(item: PhysiologyItem): { answer: string; short: string } | null {
  if (typeof item === "string") return null;
  const answer = (item.answer || "").trim();
  const short = (item.short || "").trim();
  if (!answer && !short) return null;
  return { answer, short };
}

/** Разбор подобран из смежного вопроса темы, а не стоял у этой позиции. */
export function itemRestored(item: PhysiologyItem): boolean {
  return typeof item !== "string" && Boolean(item.restored);
}
