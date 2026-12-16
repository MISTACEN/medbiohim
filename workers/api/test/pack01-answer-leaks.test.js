/**
 * Пак 1 (критично): утечки эталонов диагностикума и открытых вопросов.
 *
 * Проверяет поведение чистых сборщиков и контракт исходников:
 *   1) экзаменационная серия не отдаёт ключ/идентификаторы до ответа и до finish;
 *   2) id вариантов комплексного задания — только позиция `a1…aN`, без
 *      ключа методички и без префикса правильности;
 *   3) эталон открытого вопроса не попадает в вопрос до сдачи попытки;
 *   4) миграции-черновики закрывают прямые PostgREST-гранты.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";

// TS-модули воркера местами импортируют без расширения (как в tsc): добавляем .ts.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through */
      }
    }
    return nextResolve(specifier, context);
  },
});
test.after(() => hooks.deregister());

import { buildQuestion, buildElectronogramQuestion } from "../src/routes/diagnosticum/model.ts";
import { buildModeQuestion } from "../src/routes/diagnosticum/model-questions.ts";
import { publicQuestion } from "../src/routes/diagnosticum/shared.ts";
import { sealOptions } from "../src/routes/diagnosticum/model-base.ts";
import { answerPayload } from "../src/routes/diagnosticum/answer-payload.ts";
import { normalizeQuestion, publicOptions } from "../../../integrations/cloudflare-api/src/question-format.js";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

const titles = {
  "hyaline-cartilage-matrix": "Однородная базофильная матрица",
  "chondrocyte-isogenous-group": "Изогенные группы хондроцитов",
  perichondrium: "Надхрящница",
};

const guide = {
  key: "hyaline-cartilage",
  name: "Гиалиновый хрящ",
  system: "Опорные ткани",
  section: "Соединительные ткани",
  structures: Object.keys(titles),
  features: ["Однородная базофильная матрица", "Хондроциты в изогенных группах"],
  mistakes: [
    "Матрица базофильная и однородная",
    "Хондроциты собраны в изогенные группы",
    "По периферии видна надхрящница",
  ],
  differential: ["Отличие от эластического хряща — волокна в матрице"],
};

const others = [
  {
    key: "elastic-cartilage",
    name: "Эластический хрящ",
    system: "Опорные ткани",
    section: "Соединительные ткани",
    structures: ["elastic-fibers", "chondrocytes"],
    features: ["Волокна в матрице"],
    mistakes: ["Матрица содержит эластические волокна", "Хондроциты лежат поодиночке"],
  },
  {
    key: "bone",
    name: "Кость",
    system: "Опорные ткани",
    section: "Соединительные ткани",
    structures: ["osteon"],
    features: ["Остеоны"],
    mistakes: ["Остеоны с центральным каналом", "Лакуны с остеоцитами"],
  },
  {
    key: "blood",
    name: "Кровь",
    system: "Опорные ткани",
    section: "Соединительные ткани",
    structures: ["erythrocytes"],
    features: ["Эритроциты"],
    mistakes: ["Безъядерные эритроциты", "Лейкоциты разной зернистости"],
  },
];

function seeded(seed) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

const build = (mode, seed = 7) =>
  buildModeQuestion({
    guide,
    mode,
    others,
    sameSection: others,
    distractorPool: others,
    title: (slug) => titles[slug] ?? slug,
    random: seeded(seed),
    base: { image_card_id: "secret-card-id" },
  });

