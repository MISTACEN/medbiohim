import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

/**
 * Пак 2 (стр.7–10, 12): регрессионные инварианты сценариев, которые нельзя
 * проверить без браузера/БД, закрепляем маркерами в живом коде.
 */
test("стр.7: «Повторить ошибки → экзамен по выбранным» проходит недоступные карточки в missing, а не 422", async () => {
  const route = await source("../src/routes/diagnosticum/sessions.ts");
  assert.match(route, /const skipped = built\.missing/);
  assert.match(route, /missing: skipped/);
  assert.match(route, /requestedCards\.length\s*\r?\n?\s*\? buildCardSeries/);
  assert.match(route, /const effectiveSection = requestedCards\.length \? "Своя серия"/);
  assert.doesNotMatch(route, /CARD_SELECTION_UNAVAILABLE/);

  const model = await source("../src/routes/diagnosticum/sessions-model.ts");
  assert.match(model, /card\.mode_set === "electronogram"/);
  assert.match(model, /missing\.push\(id\)/);

  const stats = await source("../../../src/components/trainers/DiagnosticumStats.tsx");
  assert.match(stats, /\/trainers\/feed\/histology\?cards=/);
  assert.match(stats, /Повторить ошибки/);

  const filters = await source("../../../src/components/trainers/HistologyTrainerFilters.tsx");
  assert.match(filters, /onExamSelected/);
  assert.match(filters, /Экзамен по выбранным/);

  const trainer = await source("../../../src/components/trainers/HistologyTrainer.tsx");
  assert.match(trainer, /cardIds=\{selectedCardIds\.slice\(0, 30\)\}/);
  assert.match(trainer, /onExamSelected=\{\(\) => setPractice\("exam"\)\}/);
});

test("стр.8: после reload таймер ставит серверный remaining_sec, а не полный timer_sec", async () => {
  const runner = await source("../../../src/components/trainers/DiagnosticumRunner.tsx");
  assert.match(runner, /setTimeLeft\(restoredTimer > 0 \? resumeTimerSec\(data\) : 0\)/);
  assert.match(runner, /setExamTime\(restoredTimer > 0 \? restoredTimer : 0\)/);

  const clock = await source("../../../src/components/trainers/diagnosticum-session-clock.ts");
  assert.match(clock, /session\.remaining_sec !== undefined/);
  assert.match(clock, /Math\.min\(timer, timer - \(now - startedAt\) \/ 1000\)/);
});

test("стр.9: восстановление старой серии не перетирает новую, начатую кнопкой", async () => {
  const runner = await source("../../../src/components/trainers/DiagnosticumRunner.tsx");
  // Снимок номера попытки — до await, сверка — после ответа сервера.
  assert.match(runner, /const seq = attemptSeq\.current;\s*\r?\n\s*void getDiagnosticumSession\(savedSessionId\)/);
  assert.match(runner, /if \(seq !== attemptSeq\.current\) return;/);
  // Старт новой серии увеличивает номер до запроса.
  const start = runner.slice(runner.indexOf("const start = useCallback(async () => {"));
  const seqIncrement = start.indexOf("attemptSeq.current += 1;");
  const firstAwait = start.indexOf("await startDiagnosticumSession");
  assert.ok(seqIncrement > 0 && firstAwait > seqIncrement, "номер растёт до await старта");
});

test("стр.10: история объединяет серверные серии и старые тренировки", async () => {
  const history = await source("../../../src/components/trainers/TrainerHistory.tsx");
  assert.match(history, /getDiagnosticumSessions\(\)/);
  assert.match(history, /visibleSeries/);
  assert.match(history, /visibleLegacy/);
  assert.match(history, /История практики/);
  assert.match(history, /onResumeSeries\(item\.session_id\)/);

  const list = await source("../src/routes/diagnosticum/sessions-list.ts");
  assert.match(list, /list\.get\("\/sessions"/);
  assert.match(list, /\.eq\("user_id", c\.get\("user"\)\.id\)/);
  assert.match(list, /remaining_sec: remainingSessionSec\(row\)/);

  const stats = await source("../src/routes/diagnosticum/session-stats.ts");
  assert.match(stats, /async function legacySummary/);
  assert.match(stats, /from\("trainings"\)/);
  assert.match(stats, /legacy,/);
});

test("стр.12: миграции-черновики не применяются кодом, проверка схемы — только SELECT", async () => {
  const guard = await source("../../../database/migrations/20261216140000_diagnosticum_answer_leak_guard.sql");
  assert.match(guard, /enable row level security/i);
  assert.match(guard, /revoke all on public\.diagnosticum_feedback_backup_20261205/i);
  assert.match(guard, /revoke select, insert, update, delete, truncate, references, trigger/i);
  assert.match(guard, /ФАЙЛ НЕ ПРИМЕНЁН/);

  const check = await source("../../../tools/ops/pack02-diagnosticum-migrations-check.mjs");
  assert.match(check, /connectDb/);
  assert.match(check, /information_schema|pg_constraint|pg_policies/);
  // Скрипт проверки не должен содержать DDL/DML: только SELECT.
  assert.doesNotMatch(check, /\b(insert\s+into|update\s+public\.|delete\s+from|alter\s+table|drop\s+table|truncate\s+)\b/i);
});
