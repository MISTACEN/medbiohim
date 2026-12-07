/**
 * Ф3-02: координаты подписей на снимке диагностикума.
 *
 * Валидация проверяется поведением (чистый модуль), права и схема — чтением
 * исходников: живой Supabase в `node --test` нет, а забытая проверка роли или
 * расхождение с constraint ловятся именно там.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  CARD_KEY_PATTERN,
  CAPTION_POINT_LIMIT,
  CAPTION_TEXT_LIMIT,
  normalizeCaptionPoints,
} from "../src/routes/diagnosticum/caption-points-model.ts";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("валидация координат: доли 0–1 принимаются массивом и в {points}", () => {
  const direct = normalizeCaptionPoints([
    { caption_text: "  Ядро  ", x: 0.25, y: 1 },
    { caption_text: "Мембрана", x: 0, y: 0.5 },
  ]);
  assert.ok("points" in direct);
  assert.deepEqual(direct.points, [
    { caption_text: "Ядро", x: 0.25, y: 1 },
    { caption_text: "Мембрана", x: 0, y: 0.5 },
  ]);

  const wrapped = normalizeCaptionPoints({ points: [{ caption_text: "Ядро", x: "0,5", y: "0.75" }] });
  assert.ok("points" in wrapped);
  assert.deepEqual(wrapped.points, [{ caption_text: "Ядро", x: 0.5, y: 0.75 }]);
});

test("валидация координат: пиксели, NaN и выход за диапазон отклоняются", () => {
  for (const [x, y] of [
    [1.01, 0.5],
    [-0.01, 0.5],
    [0.5, 100],
    [Number.NaN, 0.5],
    [0.5, Number.POSITIVE_INFINITY],
    ["abc", 0.5],
    [null, 0.5],
  ]) {
    const result = normalizeCaptionPoints([{ caption_text: "Ядро", x, y }]);
    assert.ok("error" in result, `пара ${String(x)}/${String(y)} должна быть ошибкой`);
    assert.match(result.error, /Координаты/);
  }
});

test("валидация координат: округление до numeric(6,5)", () => {
  const result = normalizeCaptionPoints([{ caption_text: "Ядро", x: 0.123456789, y: 0.987654321 }]);
  assert.ok("points" in result);
  assert.deepEqual(result.points[0], { caption_text: "Ядро", x: 0.12346, y: 0.98765 });
});

test("валидация текста: пустой, длинный и повторяющийся текст не сохраняется", () => {
  const empty = normalizeCaptionPoints([{ caption_text: "   ", x: 0.1, y: 0.1 }]);
  assert.ok("error" in empty);
  assert.match(empty.error, /пустой текст/);

  const long = normalizeCaptionPoints([{ caption_text: "я".repeat(CAPTION_TEXT_LIMIT + 1), x: 0.1, y: 0.1 }]);
  assert.ok("error" in long);
  assert.match(long.error, /длиннее/);

  const duplicate = normalizeCaptionPoints([
    { caption_text: "Ядро", x: 0.1, y: 0.1 },
    { caption_text: "Ядро", x: 0.2, y: 0.2 },
  ]);
  assert.ok("error" in duplicate);
  assert.match(duplicate.error, /дважды/);

  assert.equal(CAPTION_POINT_LIMIT, 40);
});

test("валидация: не массив и перебор по числу меток", () => {
  assert.ok("error" in normalizeCaptionPoints({ points: "Ядро" }));
  assert.ok("error" in normalizeCaptionPoints(null));

  const many = Array.from({ length: CAPTION_POINT_LIMIT + 1 }, (_, index) => ({
    caption_text: `Структура ${index}`,
    x: 0.5,
    y: 0.5,
  }));
  const result = normalizeCaptionPoints(many);
  assert.ok("error" in result);
  assert.match(result.error, new RegExp(String(CAPTION_POINT_LIMIT)));
});

test("ключ карточки: feed-id и uuid дополнительного снимка проходят, мусор — нет", () => {
  assert.ok(CARD_KEY_PATTERN.test("feed-prep-kletka-1"));
  assert.ok(CARD_KEY_PATTERN.test("3f2504e0-4f89-41d3-9a0c-0305e82c3301"));
  for (const value of ["", "../etc", "ключ с пробелом", "a".repeat(81)]) {
    assert.equal(CARD_KEY_PATTERN.test(value), false, value);
  }
});

test("миграция: таблица, CHECK 0–1, уникальность и RLS для admin/teacher", async () => {
  const sql = await source("../../../database/migrations/20261207170000_diagnosticum_caption_points.sql");
  assert.match(sql, /create table if not exists public\.caption_points/i);
  for (const column of ["card_key", "caption_text", "x", "y", "created_at", "updated_at"]) {
    assert.match(sql, new RegExp(`\\b${column}\\b`), `нет колонки ${column}`);
  }
  assert.match(sql, /check \(x >= 0 and x <= 1 and y >= 0 and y <= 1\)/i);
  assert.match(sql, /unique \(card_key, caption_text\)/i);
  assert.match(sql, /enable row level security/i);
  // Чтение — всем, запись — admin/teacher; роли совпадают с маршрутом.
  assert.match(sql, /create policy caption_points_read on public\.caption_points[\s\S]*?for select to anon, authenticated/i);
  assert.match(sql, /create policy caption_points_write_admin_teacher on public\.caption_points[\s\S]*?r\.code in \('admin', 'teacher'\)/i);
  // Миграция аддитивная: ничего не удаляет.
  assert.doesNotMatch(sql, /drop table/i);
  assert.doesNotMatch(sql, /delete from/i);
});

test("маршрут: GET открыт, PUT требует авторизацию и роль admin/teacher", async () => {
  const routes = await source("../src/routes/diagnosticum/caption-points.ts");
  assert.match(routes, /captionPoints\.get\("\/captions\/:cardKey\/points", async/);
  assert.match(routes, /captionPoints\.put\("\/captions\/:cardKey\/points", requireAuth/);
  assert.match(routes, /const WRITERS = \["admin", "teacher"\]/);
  assert.match(routes, /callerRoles\(c\.get\("supabase"\), c\.get\("user"\)\.id\)/);
  assert.match(routes, /fail\("FORBIDDEN"/);
  assert.match(routes, /fail\("VALIDATION_ERROR", parsed\.error/);
  // Чужая запись не обходит RLS: пишем клиентом пользователя, не service-role.
  assert.doesNotMatch(routes, /createServiceClient/);
  assert.match(routes, /from\("caption_points"\)/);
  assert.match(routes, /onConflict: "card_key,caption_text"/);
  // Маршрут должен быть смонтирован, иначе architecture-fitness его не увидит.
  const index = await source("../src/routes/diagnosticum/index.ts");
  assert.match(index, /import captionPoints from "\.\/caption-points"/);
  assert.match(index, /diagnosticum\.route\("\/", captionPoints\)/);
});

test("клиент и страница: реестр путей, тонкая страница, компонент редактора", async () => {
  const endpoints = await source("../../../src/lib/endpoints.ts");
  assert.match(endpoints, /captionPoints: \(cardKey: string\): string => `\/diagnosticum\/captions\/\$\{enc\(cardKey\)\}\/points`/);
  const api = await source("../../../src/lib/api/content.ts");
  assert.match(api, /export async function getCaptionPoints/);
  assert.match(api, /method: "PUT"/);

  const page = await source("../../../src/app/admin/hotspots/page.tsx");
  assert.match(page, /CaptionPointsEditor/);
  assert.match(page, /AdminBreadcrumbs/);

  const editor = await source("../../../src/components/admin/CaptionPointsEditor.tsx");
  // Перетаскивание — pointer events: работают и мышь, и палец.
  assert.match(editor, /onPointerDown/);
  assert.match(editor, /setPointerCapture/);
  assert.match(editor, /touch-none/);
  assert.match(editor, /saveCaptionPoints/);
  assert.match(editor, /getTrainerImageUrl/);
});
