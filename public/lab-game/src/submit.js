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

export async function submitToJournal({ sessionId, result }) {
  if (!sessionId) return { ok: false, reason: "no-session" };

  const details = await jsonFetch(`/api/v1/labs/${sessionId}`);
  if (!details?.ok) return { ok: false, reason: "no-session-access", status: details?.status };

  const checkpoints = details.body?.data?.checkpoints || details.body?.checkpoints || [];
  if (!checkpoints.length) return { ok: false, reason: "no-checkpoints" };
  const target =
    checkpoints.find((cp) => String(cp.checkpoint_type || cp.type || "").includes("calc")) ||
    checkpoints[0];

  const sent = await jsonFetch("/api/v1/labs/checkpoints/submit", {
    method: "POST",
    body: JSON.stringify({ checkpoint_id: target.id, answers: [{ value: result.readMl }] }),
  });
  if (!sent?.ok) return { ok: false, reason: "submit-failed", status: sent?.status };

  const finished = await jsonFetch(`/api/v1/labs/${sessionId}/finish`, { method: "POST", body: "{}" });
  const grade = sent.body?.data?.grade || sent.body?.grade || null;
  if (!finished?.ok) {
    return { ok: false, reason: "finish-failed", status: finished?.status, message: finished?.body?.error?.message || null, grade };
  }
  return { ok: true, reason: "sent", grade, finished: finished.body?.data || null };
}
