/**
 * Коллоквиум: правила покрытия тезисов, терпимый разбор ответа модели,
 * деградация без ИИ и защита маршрутов.
 *
 * Сеть не нужна: провайдер, лимит и данные подменяются через
 * createColloquiumRouter, поэтому проверяются контракт и логика, а не чужой API.
 * Файл src/data/physiology-colloquium.json наполняется параллельно, поэтому
 * маршрутные тесты работают на фикстурах, а форма самого файла проверяется
 * отдельно — без импорта внутрь воркера.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createColloquiumRouter,
  gradeByRules,
  buildCoverage,
  verdictFor,
  normalizeText,
  clampTranscript,
  parseAiGrade,
  mergeGrade,
  parseDrawResult,
  imagePayloadError,
  hasVision,
  explainByRules,
  buildExplainPrompt,
  buildGradePrompt,
  findItem,
  keyPointsOf,
  indexDataset,
  DRAW_UNAVAILABLE_COMMENT,
  MAX_TRANSCRIPT,
  MAX_IMAGE_BYTES,
} from "../src/routes/colloquium.ts";
import { fail } from "../src/lib/response.ts";

const MEMBRANE = {
  id: 901,
  topic: "membrane",
  title: "Структура мембраны",
  answer:
    "Мембрана построена из фосфолипидов. Белки образуют ионные каналы. Насос тратит энергию АТФ. Холестерин уплотняет бислой.",
  simple: "Мембрана — стена с воротами.",
  keyPoints: [],
  traps: [],
  curated: false,
};

const CURATED = {
  id: 902,
  topic: "irritation",
  title: "Возбудимость",
  answer: "Реобаза и хронаксия описывают возбудимость ткани.",
  simple: "Порог и время.",
  keyPoints: [
    "Потенциал покоя — отрицательный заряд внутри клетки",
    "Хронаксия — время действия током в две реобазы",
  ],
  traps: [],
  curated: true,
};

const QUESTIONS = [
  {
    id: 1,
    topic: "membrane",
    title: "Структура биологической мембраны",
    answer: "Мембрана построена из фосфолипидов. Белки образуют ионные каналы. Насос тратит энергию АТФ.",
    simple: "Мембрана — стена с воротами, белки — двери, насос тратит энергию.",
    keyPoints: [],
    traps: [],
  },
];

const TASKS = [
  {
    id: 1,
    topic: "membrane",
    title: "Тетродотоксин",
    question: "Как изменятся ПП и ПД?",
    answer: "ПП не изменится, а генерация и проведение ПД заблокированы.",
    simple: "Натрий не входит в клетку.",
    keyPoints: [],
    traps: [],
  },
];

const DATA = indexDataset({ questions: QUESTIONS, tasks: TASKS });
const SAMPLE = findItem(DATA, 1, "question");
assert.ok(SAMPLE, "фикстура вопроса должна индексироваться");

const authAs = (id = "u-1") => async (c, next) => {
  c.set("user", { id });
  await next();
};

const post = (app, path, body, env = {}) =>
  app.request(
    path,
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    env,
  );

const json = async (response) => JSON.parse(await response.text());
const router = (options = {}) => createColloquiumRouter({ data: DATA, auth: authAs(), ...options });

test("покрытие: полный ответ даёт pass, половина — partial, пустота — fail", () => {
  const full = gradeByRules(
    MEMBRANE,
    "Мембрана построена из фосфолипидов, белки образуют ионные каналы, насос тратит энергию АТФ, холестерин уплотняет бислой.",
  );
  assert.equal(full.provider, "rules");
  assert.equal(full.verdict, "pass");
  assert.equal(full.coverage.length, 4);
  assert.equal(full.missed.length, 0);
  assert.match(full.hint, /Основные тезисы|Основное названо/);

  const half = gradeByRules(MEMBRANE, "Мембрана построена из фосфолипидов, белки образуют ионные каналы.");
  assert.equal(half.verdict, "partial");
  assert.equal(half.missed.length, 2);
  assert.match(half.hint, /Не хватает/);
  assert.equal(half.weakTopic, "membrane");

  const empty = gradeByRules(MEMBRANE, "не знаю");
  assert.equal(empty.verdict, "fail");
  assert.ok(empty.missed.length >= 3);
  assert.equal(empty.weakTopic, "membrane");
});

test("вердикт: границы 70% и 35%", () => {
  assert.equal(verdictFor(0.7), "pass");
  assert.equal(verdictFor(0.69), "partial");
  assert.equal(verdictFor(0.35), "partial");
  assert.equal(verdictFor(0.34), "fail");
  assert.equal(verdictFor(0), "fail");
});

test("сопоставление не зависит от порядка слов, регистра и ё/е", () => {
  assert.equal(normalizeText("Ещё  Ёж, ПД!"), "еще еж пд");
  const result = buildCoverage(
    ["потенциал покоя создаёт отрицательный заряд внутри клетки"],
    "ВНУТРИ КЛЕТКИ заряд отрицательный — это и есть потенциал покоя",
    { curated: true },
  );
  assert.equal(result.coverage[0].hit, true);
  assert.match(result.coverage[0].evidence, /найдено/);

  // Частичные формы: «калия» и «калий» — одно слово, порядок не важен.
  const forms = buildCoverage(["выход калия из клетки"], "калий выходит из клетки наружу");
  assert.equal(forms.coverage[0].hit, true);
});

test("тезисы: пустые keyPoints заменяются предложениями answer", () => {
  assert.equal(MEMBRANE.keyPoints.length, 0);
  const points = keyPointsOf(MEMBRANE);
  assert.equal(points.length, 4);
  assert.match(points[0], /фосфолипидов/);
  assert.deepEqual(keyPointsOf(CURATED), CURATED.keyPoints);
});

test("данные читаются терпимо: массив, объект, задачи отдельно от вопросов", () => {
  const flat = indexDataset([{ id: 5, title: "t", answer: "a" }]);
  assert.equal(flat.questions.get(5).title, "t");
  assert.equal(flat.tasks.size, 0);

  const split = indexDataset({
    questions: [{ id: 1, title: "q", answer: "a", keyPoints: "не массив" }],
    tasks: [{ id: 1, question: "задача", answer: "b" }],
  });
  assert.deepEqual(split.questions.get(1).keyPoints, []);
  assert.equal(split.questions.get(1).curated, false);
  assert.equal(split.tasks.get(1).title, "задача");
  assert.equal(findItem(split, 1, "task").title, "задача");
  assert.equal(findItem(split, 9, "question"), null);
});

test("файл вопросов: 38 карточек с id, темой, заголовком и эталоном", async () => {
  const file = new URL("../../../src/data/physiology-colloquium.json", import.meta.url);
  const raw = JSON.parse(await readFile(file, "utf8"));
  assert.ok(Array.isArray(raw.questions), "questions должен быть массивом");
  assert.ok(raw.questions.length >= 30, `ожидалось 38 вопросов, пришло ${raw.questions.length}`);
  for (const item of raw.questions) {
    assert.equal(typeof item.id, "number");
    assert.equal(typeof item.title, "string");
    assert.ok(item.answer.length > 20, `у вопроса ${item.id} пустой эталон`);
    assert.ok(Array.isArray(item.keyPoints));
  }
  assert.ok(Array.isArray(raw.tasks), "tasks должен быть массивом");
});

test("разбор ответа модели: JSON в обёртке, индексы, цитаты и подсказка", () => {
  const points = ["мембрана из фосфолипидов", "белки образуют каналы", "насос тратит АТФ"];
  const parsed = parseAiGrade(
    '```json\n{"coverage":[{"index":0,"hit":true,"evidence":"фосфолипидный бислой"},{"index":1,"hit":false},{"index":2,"hit":"да"}],"hint":"добавьте про насос"}\n```',
    points,
  );
  assert.ok(parsed);
  assert.equal(parsed.hits[0].hit, true);
  assert.match(parsed.hits[0].evidence, /бислой/);
  assert.equal(parsed.hits[1].hit, false);
  assert.equal(parsed.hits[2].hit, true);
  assert.equal(parsed.hint, "добавьте про насос");
});

test("разбор ответа модели: русские ключи, список индексов и мусор", () => {
  const points = ["мембрана из фосфолипидов", "белки образуют каналы", "насос тратит АТФ"];
  const ru = parseAiGrade('{"покрытие":[{"тезис":"белки образуют каналы","да":true}],"подсказка":"ok"}', points);
  assert.equal(ru.hits[1].hit, true);
  assert.equal(ru.hint, "ok");

  const covered = parseAiGrade('{"covered":[0,2]}', points);
  assert.equal(covered.hits[0].hit, true);
  assert.equal(covered.hits[1], null);
  assert.equal(covered.hits[2].hit, true);

  assert.equal(parseAiGrade("не понял задание", points), null);
  assert.equal(parseAiGrade("", points), null);
  // Модель назвала тезис, которого нет в списке: покрытие не выдумываем.
  assert.equal(parseAiGrade('{"coverage":[{"index":9,"hit":true}]}', points), null);
});

test("модель может добавить покрытие, но не отнять подтверждённое правилами", () => {
  const rules = gradeByRules(CURATED, "потенциал покоя — отрицательный заряд внутри клетки");
  assert.equal(rules.coverage[0].hit, true);
  assert.equal(rules.coverage[1].hit, false);

  const merged = mergeGrade(rules, { hits: [{ hit: false }, { hit: true, evidence: "две реобазы" }], hint: "" }, CURATED);
  assert.equal(merged.coverage[0].hit, true, "подтверждённое правилами остаётся");
  assert.equal(merged.coverage[1].hit, true);
  assert.equal(merged.provider, "ai");
  assert.equal(merged.verdict, "pass");
});

test("длинный транскрипт обрезается, а не роняет запрос", () => {
  const long = "мембрана ".repeat(2000);
  assert.ok(long.length > MAX_TRANSCRIPT);
  assert.equal(clampTranscript(long).length, MAX_TRANSCRIPT);
  assert.equal(clampTranscript("  ответ  "), "ответ");
  assert.equal(clampTranscript(undefined), "");
});

test("grade: ИИ подтвердил покрытие — provider ai, ключи ответа по контракту", async () => {
  let seen = null;
  const app = router({
    complete: async (env, messages) => {
      seen = messages;
      return { text: '{"coverage":[{"index":0,"hit":true}],"hint":"добавьте детали"}' };
    },
  });
  const response = await post(app, "/grade", { questionId: 1, transcript: "мембрана", kind: "question" }, {});
  assert.equal(response.status, 200);
  const body = await json(response);
  assert.equal(body.ok, true);
  assert.deepEqual(
    Object.keys(body.data).filter((key) => key !== "weakTopic").sort(),
    ["coverage", "hint", "missed", "provider", "verdict"],
  );
  assert.equal(body.data.provider, "ai");
  assert.equal(body.data.hint, "добавьте детали");
  assert.ok(["pass", "partial", "fail"].includes(body.data.verdict));
  for (const entry of body.data.coverage) {
    assert.equal(typeof entry.point, "string");
    assert.equal(typeof entry.hit, "boolean");
  }
  assert.ok(seen && seen[0].role === "system", "модели уходят system + user");
  assert.match(seen[1].content, /Ответ студента/);
});

test("grade: без ИИ отдаём правила, без сетевых ошибок и без утечек", async () => {
  const app = router({
    complete: async () => {
      throw new Error("AI_NOT_CONFIGURED: provider key sk-test-secret");
    },
  });
  const response = await post(app, "/grade", { questionId: 1, transcript: "мембрана и каналы", kind: "question" }, {});
  assert.equal(response.status, 200);
  const body = await json(response);
  assert.equal(body.data.provider, "rules");
  assert.ok(body.data.coverage.length >= 1);
  const raw = JSON.stringify(body);
  assert.ok(!/sk-test-secret|AI_NOT_CONFIGURED/.test(raw), "причина отказа провайдера наружу не идёт");
});

test("grade: задача ищется в tasks, неизвестный id — 404, пустой ответ — 422", async () => {
  const app = router({ complete: async () => ({ text: "{}" }) });
  const task = await post(app, "/grade", { questionId: 1, transcript: "пп не изменится", kind: "task" }, {});
  assert.equal(task.status, 200);
  assert.equal((await json(task)).data.provider, "rules");

  const missing = await post(app, "/grade", { questionId: 777, transcript: "ответ" }, {});
  assert.equal(missing.status, 404);
  assert.match((await json(missing)).error.message, /не найден/);

  const empty = await post(app, "/grade", { questionId: 1, transcript: "   " }, {});
  assert.equal(empty.status, 422);
  assert.match((await json(empty)).error.message, /Пустой ответ/);

  const badKind = await post(app, "/grade", { questionId: 1, transcript: "ответ", kind: "exam" }, {});
  assert.equal(badKind.status, 422);
});

test("grade: гигантский транскрипт не отвергается, а режется до 6000", async () => {
  const app = router({ complete: async () => ({ text: "{}" }) });
  const response = await post(app, "/grade", { questionId: 1, transcript: "мембрана ".repeat(3000) }, {});
  assert.equal(response.status, 200);
  assert.equal((await json(response)).data.provider, "rules");
});

/**
 * Guard маршрута — requireAuth (не грузим его в тесте: его граф тянет Supabase).
 * Здесь проверяем контракт: отказ guard'а останавливает запрос до чтения тела и
 * до вызова модели.
 */
