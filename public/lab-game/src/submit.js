/**
 * Связь с сайтом: отправка результата в журнал лабораторных MEDBIOHIM.
 *
 * Игра остаётся самостоятельной: без `?session=` (или без cookie сайта)
 * отправка просто не показывается. С сессией — фиксируем контрольную точку
 * «отметил точку эквивалентности» и завершаем лабораторную, чтобы результат
 * попал в тот же журнал, что и остальные опыты.
 */
export function labSessionFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const session = params.get("session");
  return session && /^[0-9a-f-]{36}$/i.test(session) ? session : null;
}

export async function submitToJournal({ sessionId, templateId, result }) {
  if (!sessionId) return { ok: false, reason: "no-session" };
  const checkpoint = {
    checkpoint_key: "endpoint",
    answer: String(result.readMl),
    is_correct: result.stars >= 2,
  };
  const sent = await fetch(`/api/v1/labs/checkpoints/submit`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ session_id: sessionId, checkpoints: [checkpoint] }),
  }).catch(() => null);
  if (!sent || !sent.ok) return { ok: false, reason: "network" };

  const finished = await fetch(`/api/v1/labs/${sessionId}/finish`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ answers: { virtual_lab: result } }),
  }).catch(() => null);
  return { ok: Boolean(finished && finished.ok), reason: finished && finished.ok ? "sent" : "finish-failed" };
}
