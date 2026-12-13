/**
 * Связь с сайтом MEDBIOHIM: результат опыта уходит в журнал лабораторных.
 *
 * Контракт API (workers/api/src/routes/labs):
 *   GET  /labs/:sessionId           → { session, checkpoints[] }
 *   POST /labs/checkpoints/submit   → { checkpoint_id, answers: [{ value }] }
 *   POST /labs/:sessionId/finish    → итог сессии
 *
 * Игра остаётся самостоятельной: без `?session=` ничего не отправляется.
 * Числовой ответ (отсчёт по бюретке) кладём в первую расчётную контрольную
 * точку; если такой нет — в первую попавшуюся, чтобы попытка не потерялась.
 */
export function labSessionFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const session = params.get("session");
  return session && /^[0-9a-f-]{36}$/i.test(session) ? session : null;
}

async function jsonFetch(url, init) {
  const response = await fetch(url, {
    credentials: "include",
    headers: { "content-type": "application/json" },
    ...init,
  }).catch(() => null);
  if (!response) return null;
  const body = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, body };
}

/**
 * Отправка результата опыта в контрольные точки сессии.
 *
 * В шаблоне chem-titration-01 расчётных точек две: «Объём в точке
 * эквивалентности» (эталон 25 мл) и «C(HCl)» (эталон 0,1 М). Игра знает оба
 * числа, поэтому отвечает в каждую по смыслу — по величине эталона:
 * меньше единицы — концентрация, иначе объём. Контрольные вопросы (quiz)
 * не трогаем: их решает не игра, а студент в журнале.
 */
export async function submitToJournal({ sessionId, result }) {
  if (!sessionId) return { ok: false, reason: "no-session" };

  const details = await jsonFetch(`/api/v1/labs/${sessionId}`);
  if (!details?.ok) return { ok: false, reason: "no-session-access", status: details?.status };

  const checkpoints = details.body?.data?.checkpoints || details.body?.checkpoints || [];
  const numeric = checkpoints.filter((cp) => {
    const schema = cp.expected_answer_schema || cp.schema || {};
    return typeof schema.answer === "number";
  });
  if (!numeric.length) return { ok: false, reason: "no-checkpoints" };

  let score = 0, max = 0;
  for (const cp of numeric) {
    const schema = cp.expected_answer_schema || cp.schema || {};
    // Эталон < 1 — это концентрация (моль/л), иначе объём (мл).
    const value = Number(schema.answer) < 1 ? result.determined : result.readMl;
    const sent = await jsonFetch("/api/v1/labs/checkpoints/submit", {
      method: "POST",
      body: JSON.stringify({ checkpoint_id: cp.id, answers: [{ value }] }),
    });
    if (!sent?.ok) return { ok: false, reason: "submit-failed", status: sent?.status, checkpoint: cp.id };
    const grade = sent.body?.data?.grade || sent.body?.grade || sent.body?.data;
    score += Number(grade?.score || 0);
    max += Number(grade?.max_score || cp.max_points || 0);
  }

  const finished = await jsonFetch(`/api/v1/labs/${sessionId}/finish`, { method: "POST", body: "{}" });
  if (!finished?.ok) {
    return { ok: false, reason: "finish-failed", status: finished?.status, message: finished?.body?.error?.message || null, score, max };
  }
  return { ok: true, reason: "sent", grade: { score, max_score: max }, finished: finished.body?.data || null };
}
