/**
 * OS-AUTOMATION-1 — чистый модуль правил: validateRule, evaluateConditions,
 * dedupeKey, buildFacts, pickRulesForTrigger, planActions.
 *
 * Словари и валидатор — контракт маршрута и движка (см.
 * docs/OS-AUTOMATION-DESIGN-2026-12-21.md §3–§6). Сети и БД нет.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  ACTIONS,
  CONDITION_OPERATORS,
  HREF_WHITELIST,
  TRIGGERS,
  USABLE_ACTIONS,
  USABLE_TRIGGERS,
  buildFacts,
  dedupeKey,
  evaluateConditions,
  isMissingTableError,
  localDateVladivostok,
  localTimeVladivostok,
  localWeekdayVladivostok,
  pickRulesForTrigger,
  planActions,
  renderTemplate,
  validateRule,
  vladivostokDay,
} from "../src/lib/automation-rules.ts";

const validRule = () => ({
  title: "Напоминание после теста",
  trigger: { code: "event.test_attempt_completed", params: {} },
  conditions: [{ field: "percent", op: "lte", value: 60 }],
  actions: [
    {
      type: "notify.inapp",
      params: { title: "Тест: {percent}%", body: "Балл {score} из {max_score}", href: "/tests" },
    },
  ],
  scope: { kind: "self" },
});

test("1. словари этапа 1: два триггера и два действия, остальные коды каталога выключены", () => {
  assert.deepEqual(USABLE_TRIGGERS.sort(), ["event.test_attempt_completed", "time.daily_at"]);
  assert.deepEqual(USABLE_ACTIONS.sort(), ["notify.inapp", "srs.create_card"]);
  // Каталог дизайна присутствует, но выключенные коды не проходят проверку.
  assert.ok(TRIGGERS["event.srs_due"] && TRIGGERS["event.srs_due"].usable === false);
  assert.ok(ACTIONS["task.create"] && ACTIONS["task.create"].usable === false);
  assert.equal(ACTIONS["email.send"], undefined, "почтового действия нет принципиально");
  assert.deepEqual([...HREF_WHITELIST], ["/", "/today", "/srs", "/homework", "/tests", "/automation"]);
  assert.deepEqual([...CONDITION_OPERATORS], ["eq", "ne", "gte", "lte", "in", "contains"]);
});

test("2. validateRule принимает валидное правило и подставляет значения по умолчанию", () => {
  const checked = validateRule(validRule());
  assert.equal(checked.ok, true, JSON.stringify(checked.errors || []));
  assert.equal(checked.value.title, "Напоминание после теста");
  assert.equal(checked.value.trigger.code, "event.test_attempt_completed");
  assert.equal(checked.value.max_runs_per_day, 20);
  assert.equal(checked.value.is_active, true);
  assert.deepEqual(checked.value.scope, { kind: "self" });

  const daily = validateRule({
    title: "Утреннее напоминание",
    trigger: { code: "time.daily_at", params: { at: "09:00" } },
    actions: [{ type: "notify.inapp", params: { title: "Доброе утро, {date}", href: "/today" } }],
  });
  assert.equal(daily.ok, true, JSON.stringify(daily.errors || []));
  assert.deepEqual(daily.value.trigger.params.days, [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(daily.value.conditions, []);
});

test("3. неизвестный триггер и триггеры будущих этапов отвергаются со списком разрешённых", () => {
  for (const code of ["magic.everything", "event.srs_due", "event.deadline_in_hours", "webhook.inbound"]) {
    const input = validRule();
    input.trigger = { code, params: {} };
    const checked = validateRule(input);
    assert.equal(checked.ok, false, code);
    const text = checked.errors.join(" ");
    assert.match(text, /trigger\.code/);
    assert.match(text, /time\.daily_at/);
    assert.match(text, /event\.test_attempt_completed/);
  }
});

test("4. действия: >5, 0, неизвестное и выключенное действие отвергаются", () => {
  const six = validRule();
  six.actions = Array.from({ length: 6 }, () => ({
    type: "notify.inapp",
    params: { title: "Т", href: "/" },
  }));
  const over = validateRule(six);
  assert.equal(over.ok, false);
  assert.match(over.errors.join(" "), /1 до 5/);

  const none = validRule();
  none.actions = [];
  assert.equal(validateRule(none).ok, false);

  for (const type of ["notify.email", "task.create", "notify.telegram", "mark.label"]) {
    const input = validRule();
    input.actions = [{ type, params: {} }];
    const checked = validateRule(input);
    assert.equal(checked.ok, false, type);
    assert.match(checked.errors.join(" "), /actions\[0\]\.type/);
  }
});

test("5. условия: неизвестное поле триггера и неизвестный оператор отвергаются", () => {
  const badField = validRule();
  badField.conditions = [{ field: "score_total", op: "lte", value: 60 }];
  const fieldCheck = validateRule(badField);
  assert.equal(fieldCheck.ok, false);
  assert.match(fieldCheck.errors.join(" "), /conditions\[0\]\.field/);

  // Поле чужого триггера (percent не из time.daily_at) тоже отвергается.
  const wrongTriggerField = validateRule({
    title: "Утро",
    trigger: { code: "time.daily_at", params: { at: "09:00" } },
    conditions: [{ field: "percent", op: "lte", value: 60 }],
    actions: [{ type: "notify.inapp", params: { title: "Т", href: "/" } }],
  });
  assert.equal(wrongTriggerField.ok, false);
  assert.match(wrongTriggerField.errors.join(" "), /conditions\[0\]\.field/);

  const badOp = validRule();
  badOp.conditions = [{ field: "percent", op: "regex", value: ".*" }];
  const opCheck = validateRule(badOp);
  assert.equal(opCheck.ok, false);
  assert.match(opCheck.errors.join(" "), /conditions\[0\]\.op/);

  const badIn = validRule();
  badIn.conditions = [{ field: "percent", op: "in", value: "not-array" }];
  assert.equal(validateRule(badIn).ok, false);
});

test("6. шаблоны: href вне списка и плейсхолдер вне словаря фактов → 422-ошибка", () => {
  const badHref = validRule();
  badHref.actions = [
    { type: "notify.inapp", params: { title: "Тест", href: "https://evil.example/steal" } },
  ];
  const hrefCheck = validateRule(badHref);
  assert.equal(hrefCheck.ok, false);
  assert.match(hrefCheck.errors.join(" "), /href/);

  const badVar = validRule();
  badVar.actions = [
    { type: "notify.inapp", params: { title: "Секрет: {owner_secret}", href: "/" } },
  ];
  const varCheck = validateRule(badVar);
  assert.equal(varCheck.ok, false);
  assert.match(varCheck.errors.join(" "), /неизвестная переменная \{owner_secret\}/);
});

test("7. параметры триггера, title, max_runs_per_day и scope проверяются", () => {
  const badAt = validateRule({
    title: "Утро",
    trigger: { code: "time.daily_at", params: { at: "25:99" } },
    actions: [{ type: "notify.inapp", params: { title: "Т", href: "/" } }],
  });
  assert.equal(badAt.ok, false);
  assert.match(badAt.errors.join(" "), /params\.at/);

  const badDays = validateRule({
    title: "Утро",
    trigger: { code: "time.daily_at", params: { at: "09:00", days: [0, 8] } },
    actions: [{ type: "notify.inapp", params: { title: "Т", href: "/" } }],
  });
  assert.equal(badDays.ok, false);
  assert.match(badDays.errors.join(" "), /params\.days/);

  const badMin = validRule();
  badMin.trigger = { code: "event.test_attempt_completed", params: { min_questions: 0 } };
  assert.equal(validateRule(badMin).ok, false);

  const longTitle = validRule();
  longTitle.title = "x".repeat(121);
  assert.equal(validateRule(longTitle).ok, false);

  const badMax = validRule();
  badMax.max_runs_per_day = 201;
  assert.equal(validateRule(badMax).ok, false);

  const badScope = validRule();
  badScope.scope = { kind: "group:not-a-uuid" };
  assert.equal(validateRule(badScope).ok, false);

  const okScope = validRule();
  okScope.scope = { kind: "student:22222222-2222-4222-8222-222222222222" };
  assert.equal(validateRule(okScope).ok, true);
});

test("8. srs.create_card: границы max_cards, tag и шаблоны front/back", () => {
  const card = validRule();
  card.actions = [
    {
      type: "srs.create_card",
      params: { front: "Почему {percent}%?", back: "Ошибка: {score}", tag: "normal_anatomy", max_cards: 3 },
    },
  ];
  const okCheck = validateRule(card);
  assert.equal(okCheck.ok, true, JSON.stringify(okCheck.errors || []));
  assert.equal(okCheck.value.actions[0].params.max_cards, 3);
  assert.equal(okCheck.value.actions[0].params.tag, "normal_anatomy");

  const tooMany = validRule();
  tooMany.actions = [
    { type: "srs.create_card", params: { front: "A", back: "B", max_cards: 4 } },
  ];
  assert.equal(validateRule(tooMany).ok, false);

  const badTag = validRule();
  badTag.actions = [
    { type: "srs.create_card", params: { front: "A", back: "B", tag: "Предмет!" } },
  ];
  assert.equal(validateRule(badTag).ok, false);
});

test("9. evaluateConditions: все 6 операторов", () => {
  const facts = { percent: 60, score: 6, max_score: 10, weekday: 2, date: "2026-12-22", tags: ["a", "b"] };
  assert.equal(evaluateConditions([{ field: "percent", op: "eq", value: 60 }], facts), true);
  assert.equal(evaluateConditions([{ field: "percent", op: "ne", value: 60 }], facts), false);
  assert.equal(evaluateConditions([{ field: "percent", op: "gte", value: 60 }], facts), true);
  assert.equal(evaluateConditions([{ field: "percent", op: "lte", value: 59 }], facts), false);
  assert.equal(evaluateConditions([{ field: "weekday", op: "in", value: [1, 2, 3] }], facts), true);
  assert.equal(evaluateConditions([{ field: "weekday", op: "in", value: [4, 5] }], facts), false);
  assert.equal(evaluateConditions([{ field: "date", op: "contains", value: "2026-12" }], facts), true);
  assert.equal(evaluateConditions([{ field: "tags", op: "contains", value: "b" }], facts), true);
  assert.equal(evaluateConditions([{ field: "tags", op: "contains", value: "z" }], facts), false);
  // Несколько условий — логическое И.
  assert.equal(
    evaluateConditions(
      [
        { field: "percent", op: "lte", value: 60 },
        { field: "max_score", op: "gte", value: 10 },
      ],
      facts,
    ),
    true,
  );
  assert.equal(
    evaluateConditions(
      [
        { field: "percent", op: "lte", value: 60 },
        { field: "max_score", op: "gte", value: 20 },
      ],
      facts,
    ),
    false,
  );
});

test("10. evaluateConditions: пустые условия — true; неизвестное/отсутствующее — false (fail-closed)", () => {
  assert.equal(evaluateConditions([], {}), true);
  assert.equal(evaluateConditions(undefined, {}), true);
  assert.equal(evaluateConditions([{ field: "percent", op: "lte", value: 60 }], {}), false);
  assert.equal(evaluateConditions([{ field: "percent", op: "regex", value: ".*" }], { percent: 10 }), false);
  assert.equal(evaluateConditions([{ field: "percent", op: "lte", value: "abc" }], { percent: 10 }), false);
});

test("11. dedupeKey и день по Владивостоку: меняется по дню, объекту и правилу", () => {
  const rule = "11111111-1111-4111-8111-111111111111";
  const base = dedupeKey(rule, "event.test_attempt_completed", "attempt:a1", "2026-12-22");
  assert.equal(base, "rule 11111111-1111-4111-8111-111111111111:event.test_attempt_completed:attempt:a1:2026-12-22");
  assert.notEqual(base, dedupeKey(rule, "event.test_attempt_completed", "attempt:a1", "2026-12-23"));
  assert.notEqual(base, dedupeKey(rule, "event.test_attempt_completed", "attempt:a2", "2026-12-22"));
  assert.notEqual(base, dedupeKey("22222222-2222-4222-8222-222222222222", "event.test_attempt_completed", "attempt:a1", "2026-12-22"));

  // 2026-12-21 15:30 UTC = 2026-12-22 01:30 во Владивостоке (+10).
  assert.equal(localDateVladivostok("2026-12-21T15:30:00Z"), "2026-12-22");
  assert.equal(localDateVladivostok("2026-12-21T13:59:00Z"), "2026-12-21");
  assert.equal(localTimeVladivostok("2026-12-22T00:10:00Z"), "10:10");
  assert.equal(localWeekdayVladivostok("2026-12-22T00:10:00Z"), 2); // вторник
  const day = vladivostokDay("2026-12-22T00:10:00Z");
  assert.equal(day.date, "2026-12-22");
  assert.equal(day.startIso, "2026-12-21T14:00:00.000Z");
  assert.equal(day.endIso, "2026-12-22T14:00:00.000Z");
  assert.equal(dedupeKey(rule, "time.daily_at", "2026-12-22", localDateVladivostok("2026-12-21T15:30:00Z")).endsWith(":2026-12-22"), true);
});

test("12. pickRulesForTrigger и buildFacts: только свой код и только поля белого списка", () => {
  const rules = [
    { id: "r1", trigger: { code: "time.daily_at", params: { at: "09:00" } } },
    { id: "r2", trigger: { code: "event.test_attempt_completed", params: {} } },
    { id: "r3", trigger: { code: "event.question_checked", params: {} } },
    { id: "r4" },
  ];
  assert.deepEqual(pickRulesForTrigger(rules, "time.daily_at").map((r) => r.id), ["r1"]);
  assert.deepEqual(pickRulesForTrigger(rules, "event.test_attempt_completed").map((r) => r.id), ["r2"]);
  assert.deepEqual(pickRulesForTrigger(rules, "event.question_checked"), [], "выключенный код не подхватывается");
  assert.deepEqual(pickRulesForTrigger(rules, "unknown"), []);
  assert.deepEqual(pickRulesForTrigger(null, "time.daily_at"), []);

  const eventFacts = buildFacts("event.test_attempt_completed", {
    payload: { percent: 60, score: 6, max_score: 10, secret: "не факт" },
  });
  assert.deepEqual(eventFacts, { percent: 60, score: 6, max_score: 10 });

  const timeFacts = buildFacts("time.daily_at", { now: "2026-12-22T00:10:00Z" });
  assert.deepEqual(timeFacts, { weekday: 2, date: "2026-12-22" });
  assert.deepEqual(buildFacts("unknown", { percent: 1 }), {});
});

test("13. planActions и renderTemplate: подстановка фактов, лимит карточек, без записи", () => {
  const rule = {
    actions: [
      { type: "notify.inapp", params: { title: "Тест {percent}%", body: "Балл {score}", href: "/tests" } },
      { type: "srs.create_card", params: { front: "Почему {percent}?", back: "Мало", max_cards: 2 } },
    ],
  };
  const facts = { percent: 40, score: 4, max_score: 10 };
  const planned = planActions(rule, facts, {});
  assert.equal(planned[0].type, "notify.inapp");
  assert.equal(planned[0].params.title, "Тест 40%");
  assert.equal(planned[0].params.body, "Балл 4");
  assert.equal(planned[0].params.href, "/tests");
  assert.equal(planned[1].type, "srs.create_card");
  assert.equal(planned[1].params.front, "Почему 40?");
  assert.equal(planned[1].params.max_cards, 2);

  const limited = planActions(rule, facts, { srsCardsLeft: 0 });
  assert.equal(limited[1].skipped, "srs_card_limit");
  const partial = planActions(rule, facts, { srsCardsLeft: 1 });
  assert.equal(partial[1].params.max_cards, 1);

  assert.equal(renderTemplate("Дата {date}, нет {missing}", { date: "2026-12-22" }), "Дата 2026-12-22, нет ");
});

test("14. isMissingTableError распознаёт 42P01/PGRST205, но не прочие ошибки", () => {
  assert.equal(isMissingTableError({ code: "42P01", message: 'relation "public.automation_rules" does not exist' }), true);
  assert.equal(isMissingTableError({ code: "PGRST205", message: "Could not find the table 'public.automation_rules'" }), true);
  assert.equal(isMissingTableError({ code: "23505", message: "duplicate key" }), false);
  assert.equal(isMissingTableError(new Error("boom")), false);
  assert.equal(isMissingTableError(null), false);
});
