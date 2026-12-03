import { colloquiumMeta, questions, tasks, topics } from "./data";
import type { Question, Topic } from "./types";
import testMap from "@/data/physiology-colloquium-test-map.json";

/**
 * Реестр коллоквиумов. Сейчас предмет один, но страница берёт данные отсюда,
 * а не из модульных констант: следующий коллоквиум (другой предмет или другой
 * семестр) добавляется одной записью — компоненты не меняются.
 */

export type ColloquiumTestLink = { id: string; title: string; questions: number };

export type ColloquiumTopicTests = {
  topicId: string;
  title: string;
  /** Номера вопросов коллоквиума, которые закрывает блок: «1–6». */
  range: string;
  items: ColloquiumTestLink[];
  /** Чем именно покрыта тема и что осталось за бортом. */
  note: string;
};

export type ColloquiumDefinition = {
  subject: string;
  title: string;
  description: string;
  topics: Topic[];
  questions: Question[];
  tasks: Question[];
  topicTests: ColloquiumTopicTests[];
  /** Сколько уникальных вопросов в миксе из всех тем. */
  mixQuestions: number;
};

type RawMapTest = { id?: unknown; title?: unknown; questions?: unknown };
type RawMapTopic = {
  topicId?: unknown;
  title?: unknown;
  colloquiumQuestions?: unknown;
  coverageNote?: unknown;
  tests?: RawMapTest[];
};

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function link(value: RawMapTest): ColloquiumTestLink | null {
  const id = str(value.id);
  if (!id) return null;
  return { id, title: str(value.title), questions: Number(value.questions) || 0 };
}

function testsFromMap(subject: string): { topicTests: ColloquiumTopicTests[]; mixQuestions: number } {
  const record = testMap as { subject?: string; topics?: RawMapTopic[]; megaMix?: { questions?: unknown } };
  if (str(record.subject) !== subject) return { topicTests: [], mixQuestions: 0 };
  const topicTests = (record.topics ?? [])
    .map((topic) => {
      const items = (topic.tests ?? []).map(link).filter((item): item is ColloquiumTestLink => item !== null);
      return {
        topicId: str(topic.topicId),
        title: str(topic.title),
        range: str(topic.colloquiumQuestions),
        items,
        note: str(topic.coverageNote),
      };
    })
    .filter((topic) => topic.topicId && topic.items.length > 0);
  return { topicTests, mixQuestions: Number(record.megaMix?.questions) || 0 };
}

function physiology(): ColloquiumDefinition {
  return {
    subject: colloquiumMeta.subject,
    title: colloquiumMeta.title,
    description: colloquiumMeta.description,
    topics,
    questions,
    tasks,
    ...testsFromMap(colloquiumMeta.subject),
  };
}

const REGISTRY: Record<string, () => ColloquiumDefinition> = {
  physiology,
};

export const COLLOQUIUM_SUBJECTS = Object.keys(REGISTRY);

/** Данные коллоквиума по слагу предмета; неизвестный слаг — null. */
export function getColloquium(subject = "physiology"): ColloquiumDefinition | null {
  const build = REGISTRY[subject];
  if (!build) return null;
  const definition = build();
  return definition.questions.length > 0 ? definition : null;
}
