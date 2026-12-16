/**
 * У-202 / инвариант 6: подтверждение перед изменением чужих данных.
 *
 * «Чужое» — запись с владельцем (`ownerId`), и этот владелец не текущий
 * пользователь: задание группы, вопрос преподавателя, чужой ответ. Правило
 * одно на весь проект:
 *
 *  - владелец меняет своё — как обычно (правило У-201 по виду действия);
 *  - персонал (преподаватель, админ, модератор) чужое — только через диалог
 *    с именем объекта и с отменой на 10 секунд;
 *  - студент чужое не меняет: интерфейс не предлагает действие, сервер
 *    отказывает по владельцу.
 *
 * Тексты диалога строятся здесь, чтобы в разных экранах не было «Вы уверены?»
 * без имени объекта и без объяснения, что изменение можно вернуть.
 */
import { mutationPolicy, type MutationPolicy } from "./confirmPolicy";

export type EditActor = {
  id?: string | null;
  role?: string | null;
};

export type OwnedRecord = {
  /** Кто владелец записи (id пользователя); пусто — запись общая. */
  ownerId?: string | null;
};

export type ForeignEditVerdict =
  /** Своя или общая запись — обычные правила. */
  | "own"
  /** Чужое, но персонал вправе менять: диалог + отмена. */
  | "confirm"
  /** Чужое и не персонал: действие запрещено. */
  | "deny";

/** Роли, которым доступна правка чужих записей (и то — через подтверждение). */
const STAFF_ROLES = new Set(["teacher", "admin", "moderator"]);

/** Запись с указанным владельцем, и этот владелец — не текущий пользователь. */
export function isForeignRecord(actorId: string | null | undefined, record: OwnedRecord): boolean {
  const owner = record.ownerId == null ? "" : String(record.ownerId);
  if (!owner || !actorId) return false;
  return owner !== String(actorId);
}

export function foreignEditVerdict(actor: EditActor, record: OwnedRecord): ForeignEditVerdict {
  if (!isForeignRecord(actor.id, record)) return "own";
  return STAFF_ROLES.has(String(actor.role ?? "")) ? "confirm" : "deny";
}

export type ForeignEditPrompt = {
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Не «опасное» (красное): правка обратима, её можно отменить. */
  destructive: boolean;
  policy: MutationPolicy;
};

/**
 * Тексты подтверждения для чужой записи: заголовок зовёт объект по имени,
 * описание говорит, что это чужое и что 10 секунд его можно отменить.
 */
export function foreignEditPrompt(objectLabel: string, name?: string | null): ForeignEditPrompt {
  const clean = name?.trim();
  const object = clean ? `${objectLabel} «${clean}»` : objectLabel;
  const policy = mutationPolicy("foreign");
  return {
    title: `Изменить чужое: ${object}?`,
    description:
      `Запись принадлежит другому пользователю. Изменение увидят все, кому она доступна; ` +
      `в течение ${policy.undoSeconds} секунд его можно отменить.`,
    confirmLabel: "Всё равно изменить",
    cancelLabel: "Не менять",
    destructive: false,
    policy,
  };
}
