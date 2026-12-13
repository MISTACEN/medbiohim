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
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/endpoints";

export type QueuedAnswer = { attemptId: string; questionId: string; answerText: string; at: number };

const STORAGE_KEY = "mbh:offline-answers";
const EVENT = "mbh:offline-answers";

function read(): QueuedAnswer[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((item) => item && item.attemptId && item.questionId) : [];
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
    (item) => !(item.attemptId === entry.attemptId && item.questionId === entry.questionId),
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
    const result = await api<any>(endpoints.tests.attemptsAnswers(item.attemptId), {
      method: "POST",
      body: JSON.stringify({ question_id: item.questionId, answer_text: item.answerText }),
      retryTransient: true,
    });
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
