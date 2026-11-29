import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("личные файлы: доступ только владельцу и группе (P-116)", async () => {
  const route = await source("../src/routes/files.ts");

  // Отдельная проверка прав для загрузок пользователя.
  assert.match(route, /async function canReadPersonalFile/);
  assert.match(route, /owner === userId/);
  assert.match(route, /from\("group_memberships"\)/);
  assert.match(route, /eq\("is_active", true\)/);

  // Ветка применяется именно к личным ключам и стоит до проверки специальности.
  const personalBranch = route.indexOf('startsWith("users/")');
  const specialtyBranch = route.indexOf('String(file.specialty_slug || "").trim()');
  assert.ok(personalBranch > 0, "ветка личных файлов должна существовать");
  assert.ok(specialtyBranch > personalBranch, "личные файлы проверяются до специальности");

  // Чужой файл неотличим от несуществующего: перебор UUID бесполезен.
  assert.match(route, /canReadPersonalFile\(supabase, user\.id, file\)/);
  const guard = route.slice(personalBranch, specialtyBranch);
  assert.match(guard, /NOT_FOUND/);
  assert.match(guard, /"Файл не найден"/);

  // Оба маршрута чтения идут через одну проверку.
  const readCalls = route.match(/readAccessibleFile\(c, c\.req\.param\("id"\)/g) || [];
  assert.ok(readCalls.length >= 2, "метаданные и скачивание проверяют доступ одинаково");
});
