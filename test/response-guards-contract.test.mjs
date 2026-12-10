/**
 * У-654. Контрактный тест на фикстурах: неверная форма ответа API даёт
 * гард/BAD_RESPONSE, а не TypeError в компоненте.
 *
 * Проверяется именно граница: guards.ts (форма полезной нагрузки) и
 * friendlyApiError (текст ошибки). Компоненты сюда не тащим — они получают
 * уже отфильтрованные данные, и тест воспроизводит их поведение.
 *
 * Node 26 импортирует .ts напрямую (type stripping), поэтому отдельная
 * сборка не нужна.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  filterSafe,
  isAnnouncement,
  isProfile,
  isScheduleRow,
  isSubjectCard,
  isTestItem,
} from "../src/lib/guards.ts";
import { DEFAULT_ERROR_TEXT, friendlyApiError, isTechnicalMessage } from "../src/lib/errors.ts";

import { ROOT } from "./lib/inventory.mjs";

const GUARDS = [
  ["isAnnouncement", isAnnouncement],
  ["isProfile", isProfile],
  ["isSubjectCard", isSubjectCard],
  ["isScheduleRow", isScheduleRow],
  ["isTestItem", isTestItem],
];

/** Мусор, который реально прилетал с прокси/старого воркера. */
const BAD_PAYLOADS = [
  null,
  undefined,
  0,
  42,
  "",
  "ok",
  "[]",
  [],
  [null],
  {},
  { id: "" },
  { id: 1 },
  { error: "challenge" },
  { data: null },
];

test("guard каждого типа отвергает пустое обязательное поле", () => {
  assert.equal(isAnnouncement({ id: "x" }), false);
  assert.equal(isSubjectCard({ id: "x" }), false);
  assert.equal(isTestItem({ id: "x" }), false);
  assert.equal(isScheduleRow({ id: "x" }), false, "без даты запись расписания невалидна");
});

test("каждый guard на мусорных фикстурах возвращает false и не бросает", () => {
  for (const [name, guard] of GUARDS) {
    for (const payload of BAD_PAYLOADS) {
      assert.doesNotThrow(() => guard(payload), `${name} бросил на ${JSON.stringify(payload)}`);
      assert.equal(guard(payload), false, `${name} пропустил ${JSON.stringify(payload)}`);
    }
  }
});

test("валидные фикстуры проходят", () => {
  assert.equal(isAnnouncement({ id: "a1", title: "Новость" }), true);
  assert.equal(isProfile({ id: "u1", email: "s@example.test" }), true);
  assert.equal(isSubjectCard({ id: "s1", name: "Физиология" }), true);
  assert.equal(isScheduleRow({ id: "r1", date: "2026-12-09" }), true);
  assert.equal(isTestItem({ id: "t1", name: "Тест" }), true);
});

test("потребитель на неверной форме получает пустой список, а не TypeError", () => {
  // Так выглядят страницы: `filterSafe(payload.items, isTestItem).map(...)`.
  for (const payload of BAD_PAYLOADS) {
    const rows = filterSafe(payload, isTestItem);
    assert.deepEqual(rows, []);
    const titles = rows.map((row) => row.title.toUpperCase());
    assert.deepEqual(titles, []);
  }

  const mixed = [{ id: "ok", title: "Живой" }, null, "строка", { id: "" }, { id: "x" }];
  const safe = filterSafe(mixed, isTestItem);
  assert.deepEqual(safe.map((item) => item.id), ["ok"]);
});

test("неверный ответ API даёт BAD_RESPONSE, а не технический текст", () => {
  const bad = friendlyApiError({ code: "BAD_RESPONSE" });
  assert.ok(bad.length > 0);
  assert.match(bad, /[А-Яа-яЁё]/, "текст BAD_RESPONSE должен быть русским");
  assert.ok(!/BAD_RESPONSE|undefined|null/.test(bad), `в UI утёк технический код: ${bad}`);

  // Английское сообщение платформы (Vercel Security Checkpoint) не показываем.
  const challenge = friendlyApiError({ message: "challenge" }, 403);
  assert.match(challenge, /[А-Яа-яЁё]/);
  assert.ok(!/[A-Za-z]/.test(challenge), `английский текст дошёл до UI: ${challenge}`);

  // «HTTP 500» — машинная строка без кода: показываем словарь по умолчанию.
  assert.equal(friendlyApiError("HTTP 500"), DEFAULT_ERROR_TEXT);
  assert.match(friendlyApiError("HTTP 500", 500), /Внутренняя ошибка сервера/);
  assert.equal(friendlyApiError({ code: "НЕИЗВЕСТНЫЙ_КОД" }), DEFAULT_ERROR_TEXT);
  assert.equal(friendlyApiError(undefined), DEFAULT_ERROR_TEXT);
  assert.equal(isTechnicalMessage("HTTP 500"), true);
  assert.equal(isTechnicalMessage("Сервер вернул неожиданный ответ."), false);
});

test("guards подключены на границе @/lib/api, а не только лежат в файле", async () => {
  const api = await readFile(path.join(ROOT, "src", "lib", "api.ts"), "utf8");
  assert.match(api, /from "@\/lib\/guards"/, "api.ts не переэкспортирует guards");
  for (const name of ["filterSafe", "isTestItem", "isSubjectCard", "isScheduleRow"]) {
    assert.match(api, new RegExp(`\\b${name}\\b`), `api.ts не экспортирует ${name}`);
  }
});
