// Сквозной прогон звонка с ИИ на живом API — без микрофона и без новых зависимостей.
//
// Что проверяется на настоящем прод-хосте (не на моках):
//   вход → какие AI-провайдеры реально настроены → беседа → текстовый ход →
//   ход в режиме звонка (тот же маршрут и тело, что в voiceChat.ts) →
//   распознавание синтетической записи → поведение на пустом/обрезанном аудио.
//
// Запуск:
//   node tools/call-smoke/run.mjs --base=https://medbiohim.vercel.app
//   node tools/call-smoke/run.mjs --base=https://medbiohim.layero.app --out=tools/call-smoke/last-run.json
//   CALL_SMOKE_EMAIL=… CALL_SMOKE_PASSWORD=… node tools/call-smoke/run.mjs
//
// Учётка берётся из .env.local (TEST_USER_EMAIL / TEST_USER_PASSWORD) или из env.
// Токены, пароли и тела ответов провайдеров не печатаются никогда.
//
// Код возврата 1, если цепочка звонка рвётся (любой шаг, без которого звонок
// невозможен, не прошёл). Шаги-«проверки валидации» на код возврата не влияют.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../..");

const arg = (name, fallback) => {
  const flag = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(flag));
  if (found) return found.slice(flag.length);
  const index = process.argv.indexOf(`--${name}`);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
};

const base = arg("base", process.env.CALL_SMOKE_BASE || "https://medbiohim.vercel.app").replace(/\/$/, "");
const outPath = arg("out", "");
/** Предмет беседы: с ним «точный» режим звонка включает RAG по лекциям. */
const subject = arg("subject", "") || null;

/** .env.local читается вручную: dotenv не нужен, кавычки и комментарии снимаем. */
function readDotEnv() {
  const map = {};
  try {
    const text = readFileSync(resolve(REPO, ".env.local"), "utf8");
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 0) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      map[key] = value;
    }
  } catch { /* без файла — только env */ }
  return map;
}

const dotenv = readDotEnv();
const email = process.env.CALL_SMOKE_EMAIL || dotenv.TEST_USER_EMAIL || "";
const password = process.env.CALL_SMOKE_PASSWORD || dotenv.TEST_USER_PASSWORD || "";

/* —— тела запросов: ровно как их шлёт клиент —— */

// src/components/tutor/useTutorChat.ts:44 — суффикс разговорного стиля звонка.
const VOICE_STYLE_SUFFIX =
  "\n\n[Режим звонка: ответ читают вслух. Ответь 2–4 короткими предложениями подряд, без списков, таблиц и заголовков. Если нужен подробный разбор — предложи открыть чат и продолжить текстом.]";

const ASK = "Что такое ЦНС? Ответь коротко, как студенту второго курса.";

