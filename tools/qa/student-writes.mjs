/**
 * Живая проверка студенческих записей на проде: «нажал — и что вернулось».
 *
 * Зачем: маршрут «карточки из теста» полгода отвечал 503, и это выяснилось
 * случайно. Здесь короткий набор того, что студент делает каждый день:
 * тренировка темы, ответ, старт теста, карточки, SRS, лекция.
 *
 * Скрипт только читает и создаёт «свои» объекты (попытка, карточки), ничего
 * чужого не трогает. Перед запуском нужен .env.local с TEST_USER_EMAIL /
 * TEST_USER_PASSWORD; после прогона попытки и карточки стоит убрать из БД.
 *
 *   node tools/qa/student-writes.mjs [--base https://medbiohim.vercel.app]
 */
import { readFileSync } from "node:fs";
import path from "node:path";

const BASE = (() => {
  const i = process.argv.indexOf("--base");
  return i > 0 ? process.argv[i + 1] : "https://medbiohim.vercel.app";
})();

function env() {
  const out = {};
  const file = path.join(process.cwd(), ".env.local");
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

const rows = [];
function record(name, status, note) {
  rows.push({ name, status, note });
  const mark = status === "ok" ? "OK  " : "FAIL";
  console.log(`${mark} ${name} — ${note}`);
}

async function call(method, url, body, token) {
  const started = Date.now();
  const res = await fetch(BASE + url, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const ms = Date.now() - started;
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* не JSON — уже сигнал */
  }
  return { status: res.status, json, ms };
}

async function main() {
  const cfg = env();
  if (!cfg.TEST_USER_EMAIL || !cfg.TEST_USER_PASSWORD) {
    console.error("нет TEST_USER_EMAIL / TEST_USER_PASSWORD в .env.local");
    process.exit(2);
  }

  const login = await call("POST", "/api/v1/auth/login", {
    email: cfg.TEST_USER_EMAIL,
    password: cfg.TEST_USER_PASSWORD,
  });
  const token = login.json?.data?.session?.access_token;
  if (!token) {
    console.error("вход не удался:", login.status, JSON.stringify(login.json)?.slice(0, 200));
    process.exit(2);
  }
  record("вход", "ok", `${login.status} за ${login.ms} мс`);

  // 1) Предмет и тема для тренировки
  const subject = await call("GET", "/api/v1/subjects/histology", undefined, token);
  const subjectId = subject.json?.data?.id;
  record("предмет", subjectId ? "ok" : "fail", `${subject.status}, id ${String(subjectId).slice(0, 8)}`);

  const topics = await call("GET", `/api/v1/questions/topics?subject_id=${subjectId}`, undefined, token);
  const topic = topics.json?.data?.items?.flatMap((m) => m.topics || [])[0];
  record("темы предмета", topic ? "ok" : "fail", `${topics.status}, первая: ${topic?.title || "—"}`);

  // 2) Тренировка темы и ответ
  const practice = await call(
    "GET",
    `/api/v1/questions/practice?subject_id=${subjectId}&topic_id=${topic?.id}&limit=1`,
    undefined,
    token,
  );
  const question = practice.json?.data?.items?.[0];
  record("тренировка: вопросы", question ? "ok" : "fail", `${practice.status}, есть эталон: ${question?.has_answer}`);

  if (question) {
    const answer = await call(
      "POST",
      "/api/v1/questions/answer",
      { question_id: question.id, selected_indexes: [0] },
      token,
    );
    record("тренировка: ответ", answer.status < 400 ? "ok" : "fail", `${answer.status} за ${answer.ms} мс`);
  }

  // 3) SRS: колода по конкретным вопросам
  if (question) {
    const srs = await call("POST", "/api/v1/srs/ensure", { count: 1, question_ids: [question.id] }, token);
    record("карточки по вопросам", srs.status < 400 ? "ok" : "fail", `${srs.status}, added ${srs.json?.data?.added}`);
  }

  // 4) Тест: старт, карточки по ошибкам, финиш
  const testId = "3dedd606-0ef1-4e89-9f79-51ec4b03f502";
  const start = await call("POST", `/api/v1/tests/${testId}/attempts`, {}, token);
  const attemptId = start.json?.data?.attempt?.id;
  record("тест: старт", attemptId ? "ok" : "fail", `${start.status}, попытка ${String(attemptId).slice(0, 8)}`);

  if (attemptId) {
    const questions = await call("GET", `/api/v1/tests/${testId}`, undefined, token);
    const list = questions.json?.data?.questions || [];
    record("тест: состав", list.length ? "ok" : "fail", `${questions.status}, вопросов ${list.length}`);

    for (const q of list.slice(0, list.length)) {
      const options = (q.options || []).slice(0, 1).map((o) => o.key);
      await call("POST", `/api/v1/tests/attempts/${attemptId}/answers`, { question_id: q.id, answer_text: options[0] ?? "A" }, token);
    }
    const finish = await call("POST", `/api/v1/tests/attempts/${attemptId}/finish`, {}, token);
    record("тест: финиш", finish.status < 400 ? "ok" : "fail", `${finish.status}, ${finish.json?.data?.attempt?.percent ?? "?"}%`);

    const cards = await call("POST", `/api/v1/tests/attempts/${attemptId}/cards`, { only_wrong: true }, token);
    record(
      "тест: карточки по ошибкам",
      cards.status < 400 ? "ok" : "fail",
      `${cards.status}${cards.status < 400 ? `, карточек ${cards.json?.data?.card_count}` : `, ${cards.json?.error?.code || ""}`}`,
    );
  }

  // 5) Лекция
  const lecture = await call("GET", "/api/v1/lectures/hist-01-citologiya-organelly", undefined, token);
  const len = (lecture.json?.data?.body_markdown || "").length;
  record("лекция", len > 500 ? "ok" : "fail", `${lecture.status}, ${len} символов`);

  const failed = rows.filter((r) => r.status !== "ok");
  console.log(`\nитог: ${rows.length - failed.length} из ${rows.length} работают`);
  if (failed.length) {
    console.log("сломанные:", failed.map((r) => r.name).join(", "));
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("прогон упал:", error instanceof Error ? error.message : String(error));
  process.exit(2);
});
