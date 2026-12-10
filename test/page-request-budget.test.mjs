/**
 * У-658. Бюджет запросов на страницу + auth-покрытие маршрутов.
 *
 * A-35: страница «дёргала» по десять запросов, и никто этого не замечал —
 * тесты проверяли статику, а не поведение. Здесь статический бюджет:
 * считаем поверхность запросов страницы (группы endpoints + именованные
 * импорты из @/lib/api в замыкании её компонентов) и сверяем с контрактом.
 *
 * Бюджет — «крыса»: существующие значения записаны в page-contracts.json,
 * вырасти страница не может; новая страница начинается с 8 запросов.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  ROOT,
  pageAuthEvidence,
  pageRequestSurface,
  readAppRoutes,
  readPageContracts,
} from "./lib/inventory.mjs";

test("ни одна страница не превышает свой бюджет запросов", async () => {
  const { routes: contracts } = await readPageContracts();
  const routes = await readAppRoutes();
  const violations = [];

  for (const item of routes) {
    const contract = contracts[item.route];
    assert.ok(contract, `${item.route}: нет контракта — сначала У-655`);
    const surface = await pageRequestSurface(item.file);
    if (surface.requests > contract.maxRequests) {
      violations.push(
        `${item.route}: ${surface.requests} > ${contract.maxRequests} ` +
          `(группы: ${surface.groups.join(", ") || "—"}; api: ${surface.apiFns.length})`,
      );
    }
  }

  assert.deepEqual(
    violations,
    [],
    `бюджет запросов нарушен:\n${violations.join("\n")}\n` +
      "Разделите загрузку на секции или поднимите maxRequests в контракте осознанно",
  );
});

test("бюджет запросов не нулевой и поверхность считается для каждой страницы", async () => {
  const { routes: contracts } = await readPageContracts();
  const routes = await readAppRoutes();
  let withRequests = 0;
  for (const item of routes) {
    const contract = contracts[item.route];
    assert.ok(Number.isInteger(contract.maxRequests) && contract.maxRequests > 0);
    const surface = await pageRequestSurface(item.file);
    assert.ok(Array.isArray(surface.files) && surface.files.length > 0, `${item.route}: пустое замыкание`);
    if (surface.requests > 0) withRequests += 1;
  }
  assert.ok(withRequests > 40, `страниц с запросами всего ${withRequests} — парсер сломался`);
});

test("auth-покрытие: закрытые страницы имеют гейт, публичные — не имеют админского", async () => {
  const { routes: contracts } = await readPageContracts();
  const problems = [];

  for (const [route, contract] of Object.entries(contracts)) {
    if (contract.auth === "public") continue;
    if (contract.auth === "admin") {
      // Все /admin/* закрываются одним AdminGate в layout.
      if (!route.startsWith("/admin")) problems.push(`${route}: auth=admin вне раздела /admin`);
      continue;
    }
    const evidence = await pageAuthEvidence(contract.page, 2);
    if (!evidence.found) problems.push(`${route}: auth=${contract.auth}, гейт не найден`);
  }

  assert.deepEqual(problems, [], `auth-покрытие нарушено:\n${problems.join("\n")}`);
});

test("публичная страница не содержит админского гейта (не путает уровни)", async () => {
  const { routes: contracts } = await readPageContracts();
  const wrong = [];
  for (const [route, contract] of Object.entries(contracts)) {
    if (contract.auth !== "public") continue;
    const source = await readFile(path.join(ROOT, contract.page), "utf8");
    if (/AdminGate|TeacherGate/.test(source)) wrong.push(route);
  }
  assert.deepEqual(wrong, [], `public-страницы с админским гейтом: ${wrong.join(", ")}`);
});
