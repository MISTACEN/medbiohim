/**
 * Дедупликация домашних заданий (пак 17, стр. 103).
 *
 * Одно и то же задание попадает в базу дважды: староста вставил текст из чата
 * (Smart Paste), потом продублировал его из Telegram-черновика или создал
 * заново после правки. Список класса превращается в кашу, а «сдать» приходится
 * два раза. Здесь чистая часть защиты: отпечаток задания и поиск повтора.
 *
 * Отпечаток = нормализованный текст + группа + дата срока:
 *  - текст: нижний регистр, ё→е, знаки препинания и лишние пробелы прочь —
 *    «Сдать РЕФЕРАТ по ЦНС!» и «сдать реферат по цнс» это одно задание;
 *  - описание входит в текст (первая часть), потому что «параграф 5» с разными
 *    вопросами — это разные задания, а не дубль;
 *  - группа: личное задание (group_id = null) сравнивается только с личным —
 *    то же задание своей группы и «себе» не дубль;
 *  - дата: `due_date`, иначе дата из `due_at`; без срока — пустая строка, и
 *    тогда повтором считается то же название в той же группе.
 */
import type { HomeworkSyncRow } from "./homework-sync.ts";

export type HomeworkFingerprintInput = {
  title?: string | null;
  description?: string | null;
  group_id?: string | null;
  groupId?: string | null;
  due_date?: string | null;
  due_at?: string | null;
  dueDate?: string | null;
};

/** Сколько символов описания участвуют в отпечатке. */
export const HOMEWORK_DESCRIPTION_KEY_LIMIT = 300;

/** Текст задания без регистра, «ё», пунктуации и лишних пробелов. */
export function normalizeHomeworkText(value: string | null | undefined): string {
  return String(value || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Дата срока строкой yyyy-mm-dd (или пустая, если срока нет). */
export function homeworkDueDate(homework: HomeworkFingerprintInput): string {
  const dueDate = String(homework?.due_date || homework?.dueDate || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(dueDate)) return dueDate.slice(0, 10);
  const dueAt = String(homework?.due_at || "").trim();
  return /^\d{4}-\d{2}-\d{2}/.test(dueAt) ? dueAt.slice(0, 10) : "";
}

function groupKey(homework: HomeworkFingerprintInput): string {
  const group = String(homework?.group_id ?? homework?.groupId ?? "").trim();
  return group || "personal";
}

/**
 * Отпечаток задания (16 hex, две независимые 32-битные свёртки).
 *
 * Не криптография: ключ не секрет, коллизий на объёме группы нет. Зато
 * детерминированный и синхронный — одинаков на клиенте и в воркере, без SHA.
 */
export function homeworkFingerprint(homework: HomeworkFingerprintInput): string {
  const title = normalizeHomeworkText(homework?.title);
  const description = normalizeHomeworkText(homework?.description).slice(0, HOMEWORK_DESCRIPTION_KEY_LIMIT);
  const material = [groupKey(homework), homeworkDueDate(homework), title, description].join("\u0001");
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let index = 0; index < material.length; index += 1) {
    const code = material.charCodeAt(index);
    a = Math.imul(a ^ code, 0x01000193) >>> 0;
    b = Math.imul(b + code, 0x85ebca6b) >>> 0;
  }
  return (a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0")).slice(0, 16);
}

export type HomeworkDedupRow = HomeworkSyncRow & {
  created_at?: string | null;
};

/**
 * Повтор уже существующего задания: первая строка с тем же отпечатком.
 * Пустая/безымянная заявка повтором не считается — её не с чем сравнивать.
 */
export function findHomeworkDuplicate<T extends HomeworkDedupRow>(
  existing: T[] | null | undefined,
  candidate: HomeworkDedupRow
): T | null {
  if (!normalizeHomeworkText(candidate?.title)) return null;
  const fingerprint = homeworkFingerprint(candidate);
  for (const row of existing || []) {
    if (!row?.id || !normalizeHomeworkText(row.title)) continue;
    if (homeworkFingerprint(row) === fingerprint) return row;
  }
  return null;
}

/** Убрать повторы из списка: остаётся первая строка, порядок сохраняется. */
export function dedupeHomeworks<T extends HomeworkDedupRow>(rows: T[] | null | undefined): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const row of rows || []) {
    if (!row) continue;
    const key = normalizeHomeworkText(row.title) ? homeworkFingerprint(row) : `row:${row.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(row);
  }
  return result;
}
