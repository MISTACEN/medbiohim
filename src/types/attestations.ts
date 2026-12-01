import type { TestTopicGroup } from "@/lib/api/tests";

export type AttestationType = "colloquium" | "exam" | "credit" | "test" | "control";
export type AttestationItemKind = "theory" | "test" | "task";

export type AttestationItem = {
  id: string;
  kind: AttestationItemKind;
  title: string;
  body?: string;
  answer?: string;
  explanation?: string;
  options?: string[];
  correct?: number[];
};

/** Тема банка, привязанного к этапу: тот же формат, что `groups` у теста. */
export type AttestationStageTopic = TestTopicGroup;

export type AttestationStage = {
  id: string;
  title: string;
  description?: string;
  items: AttestationItem[];
  /**
   * Тест банка для «полного прохода» по этапу самопроверки. Поле опционально:
   * пока сервер его не отдаёт, блок «Полный проход» просто не показывается.
   */
  test_id?: string | null;
  /** Сколько всего вопросов и тем в банке этапа (если сервер уже посчитал). */
  question_count?: number | null;
  topic_count?: number | null;
  /** Группы вопросов по темам: принимаем и `groups`, и `topics`. */
  groups?: AttestationStageTopic[] | null;
  topics?: AttestationStageTopic[] | null;
  /**
   * Ключи тем банка, из которых собирается тест контрольной («1.1»…«3.9»).
   * Полный проход с ними идёт не по всему предмету, а только по темам КР.
   */
  topic_keys?: string[] | null;
  /** Вложенный объект теста — альтернативная форма ответа сервера. */
  test?: { id?: string | null; question_count?: number | null; topic_count?: number | null } | null;
};

export type Attestation = {
  slug: string;
  subject_slug: string;
  subject_name?: string;
  type: AttestationType;
  title: string;
  description?: string;
  course_number?: number;
  semester?: number;
  pass_score?: number;
  /** Тест банка, общий для всей аттестации (если этапы не задают свой). */
  test_id?: string | null;
  /** Темы контрольной целиком: этап может не задавать свои `topic_keys`. */
  topic_keys?: string[] | null;
  is_published: boolean;
  available_from?: string | null;
  available_to?: string | null;
  stages: AttestationStage[];
};

export type AttestationSummary = {
  slug: string;
  subject_slug: string;
  subject_name: string | null;
  type: AttestationType;
  title: string;
  description: string | null;
  course_number: number | null;
  semester: number | null;
  pass_score: number;
  is_published: boolean;
  available_from: string | null;
  available_to: string | null;
  stages_count: number;
  items_count: number;
  tests_count: number;
  tasks_count: number;
  updated_at?: string | null;
};

export const ATTESTATION_TYPE_LABELS: Record<AttestationType, string> = {
  colloquium: "Коллоквиум",
  exam: "Экзамен",
  credit: "Зачёт",
  test: "Тест",
  control: "Контрольная",
};
