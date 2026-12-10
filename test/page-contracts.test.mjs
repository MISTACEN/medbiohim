/**
 * У-655. Page-contract: страница без контракта падает.
 *
 * Контракт — `test/fixtures/page-contracts.json`: маршрут → файл страницы,
 * уровень доступа, бюджет запросов. Файл намеренно ручной: новый маршрут
 * обязан появиться в нём осознанно (одна строка), а не «сам собой» от
 * сканирования каталога.
 *
 * Проверки:
 *  - схема записи (поля, допустимые значения, целый бюджет);
 *  - контракт не врёт про файл и про уровень доступа;
 *  - админские/учительские разделы действительно закрыты гейтом;
 *  - «user»-страница не может тихо стать public: гейт гостя должен остаться.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  ROOT,
  pageAuthEvidence,
  readAppRoutes,
  readPageContracts,
} from "./lib/inventory.mjs";

const AUTH_LEVELS = new Set(["public", "user", "teacher", "admin"]);

/** Разделы, которые обязаны оставаться закрытыми (проверено по коду гейтов). */
const PROTECTED = [
  "/admin",
  "/teacher",
  "/homework",
  "/settings",
  "/study",
  "/progress",
  "/workshop",
  "/journal",
  "/group",
  "/invite",
  "/university",
  "/reader",
  "/builder",
  "/mentor",
];

test("схема page-contracts: обязательные поля и допустимые значения", async () => {
  const { routes: contracts } = await readPageContracts();
  const entries = Object.entries(contracts);
  assert.ok(entries.length >= 100, `контрактов слишком мало: ${entries.length}`);

  for (const [route, contract] of entries) {
    assert.ok(route.startsWith("/"), `${route}: маршрут должен начинаться со слеша`);
    assert.equal(typeof contract.page, "string", `${route}: нет поля page`);
    assert.ok(AUTH_LEVELS.has(contract.auth), `${route}: недопустимый auth=${contract.auth}`);
    assert.ok(
      Number.isInteger(contract.maxRequests) && contract.maxRequests > 0,
      `${route}: maxRequests должен быть целым > 0`,
    );
    assert.ok(
      ["baseline", "contract"].includes(contract.status),
      `${route}: status должен быть baseline|contract`,
    );
  }
});

test("каждый контракт ссылается на свою страницу", async () => {
  const routes = new Map((await readAppRoutes()).map((item) => [item.route, item.file]));
  const { routes: contracts } = await readPageContracts();
  for (const [route, contract] of Object.entries(contracts)) {
    assert.equal(contract.page, routes.get(route), `${route}: page не совпадает с реальным файлом`);
  }
});

test("админские страницы закрыты AdminGate, учительские — TeacherGate", async () => {
  const { routes: contracts } = await readPageContracts();
  const adminLayout = await readFile(path.join(ROOT, "src", "app", "admin", "layout.tsx"), "utf8");
  assert.match(adminLayout, /<AdminGate>/, "layout /admin потерял AdminGate");

  const teacherRoutes = Object.entries(contracts).filter(([, contract]) => contract.auth === "teacher");
  assert.ok(teacherRoutes.length > 0, "в контрактах нет teacher-страниц");
  for (const [route, contract] of teacherRoutes) {
    const evidence = await pageAuthEvidence(contract.page, 2);
    assert.ok(evidence.found, `${route}: teacher-страница без TeacherGate/гейта (${evidence.file})`);
  }
});

test("страница уровня user не теряет гейт гостя", async () => {
  const { routes: contracts } = await readPageContracts();
  const lost = [];
  for (const [route, contract] of Object.entries(contracts)) {
    if (contract.auth !== "user") continue;
    const evidence = await pageAuthEvidence(contract.page, 2);
    if (!evidence.found) lost.push(route);
  }
  assert.deepEqual(lost, [], `гейт гостя пропал у: ${lost.join(", ")}`);
});

test("защищённые разделы не переведены в public", async () => {
  const { routes: contracts } = await readPageContracts();
  const opened = [];
  for (const [route, contract] of Object.entries(contracts)) {
    const protectedRoute = PROTECTED.some((prefix) => route === prefix || route.startsWith(prefix + "/"));
    if (protectedRoute && contract.auth === "public") opened.push(route);
  }
  assert.deepEqual(opened, [], `закрытые разделы объявлены public: ${opened.join(", ")}`);
});
