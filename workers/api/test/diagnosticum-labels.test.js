/**
 * Режим «Подписи (выбор)»: разбор легенды, сборка задания и ключ ответа.
 *
 * Тесты чистые: ни Supabase, ни Hono. Парсер обязан понимать форматы, которые
 * реально встречаются в кафедральных docx («А – », «Б-  », «1. », «2) »), и не
 * принимать служебные строки препаратов за легенду.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  LEGEND_MIN_SLOTS,
  buildLabelsQuestion,
  labelsAvailable,
  parseLegend,
} from "../src/routes/diagnosticum/labels.ts";
import { attemptImageVariant } from "../src/routes/diagnosticum/image-variant.ts";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

/** Детерминированный ГПСЧ: сборка не зависит от Math.random. */
function seeded(seed = 7) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

function card(id, captions, extra = {}) {
  return {
    id,
    mode_set: extra.mode_set ?? "electronogram",
    preparation: {
      name: extra.name ?? `Карточка ${id}`,
      imageUrl: extra.imageUrl ?? `https://example.test/${id}.jpg`,
      captions,
      ...(extra.preparation ?? {}),
    },
  };
}

test("парсер легенды: «А – », «А — », «А. », «1. », «1) », «1 – », «Б-  »", () => {
  const slots = parseLegend([
    "А – поперечный срез на уровне аксонемы",
    "Б-  поперечный срез на уровне базального тельца.",
    "В. ресничка",
    "1. Плазмолемма",
    "2) Микротрубочки",
    "3 – Центральная пара",
    "4 — Дуплеты",
  ]);
  assert.deepEqual(
    slots.map((slot) => [slot.key, slot.kind]),
    [
      ["А", "letter"],
      ["Б", "letter"],
      ["В", "letter"],
      ["1", "num"],
      ["2", "num"],
      ["3", "num"],
      ["4", "num"],
    ],
  );
  assert.equal(slots[0].text, "поперечный срез на уровне аксонемы");
  // Хвостовая точка подписи не входит в текст варианта.
  assert.equal(slots[1].text, "поперечный срез на уровне базального тельца");
  assert.equal(slots[3].text, "Плазмолемма");
});

test("парсер легенды: служебное, пустое, повторы ключей и список без маркеров", () => {
  assert.deepEqual(parseLegend([]), []);
  assert.deepEqual(parseLegend(undefined), []);
  assert.deepEqual(
    parseLegend([
      "Окраска: гематоксилин, эозин",
      "Дополнительный снимок",
      "",
      "   ",
      "А – альвеола",
      "А – дубль ключа",
      "просто название без маркера",
      "ещё одна строка без маркера",
    ]),
    [{ key: "А", kind: "letter", text: "альвеола" }],
  );
});

test("режим недоступен, если в легенде меньше двух слотов", () => {
  const thin = card("thin", ["Окраска: гематоксилин", "Дополнительный снимок"]);
  const oneSlot = card("one", ["А – альвеола"]);
  assert.equal(LEGEND_MIN_SLOTS, 2);
  assert.equal(labelsAvailable([thin, oneSlot]), false);
  assert.equal(buildLabelsQuestion([thin, oneSlot]), null);
});

test("задание: по пункту на слот, варианты — настоящие подписи, ключ на сервере", () => {
  const target = card("em-1", ["А – альвеола", "Б – капилляр"]);
  const other = card("em-2", ["1. эритроцит", "2. эндотелий"]);
  const built = buildLabelsQuestion([target, other], seeded(11));

  assert.ok(built);
  const { question, answers, guideKey } = built;
  assert.equal(question.image_card_id, "em-1");
  assert.equal(guideKey, "labels:em-1");
  assert.equal(question.parts.length, 2);
  assert.deepEqual(
    question.parts.map((part) => part.id),
    ["label-А", "label-Б"],
  );
  assert.equal(question.parts[0].title, "Что обозначено буквой А");
  assert.equal(question.parts.every((part) => part.kind === "single"), true);

  // Все обязательные варианты — реальные подписи двух карточек банка.
  const real = new Set(["альвеола", "капилляр", "эритроцит", "эндотелий"]);
  for (const part of question.parts) {
    assert.ok(part.options.length >= 4, `у пункта ${part.id} меньше 4 вариантов`);
    for (const option of part.options) {
      assert.ok(real.has(option.label), `выдуманный вариант: ${option.label}`);
    }
  }

  // Ключ: правильный id указывает на текст слота, explanation — вся легенда.
  for (const [index, expected] of ["альвеола", "капилляр"].entries()) {
    const part = question.parts[index];
    const key = answers.parts[part.id];
    const correct = part.options.filter((option) => key.correct.includes(option.id));
    assert.deepEqual(correct.map((option) => option.label), [expected]);
    assert.equal(key.explanation, "А — альвеола\nБ — капилляр");
  }
});

