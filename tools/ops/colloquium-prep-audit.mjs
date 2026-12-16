/**
 * Аудит «полная подготовка по каждому коллоквиуму» (пак 9, стр. 61–62).
 *
 * Проверяет все семь коллоквиумов физиологии по данным и файлам репозитория:
 *   - темы, контрольные вопросы, ситуационные задачи — есть и не пустые;
 *   - у вопроса есть структурированный эталон по шаблону
 *     docs/COLLOQUIUM-ANSWER-FORMAT.md (блоки, объём 900–1800 знаков,
 *     «Коротко» ≤ 300), 4–7 keyPoints, простое объяснение;
 *   - источник разбора (файл docs/physiology-explanations) существует, раздел назван;
 *   - лекции вопроса (и тем) — реальные id из каталога лекций (front matter
 *     public/content/lectures, ссылки в knowledge-корпусе, план семестра);
 *   - методичка раздела лежит в public/library/physiology;
 *   - карта тестов банка закрывает темы раздела.
 *
 * Ничего не меняет и не ходит в сеть/БД. Запуск из корня репо:
 *   node tools/ops/colloquium-prep-audit.mjs
 * Код возврата 1 — есть разрывы (defects), 0 — раздел готов целиком.
 * Отчёт пишется в docs/COLLOQUIUM-PREP-AUDIT-<дата>.md (--out <путь>).
 */
import { readFile, writeFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..", "..");

const DECLARED_BLOCKS = ["Коротко", "Что это", "Как устроено", "Механизм", "Зачем это нужно", "Что путают"];
const REQUIRED_HEADINGS = DECLARED_BLOCKS;

const SECTIONS = [
  {
    id: "vozbudimye",
    file: "src/data/physiology-colloquium.json",
    manual: "public/library/physiology/vozbudimye-sistemy.docx",
    manualTitle: "Вводное занятие. Физиология возбудимых систем",
  },
  {
    id: "cns",
    file: "src/data/physiology-colloquium-cns.json",
    manual: "public/library/physiology/cns.doc",
    manualTitle: "Физиология ЦНС",
  },
  {
    id: "krov",
    file: "src/data/physiology-colloquium-krov-endokrin.json",
    manual: "public/library/physiology/krov-endokrin.doc",
    manualTitle: "Физиология крови и эндокринной системы",
  },
  {
    id: "dyhanie",
    file: "src/data/physiology-colloquium-dyhanie.json",
    manual: "public/library/physiology/dyhanie-vydelenie.doc",
    manualTitle: "Физиология дыхания и выделения",
  },
  {
    id: "pishchevarenie",
    file: "src/data/physiology-colloquium-pishchevarenie.json",
    manual: "public/library/physiology/pishchevarenie-obmen.docx",
    manualTitle: "Физиология пищеварения и обмена веществ",
  },
  {
    id: "serdce",
    file: "src/data/physiology-colloquium-serdce.json",
    manual: "public/library/physiology/serdce-sosudistaya.doc",
    manualTitle: "Физиология системы кровообращения",
  },
  {
    id: "sensornye",
    file: "src/data/physiology-colloquium-sensornye.json",
    manual: "public/library/physiology/sensornye-vnd.doc",
    manualTitle: "Сенсорные системы и ВНД",
  },
];

const args = process.argv.slice(2);
const outFlag = args.indexOf("--out");
const today = new Date().toISOString().slice(0, 10);
const outPath = outFlag >= 0 && args[outFlag + 1] ? path.resolve(ROOT, args[outFlag + 1]) : path.join(ROOT, "docs", `COLLOQUIUM-PREP-AUDIT-${today}.md`);

async function exists(file) {
  try {
    await stat(path.join(ROOT, file));
    return true;
  } catch {
    return false;
  }
}

async function walkJson(dir) {
  const out = [];
  async function walk(current) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith(".json")) out.push(full);
    }
  }
  await walk(path.join(ROOT, dir));
  return out;
}

