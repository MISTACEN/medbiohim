/**
 * У-201: одно правило «подтверждение + отмена» для всех изменений данных.
 *
 * В бете действие меняло данные без подтверждения и без отмены (класс 2:
 * B-197 «На день позже», B-161 «Изменить ответ»). Лечится не заплаткой в
 * каждом экране, а одним правилом:
 *
 *  - обратимое — выполняется сразу, тост даёт 10 секунд на отмену;
 *  - чужое (инвариант 6, У-202) — сначала диалог с именем объекта, потом
 *    ещё и отмена: чужое изменение всегда можно вернуть;
 *  - необратимое — только после подтверждения, отмены нет.
 *
 * UI-часть уже есть: `ConfirmDialog` (`useConfirm().confirm` — диалог,
 * `useConfirm().undo` — тост). Здесь только чистая логика, чтобы экраны не
 * выбирали окно отмены «на глаз» и не расходились в числах.
 */

/** Сколько секунд по умолчанию даётся на отмену обратимого действия. */
export const UNDO_WINDOW_SECONDS = 10;

export type MutationKind = "reversible" | "irreversible" | "foreign";

export type MutationPolicy = {
  /** Спрашивать подтверждение до выполнения. */
  confirm: boolean;
  /** Окно отмены в секундах; `null` — отменить нельзя. */
  undoSeconds: number | null;
};

export function mutationPolicy(kind: MutationKind): MutationPolicy {
  if (kind === "reversible") return { confirm: false, undoSeconds: UNDO_WINDOW_SECONDS };
  if (kind === "foreign") return { confirm: true, undoSeconds: UNDO_WINDOW_SECONDS };
  return { confirm: true, undoSeconds: null };
}

/**
 * Окно отмены для тоста: по умолчанию 10 секунд; запросить больше нельзя
 * (обещание «отменить» не должно висеть дольше правила), меньше — можно.
 */
export function undoSeconds(requested?: number | null): number {
  if (requested == null || !Number.isFinite(requested)) return UNDO_WINDOW_SECONDS;
  return Math.min(UNDO_WINDOW_SECONDS, Math.max(0, Math.round(requested)));
}

/** «лекция «Нервная система»» — объект с именем, если имя есть. */
export function objectWithName(objectLabel: string, name?: string | null): string {
  const clean = name?.trim();
  return clean ? `${objectLabel} «${clean}»` : objectLabel;
}

/**
 * Заголовок подтверждения с именем объекта: «Удалить лекцию «Нервная
 * система»?» — студент видит, что именно меняется, а не безличное «Вы уверены?».
 */
export function confirmTitle(verb: string, objectLabel: string, name?: string | null): string {
  return `${verb} ${objectWithName(objectLabel, name)}?`;
}
