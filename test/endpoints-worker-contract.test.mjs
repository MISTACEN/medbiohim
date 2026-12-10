/**
 * У-662. Контракты реестра путей ↔ воркер.
 *
 * Фронтенд может добавить билдер в `src/lib/endpoints.ts` и уйти домой:
 * TypeScript не знает, что маршрута в воркере нет. Этот тест знает.
 *
 * Сверяются две стороны:
 *  1) каждый путь реестра разрешается маршрутом воркера (монтирование
 *     префикса или literal-путь внутри роутера-алиаса);
 *  2) каждая группа билдеров кем-то используется в src (мёртвая группа —
 *     тоже регресс: путь есть, а звать его некому).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  ROOT,
  readEndpointGroups,
  readEndpointPaths,
  readWorkerMounts,
  readWorkerRoutePaths,
  walk,
} from "./lib/inventory.mjs";

/** Совпадает ли конкретный путь с шаблоном воркера (`:id`, `*` — любые сегменты). */
function matchesPattern(endpoint, pattern) {
  const left = endpoint.split("/").filter(Boolean);
  const right = pattern.split("/").filter(Boolean);
  if (left.length !== right.length) return false;
  return right.every((segment, index) =>
    segment.startsWith(":") || segment === "*" ? left[index].length > 0 : segment === left[index],
  );
}

test("каждый путь endpoints.ts разрешается маршрутом воркера", async () => {
  const paths = await readEndpointPaths();
  const mounts = new Set(await readWorkerMounts());
  const patterns = await readWorkerRoutePaths();

  const unresolved = [];
  for (const endpoint of paths) {
    const prefix = "/" + endpoint.split("/")[1];
    if (mounts.has(prefix)) continue;
    if (patterns.some((pattern) => pattern === endpoint || matchesPattern(endpoint, pattern))) continue;
    if (patterns.some((pattern) => endpoint.startsWith(pattern.replace(/\/$/, "") + "/"))) continue;
    unresolved.push(endpoint);
  }

  assert.deepEqual(
    unresolved,
    [],
    `пути без обработчика в workers/api/src: ${unresolved.join(", ")}. ` +
      "Либо добавьте маршрут в воркер, либо уберите билдер из endpoints.ts",
  );
});

test("алиасы планов и блока 8 объявлены literal-путями, а не монтированием", async () => {
  // Эти префиксы не монтируются отдельно: их отдают plans.ts и block8/.
  // Тест фиксирует причину, по которой проверка выше терпит их без mount.
  const patterns = new Set(await readWorkerRoutePaths());
  for (const alias of ["/subject-plans", "/subject-materials", "/subjects-catalog", "/sos"]) {
    assert.ok(
      [...patterns].some((pattern) => pattern === alias || pattern.startsWith(alias + "/")),
      `${alias}: алиас исчез из воркера`,
    );
  }
});

test("каждая группа билдеров endpoints используется в src", async () => {
  const groups = Object.keys(await readEndpointGroups());
  assert.ok(groups.length >= 15, `групп слишком мало: ${groups.length}`);

  // Известный долг: группы без вызовов. Новые такие группы падают тестом,
  // а не тихо живут в реестре. Чистка — отдельная задача (src не входит
  // в зону текущего патча).
  const known = JSON.parse(
    await readFile(path.join(ROOT, "test", "fixtures", "endpoints-unused-groups.json"), "utf8"),
  );

  const files = await walk(path.join(ROOT, "src"));
  const sources = [];
  for (const file of files) {
    if (!/\.(ts|tsx|mjs)$/.test(file)) continue;
    const rel = file.replaceAll("\\", "/");
    if (rel.endsWith("/src/lib/endpoints.ts")) continue;
    if (rel.includes("/__tests__/") || /\.(test|spec)\./.test(rel)) continue;
    sources.push(await readFile(file, "utf8"));
  }
  const haystack = sources.join("\n");

  const unused = groups.filter((group) => !new RegExp(`endpoints\\.${group}\\.`).test(haystack));
  const surprise = unused.filter((group) => !(group in known.groups));
  assert.deepEqual(
    surprise,
    [],
    `группы без вызовов: ${surprise.join(", ")} — подключите их или зафиксируйте в ` +
      "test/fixtures/endpoints-unused-groups.json",
  );

  // Зафиксированный долг не должен «зарастать»: если группа снова используется,
  // запись обязана исчезнуть.
  const revived = Object.keys(known.groups).filter((group) => !unused.includes(group));
  assert.deepEqual(revived, [], `группы снова используются — уберите из долга: ${revived.join(", ")}`);
});

test("реестр не потерял объём: ≥ 140 путей и ≥ 15 групп", async () => {
  const paths = await readEndpointPaths();
  assert.ok(paths.length >= 140, `путей в реестре: ${paths.length}`);
  assert.ok(Object.keys(await readEndpointGroups()).length >= 15, "группы билдеров исчезли");
});
