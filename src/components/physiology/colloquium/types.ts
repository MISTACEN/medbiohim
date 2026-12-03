/** Общие типы тренажёра коллоквиума. */

export type Verdict = "pass" | "partial" | "fail";

export type Topic = {
  id: string;
  title: string;
  description: string;
  range: string;
};

/**
 * Единица отработки: контрольный вопрос или ситуационная задача.
 * kind уходит на сервер проверки, поэтому вопросы и задачи не смешиваются.
 */
export type Question = {
  id: number;
  kind: "question" | "task";
  topic: string;
  title: string;
  /** Текст, который видит студент: для вопроса — title, для задачи — условие. */
  question: string;
  answer: string;
  simple: string;
  keyPoints: string[];
  traps: string[];
  source: string | null;
  lectures: string[];
};

export type KeyPointCheck = {
  text: string;
  hit: boolean;
  quote: string;
};

export type GradeResult = {
  verdict: Verdict;
  score: number;
  keyPoints: KeyPointCheck[];
  missed: string[];
  hint: string;
  feedback: string;
  /** server — вердикт проверки ИИ; local — совпадение по ключевым словам. */
  source: "server" | "local";
};

export type ExplainLevel = "simple" | "deeper" | "example";

export type ExplainResult = {
  text: string;
  level: ExplainLevel;
  source: "server" | "local";
};