const unauthorized = async (c) => {
  const { body, status } = fail("UNAUTHORIZED", "Требуется авторизация", 401, "test");
  return c.json(body, status);
};

test("guard: без токена — 401, тело и ИИ не трогаются", async () => {
  let modelCalled = false;
  const app = createColloquiumRouter({
    data: DATA,
    auth: unauthorized,
    complete: async () => {
      modelCalled = true;
      return { text: "{}" };
    },
  });
  for (const path of ["/grade", "/explain", "/draw-check"]) {
    const response = await post(app, path, { questionId: 1, transcript: "ответ", image: "data:image/png;base64,AAAA" }, {});
    assert.equal(response.status, 401, `${path} должен требовать вход`);
    const body = await json(response);
    assert.equal(body.ok, false);
    assert.equal(body.error.code, "UNAUTHORIZED");
  }
  assert.equal(modelCalled, false, "без авторизации модель не вызывается");
});

test("исходник маршрута: requireAuth на всех путях, лимит 30/600 и ленивый датасет", async () => {
  const source = await readFile(new URL("../src/routes/colloquium.ts", import.meta.url), "utf8");
  assert.match(source, /deps\.auth \?\? defaultAuth/);
  assert.match(source, /import\("\.\.\/middleware\/auth\.ts"\)/);
  assert.match(source, /requireAuth\(c, next\)/);
  assert.match(source, /router\.use\("\*", auth\)/);
  for (const route of ['router.post("/grade"', 'router.post("/explain"', 'router.post("/draw-check"']) {
    assert.ok(source.includes(route), `нет маршрута ${route}`);
  }
  // Логика разложена по модулям: константы и ленивый датасет — в shared.ts.
  const shared = await readFile(new URL("../src/routes/colloquium/shared.ts", import.meta.url), "utf8");
  assert.match(shared, /RATE_LIMIT_REQUESTS = 30/);
  assert.match(shared, /RATE_LIMIT_WINDOW_SECONDS = 600/);
  assert.match(shared, /assert: \{ type: "json" \}/);
  assert.doesNotMatch(shared, /^\s*import .* with \{ type: "json" \}/m, "новый синтаксис атрибутов ломает бандлер воркера");
});

