import test from "node:test";
import assert from "node:assert/strict";

import { parseAnswerCheck } from "../src/routes/ai/helpers/text.ts";

const verdictOf = (raw) => {
  const result = parseAnswerCheck(raw);
  return result === null ? null : result.verdict;
};

test("простые вердикты проходят без изменений", () => {
  assert.equal(verdictOf('{"verdict":"key"}'), "key");
  assert.equal(verdictOf('{"verdict":"user"}'), "user");
  assert.equal(verdictOf('{"verdict":"both"}'), "both");
});

test("F10: «user — ключ неверен» не схлопывается в both", () => {
  assert.equal(verdictOf('{"verdict":"user — ключ неверен"}'), "user");
});

test("комбинированные фразы: приоритет user, затем key, затем both", () => {
  // Порядок важен: user/ключ проверяются до both, иначе «user — оба» ушло бы в both.
  assert.equal(verdictOf('{"verdict":"user — оба"}'), "user");
  assert.equal(verdictOf('{"verdict":"студент прав, ключ ошибается"}'), "user");
  assert.equal(verdictOf('{"verdict":"key — верный вариант"}'), "key");
  assert.equal(verdictOf('{"verdict":"оба неверны"}'), "both");
});

test("F53: точный ведущий токен и проза с both/«неверен» нормализуются по смыслу", () => {
  // Раньше «both: user and key wrong» уходило в user, потому что user проверялся первым.
  assert.equal(verdictOf('{"verdict":"both: user and key wrong"}'), "both");
  assert.equal(verdictOf('{"verdict":"both: user and key are wrong"}'), "both");
  // Явный токен «ключ» важнее слова «неверен»: вердикт про ключ.
  assert.equal(verdictOf('{"verdict":"ключ неверен"}'), "key");
  // Ведущий «студент» важнее упоминания ключа в прозе.
  assert.equal(verdictOf('{"verdict":"студент не прав, верен ключ"}'), "user");
  // Пунктуация/кавычки вокруг точного токена не мешают; «неверн» без токенов — both.
  assert.equal(verdictOf('{"verdict":" «KEY». "}'), "key");
  assert.equal(verdictOf('{"verdict":"неверен"}'), "both");
});

test("неизвестный вердикт и мусор дают null", () => {
  assert.equal(verdictOf('{"verdict":"непонятно"}'), null);
  assert.equal(verdictOf("not json"), null);
  assert.equal(verdictOf(""), null);
  assert.equal(parseAnswerCheck('{"verdict":"непонятно"}'), null);
});

test("trim и toLowerCase сохранены", () => {
  assert.equal(verdictOf('{"verdict":"  USER  "}'), "user");
  assert.equal(verdictOf('{"verdict":"Both"}'), "both");
});

test("проза вокруг JSON парсится, verdict вытаскивается", () => {
  const result = parseAnswerCheck(
    'Вот ответ: {"correct":"к.м.","verdict":"user","why":"ваш ответ вернее","quote":"цитата"}',
  );
  assert.ok(result, "парсер не нашёл JSON в прозе");
  assert.equal(result.verdict, "user");
  assert.equal(result.correct, "к.м.");
  assert.equal(result.why, "ваш ответ вернее");
  assert.equal(result.quote, "цитата");
});
