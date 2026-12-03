import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { hintFor } from "../src/routes/diagnosticum/grading.ts";
import { buildModeQuestion } from "../src/routes/diagnosticum/model-questions.ts";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("серии диагностикума: аддитивная миграция со связью попыток и RLS", async () => {
  const sql = await source("../../../database/migrations/20261127_diagnosticum_sessions.sql");
  assert.match(sql, /create table if not exists public\.diagnosticum_sessions/i);
  assert.match(sql, /add column if not exists session_id uuid references public\.diagnosticum_sessions/i);
  assert.match(sql, /add column if not exists session_index integer/i);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /using \(user_id = auth\.uid\(\)\)/i);
  // Запись в сессию — только сервер: у пользователя остаётся чтение.
  assert.match(sql, /revoke insert, update, delete on public\.diagnosticum_sessions from authenticated/i);
  assert.match(sql, /grant select on public\.diagnosticum_sessions to authenticated/i);
  assert.doesNotMatch(sql, /(^|\n)\s*delete\s+from/i);
  assert.doesNotMatch(sql, /(^|\n)\s*drop\s+table/i);
});

test("серии: старт, восстановление и идемпотентный итог без утечки ключа", async () => {
  const route = await source("../src/routes/diagnosticum/sessions.ts");
  assert.match(route, /sessions\.post\("\/sessions"/);
  assert.match(route, /sessions\.get\("\/sessions\/:id"/);
  assert.match(route, /sessions\.post\("\/sessions\/:id\/finish"/);
  // В выдаче серии нет ключа: только вопрос и признак ответа.
  // \r?\n — файл в рабочей копии может быть с CRLF.
  // P-193: в вопросе нет `image_card_id` — по нему /trainers/feed/:id называет препарат.
  assert.match(route, /question: publicQuestion\(item\.question\),\r?\n\s*answered: false,/);
  // В строке попытки задание хранится целиком (с карточкой), в ответ уходит без неё.
  const response = route.slice(route.indexOf("items: items.map"));
  assert.ok(!/question: item\.question,/.test(response), "серия не должна отдавать задание целиком с id карточки");
  // Повторный finish возвращает тот же итог.
  assert.match(route, /alreadyFinished/);
  // Неотвеченные вопросы считаются нулём, а не выпадают из среднего.
  assert.match(route, /answered\.reduce\(\(sum, row\) => sum \+ Number\(row\.score \?\? 0\), 0\) \/ total/);

  const model = await source("../src/routes/diagnosticum/sessions-model.ts");
  assert.match(model, /export function buildSeries/);
  assert.match(model, /used\.has\(guide\.key\)/);
  assert.match(model, /if \(String\(found\.data\.user_id\) !== userId\) return \{ error: "NOT_FOUND"/);
});

test("приёмка DIA: подсказка не раскрывает структуры, утверждения не дублируют их", async () => {
  // Контракт проверяется поведением, а не поиском строки в исходнике: задание и
  // подсказку собирают те же публичные функции, которыми пользуется маршрут.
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
    // В методичке features — те же подписи структур словами: если утверждения
    // снова начнут собираться из features, дубли вернутся (B-007).
    features: Object.values(titles),
    mistakes: [
      "Матрица базофильная и однородная",
      "Хондроциты собраны в изогенные группы",
      "По периферии видна надхрящница",
    ],
    low_magnification: "Ровный край препарата, умеренная окраска",
    steps: ["Найди край препарата", "Оцени окраску его матрицы"],
  };
  const others = [
    {
      key: "liver",
      name: "Печень",
      system: "Пищеварительная система",
      section: "Пищеварительная система",
      structures: ["hepatocyte-beams"],
      features: ["Гепатоциты в балках"],
      mistakes: ["Балочное строение печени", "Гепатоциты с округлыми ядрами"],
    },
    {
      key: "spleen",
      name: "Селезёнка",
      system: "Иммунная система",
      section: "Иммунная система",
      structures: ["white-pulp"],
      features: ["Белая пульпа"],
      mistakes: ["Белая и красная пульпа различимы", "Фолликулы с артерией в центре"],
    },
  ];
  const seeded = () => {
    let seed = 7;
    return () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
  };
  const build = (mode) =>
    buildModeQuestion({
      guide,
      mode,
      others,
      sameSection: others,
      distractorPool: others,
      title: (slug) => titles[slug] ?? slug,
      random: seeded(),
      base: { image_card_id: "card-1" },
    });
  const partOf = (built, id) => built?.question.parts.find((item) => item.id === id) ?? null;
  const correctLabels = (built, id) => {
    const ids = new Set(built.answers.parts[id]?.correct ?? []);
    return (partOf(built, id)?.options ?? [])
      .filter((option) => ids.has(option.id))
      .map((option) => option.label);
  };

  // B-006: подсказка 2-го уровня перечисляла верный набор структур. Теперь она
  // называет область внимания, но не ответ — и остаётся полезной.
  const structuresTask = build("structures");
  const answerLabels = correctLabels(structuresTask, "structures");
  assert.equal(answerLabels.length, guide.structures.length, "в задании все структуры препарата");
  assert.deepEqual(new Set(answerLabels), new Set(Object.values(titles)));

  const hint = hintFor(guide, 2, titles);
  assert.ok(hint, "подсказка 2-го уровня не должна пропадать");
  for (const level of [1, 2, 3, 4]) {
    const text = hintFor(guide, level, titles);
    if (!text) continue;
    assert.ok(!text.includes(guide.name), `уровень ${level} раскрывает название препарата`);
    for (const label of answerLabels) {
      assert.ok(!text.includes(label), `уровень ${level} раскрывает структуру «${label}»`);
    }
    for (const slug of guide.structures) {
      assert.ok(
        !text.includes(slug) && !text.includes(slug.replaceAll("-", " ")),
        `уровень ${level} отдаёт slug «${slug}»`,
      );
    }
  }
  // ...и остаётся полезной: называет систему и область поиска, а не молчит.
  assert.match(hint, /характерные структуры/, "подсказка направляет внимание, а не молчит");
  assert.ok(hint.includes(guide.system), "подсказка называет систему препарата");
  // Без системы подсказка остаётся общей, но по-прежнему не перечисляет ответ.
  const bare = hintFor({ ...guide, system: null, section: null }, 2, titles) ?? "";
  assert.match(bare, /характерные структуры/);
  for (const label of answerLabels) {
    assert.ok(!bare.includes(label), `подсказка без системы раскрывает «${label}»`);
  }

  // B-007: утверждения собирались из тех же features, что и подписи структур,
  // и студент второй раз отмечал «структуры». Наборы вариантов не пересекаются.
  const complex = build("complex");
  const structurePart = partOf(complex, "structures");
  const statementsPart = partOf(complex, "statements");
  assert.ok(structurePart && statementsPart, "complex собирает обе оси");
  const structureOptions = new Set(
    structurePart.options.map((option) => option.label.trim().toLowerCase()),
  );
  const statementLabels = statementsPart.options.map((option) => option.label);
  assert.equal(
    new Set(statementLabels.map((label) => label.trim().toLowerCase())).size,
    statementLabels.length,
    "варианты утверждений не повторяются",
  );
  for (const label of statementLabels) {
    assert.ok(
      !structureOptions.has(label.trim().toLowerCase()),
      `утверждение дублирует подпись структуры: «${label}»`,
    );
  }
  // Верные утверждения — связные формулировки о препарате, а не названия структур.
  for (const label of correctLabels(complex, "statements")) {
    assert.ok(label.trim().split(/\s+/).length >= 3, `утверждение «${label}» — обрубок, а не факт`);
  }

  // Обманки в «что это за препарат» уникальны по названию и не повторяют препарат.
  const identify = buildModeQuestion({
    guide,
    mode: "identify",
    others,
    sameSection: others,
    distractorPool: [guide, others[0], others[0], others[1], { key: "kidney", name: "Почка" }],
    title: (slug) => titles[slug] ?? slug,
    random: seeded(),
    base: { image_card_id: "card-1" },
  });
  const nameLabels = partOf(identify, "preparation").options.map((option) => option.label);
  assert.equal(nameLabels.length, 4, "один верный препарат и три обманочных варианта");
  assert.equal(new Set(nameLabels).size, nameLabels.length, "варианты не должны повторяться");
  assert.equal(nameLabels.filter((label) => label === guide.name).length, 1);

  const stats = await source("../../../src/components/trainers/DiagnosticumStats.tsx");
  assert.match(stats, /stats\.by_mode\.map/);
});

test("«своя серия»: выбранные карточки без подмены, дублей и чужих препаратов", async () => {
  const model = await source("../src/routes/diagnosticum/sessions-model.ts");
  assert.match(model, /export function buildCardSeries/);
  // Нерешаемая карточка не заменяется другой, а попадает в missing.
  assert.match(model, /missing\.push\(id\)/);
  assert.match(model, /if \(seen\.has\(id\)\) continue;/);

  const route = await source("../src/routes/diagnosticum/sessions.ts");
  assert.match(route, /requestedCards\.length\s*\n?\s*\? buildCardSeries/);
  // Недоступные карточки больше не роняют старт: они уходят в `missing`, а серия
  // собирается из остальных. Иначе «Повторить ошибки» (в очереди есть ЭМ)
  // получал 422 и не запускался вовсе.
  assert.match(route, /const skipped = built\.missing/);
  assert.match(route, /missing: skipped/);
  assert.doesNotMatch(route, /CARD_SELECTION_UNAVAILABLE/);
  assert.match(route, /const effectiveSection = requestedCards\.length \? "Своя серия"/);

  // Конкретная карточка задаёт изображение вопроса, а не подбор по названию.
  const build = await source("../src/routes/diagnosticum/model.ts");
  assert.match(build, /card\?: CardRow/);
  assert.match(build, /input\.card \?\? pickImageCard/);
});

test("UI: серия по выбранным карточкам из «своей серии»", async () => {
  const runner = await source("../../../src/components/trainers/DiagnosticumRunner.tsx");
  assert.match(runner, /cardIds\?: string\[\]/);
  assert.match(runner, /card_ids: cardIds\?\.length \? cardIds : undefined/);

  const trainer = await source("../../../src/components/trainers/HistologyTrainer.tsx");
  assert.match(trainer, /cardIds=\{selectedCardIds\.slice\(0, 30\)\}/);
  assert.match(trainer, /onExamSelected=\{/);

  const filters = await source("../../../src/components/trainers/HistologyTrainerFilters.tsx");
  assert.match(filters, /onExamSelected/);
  assert.match(filters, /Экзамен по выбранным \(\$?\{?/);
});

test("серии смонтированы в диагностикум и доступны клиенту", async () => {
  const index = await source("../src/routes/diagnosticum/index.ts");
  assert.match(index, /import sessions from "\.\/sessions"/);
  assert.match(index, /diagnosticum\.route\("\/", sessions\)/);

  const api = await source("../../../src/lib/diagnosticum-api.ts");
  assert.match(api, /export function startDiagnosticumSession/);
  assert.match(api, /export function getDiagnosticumSession/);
  assert.match(api, /export function finishDiagnosticumSession/);

  const runner = await source("../../../src/components/trainers/DiagnosticumRunner.tsx");
  assert.match(runner, /startDiagnosticumSession\(/);
  assert.match(runner, /finishDiagnosticumSession\(/);
  assert.match(runner, /getDiagnosticumSession\(savedSessionId\)/);

  const panel = await source("../../../src/components/trainers/DiagnosticumExamPanel.tsx");
  assert.match(panel, /Разбор серии/);
  assert.match(panel, /review\?\.|review\.items/);
});

test("история серий: список своих серий и слияние со старым движком", async () => {
  const list = await source("../src/routes/diagnosticum/sessions-list.ts");
  assert.match(list, /list\.get\("\/sessions"/);
  assert.match(list, /\.eq\("user_id", c\.get\("user"\)\.id\)/);
  assert.match(list, /order\("created_at", \{ ascending: false \}\)/);
  assert.match(list, /migrated: false/);

  const index = await source("../src/routes/diagnosticum/index.ts");
  // Список монтируется раньше серии, иначе GET /sessions перехватит /:id.
  assert.ok(index.indexOf('diagnosticum.route("/", sessionsList)') < index.indexOf('diagnosticum.route("/", sessions)'));

  const stats = await source("../src/routes/diagnosticum/session-stats.ts");
  assert.match(stats, /async function legacySummary/);
  assert.match(stats, /from\("trainings"\)/);
  assert.match(stats, /legacy,/);
});

test("оси задания вместо режима: старт и серия принимают parts", async () => {
  const index = await source("../src/routes/diagnosticum/index.ts");
  assert.match(index, /modeForParts\(body\.parts\)/);

  const sessions = await source("../src/routes/diagnosticum/sessions.ts");
  assert.match(sessions, /modeForParts\(body\.parts\)/);

  const parts = await source("../src/routes/diagnosticum/parts.ts");
  assert.match(parts, /export function modeForParts/);
  assert.match(parts, /export const PART_IDS/);
});

test("неполная серия: сервер говорит, сколько просили, а UI — сколько вышло (P-137)", async () => {
  const route = await source("../src/routes/diagnosticum/sessions.ts");
  // Серия может выйти короче запроса: в разделе не хватает препаратов с методичкой.
  assert.match(route, /requested_length: requestedCards\.length \|\| requestedLength/);
  assert.match(route, /truncated: items\.length < \(requestedCards\.length \|\| requestedLength\)/);

  const notice = await source("../../../src/components/trainers/session-notice.ts");
  assert.match(notice, /export function sessionNotice/);
  assert.match(notice, /не вошли \$\{session\.missing\.length\} выбранных карточек/);
  assert.match(notice, /серии \$\{session\.items\.length\} из \$\{session\.requested_length/);

  const runner = await source("../../../src/components/trainers/DiagnosticumRunner.tsx");
  assert.match(runner, /sessionNotice\(started\.data, examLength\)/);

  const api = await source("../../../src/lib/diagnosticum-api.ts");
  assert.match(api, /requested_length\?: number/);
  assert.match(api, /truncated\?: boolean/);
});

test("дедуп между сериями: недавние препараты идут вторым проходом (P-131)", async () => {
  const model = await source("../src/routes/diagnosticum/sessions-model.ts");

  // Свежие препараты стоят раньше недавно показанных, а не наоборот.
  const orderStart = model.indexOf("const order = (rows: GuideRow[])");
  assert.ok(orderStart > 0, "порядок кандидатов должен собираться отдельно");
  const order = model.slice(orderStart, model.indexOf("if (mode === \"electronogram\")"));
  const fresh = order.indexOf("!recent.has(row.key)");
  const stale = order.indexOf("...shuffled.filter((row) => recent.has(row.key))");
  assert.ok(fresh > 0 && stale > fresh, "недавние препараты должны идти после свежих");

  // Окно дедупликации читается по created_at и не ломает старт при ошибке.
  assert.match(model, /export const RECENT_WINDOW_MINUTES = 120/);
  assert.match(model, /export async function recentGuideKeys/);
  assert.match(model, /\.gte\("created_at", sinceIso\)/);
  assert.match(model, /if \(error\) return new Set<string>\(\)/);
  assert.match(model, /recent: Set<string> = new Set\(\)/);

  // «Своя серия» не фильтруется: студент выбрал карточки явно.
  const route = await source("../src/routes/diagnosticum/sessions.ts");
  assert.match(route, /const recent = requestedCards\.length/);
  assert.match(route, /await recentGuideKeys\(\r?\n?\s*service,/);
  // Состав берётся из набора базы через `buildSeriesForSection`, который
  // передаёт `recent` дальше — порядок «свежие → недавние» сохраняется.
  assert.match(route, /buildSeriesForSection\(/);
  assert.match(route, /await loadActiveSets\(service\)/);
  assert.match(model, /export function buildSeriesForSection\(/);
  assert.match(model, /buildSeries\(bank, mode, section, length, recent\)/);
});

test("экзамен: эталон не остаётся в feedback попытки, разбор собирается на итоге (P-132)", async () => {
  const route = await source("../src/routes/diagnosticum/session.ts");
  // Ветка ответа в режиме экзамена пишет только «верно/неверно» по частям:
  // feedback открыт authenticated на SELECT, и {parts, guide_key} читался
  // через PostgREST сразу после ответа — эталон утекал до конца серии.
  const start = route.indexOf('const feedback = attempt.mode === "exam"');
  assert.ok(start > 0, "ветка экзамена должна существовать");
  const examBranch = route.slice(start, route.indexOf(": {", start));
  assert.match(examBranch, /parts_correct/);
  assert.ok(!/parts: result\.parts/.test(examBranch), "exam-ветка не должна хранить разбор");
  assert.ok(!/guide_key/.test(examBranch), "exam-ветка не должна хранить guide_key");

  const model = await source("../src/routes/diagnosticum/sessions-model.ts");
  // Разбор экзамена собирается на finish из ключа answers и вердиктов по частям.
  assert.match(model, /function partsFromAnswers/);
  assert.match(model, /row\.feedback\?\.parts_correct/);
});
