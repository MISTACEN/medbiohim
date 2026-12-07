/**
 * Ф6-05: черновики ДЗ из Telegram-бота.
 *
 * Поведенческие тесты цикла «разбор → черновик → подтверждение/отклонение»
 * на in-memory заглушке Supabase (логика воркера ходит в БД только через
 * цепочки db.from(...), тут их имитируем). Правовая проверка маршрутов —
 * по исходнику админ-сборки и тексту миграции.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { adminRoutesSource } from "./helpers/admin-routes.js";

import {
  confirmHomeworkDraft,
  createHomeworkDraft,
  DraftStateError,
  missingFromClassification,
  rejectHomeworkDraft,
} from "../src/lib/telegram-drafts.ts";

let seed = 0;
const newId = () => "id-" + (++seed);
const now = () => new Date().toISOString();

/** Подходящая по типу заглушка классификатора: уверенно-задание, без деталей. */
function classification(overrides = {}) {
  return {
    category: "homework",
    confidence: 0.82,
    title: "Конспект к занятию",
    summary: "Написать конспект к пятнице.",
    subjectHint: null,
    dueHint: "до пятницы",
    tasks: [],
    levels: { base: [], main: [], deep: [] },
    reason: "rules_homework_signals",
    provider: "rules",
    model: null,
    ...overrides,
  };
}

const MESSAGE = {
  id: "m1",
  telegram_chat_id: 123,
  telegram_message_id: 5,
  message_text: "Написать конспект до пятницы",
  caption: null,
  telegram_media_group_id: null,
};
const CHAT = { id: "c1", telegram_chat_id: 123, telegram_title: "МБХ-201", group_id: "g1", is_active: true };

/**
 * In-memory Supabase-заглушка: поддерживает select/eq/limit/order,
 * insert/update/upsert, maybeSingle() и await-по-умолчанию (тогда массив),
 * плюс вложенную выборку telegram_homework_links из telegram_messages.
 */
function makeFakeDb() {
  const state = {
    subjects: [{ id: "s1", name: "Гистология", slug: "histology" }],
    telegram_homework_drafts: [],
    homeworks: [],
    telegram_homework_links: [],
    telegram_messages: [MESSAGE],
    telegram_bot_chats: [CHAT],
  };

  return {
    from(name) {
      const q = {
        _select: "*",
        _filters: [],
        _limit: null,
        _name: name,
        _insert: null,
        _update: null,
        _upsert: null,
        select(cols) { q._select = cols; return q; },
        eq(col, val) { q._filters.push([col, val]); return q; },
        limit(n) { q._limit = n; return q; },
        order() { return q; },
        insert(payload) { q._insert = payload; return q; },
        update(patch) { q._update = patch; return q; },
        upsert(payload) { q._upsert = payload; return q; },
        maybeSingle() { return this._exec(false); },
        single() { return this._exec(false); },
        then(resolve, reject) { return Promise.resolve(this._exec(true)).then(resolve, reject); },
        _exec(multi) {
          const rows = state[name];
          if (q._insert) {
            const payloads = Array.isArray(q._insert) ? q._insert : [q._insert];
            const inserted = payloads.map((p) => {
              const row = { ...p, id: newId(), created_at: now() };
              rows.push(row);
              return row;
            });
            const projected = (q._select === "*" ? inserted : inserted);
            return { data: multi ? projected : (projected[0] || null), error: null };
          }
          if (q._upsert) {
            const payload = q._upsert;
            const key = (r) => r && r.telegram_message_id && r.homework_id && r.homework_id === payload.homework_id && r.telegram_message_id === payload.telegram_message_id;
            const idx = rows.findIndex(key);
            if (idx >= 0) Object.assign(rows[idx], payload);
            else rows.push({ ...payload, id: newId() });
            return { data: null, error: null };
          }
          let result = rows.filter((r) => q._filters.every(([k, v]) => r[k] === v));
          if (q._limit) result = result.slice(0, q._limit);
          // Вложенная выборка ссылок для telegram_messages.
          if (String(q._select).includes("telegram_homework_links")) {
            result = result.map((row) => {
              const links = state.telegram_homework_links.filter((l) => l.telegram_message_id === row.id);
              return {
                ...row,
                telegram_homework_links: links.map((l) => ({
                  homework_id: l.homework_id,
                  homeworks: [state.homeworks.find((h) => h.id === l.homework_id) || {}],
                })),
              };
            });
          }
          if (q._update) {
            for (const row of result) Object.assign(row, q._update);
            return { data: result.length ? result[0] : null, error: null };
          }
          if (multi) return { data: result, error: null };
          return { data: result.length ? result[0] : null, error: null };
        },
      };
      return q;
    },
    _state: state,
  };
}

function draftOf(db, messageId = MESSAGE.id) {
  return db._state.telegram_homework_drafts.find((d) => d.telegram_message_id === messageId);
}

