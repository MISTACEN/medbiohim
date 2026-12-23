/**
 * Аналитика назначенного теста (пак 5, стр. 59).
 *
 * Проверяем то, что раньше было дефектом:
 *  - ответы в аналитику берутся только по целевой аудитории назначения
 *    (группа + персональный список), а не по всему тесту;
 *  - «подготовка (проверка сразу)» не считается результатом назначения —
 *    тот же фильтр experience, что в ведомости;
 *  - строка «последний ответ» действительно последняя (сортировка по answered_at).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const analyticsFile = path.join(root, "src/routes/teacher/assigned-tests/04-analytics.ts");

test("аналитика назначения ограничена его аудиторией", async () => {
  const code = await readFile(analyticsFile, "utf8");
  assert.match(code, /test_assignment_students\(student_id\)/, "персональный список читается вместе с назначением");
  assert.match(code, /from\("group_memberships"\)[\s\S]*?eq\("group_id", assignment\.group_id\)/, "участники группы назначения");
  assert.match(code, /\.in\("user_id", studentIds\)/, "ответы фильтруются по получателям назначения");
  const resultsFrom = code.indexOf('.from("test_preparation_results")');
  const userFilter = code.indexOf('.in("user_id", studentIds)');
  const latest = code.indexOf("const latest = new Map");
  assert.ok(resultsFrom > -1 && userFilter > resultsFrom && userFilter < latest, "фильтр по получателям стоит в самом запросе результатов");
});

test("аналитика не считает тренировку и берёт действительно последний ответ", async () => {
  const code = await readFile(analyticsFile, "utf8");
  assert.match(
    code,
    /\.in\("test_preparation_sessions\.experience", \["solve", "exam", "control"\]\)/,
    "тренировка (prepare) исключена из результата назначения",
  );
  assert.match(code, /\.order\("answered_at", \{ ascending: false \}\)/, "последний ответ — по дате");
  const orderIndex = code.indexOf('.order("answered_at", { ascending: false })');
  const latestIndex = code.indexOf("const latest = new Map");
  assert.ok(orderIndex > -1 && latestIndex > orderIndex, "сортировка стоит до выбора последнего ответа");
});

test("аналитика показывает только живые вопросы: архивные и неопубликованные скрыты", async () => {
  const code = await readFile(analyticsFile, "utf8");
  assert.match(
    code,
    /question:questions\(id,text,is_published,archived_at\)/,
    "выборка связей читает признаки публикации и архива",
  );
  assert.match(code, /question\.is_published === true/, "неопубликованный вопрос не попадает в аналитику");
  assert.match(code, /question\.archived_at == null/, "архивный вопрос не попадает в аналитику");
  const linksFrom = code.indexOf('.from("test_questions")');
  const liveFilter = code.indexOf("question.archived_at == null");
  const emptyCheck = code.indexOf("if (!questions.length)");
  assert.ok(
    linksFrom > -1 && liveFilter > linksFrom && liveFilter < emptyCheck,
    "фильтр живых вопросов стоит до проверки пустого списка и до запроса результатов",
  );
  const idsLine = code.indexOf("const questionIds = questions.map");
  assert.ok(liveFilter < idsLine, "questionIds строится уже по отфильтрованным вопросам");
});
