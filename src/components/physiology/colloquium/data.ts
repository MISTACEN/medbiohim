import rawJson from "@/data/physiology-colloquium.json";
import { legacyQuiz, legacyTasks, type LegacyQuizItem } from "./legacy-content";
import type { Question, Topic } from "./types";

/**
 * Нормализация physiology-colloquium.json. Файл заполняется отдельным
 * пайплайном, поэтому здесь всё опционально: отсутствующие keyPoints/traps
 * превращаются в пустые массивы, а карточка всё равно работает по answer.
 */

type Raw = Record<string, unknown>;

const FALLBACK_TOPICS: Topic[] = [
  { id: "membrane", title: "1. Мембрана и потенциалы", description: "ПП, ПД, ионные каналы и рефрактерность", range: "1–6" },
  { id: "irritation", title: "2. Законы раздражения", description: "Сила, длительность, хронаксия, аккомодация и частота", range: "7–17" },
  { id: "nerve", title: "3. Нервные волокна и нейроны", description: "Проведение возбуждения, классификация волокон и нейроны", range: "18–23" },
  { id: "synapse", title: "4. Синапсы", description: "Химическая передача, ВПСП/ТПСП и нервно-мышечный синапс", range: "24–28" },
  { id: "muscle", title: "5. Мышцы", description: "Сокращение, саркомер, тетанус, утомление и ЭМГ", range: "29–38" },
];

const ROSTER = rawJson as Raw;

/** Метаданные источника: по ним строится реестр коллоквиумов. */
export const colloquiumMeta = {
  subject: text(ROSTER.subject) || "physiology",
  title: text(ROSTER.title) || "Коллоквиум",
  description: text(ROSTER.description),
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

export const topics: Topic[] = records(ROSTER.topics).length > 0
  ? records(ROSTER.topics).map(toTopic)
  : FALLBACK_TOPICS;

const topicTitles = new Map(topics.map((topic) => [topic.id, topic.title]));

export function topicTitle(id: string): string {
  return topicTitles.get(id) ?? "Прочее";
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

export const questions: Question[] = records(ROSTER.questions)
  .map((item, index) => toQuestion(item, index, "question"))
  .sort(byId);

const dataTasks = records(ROSTER.tasks).map((item, index) => toQuestion(item, index, "task"));

/** Задачи из JSON; пока он пуст — задачи из прежнего компонента, без потери контента. */
export const tasks: Question[] = (dataTasks.length > 0
  ? dataTasks
  : legacyTasks.map((task) => ({
      ...task,
      kind: "task" as const,
      keyPoints: [] as string[],
      traps: [] as string[],
      source: null,
      lectures: [] as string[],
    }))
).sort(byId);

export type QuizItem = LegacyQuizItem;

export const quiz: QuizItem[] = Array.isArray(ROSTER.quiz) && ROSTER.quiz.length > 0
  ? (ROSTER.quiz as Raw[]).map((item) => ({
      q: text(item.q) || text(item.question),
      options: textList(item.options),
      correct: Number(item.correct),
      why: text(item.why) || text(item.explanation),
    }))
  : legacyQuiz;
