/**
 * Очередь ответов теста, не ушедших на сервер из-за сети (У-110).
 *
 * На телефоне связь пропадает в метро и на этаже: ответ студента терялся, а
 * вместе с ним — попытка. Здесь ответ кладётся в `localStorage`, значок в
 * интерфейсе показывает «сколько ждёт», и очередь отправляется, как только
 * браузер сообщает `online` (или при следующем успешном запросе).
 *
 * Ключ один на всё приложение: попытка и вопрос лежат в самой записи, поэтому
 * повторная отправка перезаписывает то же поле тем же значением — дубля нет.
 */
// Импорты API — динамические: модуль живёт в оболочке и не должен
// раздувать статический бюджет запросов страниц (тест page-request-budget).

/**
 * `kind` различает два разных сохранения: ответ в попытке теста
 * (`attemptsAnswers`) и ответ в самопроверке (`savePreparation`) — у них
 * разные адреса и тела, но терять их без сети одинаково нельзя.
 */
export type QueuedAnswer = {
  kind: "attempt" | "preparation";
  sessionId: string;
  questionId: string;
  payload: Record<string, unknown>;
  at: number;
};

const STORAGE_KEY = "mbh:offline-answers";
const EVENT = "mbh:offline-answers";

function read(): QueuedAnswer[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((item) => item && item.sessionId && item.questionId) : [];
  } catch {
    return [];
  }
}

function write(items: QueuedAnswer[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { count: items.length } }));
}

export function queuedAnswers(): QueuedAnswer[] {
  return read();
}

export function queueAnswer(entry: Omit<QueuedAnswer, "at">) {
  const items = read().filter(
    (item) => !(item.sessionId === entry.sessionId && item.questionId === entry.questionId),
  );
  items.push({ ...entry, at: Date.now() });
  write(items);
}

/** Отправляет очередь. Возвращает число ушедших ответов. */
export async function flushAnswers(): Promise<number> {
  const items = read();
  if (!items.length) return 0;
  const left: QueuedAnswer[] = [];
  let sent = 0;
  for (const item of items) {
    let result: { ok?: boolean } = { ok: false };
    if (item.kind === "preparation") {
      const { savePreparation } = await import("@/lib/api/tests");
      result = await savePreparation(item.sessionId, item.payload);
    } else {
      const [{ api }, { endpoints }] = await Promise.all([
        import("@/lib/api/client"),
        import("@/lib/endpoints"),
      ]);
      result = await api<any>(endpoints.tests.attemptsAnswers(item.sessionId), {
        method: "POST",
        body: JSON.stringify(item.payload),
        retryTransient: true,
      });
    }
    if (result.ok) sent += 1;
    else left.push(item);
  }
  write(left);
  return sent;
}

/** Подписка на изменение очереди — для значка «ждёт сети». */
export function onQueueChange(handler: (count: number) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<{ count: number }>).detail;
    handler(typeof detail?.count === "number" ? detail.count : read().length);
  };
  window.addEventListener(EVENT, listener as EventListener);
  window.addEventListener("storage", listener as EventListener);
  return () => {
    window.removeEventListener(EVENT, listener as EventListener);
    window.removeEventListener("storage", listener as EventListener);
  };
}

/** Кладёт ответ самопроверки в очередь; true — если сеть виновата. */
export function queuePreparationAnswer(sessionId: string, payload: Record<string, unknown>, code?: string) {
  if (code !== "NETWORK" && code !== "TIMEOUT") return false;
  queueAnswer({
    kind: "preparation",
    sessionId,
    questionId: String(payload.question_id || ""),
    payload,
  });
  return true;
}

/**
 * Последовательная очередь сохранений самопроверки: ответы уходят по одному,
 * чтобы сервер не переставил их местами. Сеть пропала — запись уходит в
 * localStorage, ошибку студенту не показываем.
 */
export function createSaveQueue(sessionId: () => string) {
  let tail: Promise<unknown> = Promise.resolve();
  return function queueSave(payload: Record<string, unknown>, onError?: (message: string) => void) {
    const task = tail.then(async () => {
      const { savePreparation } = await import("@/lib/api/tests");
      const result = await savePreparation(sessionId(), payload);
      if (!result.ok) {
        const code = (result.error as { code?: string } | undefined)?.code;
        if (queuePreparationAnswer(sessionId(), payload, code)) {
          return { ...result, ok: true, offline: true };
        }
        const { describeApiError } = await import("@/lib/errors");
        onError?.(describeApiError(result.error));
      }
      return result;
    });
    tail = task.catch(() => undefined);
    return task;
  };
}
