/**
 * Выбор режима ответа и стартовой позиции — те же правила, что в движке
 * звонка: SpeechRecognition → stream, иначе MediaRecorder + `onTranscribe`.
 */

import { hasRecorderSupport } from "../engine/recorder";
import { getRecognitionCtor } from "../engine/speech";

import type { OralExamMode, OralQuestion, OralQuestionId } from "./types";

/** По ТЗ конец ответа — пауза 1,2 с (в движке звонка по умолчанию 800 мс). */
export const ORAL_SILENCE_MS = 1200;

export function resolveMode(hasTranscribe: boolean): OralExamMode | null {
  if (getRecognitionCtor()) return "stream";
  if (hasTranscribe && hasRecorderSupport()) return "record";
  return null;
}

export function initialIndex(questions: OralQuestion[], startId?: OralQuestionId): number {
  if (startId === undefined) return 0;
  const found = questions.findIndex((question) => String(question.id) === String(startId));
  return found >= 0 ? found : 0;
}
