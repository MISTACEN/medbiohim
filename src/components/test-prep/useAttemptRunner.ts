"use client";

/**
 * Attempt-движок: состояние контролируемого тестирования по назначению.
 * Попытка создаётся RPC (medbiohim_start_test_attempt), ответы грейдируются
 * сервером, балл пересчитывается при завершении. Результат уходит в ведомость.
 * Разметка — в `AttemptRunner` и `AttemptFinished` этой папки.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { useAuth } from "@/components/auth/AuthProvider";
import { displayOptionEntries } from "@/components/questions/optionOrder";
import { isMultiChoiceQuestion } from "@/components/test-prep/answers";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/endpoints";
import { describeApiError } from "@/lib/errors";
import { createCardsFromAttempt } from "@/lib/api/tests";
import { queueAnswer } from "@/lib/offline-answers";

type QOption = string | { key?: unknown; label?: unknown };
/**
 * Вопрос попытки. Сервер намеренно не отдаёт `correct` до сдачи: мультивыбор
 * приходит отдельным признаком `multi` (или `type`, или `allow_multiple`).
 */
export type AttemptQuestion = { id: string; text: string; options: QOption[]; type?: string; is_closed?: boolean; multi?: boolean; allow_multiple?: boolean; requires_order?: boolean };

export const optionLabel = (o: QOption) => (typeof o === "string" ? o : String(o?.label ?? ""));

const optionKey = (o: QOption, i: number) =>
  typeof o === "string" ? String.fromCharCode(65 + i) : (o?.key != null && String(o.key).trim() ? String(o.key) : String.fromCharCode(65 + i));

/** Что показываем в шапке попытки: вариант, лимит и когда начали. */
export type TestMeta = {
  title: string;
  variantNumber: number | null;
  variantTotal: number | null;
  timeLimitSec: number | null;
  startedAt: string | null;
};

export type AttemptRunnerController = ReturnType<typeof useAttemptRunner>;

/**
 * SELF-CHECK-UI-MODE: «Попытка» (`/tests/attempt/<id>`, «Контролируемое
 * тестирование») — это контроль. Без `mode` в запросе сервер не применяет
 * строгую политику (`isStrictMode("")` = false): тест из одних самопроверок
 * создавал попытку и отдавал студенту все вопросы без эталона. `?mode=exam` в
 * ссылке — экзамен; всё остальное (и отсутствие параметра) — контроль.
 */
export function attemptModeFromSearch(search: string): "control" | "exam" {
  const raw = new URLSearchParams(search).get("mode");
  return raw === "exam" ? "exam" : "control";
}

