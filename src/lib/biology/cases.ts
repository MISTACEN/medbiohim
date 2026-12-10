import raw from "../../../data/biology/cases-2026-12-09.json";

/**
 * Ситуационные задачи по биологии (схема `biology-cases/v1`).
 *
 * Источник — `data/biology/cases-2026-12-09.json` (55 задач с анамнезом,
 * анализами, вопросами и эталонным разбором). Файл импортируется статически:
 * экран читает его на сервере, в браузер уходят только отрендеренные тексты,
 * без лишнего HTTP-запроса и без публикации исходника в `public/`.
 *
 * Здесь же — разбор формата: вопросы в JSON лежат одной строкой
 * «1. … 2. …», поэтому их нужно нарезать, а из анамнеза собрать короткий
 * анонс для списка. Хелперы экспортируются и проверяются тестами.
 */

export type BiologyCaseItem = {
  /** Стабильный идентификатор маршрута: позиция в файле строкой («1»…«55»). */
  slug: string;
  /** Позиция в файле (1…55) — уникальна, в отличие от номера в названии. */
  number: number;
  /** Название из JSON как есть («Задача 5», «Экзаменационная задача №20»). */
  title: string;
  /** Полный анамнез/жалобы. */
  anamnesis: string;
  /** Анализы как есть; «-» значит «не указаны». */
  analyses: string;
  /** Вопросы без ведущей нумерации — для <ol>. */
  questions: string[];
  /** Разбор, нарезанный по пунктам с сохранением нумерации. */
  solutionParagraphs: string[];
  /** Полный разбор одной строкой (для поиска/метаданных). */
  solution: string;
  /** Первые ~90 символов анамнеза для списка. */
  excerpt: string;
};

type RawItem = {
  name?: unknown;
  anamnesis?: unknown;
  analyses?: unknown;
  questions?: unknown;
  solution?: unknown;
};

type RawFile = { items?: unknown };

const EXCERPT_LENGTH = 90;
const CELL_DELIMITER = "-";
const QUESTION_RE = /(\d+)\.\s+([\s\S]*?)(?=\s+\d+\.\s|$)/g;

/** Приводит значение к тексту с одним пробелом между словами. */
function text(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

/**
 * Режет строку «1. Вопрос? 2. Вопрос?» на отдельные вопросы без нумерации.
 * Если нумерации нет — возвращает единственный непустой элемент.
 */
export function splitQuestions(value: unknown): string[] {
  const source = text(value);
  if (!source) return [];
  const parts: string[] = [];
  QUESTION_RE.lastIndex = 0;
  for (const match of source.matchAll(QUESTION_RE)) {
    const body = match[2]?.trim();
    if (body) parts.push(body);
  }
  return parts.length > 0 ? parts : [source];
}

/**
 * Нарезает разбор на абзацы по пунктам «1. … 2. …», сохраняя нумерацию:
 * на экране один пункт = один абзац, читать на телефоне проще.
 */
export function splitSolution(value: unknown): string[] {
  const source = text(value);
  if (!source) return [];
  const paragraphs: string[] = [];
  QUESTION_RE.lastIndex = 0;
  for (const match of source.matchAll(QUESTION_RE)) {
    const body = match[2]?.trim();
    if (body) paragraphs.push(`${match[1]}. ${body}`);
  }
  return paragraphs.length > 0 ? paragraphs : [source];
}

/** Короткий анонс: обрезает по границе слова и добавляет многоточие. */
export function excerptOf(value: unknown, max = EXCERPT_LENGTH): string {
  const source = text(value);
  if (source.length <= max) return source;
  const cut = source.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  const body = lastSpace > max - 20 ? cut.slice(0, lastSpace) : cut;
  return `${body.trimEnd()}…`;
}

/** Был ли у задачи вообще анализ, или в источнике стоит прочерк. */
export function hasAnalyses(value: string): boolean {
  return Boolean(value) && value !== CELL_DELIMITER;
}

/** «1 вопрос», «2 вопроса», «5 вопросов». */
export function questionCountLabel(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} вопрос`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} вопроса`;
  return `${count} вопросов`;
}

const rawItems = (raw as RawFile).items;
const list: RawItem[] = Array.isArray(rawItems) ? (rawItems as RawItem[]) : [];

export const biologyCases: BiologyCaseItem[] = list.map((item, index) => {
  const number = index + 1;
  const anamnesis = text(item.anamnesis);
  return {
    slug: String(number),
    number,
    title: text(item.name) || `Задача ${number}`,
    anamnesis,
    analyses: text(item.analyses),
    questions: splitQuestions(item.questions),
    solutionParagraphs: splitSolution(item.solution),
    solution: text(item.solution),
    excerpt: excerptOf(anamnesis),
  };
});

const bySlug = new Map(biologyCases.map((item) => [item.slug, item]));

export function getBiologyCase(slug: string): BiologyCaseItem | undefined {
  return bySlug.get(String(slug));
}

export const biologyCasesCount = biologyCases.length;