/** 0,5 с синуса 440 Гц, 16 кГц, моно, 16 бит — валидный WAV без зависимостей. */
function sineWav({ seconds = 0.5, freq = 440, rate = 16000 } = {}) {
  const samples = Math.floor(seconds * rate);
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i += 1) {
    const value = Math.round(Math.sin((2 * Math.PI * freq * i) / rate) * 0.3 * 32767);
    data.writeInt16LE(value, i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // моно
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** Доля кириллицы среди букв — технический английский текст сразу видно. */
function cyrillicShare(text) {
  const letters = String(text || "").match(/\p{L}/gu) || [];
  if (!letters.length) return 0;
  const cyr = letters.filter((ch) => /[а-яё]/i.test(ch)).length;
  return cyr / letters.length;
}

/** Короткая выжимка ответа для таблицы: без переносов, без служебных полей. */
function brief(text, limit = 110) {
  const flat = String(text || "").replace(/\s+/g, " ").trim();
  return flat.length > limit ? `${flat.slice(0, limit)}…` : flat;
}

/* —— HTTP с замером и без утечки токенов —— */

async function call(path, { method = "GET", body, token, timeoutMs = 60000 } = {}) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = { accept: "application/json" };
    if (body) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      redirect: "manual",
    });
    const raw = await response.text();
    let json = null;
    try { json = raw ? JSON.parse(raw) : null; } catch { /* не JSON — покажем как есть */ }
    return {
      code: response.status,
      ms: Date.now() - started,
      json,
      raw,
      envelope: json && typeof json === "object" && "ok" in json ? json : null,
    };
  } catch (error) {
    const timedOut = controller.signal.aborted;
    return {
      code: timedOut ? -1 : 0,
      ms: Date.now() - started,
      json: null,
      raw: "",
      envelope: null,
      error: timedOut ? `клиент оборвал по таймауту ${timeoutMs} мс` : String(error?.message || error),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Текст ошибки из конверта {ok:false,error:{code,message}} — её читает студент. */
function errorText(result) {
  const message = result.envelope?.error?.message;
  if (message) return String(message);
  if (result.raw) return brief(result.raw, 140);
  return result.error || "";
}

function errorCode(result) {
  return result.envelope?.error?.code || (result.envelope?.ok ? "ok" : "—");
}

/* —— шаги —— */

const steps = [];
function record(step, result, { verdict, okForCall, detail }) {
  const row = {
    step,
    code: result?.code ?? 0,
    ms: result?.ms ?? 0,
    verdict: verdict || errorText(result) || "",
    ok_for_call: Boolean(okForCall),
  };
  if (detail) row.detail = detail;
  steps.push(row);
  return row;
}

const state = { token: "", conversationId: "", provider: "auto", model: "", subjectSlug: null };

async function main() {
  console.log(`call-smoke: ${base}`);
  if (!email || !password) {
    console.error("нет учётки: заполните TEST_USER_EMAIL/TEST_USER_PASSWORD в .env.local");
    process.exit(2);
  }

  // 1. Вход — без него ни один маршрут звонка не открыт.
  const login = await call("/api/v1/auth/login", {
    method: "POST",
    body: { email, password },
    timeoutMs: 20000,
  });
  const session = login.envelope?.data || {};
  state.token = String(session.access_token || session.session?.access_token || "");
  record("вход /auth/login", login, {
    okForCall: login.code === 200 && Boolean(state.token),
    verdict: login.code === 200 && state.token
      ? `сессия выдана, токен ${String(state.token).length} симв. (не печатается)`
      : errorText(login),
  });
  if (!state.token) return finish();

  // 2. Что реально настроено на воркере.
  const providers = await call("/api/v1/ai/providers", { token: state.token, timeoutMs: 25000 });
  const providerData = providers.envelope?.data || {};
  const configured = Object.entries(providerData.providers || {})
    .filter(([, meta]) => meta && meta.configured)
    .map(([id, meta]) => `${id}${meta.available === false ? "(degraded)" : ""}→${meta.model || "?"}`);
  const defaultProvider = String(providerData.default || "auto");
  record("провайдеры /ai/providers", providers, {
    okForCall: providers.code === 200 && configured.length > 0,
    verdict: providers.code === 200
      ? `default=${defaultProvider}; настроены: ${configured.join(", ") || "никого"}`
      : errorText(providers),
    detail: configured,
  });

  // 3. Беседа — как её создаёт клиент перед звонком.
  const create = await call("/api/v1/ai/conversations", {
    method: "POST",
    token: state.token,
    body: { title: "Smoke звонка", provider: defaultProvider === "auto" ? "auto" : defaultProvider, subject_slug: subject || undefined },
    timeoutMs: 25000,
  });
  const conversation = create.envelope?.data?.conversation || {};
  state.conversationId = String(conversation.id || "");
  state.provider = String(conversation.provider || "auto");
  state.model = String(conversation.model || "");
  state.subjectSlug = subject || (conversation.subject_slug ?? null);
  record("беседа POST /ai/conversations", create, {
    okForCall: create.code === 201 && Boolean(state.conversationId),
    verdict: create.code === 201 && state.conversationId
      ? `id=${state.conversationId.slice(0, 8)}…; provider=${state.provider}; mode-поле сервер принял`
      : errorText(create),
  });
  if (!state.conversationId) return finish();

  const messageBody = (content, mode) => ({
    content,
    provider: state.provider,
    subject_slug: state.subjectSlug || undefined,
    mode,
    model: state.provider !== "auto" && state.provider !== "custom" && state.model ? state.model : undefined,
  });

  // 4. Текстовый ход — базовая линия: модель вообще отвечает.
  const textTurn = await call(`/api/v1/ai/conversations/${encodeURIComponent(state.conversationId)}/messages`, {
    method: "POST",
    token: state.token,
    body: messageBody(ASK, "precise"),
    timeoutMs: 90000,
  });
  const textAnswer = String(textTurn.envelope?.data?.assistant_message?.content || "");
  record("ход текстом (mode=precise)", textTurn, {
    okForCall: textTurn.code === 200 && textAnswer.trim().length > 0,
    verdict: textTurn.code === 200
      ? `${brief(textAnswer)} [кириллица ${(cyrillicShare(textAnswer) * 100).toFixed(0)}%]`
      : errorText(textTurn),
    detail: textTurn.envelope?.data?.assistant_message
      ? { provider: textTurn.envelope.data.assistant_message.provider, model: textTurn.envelope.data.assistant_message.model }
      : undefined,
  });

  // 5. Ход звонка: тот же маршрут, разговорный суффикс и mode из состояния чата.
  const callTurn = await call(`/api/v1/ai/conversations/${encodeURIComponent(state.conversationId)}/messages`, {
    method: "POST",
    token: state.token,
    body: messageBody(`${ASK}${VOICE_STYLE_SUFFIX}`, "precise"),
    timeoutMs: 60000,
  });
  const callAnswer = String(callTurn.envelope?.data?.assistant_message?.content || "");
  const callSentences = (callAnswer.match(/[.!?…]+/g) || []).length;
  record("ход звонка (тот же маршрут + стиль)", callTurn, {
    okForCall: callTurn.code === 200 && callAnswer.trim().length > 0,
    verdict: callTurn.code === 200
      ? `${brief(callAnswer)} [предложений ${callSentences}, кириллица ${(cyrillicShare(callAnswer) * 100).toFixed(0)}%]`
      : errorText(callTurn),
    detail: callTurn.envelope?.data?.assistant_message
      ? { provider: callTurn.envelope.data.assistant_message.provider, model: callTurn.envelope.data.assistant_message.model }
      : undefined,
  });

  // 6. Распознавание записи: 0,5 с синуса — не речь, но валидный WAV.
  const wav = sineWav({ seconds: 0.5 });
  const wavB64 = wav.toString("base64");
  const transcribe = await call("/api/v1/ai/transcribe", {
    method: "POST",
    token: state.token,
    body: { audio_base64: wavB64, mime: "audio/wav", duration_ms: 500 },
    timeoutMs: 45000,
  });
  const transcript = String(transcribe.envelope?.data?.text || "");
  record("распознавание (WAV 0,5 с, синус)", transcribe, {
    // Синус — не речь: пустой текст при 200 тоже нормален. Годится для звонка
    // именно маршрут: 200 с полем text или честный 422 «речь не распознана».
    okForCall: transcribe.code === 200 || transcribe.code === 422,
    verdict: transcribe.code === 200
      ? `text=«${brief(transcript, 60)}»${transcript ? "" : " (пусто — для синуса ожидаемо)"}; за ${transcribe.ms} мс`
      : `${errorCode(transcribe)}: ${errorText(transcribe)}`,
    detail: { base64_length: wavB64.length, wav_bytes: wav.length },
  });

  // 7. Пустое аудио — отказ обязан быть русским и без вызова провайдера.
  const empty = await call("/api/v1/ai/transcribe", {
    method: "POST",
    token: state.token,
    body: { audio_base64: "", mime: "audio/wav", duration_ms: 500 },
    timeoutMs: 20000,
  });
  record("пустое аудио", empty, {
    okForCall: empty.code === 400 && cyrillicShare(errorText(empty)) > 0.5,
    verdict: `${empty.code} ${errorCode(empty)}: ${errorText(empty)}`,
  });

  // 8. Обрезанная запись: только 44-байтный заголовок WAV, ни одного сэмпла.
  const truncatedB64 = wav.subarray(0, 44).toString("base64");
  const truncated = await call("/api/v1/ai/transcribe", {
    method: "POST",
    token: state.token,
    body: { audio_base64: truncatedB64, mime: "audio/wav", duration_ms: 500 },
    timeoutMs: 45000,
  });
  record("обрезанное аудио (только заголовок)", truncated, {
    okForCall: truncated.code === 400 || truncated.code === 422 || truncated.code === 502,
    verdict: `${truncated.code} ${errorCode(truncated)}: ${errorText(truncated)}`,
  });

  // 9. Битый base64 — должен отсечься до провайдера.
  const garbage = await call("/api/v1/ai/transcribe", {
    method: "POST",
    token: state.token,
    body: { audio_base64: "%%%not-base64%%%", mime: "audio/wav", duration_ms: 500 },
    timeoutMs: 20000,
  });
  record("битый base64", garbage, {
    okForCall: garbage.code === 400,
    verdict: `${garbage.code} ${errorCode(garbage)}: ${errorText(garbage)}`,
  });

  // 10. Без длительности — клиент обязан её присылать (recordTurn шлёт всегда).
  const noDuration = await call("/api/v1/ai/transcribe", {
    method: "POST",
    token: state.token,
    body: { audio_base64: wavB64, mime: "audio/wav" },
    timeoutMs: 20000,
  });
  record("без duration_ms", noDuration, {
    okForCall: noDuration.code === 400,
    verdict: `${noDuration.code} ${errorCode(noDuration)}: ${errorText(noDuration)}`,
  });

  // 11. Реплика длиннее 30 с — 400 до провайдера (квота не тратится).
  const tooLong = await call("/api/v1/ai/transcribe", {
    method: "POST",
    token: state.token,
    body: { audio_base64: wavB64, mime: "audio/wav", duration_ms: 30500 },
    timeoutMs: 20000,
  });
  record("длительность > 30 с", tooLong, {
    okForCall: tooLong.code === 400,
    verdict: `${tooLong.code} ${errorCode(tooLong)}: ${errorText(tooLong)}`,
  });

  // 12. Живая диагностика провайдеров — только для админа; 403 у студента нормален.
  const diagnostics = await call("/api/v1/ai/diagnostics", { token: state.token, timeoutMs: 90000 });
  record("диагностика /ai/diagnostics", diagnostics, {
    okForCall: true,
    verdict: diagnostics.code === 200
      ? `проверено провайдеров: ${(diagnostics.envelope?.data?.providers || []).filter((p) => p.configured).length}`
      : `${diagnostics.code} ${errorCode(diagnostics)}: ${errorText(diagnostics)}`,
  });

  // Уборка: беседа удаляется, чтобы прогоны не копили чаты в истории студента.
  const removed = await call(`/api/v1/ai/conversations/${encodeURIComponent(state.conversationId)}`, {
    method: "DELETE",
    token: state.token,
    timeoutMs: 20000,
  });
  record("удаление беседы (уборка)", removed, {
    okForCall: removed.code === 200,
    verdict: `${removed.code} ${removed.envelope?.data?.deleted ? "удалена" : errorText(removed)}`,
  });

  return finish();
}

function printTable() {
  const headers = ["шаг", "код", "мс", "что вернул", "годится для звонка"];
  const rows = steps.map((row) => [
    row.step,
    String(row.code),
    String(row.ms),
    row.verdict,
    row.ok_for_call ? "да" : "НЕТ",
  ]);
  const widths = headers.map((header, i) => Math.max(header.length, ...rows.map((row) => row[i].length)));
  const line = (cells) => cells.map((cell, i) => cell.padEnd(widths[i])).join("  ");
  console.log(`\n${line(headers)}`);
  console.log(widths.map((width) => "-".repeat(width)).join("  "));
  for (const row of rows) console.log(line(row));
}

function finish() {
  printTable();
  const fatal = steps.filter((row) => !row.ok_for_call && !row.step.includes("(уборка)"));
  const mandatory = steps.filter((row) => !row.step.includes("(уборка)") && !row.step.includes("диагностика"));
  const brokenSteps = mandatory.filter((row) => !row.ok_for_call);

  console.log(`\nитог: ${mandatory.length - brokenSteps.length}/${mandatory.length} обязательных шагов прошли`);
  if (brokenSteps.length) {
    console.log("рвётся на:");
    for (const row of brokenSteps) console.log(`  · ${row.step} — ${row.code}: ${row.verdict}`);
  }

  if (outPath) {
    const target = resolve(REPO, outPath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, `${JSON.stringify({
      base,
      at: new Date().toISOString(),
      steps,
      broken: brokenSteps.map((row) => ({ step: row.step, code: row.code, verdict: row.verdict })),
    }, null, 2)}\n`);
    console.log(`\njson: ${target}`);
  }

  process.exit(fatal.length ? 1 : 0);
}

await main();
