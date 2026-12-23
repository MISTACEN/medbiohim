import test from "node:test";
import assert from "node:assert/strict";

import { findDuplicateTests } from "../src/routes/tests/catalog-dedupe.ts";

/**
 * CATALOG-DUP-CARDS (pack-317): legacy `chem-archive:<X>` — старая копия
 * `portal_mc_test:chem-archive-<X>`. В каталоге должна остаться ОДНА карточка —
 * новая (portal_mc_test), а legacy-дубль скрыт, даже если пересечение вопросов
 * ниже общего порога 90% (реальные пары l4 = 84.4%, l10 = 87.5%).
 */

const set = (...ids) => new Set(ids);
const seq = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);

test("legacy chem-archive:<X> скрыт, когда рядом есть portal_mc_test:chem-archive-<X>", () => {
  // Как l4: старый 32 вопроса, новый 42, общих 27 → 27/32 = 84.4% < 90%.
  const oldItems = seq("q", 27).concat(seq("old", 5));
  const newItems = seq("q", 27).concat(seq("new", 15));
  const items = [
    { id: "old-l4", source_key: "chem-archive:l4" },
    { id: "new-l4", source_key: "portal_mc_test:chem-archive-l4" },
  ];
  const questionSets = new Map([
    ["old-l4", set(...oldItems)],
    ["new-l4", set(...newItems)],
  ]);
  const duplicateOf = findDuplicateTests(items, questionSets);
  assert.equal(duplicateOf.get("old-l4"), "new-l4", "старая карточка — копия новой");
  assert.equal(duplicateOf.has("new-l4"), false, "новая карточка остаётся видимой");
});

test("старый скрыт, даже если он крупнее нового (иначе правило 90% спрятало бы новый)", () => {
  // Как t-aminy-i-azokrasiteli: старый 62, новый 61, общих 61 → 100%,
  // и по размеру старый идёт первым. Новое правило обязано оставить новый.
  const shared = seq("q", 61);
  const items = [
    { id: "old-aminy", source_key: "chem-archive:t-aminy-i-azokrasiteli" },
    { id: "new-aminy", source_key: "portal_mc_test:chem-archive-t-aminy-i-azokrasiteli" },
  ];
  const questionSets = new Map([
    ["old-aminy", set(...shared, "old-extra")],
    ["new-aminy", set(...shared)],
  ]);
  const duplicateOf = findDuplicateTests(items, questionSets);
  assert.equal(duplicateOf.get("old-aminy"), "new-aminy");
  assert.equal(duplicateOf.has("new-aminy"), false, "новый тест не должен скрываться за старым");
});

test("без близнеца portal_mc_test старый chem-archive остаётся в каталоге", () => {
  const items = [
    { id: "old-l4", source_key: "chem-archive:l4" },
    { id: "other", source_key: "manual:chemistry-alcohols-phenols-ethers:full-80" },
  ];
  const questionSets = new Map([
    ["old-l4", set(...seq("a", 10))],
    ["other", set(...seq("b", 10))],
  ]);
  const duplicateOf = findDuplicateTests(items, questionSets);
  assert.equal(duplicateOf.has("old-l4"), false);
  assert.equal(duplicateOf.has("other"), false);
});

test("близнец с другим суффиксом (<X> ≠ <Y>) старый не скрывает", () => {
  const items = [
    { id: "old-l4", source_key: "chem-archive:l4" },
    { id: "new-l8", source_key: "portal_mc_test:chem-archive-l8" },
  ];
  const questionSets = new Map([
    ["old-l4", set(...seq("a", 10))],
    ["new-l8", set(...seq("b", 10))],
  ]);
  const duplicateOf = findDuplicateTests(items, questionSets);
  assert.equal(duplicateOf.has("old-l4"), false);
  assert.equal(duplicateOf.has("new-l8"), false);
});

test("старый chem-archive без единого вопроса (нет в questionSets) всё равно скрыт при близнеце", () => {
  const items = [
    { id: "old-empty", source_key: "chem-archive:l10" },
    { id: "new-l10", source_key: "portal_mc_test:chem-archive-l10" },
  ];
  const questionSets = new Map([["new-l10", set(...seq("q", 8))]]);
  const duplicateOf = findDuplicateTests(items, questionSets);
  assert.equal(duplicateOf.get("old-empty"), "new-l10");
  assert.equal(duplicateOf.has("new-l10"), false);
});

test("физиология не затронута: phys_sub не дубль, phys_full виден", () => {
  const shared = seq("phys", 4);
  const items = [
    { id: "full-phys", source_key: "phys_full:physiology" },
    { id: "sub-phys", source_key: "phys_sub:physiology" },
    { id: "old-chem", source_key: "chem-archive:l2" },
    { id: "new-chem", source_key: "portal_mc_test:chem-archive-l2" },
  ];
  const questionSets = new Map([
    ["full-phys", set(...shared)],
    ["sub-phys", set(...shared)],
    ["old-chem", set(...seq("c", 10))],
    ["new-chem", set(...seq("c", 10))],
  ]);
  const duplicateOf = findDuplicateTests(items, questionSets);
  assert.equal(duplicateOf.has("full-phys"), false, "phys_full остаётся");
  assert.equal(duplicateOf.has("sub-phys"), false, "phys_sub — намеренный срез, не копия");
  assert.equal(duplicateOf.get("old-chem"), "new-chem");
  assert.equal(duplicateOf.has("new-chem"), false);
});

test("старое правило 90% продолжает работать для пар без chem-archive", () => {
  const shared = seq("x", 20);
  const items = [
    { id: "big", source_key: "manual:chemistry-a" },
    { id: "copy", source_key: "manual:chemistry-b" },
  ];
  const questionSets = new Map([
    ["big", set(...shared, "extra1", "extra2")],
    ["copy", set(...shared)],
  ]);
  const duplicateOf = findDuplicateTests(items, questionSets);
  assert.equal(duplicateOf.get("copy"), "big", "меньший тест на ≥90% из большего — копия");
  assert.equal(duplicateOf.has("big"), false);
});