/** Каталог лекций: id из front matter md, из knowledge-ссылок /lectures/<id> и из плана семестра. */
async function buildLectureCatalog() {
  const catalog = new Map();
  const lectureDir = path.join(ROOT, "public/content/lectures/physiology");
  for (const name of await readdir(lectureDir)) {
    if (!name.endsWith(".md")) continue;
    const text = await readFile(path.join(lectureDir, name), "utf8");
    const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    if (!front) continue;
    const fields = {};
    for (const line of front[1].split(/\r?\n/)) {
      const at = line.indexOf(":");
      if (at > 0) fields[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    if (fields.id) catalog.set(fields.id, { title: fields.title || "", source: name });
  }
  for (const file of await walkJson("public/content/knowledge")) {
    let parsed;
    try {
      parsed = JSON.parse(await readFile(file, "utf8"));
    } catch {
      continue;
    }
    for (const chunk of Array.isArray(parsed?.chunks) ? parsed.chunks : []) {
      const url = String(chunk?.source?.url || "");
      const match = /^\/lectures\/([^/?#]+)/.exec(url);
      if (match && !catalog.has(match[1])) catalog.set(match[1], { title: String(chunk?.source?.title || ""), source: "knowledge" });
    }
  }
  try {
    const plan = JSON.parse(await readFile(path.join(ROOT, "public/content/physiology/plan-semester3-2026-2027.json"), "utf8"));
    for (const lecture of Array.isArray(plan?.lectures) ? plan.lectures : []) {
      const id = lecture?.lecture_id || lecture?.lectureId;
      if (id && !catalog.has(id)) catalog.set(id, { title: String(lecture?.title || ""), source: "plan" });
    }
  } catch {
    /* плана нет — каталога из файлов достаточно */
  }
  return catalog;
}

function blockText(answer, title) {
  const pattern = new RegExp("^#{2,4}\\s+" + title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$", "m");
  const match = pattern.exec(answer);
  if (!match) return null;
  const rest = answer.slice(match.index + match[0].length);
  const next = /^\s{0,3}#{2,4}\s+/m.exec(rest);
  return (next ? rest.slice(0, next.index) : rest).trim();
}

async function main() {
  const catalog = await buildLectureCatalog();
  let testMap = null;
  try {
    testMap = JSON.parse(await readFile(path.join(ROOT, "src/data/physiology-colloquium-test-map.json"), "utf8"));
  } catch {
    testMap = null;
  }

  const report = [];
  const rows = [];
  let defectTotal = 0;

  for (const section of SECTIONS) {
    let data;
    try {
      data = JSON.parse(await readFile(path.join(ROOT, section.file), "utf8"));
    } catch (error) {
      report.push(`## ${section.id}: файл ${section.file} не читается (${error.message})`);
      defectTotal += 1;
      continue;
    }
    const topics = Array.isArray(data.topics) ? data.topics : [];
    const questions = Array.isArray(data.questions) ? data.questions : [];
    const tasks = Array.isArray(data.tasks) ? data.tasks : [];
    const topicIds = new Set(topics.map((topic) => String(topic.id)));
    const defects = [];
    const notes = [];

    // 1. Структура раздела.
    if (topics.length === 0) defects.push("нет тем");
    if (questions.length === 0) defects.push("нет контрольных вопросов");
    if (tasks.length === 0) defects.push("нет ситуационных задач");
    if (!(await exists(section.manual))) defects.push(`нет файла методички ${section.manual}`);

    // 2. Карта тестов банка.
    const mapTopics = (testMap?.topics ?? []).filter((topic) => (String(topic.section || "") || "vozbudimye") === section.id);
    const testIds = new Set();
    for (const topic of mapTopics) for (const test of topic.tests ?? []) testIds.add(test.id);
    if (testIds.size === 0) defects.push("карта тестов не покрывает раздел");

    // 3. Темы и лекции тем.
    for (const topic of topics) {
      const lectureIds = Array.isArray(topic.lectureIds) ? topic.lectureIds : [];
      if (lectureIds.length === 0) defects.push(`тема «${topic.id}»: не привязаны лекции`);
      for (const id of lectureIds) {
        if (!catalog.has(id)) defects.push(`тема «${topic.id}»: лекция ${id} не найдена в каталоге`);
      }
    }

    // 4. Вопросы.
    let questionsWithLectures = 0;
    let questionsWithSource = 0;
    let questionsWithTraps = 0;
    for (const question of questions) {
      const label = `вопрос №${question.id}`;
      const answer = String(question.answer || "");
      if (!topicIds.has(String(question.topic))) defects.push(`${label}: тема «${question.topic}» не из списка тем`);
      if (!answer) {
        defects.push(`${label}: нет эталона`);
      } else {
        for (const title of REQUIRED_HEADINGS) {
          if (blockText(answer, title) === null) defects.push(`${label}: в эталоне нет блока «${title}»`);
        }
        const format = answer.replace(/```[\s\S]*?```/g, "").replace(/\s+/g, " ").trim();
        if (answer.length < 900 || answer.length > 1800) defects.push(`${label}: объём эталона ${answer.length} знаков (норма 900–1800)`);
        const short = blockText(answer, "Коротко") || format;
        if (short.length > 300) defects.push(`${label}: «Коротко» ${short.length} знаков (норма ≤ 300)`);
      }
      const keyPoints = Array.isArray(question.keyPoints) ? question.keyPoints.filter((point) => String(point || "").trim()) : [];
      if (keyPoints.length < 4 || keyPoints.length > 7) defects.push(`${label}: keyPoints ${keyPoints.length} (норма 4–7)`);
      if (!String(question.simple || "").trim()) defects.push(`${label}: нет простого объяснения`);
      const source = question.source && typeof question.source === "object" ? question.source : {};
      if (!String(source.section || "").trim()) defects.push(`${label}: не указан раздел источника`);
      if (source.file && (await exists(String(source.file)))) questionsWithSource += 1;
      else defects.push(`${label}: файл источника ${source.file || "—"} не найден`);
      const lectures = Array.isArray(question.lectures) ? question.lectures : [];
      if (lectures.length === 0) defects.push(`${label}: не привязаны лекции`);
      else {
        questionsWithLectures += 1;
        for (const id of lectures) if (!catalog.has(id)) defects.push(`${label}: лекция ${id} не найдена в каталоге`);
      }
      if (Array.isArray(question.traps) && question.traps.length > 0) questionsWithTraps += 1;
    }

    // 5. Задачи.
    let tasksWithLectures = 0;
    for (const task of tasks) {
      const label = `задача №${task.id}`;
      if (!topicIds.has(String(task.topic))) defects.push(`${label}: тема «${task.topic}» не из списка тем`);
      const keyPoints = Array.isArray(task.keyPoints) ? task.keyPoints.filter((point) => String(point || "").trim()) : [];
      if (keyPoints.length < 3) defects.push(`${label}: keyPoints ${keyPoints.length} (норма ≥ 3)`);
      if (!String(task.simple || "").trim()) defects.push(`${label}: нет простого объяснения`);
      const source = task.source && typeof task.source === "object" ? task.source : {};
      if (!source.file || !(await exists(String(source.file)))) defects.push(`${label}: файл источника ${source.file || "—"} не найден`);
      const lectures = Array.isArray(task.lectures) ? task.lectures : [];
      if (lectures.length === 0) defects.push(`${label}: не привязаны лекции`);
      else {
        tasksWithLectures += 1;
        for (const id of lectures) if (!catalog.has(id)) defects.push(`${label}: лекция ${id} не найдена в каталоге`);
      }
    }

    if (questionsWithTraps < questions.length) notes.push(`ловушки есть у ${questionsWithTraps} из ${questions.length} вопросов`);

    defectTotal += defects.length;
    rows.push({
      id: section.id,
      topics: topics.length,
      questions: questions.length,
      tasks: tasks.length,
      tests: testIds.size,
      questionsWithLectures,
      questionsWithSource,
      defects: defects.length,
    });
    report.push(`## ${section.id} — тем ${topics.length}, вопросов ${questions.length}, задач ${tasks.length}, тестов ${testIds.size}`);
    report.push(`- лекции: вопросов с лекциями ${questionsWithLectures}/${questions.length}, задач ${tasksWithLectures}/${tasks.length}`);
    report.push(`- источник эталона найден: ${questionsWithSource}/${questions.length}`);
    for (const note of notes) report.push(`- примечание: ${note}`);
    if (defects.length === 0) report.push("- дефектов нет: раздел собран целиком");
    else for (const defect of defects) report.push(`- ДЕФЕКТ: ${defect}`);
    report.push("");
  }

  const header = [
    `# Аудит полной подготовки по коллоквиумам физиологии — ${today}`,
    "",
    "Скрипт: `tools/ops/colloquium-prep-audit.mjs` (данные `src/data/physiology-colloquium*.json`,",
    "эталоны `docs/physiology-explanations/*.md`, лекции `public/content/lectures/physiology`,",
    "методички `public/library/physiology`, карта тестов `physiology-colloquium-test-map.json`).",
    "",
    "| Раздел | Тем | Вопросов | Задач | Тестов | Вопросов с лекциями | Источник найден | Дефектов |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
    ...rows.map(
      (row) =>
        `| ${row.id} | ${row.topics} | ${row.questions} | ${row.tasks} | ${row.tests} | ${row.questionsWithLectures}/${row.questions} | ${row.questionsWithSource}/${row.questions} | ${row.defects} |`,
    ),
    "",
    `Итого дефектов: **${defectTotal}**.`,
    "",
    "## Разбор по разделам",
    "",
    ...report,
  ].join("\n");

  console.log(header);
  try {
    await writeFile(outPath, header + "\n", "utf8");
    console.log(`\nОтчёт сохранён: ${path.relative(ROOT, outPath).replaceAll("\\", "/")}`);
  } catch (error) {
    console.error("Не удалось сохранить отчёт:", error.message);
  }
  process.exitCode = defectTotal === 0 ? 0 : 1;
}

await main();