test("добивка вариантов берёт подписи из других карточек того же банка", () => {
  // У цели всего два слота: до четырёх вариантов не хватает двух подписей.
  const target = card("em-1", ["А – альвеола", "Б – капилляр"]);
  const others = [
    card("em-2", ["1. эритроцит", "2. эндотелий"]),
    card("em-3", ["1. лизосома"]),
  ];
  const built = buildLabelsQuestion([target, ...others], seeded(3));
  assert.ok(built);
  const labels = built.question.parts[0].options.map((option) => option.label);
  assert.equal(labels.length, 4);
  assert.ok(labels.includes("эритроцит") || labels.includes("эндотелий") || labels.includes("лизосома"));
});

test("карточка без легенды не выбирается, даже если она первая в банке", () => {
  const noLegend = card("prep-1", ["Окраска: гематоксилин, эозин"], { mode_set: "preparation" });
  const legend = card("em-1", ["А – альвеола", "Б – капилляр"]);
  for (let seed = 1; seed <= 20; seed += 1) {
    const built = buildLabelsQuestion([noLegend, legend], seeded(seed));
    assert.ok(built);
    assert.equal(built.question.image_card_id, "em-1");
  }
});

test("снимок: до ответа чистый, после ответа подписанный", () => {
  assert.equal(attemptImageVariant(null), "clean");
  assert.equal(attemptImageVariant(undefined), "clean");
  assert.equal(attemptImageVariant("2026-12-03T10:00:00.000Z"), null);
});

test("маршрут картинки: чистая версия до ответа, подписанная после", async () => {
  const route = await source("../src/routes/diagnosticum/attempt-image.ts");
  assert.match(route, /attemptImageVariant\(loaded\.row\.answered_at\)/);
  assert.match(route, /target\.searchParams\.set\("variant", variant\)/);
  assert.match(route, /"private, no-store"/);
  // Апстрим уважает явную пометку об отсутствии чистого скана.
  const image = await source("../src/routes/trainers/03-image.ts");
  assert.match(image, /prep\?\.has_clean_image !== false/);
});

test("режим labels включён в маршруты, обзор и запись попытки", async () => {
  const route = await source("../src/routes/diagnosticum/index.ts");
  assert.match(route, /mode === "labels"/);
  assert.match(route, /buildLabelsQuestion\(bank\.cards\)/);
  assert.match(route, /question: publicQuestion\(labels\.question\)/);
  assert.match(route, /startLabelsAttempt\(c\.get\("supabase"\), c\.get\("user"\)\.id, labels\)/);
  // Ключ ответа не уходит в ответ старта.
  const start = route.slice(route.indexOf('diagnosticum.post("/start"'), route.indexOf('diagnosticum.route("/"'));
  const response = start.slice(start.lastIndexOf("return c.json("));
  assert.ok(!/answers\s*:/.test(response), "ответ старта не должен содержать ключ ответа");
  assert.ok(!response.includes("image_card_id"));

  const model = await source("../src/routes/diagnosticum/model.ts");
  assert.match(model, /"labels"/);
  assert.match(model, /value === "labels"/, "у режима подписей нет подсказок");

  const shared = await source("../src/routes/diagnosticum/shared.ts");
  assert.match(shared, /labels: "Подписи \(выбор\)"/);

  // У подписей нет методички: клиент не получает `labels:<cardId>` и не зовёт
  // панель методички, которая ответила бы 404.
  // Форма ответа вынесена в answer-payload.ts (бюджет файла маршрута).
  const payload = await source("../src/routes/diagnosticum/answer-payload.ts");
  assert.match(payload, /attempt\.guide_key\.replace\(\/\^labels:\.\*\$\/u, ""\)/);
});
