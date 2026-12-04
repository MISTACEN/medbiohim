/**
 * Контракт устного экзаменатора: прогон вопросов голосом поверх звонка.
 * Сеть снаружи (`onCheck`), движок звонка — `../engine/*`.
 */

import type { TranscribeInput } from "../engine/types";

export type { TranscribeInput };

export type OralVerdict = "correct" | "partial" | "incorrect" | "unsure";

export type OralQuestionId = string | number;

export type OralQuestion = {
  id: OralQuestionId;
  text: string;
  /** Эталон: по нему проверяем ответ, из него берём подсказку. */
  reference: string;
  /** Раздел коллоквиума/теста — только для экрана, в проверку не уходит. */
  section?: string;
};

/** Тело `POST /api/v1/ai/oral-check`; сеть делает вызывающий код. */
export type OralCheckInput = {
  question: string;
  reference: string;
  answer: string;
  subject: string;
  mode: "colloquium" | "test";
};

export type OralCheckResult = {
  verdict: OralVerdict | string;
  score?: number;
  feedback?: string;
  missing?: string[];
};

export type OralCheck = (input: OralCheckInput) => Promise<OralCheckResult>;

/** Состояния экрана: других наружу не отдаём. */
export type OralExamState =
  | "reading"
  | "listening"
  | "checking"
  | "feedback"
  | "paused"
  | "done";

export type OralVerdictEntry = {
  id: OralQuestionId;
  verdict: OralVerdict;
  score?: number;
  feedback: string;
  at: number;
};

export type OralExamMode = "stream" | "record";

export type OralExamOptions = {
  questions: OralQuestion[];
  /** С какого вопроса начать (id из списка); по умолчанию с первого. */
  startId?: OralQuestionId;
  subject: string;
  /** `colloquium` по умолчанию: устный прогон — тренировка, не аттестация. */
  kind?: "colloquium" | "test";
  /** Проверка ответа; сеть и авторизация — на стороне вызывающего кода. */
  onCheck: OralCheck;
  /** Распознавание записи в record-режиме (как в движке звонка). */
  onTranscribe?: (input: TranscribeInput) => Promise<string>;
  onGrade?: (id: OralQuestionId, verdict: OralVerdict) => void;
  onFinish?: () => void;
  lang?: string;
  /** Пауза, после которой ответ считается законченным; по ТЗ 1200 мс. */
  silenceMs?: number;
};

export type OralExam = {
  state: OralExamState;
  current: OralQuestion | null;
  index: number;
  total: number;
  history: OralVerdictEntry[];
  /** Промежуточное распознавание: то, что студент ещё не договорил. */
  interim: string;
  error: string | null;
  mode: OralExamMode;
  supported: boolean;
  /** Идёт запись ответа (только record-режим). */
  recording: boolean;
  start(): void;
  next(): void;
  repeat(): void;
  hint(): void;
  stop(): void;
  /** Начать запись ответа (record-режим). */
  startTurn(): Promise<void>;
  /** Закончить запись и отправить её на распознавание (record-режим). */
  stopTurn(): void;
};