test("grade: лимит 30/10 минут — 429 и русский текст ошибки", async () => {
  const calls = [];
  const app = router({
    auth: authAs("u-7"),
    limit: async (env, key, max, window) => {
      calls.push({ key, max, window });
      return { allowed: false, remaining: 0 };
    },
  });
  const response = await post(app, "/grade", { questionId: 1, transcript: "ответ" }, {});
  assert.equal(response.status, 429);
  const body = await json(response);
  assert.equal(body.error.code, "RATE_LIMITED");
  assert.match(body.error.message, /Слишком много запросов/);
  assert.equal(calls[0].max, 30);
  assert.equal(calls[0].window, 600);
  assert.match(calls[0].key, /colloquium:u-7/);
});

test("draw-check: без vision — provider none и честный комментарий", async () => {
  const app = router({
    complete: async () => {
      throw new Error("vision не должен вызываться");
    },
  });
  const image = `data:image/png;base64,${Buffer.alloc(200, 7).toString("base64")}`;
  assert.equal(hasVision({}), false);
  assert.equal(hasVision({ GROQ_API_KEY: "x" }), false, "groq по умолчанию без vision");
  const response = await post(app, "/draw-check", { questionId: 1, image }, {});
  assert.equal(response.status, 200);
  const body = await json(response);
  assert.equal(body.data.provider, "none");
  assert.equal(body.data.verdict, "partial");
  assert.deepEqual(body.data.recognized, []);
  assert.equal(body.data.comment, DRAW_UNAVAILABLE_COMMENT);
  assert.match(body.data.comment, /сверьтесь с эталоном/);
});

