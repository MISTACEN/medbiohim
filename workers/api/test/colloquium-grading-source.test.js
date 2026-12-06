/**
 * F5-04: ИИ не добавляет морфологический признак без источника.
 *
 * mergeGrade подтверждает тезис, который правила (эталон) не подтвердили,
 * только если модель указала слова-источник (evidence). Без источника hit
 * остаётся false и помечается «не проверено»; подтверждённое правилами
 * никогда не отнимается.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mergeGrade, gradeByRules } from "../src/routes/colloquium.ts";

const ITEM = {
  id: 902,
  topic: "irritation",
  title: "Возбудимость",
  answer: "Реобаза и хронаксия описывают возбудимость ткани.",
  simple: "Порог и время.",
  keyPoints: ["Потенциал покоя — отрицательный заряд внутри клетки", "Хронаксия — время действия током в две реобазы"],
  traps: [],
  curated: true,
};

// Тезис 0 подтверждается правилами, тезис 1 — нет.
const rulesNo1 = gradeByRules(ITEM, "потенциал покоя — отрицательный заряд внутри клетки");
assert.equal(rulesNo1.coverage[0].hit, true, "тезис 0 подтверждён правилами");
assert.equal(rulesNo1.coverage[1].hit, false, "тезис 1 не подтверждён правилами");

test("F5-04: всё из источника — подтверждённое остаётся", () => {
  const rules = gradeByRules(ITEM, "потенциал покоя отрицательный заряд хронаксия две реобазы время действия током");
  assert.equal(rules.coverage[0].hit, true);
  assert.equal(rules.coverage[1].hit, true);

  const merged = mergeGrade(
    rules,
    {
      hits: [
        { hit: true, evidence: "отрицательный заряд" },
        { hit: true, evidence: "две реобазы" },
      ],
      hint: "",
    },
    ITEM,
  );
  assert.equal(merged.coverage[0].hit, true);
  assert.equal(merged.coverage[1].hit, true);
  assert.equal(merged.verdict, "pass");
  assert.equal(merged.provider, "ai");
});

test("F5-04: модель добавила БЕЗ источника — отклоняется, «не проверено»", () => {
  // Правила не подтвердили тезис 1, модель говорит hit:true, но источника нет.
  const merged = mergeGrade(
    rulesNo1,
    { hits: [{ hit: false }, { hit: true }], hint: "" },
    ITEM,
  );
  // Тезис 0: правила подтвердили → остаётся подтверждённым (не отнято).
  assert.equal(merged.coverage[0].hit, true, "подтверждённое правилами не отнимается");
  // Тезис 1: добавлен без источника → отклонён.
  assert.equal(merged.coverage[1].hit, false, "признак без источника не засчитывается");
  assert.match(merged.coverage[1].evidence ?? "", /не проверено/);
  assert.equal(merged.coverage[0].point, merged.coverage[0].point); // не должен упасть
});

test("F5-04: модель добавила С источником — засчитывается", () => {
  // Правила не подтвердили тезис 1, но модель указала слова-источник.
  const merged = mergeGrade(
    rulesNo1,
    { hits: [{ hit: false }, { hit: true, evidence: "две реобазы" }], hint: "" },
    ITEM,
  );
  assert.equal(merged.coverage[0].hit, true);
  assert.equal(merged.coverage[1].hit, true, "с источником — подтверждено");
  assert.match(merged.coverage[1].evidence ?? "", /две реобазы/);
});

test("F5-04: источника нет вовсе — все добавления отклоняются, verdict fail", () => {
  // Пустой транскрипт: правила ничего не подтвердили.
  const rules = gradeByRules(ITEM, "");
  assert.equal(rules.coverage[0].hit, false);
  assert.equal(rules.coverage[1].hit, false);

  // Модель «помогает» и подтверждает оба без источников.
  const merged = mergeGrade(
    rules,
    { hits: [{ hit: true }, { hit: true }], hint: "" },
    ITEM,
  );
  assert.equal(merged.coverage[0].hit, false, "без источника — не подтверждено");
  assert.equal(merged.coverage[1].hit, false, "без источника — не подтверждено");
  assert.match(merged.coverage[0].evidence ?? "", /не проверено/);
  assert.equal(merged.verdict, "fail", "никаких подтверждённых тезисов — fail");
});

test("F5-04: подтверждённое правилами не отнимается, даже если модель сказала hit:false", () => {
  const merged = mergeGrade(
    rulesNo1,
    { hits: [{ hit: false }, { hit: false }], hint: "" },
    ITEM,
  );
  // Тезис 0 подтверждён правилами — остаётся true, хоть модель и не согласна.
  assert.equal(merged.coverage[0].hit, true, "эталон не отнимается");
  assert.equal(merged.coverage[1].hit, false);
});
