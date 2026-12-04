import { colloquiumMeta, questions, tasks, topics } from "./data";
import { SECTION_DATA } from "./sections";
import type { Question, Topic } from "./types";
import testMap from "@/data/physiology-colloquium-test-map.json";

/**
 * Реестр коллоквиумов по предметам: у предмета может быть несколько разделов
 * (возбудимые системы, ЦНС, кровь и эндокринная, дыхание, пищеварение, ССС,
 * сенсорные). Страница берёт список отсюда и показывает выбор раздела, если их
 * больше одного.
 *
 * Реестр ключуется слагом предмета: у гистологии и химии коллоквиума в данных
 * нет, поэтому для них возвращается пустой список, и оболочка «Аттестаций»
 * честно прячет плашку. Новый предмет с коллоквиумом добавляется записью в
 * `SECTIONS_BY_SUBJECT`, компоненты не меняются.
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
  /** Уникальный id раздела внутри предмета: `vozbudimye`, `cns`, `krov`… */
  id: string;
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

type Raw = Record<string, unknown>;

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function link(value: Raw): ColloquiumTestLink | null {
  const id = str(value.id);
  if (!id) return null;
  return { id, title: str(value.title), questions: Number(value.questions) || 0 };
}

/**
 * Карта тестов живёт на предмет, но её темы принадлежат разделам. Записи без
 * `section` — старые пять тем возбудимых систем; новые пишут `section` явно.
 * Без фильтра ЦНС и дыхание делят один `topicId: "integration"` — в списке
 * появлялись дубли ключей и чужие тесты.
 */
function testsFromMap(
  subject: string,
  sectionId: string,
): { topicTests: ColloquiumTopicTests[]; mixQuestions: number } {
  const record = testMap as { subject?: string; topics?: Raw[]; megaMix?: { questions?: unknown } };
  if (str(record.subject) !== subject) return { topicTests: [], mixQuestions: 0 };
  const topicTests = (record.topics ?? [])
    .filter((topic) => {
      const section = str(topic.section);
      return section ? section === sectionId : sectionId === "vozbudimye";
    })
    .map((topic) => {
      const items = (Array.isArray(topic.tests) ? (topic.tests as Raw[]) : [])
        .map(link)
        .filter((item): item is ColloquiumTestLink => item !== null);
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

/** Описание одного раздела: данные + подпись. */
type SectionSource = {
  id: string;
  title: string;
  description?: string;
  colloquium: { subject: string; topics: Topic[]; questions: Question[]; tasks: Question[] };
};

/**
 * Разделы коллоквиума по слагу предмета. Ключ — `subject` записи; данных
 * другого предмета здесь быть не может, поэтому реестр и есть единственный
 * источник «у кого коллоквиум есть».
 */
const SECTIONS_BY_SUBJECT: Record<string, SectionSource[]> = {
  physiology: [
    {
      id: "vozbudimye",
      title: "Возбудимые системы",
      colloquium: { subject: colloquiumMeta.subject, topics, questions, tasks },
    },
    // Разделы ниже собраны из методичек отдельными скриптами (см. `sections.ts`).
    {
      id: "cns",
      title: "ЦНС",
      description: "Рефлексы и торможение, движение, вегетативная нервная система, интеграция",
      colloquium: SECTION_DATA.cns,
    },
    {
      id: "krov",
      title: "Кровь и эндокринная система",
      description: "Кровь как среда, форменные элементы и иммунитет, группы крови и гемостаз, гормоны",
      colloquium: SECTION_DATA.krov,
    },
    {
      id: "dyhanie",
      title: "Дыхание и выделение",
      description: "Внешнее дыхание и транспорт газов, регуляция дыхания, почка",
      colloquium: SECTION_DATA.dyhanie,
    },
    {
      id: "pishchevarenie",
      title: "Пищеварение, обмен и терморегуляция",
      description: "Слюна, желудок, желчь и поджелудочная, моторика, обмен веществ, питание",
      colloquium: SECTION_DATA.pishchevarenie,
    },
    {
      id: "serdce",
      title: "Сердечно-сосудистая система",
      description: "Миокард, цикл и ЭКГ, объёмы, нервная и гуморальная регуляция, АД",
      colloquium: SECTION_DATA.serdce,
    },
    {
      id: "sensornye",
      title: "Сенсорные системы и ВНД",
      description: "Зрение, слух, вкус и обоняние, боль, условные рефлексы, психофизиология",
      colloquium: SECTION_DATA.sensornye,
    },
  ],
};

function toDefinition(section: SectionSource, subjectSlug: string): ColloquiumDefinition {
  const subject = section.colloquium.subject || subjectSlug;
  // Карта тестов относится к предмету, но её темы привязаны к конкретному
  // разделу. Раньше она целиком отдавалась каждому разделу, и ЦНС показывала
  // «4 теста банка по темам · 324 вопроса» от возбудимых систем.
  const tests = testsFromMap(subject, section.id);
  const topicIds = new Set(section.colloquium.topics.map((topic) => topic.id));
  const topicTests = tests.topicTests.filter((entry) => topicIds.has(entry.topicId));
  return {
    id: section.id,
    subject,
    title: section.title,
    description: section.description || "",
    topics: section.colloquium.topics,
    questions: section.colloquium.questions,
    tasks: section.colloquium.tasks,
    topicTests,
    // Микс считаем по тестам самого раздела: глобальные 324 вопроса относятся
    // к возбудимым системам и в ЦНС/CCC вводили в заблуждение.
    mixQuestions: (() => {
      const seen = new Set<string>();
      let total = 0;
      for (const entry of topicTests) {
        for (const item of entry.items) {
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          total += item.questions;
        }
      }
      return total;
    })(),
  };
}

/** Предметы, у которых в данных есть хотя бы один раздел коллоквиума. */
export const COLLOQUIUM_SUBJECTS: readonly string[] = Object.keys(SECTIONS_BY_SUBJECT);

/** Есть ли у предмета коллоквиум; оболочке этого достаточно, чтобы спрятать плашку. */
export function hasColloquium(subject: string): boolean {
  return getColloquiums(subject).length > 0;
}

/** Все разделы коллоквиума предмета; неизвестный слаг — пустой список. */
export function getColloquiums(subject = "physiology"): ColloquiumDefinition[] {
  const sections = SECTIONS_BY_SUBJECT[subject];
  if (!sections?.length) return [];
  return sections
    .map((section) => toDefinition(section, subject))
    .filter((definition) => definition.questions.length > 0);
}

/** Один раздел по id (или первый, если id не задан/не найден). */
export function getColloquium(subject = "physiology", sectionId?: string): ColloquiumDefinition | null {
  const all = getColloquiums(subject);
  if (!all.length) return null;
  return all.find((item) => item.id === sectionId) ?? all[0];
}