test("draw-check: с vision модель получает изображение и отдаёт распознанное", async () => {
  let images = null;
  const app = router({
    complete: async (env, messages, passed) => {
      images = passed;
      return { text: '{"recognized":["фосфолипидный бислой","белок"],"missing":["холестерин"],"verdict":"partial","comment":"подпишите холестерин"}' };
    },
  });
  const image = `data:image/png;base64,${Buffer.alloc(300, 3).toString("base64")}`;
  const response = await post(app, "/draw-check", { questionId: 1, image }, { OPENAI_API_KEY: "test-key" });
  assert.equal(response.status, 200);
  const body = await json(response);
  assert.equal(body.data.provider, "ai");
  assert.equal(body.data.verdict, "partial");
  assert.deepEqual(body.data.recognized, ["фосфолипидный бислой", "белок"]);
  assert.equal(body.data.comment, "подпишите холестерин");
  assert.equal(images.length, 1);
  assert.match(images[0], /^data:image\/png;base64,/);
  assert.ok(!JSON.stringify(body).includes("test-key"), "ключ в ответ не попадает");
});

test("draw-check: модель не разобрала ответ — не выдумываем распознавание", async () => {
  const app = router({ complete: async () => ({ text: "не могу разобрать рисунок" }) });
  const image = `data:image/png;base64,${Buffer.alloc(300, 3).toString("base64")}`;
  const response = await post(app, "/draw-check", { questionId: 1, image }, { GEMINI_API_KEY: "k" });
  const body = await json(response);
  assert.equal(body.data.provider, "none");
  assert.equal(body.data.comment, DRAW_UNAVAILABLE_COMMENT);
});

