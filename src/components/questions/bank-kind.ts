/**
 * Тип вопроса для базы вопросов и архива билетов кафедры.
 *
 * В архивном банке вопросы лежат с неканоническими типами (`mc`, `case`,
 * `preparation`, `open`), а кнопки фильтра оперируют ключами API
 * (`mcq` / `open` / `theory`). Раскладывать их по локальным спискам нельзя —
 * тип разбирает единый реестр `@/lib/question-types` (У-520).
 */
import { isKnownQuestionType, questionTypeLabel, resolveQuestionType } from "@/lib/question-types";

/** Ключ кнопки фильтра («mcq» / «open» / «theory») для типа вопроса. */
export function bankKind(raw: unknown): string {
  const type = String(raw ?? "").trim().toLowerCase();
  // «theory» — отдельная кнопка фильтра, поэтому её не сливаем с «open».
  if (type === "theory") return "theory";
  const descriptor = resolveQuestionType(type);
  if (!descriptor) return "";
  if (descriptor.id === "single_choice" || descriptor.id === "multiple_choice") return "mcq";
  if (descriptor.kind === "open") return "open";
  return "";
}

/** Короткая подпись типа для бейджа; у неизвестного типа бейджа нет. */
export function bankTypeLabel(raw: unknown): string {
  return isKnownQuestionType(raw) ? questionTypeLabel(raw) : "";
}