test("1. экзаменационная серия: эталон и id карточки не уходят в браузер до finish", async () => {
  const { sessionRestorePayload } = await import("../src/routes/diagnosticum/session-restore.ts");
  const built = build("exam");
  assert.ok(built, "экзаменационное задание собирается");
  // В строке попытки ключ остаётся на сервере (sanity: сериал собирается верно).
  assert.ok(built.answers.parts.preparation.correct.length === 1);
  assert.match(built.answers.parts.preparation.explanation, /матриц|хрящ/i);

  const shown = publicQuestion(built.question);
  assert.equal("image_card_id" in shown, false, "id карточки (ответ через /trainers/feed/:id) скрыт");
  const wire = JSON.stringify(shown);
  assert.ok(!wire.includes("secret-card-id"), "в публичном вопросе нет id карточки");
  assert.ok(!wire.includes("hyaline-cartilage"), "в публичном вопросе нет ключа методички");
  assert.ok(!wire.includes("правильный") && !wire.includes("correct"), "в публичном вопросе нет флага правильности");
  // У вариантов только id-позиция и подпись.
  for (const option of shown.parts[0].options) {
    assert.deepEqual(Object.keys(option).sort(), ["id", "label"]);
    assert.match(option.id, /^a\d+$/);
  }

  // Ответ экзамена: только балл, без разбора и названия препарата.
  const payload = answerPayload(
    { mode: "exam", guide_key: "hyaline-cartilage", section: "Соединительные ткани", hints_used: 0 },
    { correct: true, score: 100, parts: [{ part_id: "preparation", correct: true, missing: [], extra: [], explanation: "Гиалиновый хрящ" }] },
    { outcomes: {}, debug: {} },
  );
  assert.deepEqual(payload, { correct: true, score: 100, hints_used: 0, exam: true });
  assert.ok(!JSON.stringify(payload).includes("хрящ"));

  // Восстановление in_progress: ни ключа, ни answers, ни id карточки.
  const live = sessionRestorePayload(
    { id: "s1", mode: "exam", section: "", timer_sec: 300, status: "in_progress", created_at: new Date().toISOString() },
    [{
      id: "a1",
      session_index: 0,
      guide_key: "hyaline-cartilage",
      section: "",
      question: built.question,
      answers: { parts: built.answers.parts },
      feedback: null,
      correct: null,
      score: null,
      answered_at: null,
    }],
  );
  const liveWire = JSON.stringify(live);
  assert.ok(!liveWire.includes("hyaline-cartilage"), "in_progress не отдаёт guide_key");
  assert.ok(!liveWire.includes("secret-card-id"), "in_progress не отдаёт image_card_id");
  assert.ok(!liveWire.includes("chondrocyte"), "in_progress не отдаёт ключ ответа");

  // После finish разбор доступен.
  const done = sessionRestorePayload(
    { id: "s1", mode: "exam", status: "finished", score: 100, correct_count: 1, total_count: 1 },
    [{
      id: "a1",
      session_index: 0,
      guide_key: "hyaline-cartilage",
      section: "",
      question: built.question,
      answers: { parts: built.answers.parts },
      feedback: { parts_correct: { preparation: true } },
      correct: true,
      score: 100,
      answered_at: new Date().toISOString(),
    }],
  );
  assert.equal(done.items.length, 1);
  assert.equal(done.items[0].answers.preparation.correct.length, 1, "после завершения эталон — часть разбора");
});

test("2. комплексное задание: id вариантов — позиция, а не ключ/правильность", () => {
  for (const seed of [1, 2, 3, 5, 8, 13, 21, 34]) {
    const built = build("complex", seed);
    assert.ok(built && built.question.parts.length >= 2, "комплекс собирает несколько осей");
    const correctIds = new Map();
    for (const [partId, key] of Object.entries(built.answers.parts)) {
      correctIds.set(partId, new Set(key.correct));
    }
    const allIds = [];
    for (const part of built.question.parts) {
      const ids = part.options.map((option) => option.id);
      allIds.push(...ids);
      assert.equal(new Set(ids).size, ids.length, `${part.id}: id вариантов уникальны`);
      for (const id of ids) {
        assert.match(id, /^a[1-9]\d*$/, `${part.id}: id «${id}» должен быть позиционным aN`);
      }
      for (const flag of ["correct", "is_correct", "isCorrect"]) {
        for (const option of part.options) assert.equal(option[flag], undefined, `вариант не несёт ${flag}`);
      }
      // Правильные id существуют среди вариантов и не выдаются формой id.
      const right = correctIds.get(part.id) ?? new Set();
      assert.ok(right.size >= 1, `${part.id}: в ключе есть верные варианты`);
      for (const id of right) assert.ok(ids.includes(id), `${part.id}: верный id есть среди вариантов`);
      const partWire = JSON.stringify({ id: part.id, kind: part.kind, title: part.title, options: part.options });
      assert.ok(!partWire.includes("hyaline-cartilage"), "ключ методички не попадает в вопрос");
      assert.ok(!/"(f0|x0)/.test(partWire), "старые префиксы правильности f0/x0 не возвращаются");
    }
  }

  // Позиция верного варианта в «препарат» меняется от перемешивания: a1 не всегда верный.
  const correctPositions = new Set();
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const built = build("identify", seed);
    const part = built.question.parts.find((item) => item.id === "preparation");
    const firstCorrect = built.answers.parts.preparation.correct[0];
    correctPositions.add(part.options.findIndex((option) => option.id === firstCorrect));
  }
  assert.ok(correctPositions.size > 1, "правильный вариант не закреплён на одной позиции");

  // Электронограммы: id вариантов тоже позиционные, а не id карточки/префикс em:.
  const emCards = [1, 2, 3, 4, 5].map((index) => ({
    id: `em-card-${index}`,
    mode_set: "electronogram",
    is_published: true,
    preparation: { name: `Структура ${index}`, imagePath: `electronograms/images/st${index}.png` },
  }));
  const em = buildElectronogramQuestion(emCards, seeded(9));
  assert.ok(em);
  for (const option of em.question.parts[0].options) {
    assert.match(option.id, /^a\d+$/);
    assert.ok(!option.id.startsWith("em:"));
  }
  assert.ok(!JSON.stringify(publicQuestion(em.question)).includes("em-card-"));

  // Сам примитив sealOptions всегда даёт a1…aN.
  const sealed = sealOptions([{ label: "x", correct: true }, { label: "y", correct: false }], seeded(3));
  assert.deepEqual(sealed.options.map((option) => option.id), ["a1", "a2"]);
  assert.equal(sealed.correct.length, 1);
});