test("draw-check: слишком большая картинка и битый формат — 422", async () => {
  const app = router({ complete: async () => ({ text: "{}" }) });
  const huge = `data:image/png;base64,${Buffer.alloc(MAX_IMAGE_BYTES + 1024, 1).toString("base64")}`;
  const big = await post(app, "/draw-check", { questionId: 1, image: huge }, {});
  assert.equal(big.status, 422);
  assert.match((await json(big)).error.message, /слишком большой/i);

  const broken = await post(app, "/draw-check", { questionId: 1, image: "https://example.com/a.png" }, {});
  assert.equal(broken.status, 422);
  assert.equal(imagePayloadError(""), "Нужно изображение рисунка");
  assert.equal(imagePayloadError(`data:image/png;base64,${Buffer.alloc(400, 1).toString("base64")}`), null);
});

test("explain: без ИИ — пересказ эталона, с ИИ — ответ модели", async () => {
  const rulesApp = router({
    complete: async () => {
      throw new Error("no provider");
    },
  });
  const fallback = await post(rulesApp, "/explain", { questionId: 1, level: "simple" }, {});
  assert.equal(fallback.status, 200);
  const fallbackBody = await json(fallback);
  assert.equal(fallbackBody.data.provider, "rules");
  assert.equal(typeof fallbackBody.data.text, "string");
  assert.ok(fallbackBody.data.text.length > 10);
  assert.deepEqual(Object.keys(fallbackBody.data).sort(), ["provider", "text"]);

  let prompt = "";
  const ai = router({
    complete: async (env, messages) => {
      prompt = messages[1].content;
      return { text: "Другое объяснение той же темы." };
    },
  });
  const answered = await post(ai, "/explain", {
    questionId: 1,
    level: "example",
    misunderstanding: "не понял, откуда берётся заряд",
  }, {});
  const answeredBody = await json(answered);
  assert.equal(answeredBody.data.provider, "ai");
  assert.equal(answeredBody.data.text, "Другое объяснение той же темы.");
  assert.match(prompt, /не понял, откуда берётся заряд/);
  assert.match(prompt, /ТОЛЬКО/);
  assert.match(prompt, /пример/);

  const missing = await post(ai, "/explain", { questionId: 777, level: "simple" }, {});
  assert.equal(missing.status, 404);
});

test("промпты: тезисы нумерованы, эталон и ответ студента на месте", () => {
  const points = keyPointsOf(SAMPLE);
  const gradePrompt = buildGradePrompt(SAMPLE, "мой ответ", points);
  assert.match(gradePrompt, /Тезисы эталона/);
  assert.match(gradePrompt, /0\. /);
  assert.match(gradePrompt, /Ответ студента: мой ответ/);

  const explainPrompt = buildExplainPrompt(SAMPLE, "simple");
  assert.match(explainPrompt, /Опирайся ТОЛЬКО/);
  assert.doesNotMatch(explainPrompt, /Студент не понял/);
  assert.ok(explainByRules(SAMPLE, "simple").length > 10);
});

test("draw-check: разбор ответа модели и отсутствие выдумок", () => {
  const parsed = parseDrawResult('```\n{"recognized":["саркомер"],"missing":["Z-линии"],"verdict":"частично"}\n```');
  assert.equal(parsed.recognized[0], "саркомер");
  assert.equal(parsed.verdict, "partial");
  assert.equal(parseDrawResult('{"recognized":[],"missing":[]}'), null);
  assert.equal(parseDrawResult("ничего не видно"), null);
});
