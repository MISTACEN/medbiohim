/**
 * «Тесты по занятиям» гистологии (У-042b).
 *
 * Источник — `public/content/histology/tests-by-week.json` (генератор
 * `data/histology/build-tests-by-week.py`): 18 занятий семестра 3, в каждом —
 * вопросы банков гистологии с эталоном. Набор читается как учебная коллекция
 * (`histology:tests-by-week`), а если её нет в БД — статикой из `public/content`
 * (тот же путь, что у `citologiya-embriologiya.json` в StudyTrainer).
 *
 * Здесь только загрузка, типизация и проверка ответов; разметка — в
 * `src/components/histology-weekly`.
 */
import { loadCollection } from "./collectionContent";

export type HistologyWeeklyQuestionKind = "choice" | "open";

export type HistologyWeeklyQuestion = {
  id: string;
  kind: HistologyWeeklyQuestionKind;
  /** Номер вопроса в банке-источнике (как в tests-by-week.json). */
  number: number;
  text: string;
  /** Варианты для kind === "choice"; у открытого вопроса пусто. */
  options: string[];
  /** choice: номера верных вариантов с 1 через запятую («1,4»); open: эталон. */
  answer: string;
};

export type HistologyWeeklyWeek = {
  num: number;
  date_label: string;
  lecture_id: string;
  lecture_title: string;
  lab_title: string;
  topics: string[];
  count: number;
  choice_count: number;
  open_count: number;
  questions: HistologyWeeklyQuestion[];
};

export type HistologyWeeklySet = {
  title: string;
  semester: number;
  weeks: HistologyWeeklyWeek[];
};

export const HISTOLOGY_WEEKLY_COLLECTION = "histology:tests-by-week";
export const HISTOLOGY_WEEKLY_URL = "/content/histology/tests-by-week.json";

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Номера верных вариантов из поля `answer` (с 1, через запятую) в индексы
 * массива `options` (с 0). Мусор и номера вне списка отбрасываются: вопрос
 * без единого верного варианта не показываем.
 */
export function parseCorrectIndexes(answer: string, optionCount: number): number[] {
  const text = String(answer ?? "").trim();
  if (!text || optionCount <= 0) return [];
  const seen = new Set<number>();
  for (const part of text.split(/[^0-9]+/)) {
    if (!part) continue;
    const index = Number(part) - 1;
    if (Number.isInteger(index) && index >= 0 && index < optionCount) seen.add(index);
  }
  return [...seen].sort((a, b) => a - b);
}

/** Ответ засчитан, только если выбраны ровно все верные варианты (порядок не важен). */
export function answersMatch(picked: number[], correct: number[]): boolean {
  const a = [...new Set(picked)].sort((x, y) => x - y);
  const b = [...new Set(correct)].sort((x, y) => x - y);
  if (!a.length || a.length !== b.length) return false;
  return a.every((value, i) => value === b[i]);
}

function normalizeQuestion(raw: unknown): HistologyWeeklyQuestion | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const kind: HistologyWeeklyQuestionKind = record.kind === "open" ? "open" : "choice";
  const id = asText(record.id);
  const text = asText(record.text);
  const answer = asText(record.answer);
  if (!id || !text || !answer) return null;
  const options = Array.isArray(record.options) ? record.options.map((option) => asText(option)) : [];
  if (kind === "choice" && (!options.length || !parseCorrectIndexes(answer, options.length).length)) return null;
  return {
    id,
    kind,
    number: Number.isFinite(Number(record.number)) ? Number(record.number) : 0,
    text,
    options: kind === "choice" ? options : [],
    answer,
  };
}

function normalizeWeek(raw: unknown): HistologyWeeklyWeek | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const num = Number(record.num);
  if (!Number.isFinite(num) || num <= 0) return null;
  const source = Array.isArray(record.questions) ? record.questions : [];
  const questions = source
    .map(normalizeQuestion)
    .filter((question): question is HistologyWeeklyQuestion => question !== null);
  const choiceCount = questions.filter((question) => question.kind === "choice").length;
  return {
    num,
    date_label: asText(record.date_label),
    lecture_id: asText(record.lecture_id),
    lecture_title: asText(record.lecture_title),
    lab_title: asText(record.lab_title),
    topics: Array.isArray(record.topics) ? record.topics.map((topic) => asText(topic)).filter(Boolean) : [],
    // Счётчики считаем по тем вопросам, которые реально покажем, — они не
    // расходятся с содержимым теста, даже если файл поправят вручную.
    count: questions.length,
    choice_count: choiceCount,
    open_count: questions.length - choiceCount,
    questions,
  };
}

/** Приводит файл (или ответ коллекции) к предсказуемому виду: занятия по номеру. */
export function normalizeHistologyWeekly(raw: unknown): HistologyWeeklySet {
  const record = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const weeks = (Array.isArray(record.weeks) ? record.weeks : [])
    .map(normalizeWeek)
    .filter((week): week is HistologyWeeklyWeek => week !== null && week.questions.length > 0)
    .sort((a, b) => a.num - b.num);
  return {
    title: asText(record.title),
    semester: Number.isFinite(Number(record.semester)) ? Number(record.semester) : 0,
    weeks,
  };
}

export async function loadHistologyWeekly(options: { signal?: AbortSignal } = {}): Promise<HistologyWeeklySet> {
  const raw = await loadCollection<unknown>(HISTOLOGY_WEEKLY_COLLECTION, HISTOLOGY_WEEKLY_URL, options);
  return normalizeHistologyWeekly(raw);
}

/** Русское согласование: 1 вопрос, 2 вопроса, 5 вопросов. */
export function weeklyPlural(n: number, one: string, few: string, many: string): string {
  const value = Math.abs(Math.trunc(n)) % 100;
  const last = value % 10;
  if (value > 10 && value < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}