test("3. открытые вопросы: эталон не попадает в карточку теста до сдачи", async () => {
  // Поведение нормализатора: без reveal у вариантов нет флагов correct,
  // а у открытого вопроса эталон живёт в answer/answer_display и наружу не идёт.
  const mcq = normalizeQuestion({
    type: "mcq",
    text: "Выбери верное",
    options: [{ label: "Альфа", correct: true }, { label: "Бета", correct: false }],
    answer: "Альфа",
  });
  const hiddenOptions = publicOptions(mcq, false);
  for (const option of hiddenOptions) {
    assert.equal(option.correct, undefined, "без reveal флаг correct скрыт");
    assert.deepEqual(Object.keys(option).sort(), ["key", "label"]);
  }
  const open = normalizeQuestion({ type: "short_answer", text: "Назови фермент", answer: "Амилаза", options: [] });
  assert.equal(open.answer, "Амилаза", "эталон остаётся на сервере для проверки");
  assert.deepEqual(publicOptions(open, false), []);

  // Контракт маршрута тестов: эталон/объяснение добавляются только под revealAnswers,
  // а критерии проверки (answer_pattern/solution_steps) в карточку не попадают вовсе.
  const banks = await source("../src/routes/tests/03-banks.ts");
  assert.match(banks, /if \(revealAnswers\) \{/);
  const revealBlock = banks.slice(banks.indexOf("if (revealAnswers) {"));
  assert.match(revealBlock, /item\.answer = normalized\.answer/);
  assert.ok(!/answer_pattern|solution_steps/.test(banks), "критерии проверки не отдаются в карточке теста");
  assert.match(banks, /mayRevealTestAnswers\(db, user\.id, id, bankView\)/);

  const catalog = await source("../src/routes/tests/01-catalog.ts");
  assert.ok(!/answer_pattern|solution_steps/.test(catalog));
  assert.ok(!/question_snapshot/.test(catalog));

  // Миграция-черновик закрывает прямой PostgREST-доступ к эталонам открытых вопросов.
  const sql = await source("../../../database/migrations/20261216140200_questions_open_answer_grants.sql");
  assert.match(sql, /revoke select, insert, update, delete, truncate, references, trigger\s+on public\.questions from anon/i);
  assert.match(sql, /grant select \(/i);
  const grantColumns = sql.slice(sql.indexOf("grant select ("), sql.indexOf(") on public.questions to authenticated"));
  for (const column of ["answer", "options", "explanation", "answer_pattern", "solution_steps"]) {
    assert.ok(!new RegExp(`\\b${column}\\b`).test(grantColumns), `колонка ${column} не входит в безопасный грант`);
  }
});

test("4. миграция Пак 1: закрыты резервная таблица и чувствительные колонки попыток", async () => {
  const sql = await source("../../../database/migrations/20261216140000_diagnosticum_answer_leak_guard.sql");
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on public\.diagnosticum_feedback_backup_20261205 from anon, authenticated/i);
  const selectGrant = sql.slice(sql.indexOf("grant select ("), sql.indexOf(") on public.diagnosticum_attempts to authenticated"));
  for (const column of ["guide_key", "card_id", "question", "answers", "feedback"]) {
    assert.ok(!new RegExp(`\\b${column}\\b`).test(selectGrant), `колонка ${column} не выдаётся на чтение`);
  }
  const insertGrant = sql.slice(sql.indexOf("grant insert ("), sql.indexOf(") on public.diagnosticum_attempts to authenticated"));
  for (const column of ["correct", "score", "feedback", "hints", "hints_used", "answered_at"]) {
    assert.ok(!new RegExp(`\\b${column}\\b`).test(insertGrant), `колонка ${column} не пишется клиентом`);
  }

  // Код после правки: /mistakes идёт сервис-клиентом с фильтром user_id,
  // /stats не читает guide_key.
  const mistakes = await source("../src/routes/diagnosticum/mistakes.ts");
  assert.match(mistakes, /createServiceClient\(c\.env\)/);
  assert.match(mistakes, /\.eq\("user_id", c\.get\("user"\)\.id\)/);
  assert.match(mistakes, /mistakes\.get\("\/mistakes", requireAuth/);
  const stats = await source("../src/routes/diagnosticum/session-stats.ts");
  assert.ok(!/select\("mode,section,guide_key/.test(stats));
  assert.match(stats, /\.select\("mode,section,correct,score,hints_used"\)/);
});