test("нехватка данных: отсутствующие предмет, срок и пункты помечаются", () => {
  const missing = missingFromClassification(
    { tasks: [], levels: { base: [], main: [], deep: [] } },
    null,
    false,
  );
  assert.deepEqual([...missing].sort(), ["due", "subject", "tasks"]);
  assert.deepEqual(missingFromClassification(
    { tasks: ["Сдать"], levels: { base: [], main: ["x"], deep: [] } },
    "2026-12-10T10:00:00Z",
    true,
  ), []);
});

test("создание черновика: pending-черновик из сообщения, повторный вебхук не плодит копии", async () => {
  const db = makeFakeDb();
  const first = await createHomeworkDraft(db, MESSAGE, CHAT, classification());
  assert.equal(first.status, "pending");
  assert.ok(first.missing.includes("subject"), "предмет не распознан — должен быть в missing");
  assert.ok(first.missing.includes("tasks"), "нет пунктов — должен быть в missing");

  const second = await createHomeworkDraft(db, MESSAGE, CHAT, classification());
  assert.equal(second.id, first.id);
  assert.equal(db._state.telegram_homework_drafts.length, 1);
});

test("подтверждение создаёт задание ровно один раз; повтор подтверждения не дублирует", async () => {
  const db = makeFakeDb();
  const draft = await createHomeworkDraft(db, MESSAGE, CHAT, classification());

  const confirmed = await confirmHomeworkDraft(db, draft.id, "uid-teacher-1");
  assert.equal(confirmed.created, true);
  assert.equal(confirmed.status, "confirmed");
  assert.ok(confirmed.homework_id);
  assert.equal(db._state.homeworks.length, 1, "создано ровно одно задание");

  const stored = draftOf(db);
  assert.equal(stored.status, "confirmed");
  assert.equal(stored.homework_id, confirmed.homework_id);
  assert.equal(stored.confirmed_by, "uid-teacher-1");
  assert.ok(stored.confirmed_at);
  assert.equal(db._state.telegram_homework_links.length, 1, "связь сообщение→задание создана");

  const again = await confirmHomeworkDraft(db, draft.id, "uid-teacher-2");
  assert.equal(again.created, false, "повторное подтверждение ничего не создаёт");
  assert.equal(again.homework_id, confirmed.homework_id);
  assert.equal(db._state.homeworks.length, 1, "задание не задвоилось");
  assert.equal(db._state.telegram_homework_links.length, 1);
  assert.equal(stored.confirmed_by, "uid-teacher-1", "первому подтвердившему не перезаписывается");
});

test("отклонение не оставляет следов в ДЗ: нет заданий и связей", async () => {
  const db = makeFakeDb();
  const draft = await createHomeworkDraft(db, MESSAGE, CHAT, classification());
  const rejected = await rejectHomeworkDraft(db, draft.id);
  assert.equal(rejected.status, "rejected");
  assert.equal(draftOf(db).status, "rejected");
  assert.ok(draftOf(db).rejected_at);
  assert.equal(db._state.homeworks.length, 0, "задание не создано");
  assert.equal(db._state.telegram_homework_links.length, 0, "связей нет");

  // Подтверждать отклонённый нельзя.
  await assert.rejects(
    () => confirmHomeworkDraft(db, draft.id, "uid-x"),
    (e) => e instanceof DraftStateError && e.code === "DRAFT_REJECTED",
  );
});

test("правовая защита: черновики-маршруты под requireAuth и gate, миграция с RLS для группы и админа", async () => {
  const admin = await adminRoutesSource();
  for (const contract of [
    'admin.get("/telegram/drafts"',
    'admin.patch("/telegram/drafts/:id/confirm"',
    'admin.delete("/telegram/drafts/:id"',
  ]) assert.ok(admin.includes(contract), "missing admin contract: " + contract);
  assert.ok(admin.includes('confirmHomeworkDraft(db, id, String(user?.id || ""))'), "confirmed_by из текущего пользователя");

  const draftsBlock = admin.slice(
    admin.indexOf('admin.get("/telegram/drafts"'),
    admin.indexOf('admin.post("/telegram/set-webhook"'),
  );
  assert.match(draftsBlock, /requireAuth/);
  assert.ok(draftsBlock.split(/"admin", "moderator"/).length >= 3, "все три маршрута под gate(admin/moderator)");

  const migration = await readFile(
    new URL("../../../database/migrations/20261207180000_telegram_homework_drafts.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.telegram_homework_drafts/);
  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /private\.has_app_role\(\(SELECT auth\.uid\(\)\), 'admin'\)/);
  assert.match(migration, /private\.has_app_role\(\(SELECT auth\.uid\(\)\), 'teacher'\)/);
  assert.match(migration, /private\.is_starosta_of_group\(group_id\)/);
  assert.match(migration, /confirmed_by/);
  assert.match(migration, /confirmed_at/);
});