export function useAttemptRunner(testId: string) {
  const { user } = useAuth();
  const [attemptId, setAttemptId] = useState("");
  const [questions, setQuestions] = useState<AttemptQuestion[]>([]);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [grading, setGrading] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState<{ percent: number | null; score: number | null; max_score: number | null } | null>(null);
  const [cardsBusy, setCardsBusy] = useState(false);
  const [cardsNote, setCardsNote] = useState("");
  const [error, setError] = useState("");
  // Код ответа нужен экрану отказа: 401/403/404 получают разные действия (B-108).
  const [errorCode, setErrorCode] = useState("");
  // Повтор запуска: экран отказа перезапускает эффект, а не только текст.
  const [reloadKey, setReloadKey] = useState(0);
  // Слаг предмета из детали теста — для RAG-разбора ошибки тьютором.
  const [subjectSlug, setSubjectSlug] = useState("");
  // Ф9-15: «вариант 2 из 3» и лимит времени — часть шапки попытки.
  const [testMeta, setTestMeta] = useState<TestMeta | null>(null);

  useEffect(() => {
    // Отмена — через AbortController: ручной флаг «cancelled» в этом слое
    // запрещён (D9), а после unmount сеть всё равно доводит ответ.
    const controller = new AbortController();
    void (async () => {
      try {
        // 1) Запуск попытки (RPC создаёт snapshot и возвращает attempt).
        // SELF-CHECK-UI-MODE: mode обязателен — без него строгий guard
        // (`NO_GRADABLE_QUESTIONS`) не срабатывает, и тест из одних
        // самопроверок отдаёт студенту все вопросы под видом контроля.
        const mode = attemptModeFromSearch(typeof window === "undefined" ? "" : window.location.search);
        const start = await api<any>(`${endpoints.tests.attemptStart(testId)}?mode=${mode}`, { method: "POST", body: JSON.stringify(user?.groupId ? { group_id: user.groupId } : {}) });
        if (!start.ok) {
          // Попытка не создана. Раньше на любой сбой (истёкший дедлайн, 401, 5xx,
          // лимит) мы молча уходили в свободную тренировку — и студент думал, что
          // пишет контрольную, а результат не попадал в ведомость. Теперь
          // подменяем движок только в одном известном случае, когда попытку
          // создать нельзя по устройству курса; остальное — честная ошибка.
          if (start.error?.code === "INVALID_SUBJECT_CONTEXT") {
            // count=all, а не случайные 30: КР проходится по всем вопросам темы.
            window.location.href = `/tests/preparation/${testId}?mode=solve&count=all`;
            return;
          }
          setErrorCode(String(start.error?.code || ""));
          setError(describeApiError(start.error));
          setLoading(false);
          return;
        }
        const attempt = start.data?.attempt;
        if (!attempt?.id) { setError("Попытка не создана"); setLoading(false); return; }
        // 2) Вопросы теста через обычный GET (используется раннером подготовки).
        // Тот же mode: в контроле/экзамене чтение теста тоже отсекает вопросы
        // без эталона, и список совпадает со снимком попытки.
        const t = await api<any>(endpoints.tests.detail(testId, `mode=${mode}`));
        if (!t.ok) { setErrorCode(String(t.error?.code || "")); setError(describeApiError(t.error)); setLoading(false); return; }
        if (!controller.signal.aborted) {
          setAttemptId(attempt.id);
          setQuestions((t.data?.questions || []).filter((q: any) => q.is_published !== false));
          const slug = t.data?.subject_slug ?? t.data?.subject?.slug ?? t.data?.test?.subject_slug;
          if (typeof slug === "string") setSubjectSlug(slug);
          const meta = t.data?.test ?? t.data;
          setTestMeta({
            title: String(meta?.title || ""),
            variantNumber: Number(meta?.variant_number) || null,
            variantTotal: Number(meta?.variant_total) || null,
            timeLimitSec: Number(attempt?.time_limit_sec ?? start.data?.time_limit_sec ?? meta?.time_limit_sec ?? meta?.duration_sec) || null,
            startedAt: String(attempt?.started_at || "") || null,
          });
          setLoading(false);
        }
      } catch (e: unknown) { if (!controller.signal.aborted) { setError(describeApiError(e as any)); setLoading(false); } }
    })();
    return () => controller.abort();
  }, [testId, user?.groupId, reloadKey]);

  const reload = useCallback(() => {
    setError("");
    setErrorCode("");
    setLoading(true);
    setReloadKey((key) => key + 1);
  }, []);

  const q = questions[idx];
  const options = useMemo(() => (Array.isArray(q?.options) ? q.options : []), [q]);
  const entries = useMemo(() => displayOptionEntries(q, options as any[], optionKey), [q, options]);
  const isClosed = q?.is_closed !== false && options.length > 0;
  // Мультивыбор определяем по метаданным вопроса (`multi`, `type`,
  // `allow_multiple`) и по вердикту сервера, если он уже пришёл. Флаги
  // `option.correct` до сдачи не приходят — на них рассчитывать нельзя.
  // Задание «расставьте по порядку»: вариантов несколько, но верных не один,
  // а целый ряд — поэтому выбор ведётся как мультивыбор, а ответ уходит как есть.
  const ordering = q?.requires_order === true;
  const isMulti = ordering || isMultiChoiceQuestion(q, q ? grading[q.id] : undefined);

  function toggle(key: string) {
    if (!q || checked[q.id] || busy) return;
    setAnswers((prev) => {
      const cur = (prev[q.id] || "").split(";").filter(Boolean);
      const next = isMulti ? (cur.includes(key) ? cur.filter((x) => x !== key) : [...cur, key]) : [key];
      return { ...prev, [q.id]: next.join(";") };
    });
  }

  /**
   * Ответ уходит на сервер ярлыками вариантов, а не ключами.
   *
   * RPC `medbiohim_save_test_answer` сравнивает нормализованные **подписи**
   * вариантов; ключи (`А`, `Б`) он видит как текст ответа, поэтому верный выбор
   * засчитывался ошибкой. Мультивыбор — JSON-массивом: строку с `;` RPC считает
   * одной подписью.
   */
  function answerPayload(): string {
    const raw = answers[q?.id ?? ""] || "";
    // Открытый ответ и задания на упорядочивание/соответствие уходят как есть:
    // там строка — это текст или ряд, а не ключи вариантов.
    if (!isClosed || q?.requires_order) return raw;
    const keys = raw.split(";").filter(Boolean);
    if (!keys.length) return "";
    const labelOf = (key: string) => {
      const entry = entries.find((item) => item.key === key);
      return entry ? optionLabel(entry.option).trim() : key;
    };
    return isMulti ? JSON.stringify(keys.map(labelOf)) : labelOf(keys[0]);
  }

  async function answer() {
    if (!q || !attemptId || busy) return;
    setBusy(true);
    const result = await api<any>(endpoints.tests.attemptsAnswers(attemptId), {
      method: "POST",
      body: JSON.stringify({ question_id: q.id, answer_text: answerPayload() }),
    });
    setBusy(false);
    if (result.ok) {
      setChecked((c) => ({ ...c, [q.id]: true }));
      if (result.data?.answer?.is_correct != null) setGrading((g) => ({ ...g, [q.id]: result.data.answer }));
    } else if (result.error?.code === "NETWORK" || result.error?.code === "TIMEOUT") {
      // Связь пропала: ответ не теряем, кладём в очередь и считаем вопрос
      // отвеченным — очередь уйдёт сама, когда браузер сообщит «online».
      queueAnswer({ kind: "attempt", sessionId: attemptId, questionId: q.id, payload: { question_id: q.id, answer_text: answerPayload() } });
      setChecked((c) => ({ ...c, [q.id]: true }));
      setError("Нет связи — ответ сохранён на телефоне и уйдёт, когда сеть вернётся.");
    } else {
      setError(describeApiError(result.error));
    }
  }

  async function makeCards(questionIds?: string[], onlyWrong = false) {
    if (!attemptId || cardsBusy) return;
    setCardsBusy(true);
    const response = await createCardsFromAttempt(attemptId, questionIds, onlyWrong);
    setCardsBusy(false);
    if (response.ok) {
      const pack = questionIds?.length || onlyWrong ? "Из ошибок" : "Из теста";
      setCardsNote(`Готово: ${response.data.card_count} карточек в паке «${pack}» — открыть в /cards`);
    } else setCardsNote(describeApiError(response.error));
  }

  async function finish() {
    if (!attemptId || busy) return;
    setBusy(true);
    const result = await api<any>(endpoints.tests.attemptsFinish(attemptId), { method: "POST", body: "{}" });
    setBusy(false);
    if (result.ok) {
      const a = result.data?.attempt;
      setFinished({ percent: a?.percent ?? null, score: a?.score ?? null, max_score: a?.max_score ?? null });
    } else {
      setError(describeApiError(result.error));
    }
  }

  // Ошибки для повторения: экран уже знает, что проверено и неверно.
  const wrongIds = Object.entries(grading)
    .filter(([, row]) => (row as { is_correct?: boolean | null } | null)?.is_correct === false)
    .map(([questionId]) => questionId);

  const answeredCount = Object.keys(checked).length;
  const selectedKeys = q ? (answers[q.id] || "").split(";").filter(Boolean) : [];
  const gradingRow = q ? grading[q.id] : undefined;

  const chosenText = selectedKeys
    .map((key) => {
      const entry = entries.find((item) => item.key === key);
      return entry ? optionLabel(entry.option) : key;
    })
    .join("; ");
  const correctText = ((gradingRow?.correct_keys as string[] | undefined) || [])
    .map((key: string) => {
      const entry = entries.find((item) => item.key === key);
      return entry ? optionLabel(entry.option) : key;
    })
    .join("; ");

  return {
    loading, error, errorCode, reload, finished, attemptId,
    questions, q, idx, setIdx,
    answers, setAnswers, checked, grading,
    options, entries, isClosed, isMulti, ordering,
    selectedKeys, gradingRow, answeredCount,
    wrongIds, chosenText, correctText, subjectSlug, testMeta,
    cardsBusy, cardsNote, makeCards,
    busy, toggle, answer, finish,
  };
}
