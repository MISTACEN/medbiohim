/**
 * Проверки и запись ответа в серии диагностикума.
 *
 * Вынесено из `session.ts`, чтобы файл маршрутов оставался в архитектурном
 * бюджете: у проверки серии и у условной записи по несколько ветвей, и держать
 * их рядом с обработчиком не обязательно.
 */
import { loadSession, sessionDeadline } from "./shared";
import type { AttemptRow } from "./shared";

type Service = { from: (table: string) => any };

export type GuardFailure = {
  ok: false;
  code: "CONFLICT" | "DB_UNAVAILABLE";
  status: 409 | 503;
  message: string;
};

/**
 * Статус серии и её бюджет времени. Ответ после завершения или после
 * истечения таймера не принимается: иначе экзамен контролируется только
 * для тех, кто не хочет его обходить. Попытка вне серии не ограничивается.
 */
export async function guardSession(
  service: Service,
  attempt: AttemptRow,
): Promise<{ ok: true } | GuardFailure> {
  if (!attempt.session_id) return { ok: true };
  const loaded = await loadSession(service as any, String(attempt.session_id));
  if ("error" in loaded) {
    return { ok: false, code: "DB_UNAVAILABLE", status: 503, message: "Сервис данных недоступен" };
  }
  const session = loaded.row;
  if (session.status !== "in_progress") {
    return { ok: false, code: "CONFLICT", status: 409, message: "Серия уже завершена" };
  }
  const deadline = sessionDeadline(session);
  if (deadline !== null && Date.now() > deadline) {
    return {
      ok: false,
      code: "CONFLICT",
      status: 409,
      message: "Время серии истекло — ответ не принят. Завершите серию, чтобы увидеть результат.",
    };
  }
  return { ok: true };
}

/**
 * Условная запись ответа: `answered_at is null` не даёт двойному клику
 * перезаписать первый ответ (и оплатить второй вызов ИИ). 0 строк — гонка,
 * а не успех.
 */
export async function saveAnswer(
  service: Service,
  attemptId: string,
  patch: Record<string, unknown>,
): Promise<{ ok: true } | GuardFailure> {
  const update = await service
    .from("diagnosticum_attempts")
    .update(patch)
    .eq("id", attemptId)
    .is("answered_at", null)
    .select("id");
  if (update.error) {
    console.error("[diagnosticum:answer]", update.error.message);
    return { ok: false, code: "DB_UNAVAILABLE", status: 503, message: "Не удалось сохранить ответ" };
  }
  if (!Array.isArray(update.data) || update.data.length === 0) {
    return { ok: false, code: "CONFLICT", status: 409, message: "Задание уже отвечено" };
  }
  return { ok: true };
}
