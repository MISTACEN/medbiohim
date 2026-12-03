import rawJson from "@/data/physiology-colloquium.json";
import { legacyQuiz, legacyTasks, type LegacyQuizItem } from "./legacy-content";
import type { Question, Topic } from "./types";

/**
 * Нормализация physiology-colloquium.json. Файл заполняется отдельным
 * пайплайном, поэтому здесь всё опционально: отсутствующие keyPoints/traps
 * превращаются в пустые массивы, а карточка всё равно работает по answer.
 *
 * Нормализатор экспортируется: разделы (ЦНС, кровь, дыхание, пищеварение,
 * ССС, сенсорные) лежат отдельными JSON-файлами с той же схемой, и им нужен
 * ровно тот же разбор, а не вторая копия правил.
 */

type Raw = Record<string, unknown>;

const FALLBACK_TOPICS: Topic[] = [
  { id: "membrane", title: "1. Мембрана и потенциалы", description: "ПП, ПД, ионные каналы и рефрактерность", range: "1–6" },
  { id: "irritation", title: "2. Законы раздражения", description: "Сила, длительность, хронаксия, аккомодация и частота", range: "7–17" },
  { id: "nerve", title: "3. Нервные волокна и нейроны", description: "Проведение возбуждения, классификация волокон и нейроны", range: "18–23" },
  { id: "synapse", title: "4. Синапсы", description: "Химическая передача, ВПСП/ТПСП и нервно-мышечный синапс", range: "24–28" },
  { id: "muscle", title: "5. Мышцы", description: "Сокращение, саркомер, тетанус, утомление и ЭМГ", range: "29–38" },
];

/** Разобранный файл коллоквиума: один и тот же вид у всех разделов предмета. */
export type NormalizedColloquium = {
  subject: string;
  title: string;
  description: string;
  topics: Topic[];
  questions: Question[];
  tasks: Question[];
  quiz: LegacyQuizItem[];
};

function records(value: unknown): Raw[] {
  return Array.isArray(value) ? (value.filter((item) => item && typeof item === "object") as Raw[]) : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function textList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object") return text((item as Raw).text ?? (item as Raw).title);
      return "";
    })
    .filter((item) => item.length > 0);
}

function sourceOf(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (value && typeof value === "object") {
    const record = value as Raw;
    const direct = text(record.url) || text(record.title);
    if (direct) return direct;
    const file = text(record.file).split("/").pop() ?? "";
    const section = text(record.section);
    return [file, section].filter(Boolean).join(" · ") || null;
  }
  return null;
}

function toTopic(value: Raw, index: number): Topic {
  const id = text(value.id) || `topic-${index + 1}`;
  return {
    id,
    title: text(value.title) || id,
    description: text(value.description) || text(value.summary),
    range: text(value.range),
  };
}

function toQuestion(value: Raw, index: number, kind: Question["kind"]): Question {
  const id = Number(value.id);
  const title = text(value.title);
  const answer = text(value.answer);
  const prompt = kind === "task" ? text(value.question) || title : title;
  return {
    id: Number.isFinite(id) && id > 0 ? id : index + 1,
    kind,
    topic: text(value.topic) || "other",
    title,
    question: prompt,
    answer,
    simple: text(value.simple),
    keyPoints: textList(value.keyPoints),
    traps: textList(value.traps),
    source: sourceOf(value.source),
    lectures: textList(value.lectures),
  };
}

const byId = (a: Question, b: Question) => a.id - b.id;

/**
 * Разбирает файл раздела. `fallback` включает встроенные темы и прежние
 * задачи/викторину — это нужно только каноническому файлу возбудимых систем;
 * у новых разделов пустой блок значит «здесь задач нет», а не «подставить
 * чужие».
 */
export function normalizeColloquium(
  roster: Raw,
  options: { fallback?: boolean } = {},
): NormalizedColloquium {
  const fallback = options.fallback ?? false;
  const loadedTopics = records(roster.topics);
  const topics = loadedTopics.length > 0 ? loadedTopics.map(toTopic) : fallback ? FALLBACK_TOPICS : [];

  const questions = records(roster.questions)
    .map((item, index) => toQuestion(item, index, "question"))
    .sort(byId);

  const dataTasks = records(roster.tasks).map((item, index) => toQuestion(item, index, "task"));
  const tasks = (
    dataTasks.length > 0
      ? dataTasks
      : fallback
        ? legacyTasks.map((task) => ({
            ...task,
            kind: "task" as const,
            keyPoints: [] as string[],
            traps: [] as string[],
            source: null,
            lectures: [] as string[],
          }))
        : []
  ).sort(byId);

  const loadedQuiz = Array.isArray(roster.quiz) ? (roster.quiz as Raw[]) : [];
  const quiz: LegacyQuizItem[] = loadedQuiz.length > 0
    ? loadedQuiz.map((item) => ({
        q: text(item.q) || text(item.question),
        options: textList(item.options),
        correct: Number(item.correct),
        why: text(item.why) || text(item.explanation),
      }))
    : fallback
      ? legacyQuiz
      : [];

  return {
    subject: text(roster.subject) || "physiology",
    title: text(roster.title) || "Коллоквиум",
    description: text(roster.description),
    topics,
    questions,
    tasks,
    quiz,
  };
}

const roster = rawJson as Raw;
const parsed = normalizeColloquium(roster, { fallback: true });

/** Метаданные источника: по ним строится реестр коллоквиумов. */
export const colloquiumMeta = {
  subject: parsed.subject,
  title: parsed.title,
  description: parsed.description,
};

export const topics: Topic[] = parsed.topics;

const topicTitles = new Map(topics.map((topic) => [topic.id, topic.title]));

export function topicTitle(id: string): string {
  return topicTitles.get(id) ?? "Прочее";
}

export const questions: Question[] = parsed.questions;
export const tasks: Question[] = parsed.tasks;

export type QuizItem = LegacyQuizItem;

export const quiz: QuizItem[] = parsed.quiz;
