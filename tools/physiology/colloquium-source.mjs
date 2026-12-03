// Общий разборщик объясняющих методичек для сборки коллоквиумов.
//
// Формат источника (docs/physiology-explanations/*-2026-11-28.md):
//   ## Занятие N. <название>
//   ### Контрольные вопросы
//   1. <вопрос>
//
//      **Ответ.** <подробный ответ>
//
//      **Кратко.** <суть для повторения>
//
// Ситуационные задачи лежат в том же файле под заголовком
// `### Ситуационные задачи` и отличаются только маркером ответа
// (`**Ответ.**` вместо разбора). Их разбирает parseSituations, а собирает
// buildTasks по тому же правилу: answer/simple — дословно из методички,
// курируются только title/keyPoints/traps и привязка к теме.
//
// Разборщик возвращает плоский список блоков и умеет находить блок по
// занятию (префикс заголовка), подразделу и номеру вопроса. Сборщики
// коллоквиумов не выдумывают текст: title/answer/simple берутся отсюда
// дословно, курируются только keyPoints/traps.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Корень репозитория: source.file в JSON — путь от него. */
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Схлопывает переводы строк и повторные пробелы в один пробел. */
export function flat(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}

/** Первое предложение заголовка — короткое имя занятия для source.section. */
function lessonName(heading) {
  const clean = flat(heading);
  const dot = clean.indexOf(". ");
  return dot === -1 ? clean : clean.slice(0, dot);
}

const ANSWER_RE = /\*\*Ответ\.\*\*\s*([\s\S]*?)(?=\n\s*\*\*Кратко\.\*\*|\n\s*#{1,3} |$)/;
const SHORT_RE = /\*\*Кратко\.\*\*\s*([\s\S]*?)(?=\n\s*\n\s*\*\*|\n\s*#{1,3} |$)/;
const NUMBERED_RE = /^(\d+)\.\s+(.*)$/;

/**
 * Читает методичку и возвращает блоки вопросов.
 * @returns {{section: string, lesson: string, subsection: string, num: number,
 *            title: string, answer: string, simple: string}[]}
 */
export function parseExplanation(filePath) {
  const raw = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
  const blocks = [];
  let section = "";
  let subsection = "";
  let current = null;

  const flush = () => {
    if (!current) return;
    const body = current.body.join("\n");
    const answer = body.match(ANSWER_RE);
    const short = body.match(SHORT_RE);
    blocks.push({
      section,
      lesson: lessonName(section),
      subsection,
      num: current.num,
      title: flat(current.title),
      answer: answer ? flat(answer[1]) : "",
      simple: short ? flat(short[1]) : "",
    });
    current = null;
  };

  for (const line of raw.split("\n")) {
    if (line.startsWith("## ")) {
      flush();
      section = line.slice(3);
      subsection = "";
      continue;
    }
    if (line.startsWith("### ")) {
      flush();
      subsection = line.slice(4);
      continue;
    }
    const numbered = line.match(NUMBERED_RE);
    if (numbered && subsection) {
      flush();
      current = { num: Number(numbered[1]), title: numbered[2], body: [] };
      continue;
    }
    if (current) current.body.push(line);
  }
  flush();

  return blocks;
}

/** Редакторская пометка методички в условии задачи — не часть условия. */
const SOURCE_NOTE_RE = /\s*_\(в методичке[^)]*\)_\s*/g;

/**
 * Читает ситуационные задачи занятий («### Ситуационные задачи»).
 *
 * Формат блока тот же, что у контрольных вопросов: условие нумерованной
 * строкой, ниже «**Ответ.**» и «**Кратко.**». Задача без блока «Ответ.»
 * возвращается с пустым answer — её отбрасывает buildTasks и сообщает об этом.
 *
 * @returns {{section: string, lesson: string, num: number, question: string,
 *            answer: string, simple: string}[]}
 */
export function parseSituations(filePath) {
  const raw = fs.readFileSync(filePath, "utf8").replace(/\r\n/g, "\n");
  const blocks = [];
  let section = "";
  let active = false;
  let current = null;

  const flush = () => {
    if (!current) return;
    const body = current.body.join("\n");
    const answer = body.match(ANSWER_RE);
    const short = body.match(SHORT_RE);
    blocks.push({
      section,
      lesson: lessonName(section),
      num: current.num,
      question: flat(current.title.replace(SOURCE_NOTE_RE, " ")),
      answer: answer ? flat(answer[1]) : "",
      simple: short ? flat(short[1]) : "",
    });
    current = null;
  };

  for (const line of raw.split("\n")) {
    if (line.startsWith("## ")) {
      flush();
      section = line.slice(3);
      active = false;
      continue;
    }
    if (line.startsWith("### ")) {
      flush();
      active = line.slice(4).trim().startsWith("Ситуационные задачи");
      continue;
    }
    if (line.startsWith("#### ")) {
      flush();
      continue;
    }
    const numbered = line.match(NUMBERED_RE);
    if (numbered && active) {
      flush();
      current = { num: Number(numbered[1]), title: numbered[2], body: [] };
      continue;
    }
    if (current) current.body.push(line);
  }
  flush();

  return blocks;
}

/**
 * Служебные слова, которые не доказывают опору тезиса на текст ответа.
 * Список совпадает с локальной проверкой `grading.ts`, чтобы курирование и
 * тренажёр мерили одними и теми же словами.
 */
const STOP_WORDS = new Set([
  "который", "которая", "которые", "которых", "этого", "этот", "эта", "эти", "также",
  "через", "между", "после", "перед", "более", "менее", "очень", "может", "можно",
  "нужно", "будет", "есть", "были", "было", "все", "всё", "для", "при", "как", "что",
  "чем", "это", "его", "её", "их", "или", "но", "не", "на", "по", "из", "от", "до",
  "за", "под", "над", "том", "же", "ли", "бы", "то", "они", "она", "оно", "себя",
  "свой", "свои", "такой", "такие", "только", "если", "когда", "где", "чтобы",
  "является", "являются", "данном", "данный", "должна", "должен", "должно", "затем",
  "далее", "например", "около", "почти", "чаще", "реже", "всегда", "обычно", "значит",
]);

const WORD_RE = /[a-zа-яё0-9]+/gi;

/** Основы значащих слов: та же метрика, что у локальной проверки тренажёра. */
function stemsOf(text) {
  const out = new Set();
  for (const word of String(text ?? "").toLowerCase().replace(/ё/g, "е").match(WORD_RE) ?? []) {
    if (word.length < 3 || STOP_WORDS.has(word)) continue;
    out.add(word.length > 6 ? word.slice(0, 5) : word);
  }
  return out;
}

/** Доля значащих слов тезиса, которые встречаются в ответе. */
function groundingShare(keyPoint, answer) {
  const key = stemsOf(keyPoint);
  if (key.size === 0) return 0;
  const base = stemsOf(answer);
  let hit = 0;
  for (const stem of key) if (base.has(stem)) hit += 1;
  return hit / key.size;
}

/**
 * Собирает tasks[] из блоков «Ситуационные задачи» и курированных тезисов.
 *
 * Задача попадает в коллоквиум, только если в методичке есть блок «Ответ»:
 * answer/simple берутся дословно и проверяются подстрокой в файле источника.
 * Курируются title, keyPoints, traps и привязка к теме. Каждый тезис обязан
 * опираться не менее чем на половину своих значащих слов из ответа — иначе
 * сборка падает, чтобы к студенту не попал придуманный тезис.
 *
 * @param {{sourceFile: string, blocks: object[], curation: object[], topics: object[]}} input
 * @returns {{id: number, topic: string, title: string, question: string,
 *            answer: string, simple: string, keyPoints: string[],
 *            traps: string[], source: {file: string, section: string},
 *            lectures: string[]}[]}
 */
export function buildTasks({ sourceFile, blocks, curation, topics }) {
  const sourceText = flat(fs.readFileSync(path.join(REPO, sourceFile), "utf8"));
  const topicById = new Map(topics.map((topic) => [topic.id, topic]));
  const label = (block) => `${block.lesson} · задача ${block.num}`;

  const curated = new Map();
  for (const item of curation) {
    const key = `${item.lesson}|${item.num}`;
    if (curated.has(key)) throw new Error(`Задача ${item.lesson} №${item.num} описана дважды`);
    curated.set(key, item);
  }
  const blockKeys = new Set(blocks.map((block) => `${block.lesson}|${block.num}`));
  for (const key of curated.keys()) {
    if (!blockKeys.has(key)) {
      throw new Error(`Курированный тезис для несуществующей задачи: ${key.replace("|", " №")}`);
    }
  }

  const tasks = [];
  const skipped = [];
  const seenQuestions = new Map();
  for (const block of blocks) {
    const key = `${block.lesson}|${block.num}`;
    if (!block.answer || block.answer.length < 80) {
      skipped.push(`${label(block)} — нет блока «Ответ»`);
      continue;
    }
    // Методичка местами несёт редакторскую помету об обрыве текста: эталон
    // неполный, поэтому задача ждёт починки источника, а не попадает к студенту.
    if (block.answer.includes("текст обрезан")) {
      skipped.push(`${label(block)} — «Ответ» обрезан в методичке`);
      continue;
    }
    // Методичка повторяет задачи занятия в блоке коллоквиума: одна и та же
    // формулировка не должна стать второй карточкой в списке.
    const fingerprint = flat(block.question).toLowerCase().replace(/[^a-zа-яё0-9]+/gi, " ").trim();
    const twin = seenQuestions.get(fingerprint);
    if (twin) {
      skipped.push(`${label(block)} — повтор формулировки (${twin})`);
      continue;
    }
    seenQuestions.set(fingerprint, label(block));
    const item = curated.get(key);
    if (!item) throw new Error(`Задача ${label(block)} не описана в курированном наборе`);
    const topic = topicById.get(item.topic);
    if (!topic) throw new Error(`Задача ${label(block)}: неизвестная тема «${item.topic}»`);
    const title = flat(item.title);
    if (!title) throw new Error(`Задача ${label(block)}: пустой title`);
    if (!sourceText.includes(block.answer)) {
      throw new Error(`Задача ${label(block)}: answer расходится с методичкой`);
    }
    if (block.simple && !sourceText.includes(block.simple)) {
      throw new Error(`Задача ${label(block)}: simple расходится с методичкой`);
    }
    if (!Array.isArray(item.keys) || item.keys.length < 4 || item.keys.length > 7) {
      throw new Error(`Задача ${label(block)}: keyPoints должно быть 4–7`);
    }
    if (Array.isArray(item.traps) && item.traps.length > 2) {
      throw new Error(`Задача ${label(block)}: traps не больше 2`);
    }
    const keyPoints = item.keys.map(flat);
    for (const point of keyPoints) {
      if (point.length < 20) throw new Error(`Задача ${label(block)}: слишком короткий тезис «${point}»`);
      // Опора проверяется по ответу и его сводке «Кратко»: тезис может
      // пересказывать факт сводки, но не должен вводить новый.
      if (groundingShare(point, `${block.answer} ${block.simple}`) < 0.5) {
        throw new Error(`Задача ${label(block)}: тезис не опирается на ответ — «${point}»`);
      }
    }
    if (new Set(keyPoints).size !== keyPoints.length) {
      throw new Error(`Задача ${label(block)}: тезисы повторяются`);
    }
    tasks.push({
      id: tasks.length + 1,
      topic: item.topic,
      title,
      question: block.question,
      answer: block.answer,
      simple: block.simple,
      keyPoints,
      traps: (item.traps ?? []).map(flat),
      source: { file: sourceFile, section: `${block.lesson} · задача ${block.num}` },
      lectures: topic.lectureIds ?? [],
    });
  }

  for (const line of skipped) console.warn(`Пропущена задача: ${line}`);
  return tasks;
}

/**
 * Находит блок по занятию (начало заголовка «## »), подразделу и номеру.
 * Бросает ошибку, если блок не найден: молча пропустить вопрос хуже, чем
 * упасть сборкой — иначе коллоквиум тихо теряет тему.
 */
export function pickBlock(blocks, { lesson, sub, num }, where = "") {
  const found = blocks.find(
    (block) =>
      block.section.startsWith(lesson) &&
      block.subsection.startsWith(sub) &&
      block.num === num,
  );
  if (!found) {
    throw new Error(`Не найден блок: ${lesson} / ${sub} / №${num}${where ? ` (${where})` : ""}`);
  }
  if (found.answer.length < 200) {
    throw new Error(`Пустой или обрезанный «Ответ» у блока ${lesson} / ${sub} / №${num}`);
  }
  return found;
}

/** Подпись источника для карточки: занятие + номер контрольного вопроса. */
export function sourceSection(block) {
  return `${block.lesson} · Контрольный вопрос ${block.num}`;
}

/** Схлопывает текст и применяет точечные правки источника (артефакты методички). */
function applyFixes(text, fixes) {
  let out = text;
  for (const [from, to] of fixes ?? []) {
    if (!out.includes(from)) {
      throw new Error(`Правка не применилась, фрагмент не найден: ${from}`);
    }
    out = out.replace(from, to);
  }
  return flat(out);
}

/**
 * Собирает JSON коллоквиума из методички и курированных keyPoints.
 *
 * Курируется только то, что нельзя вывести из текста: разбиение на темы,
 * keyPoints и traps. title/answer/simple берутся из блока дословно, поэтому
 * повторный запуск даёт тот же файл.
 */
export function buildColloquium({ sourceFile, outFile, meta, topics, items, taskCuration = [] }) {
  const blocks = parseExplanation(path.join(REPO, sourceFile));
  const topicIds = new Set(topics.map((topic) => topic.id));

  const questions = items.map((item, index) => {
    const block = pickBlock(blocks, { lesson: item.lesson, sub: item.sub ?? "Контрольные вопросы", num: item.num }, item.topic);
    if (!topicIds.has(item.topic)) throw new Error(`Неизвестная тема «${item.topic}» у вопроса №${item.num}`);
    if (!Array.isArray(item.keys) || item.keys.length < 4 || item.keys.length > 7) {
      throw new Error(`keyPoints должно быть 4–7: ${item.lesson} №${item.num}`);
    }
    if (Array.isArray(item.traps) && item.traps.length > 2) {
      throw new Error(`traps не больше 2: ${item.lesson} №${item.num}`);
    }
    const answer = applyFixes(block.answer, item.answerFixes);
    if (answer.length < 300) {
      throw new Error(`Ответ короче 300 знаков (${answer.length}): ${item.lesson} №${item.num}`);
    }
    return {
      id: index + 1,
      topic: item.topic,
      title: block.title,
      answer,
      simple: block.simple,
      keyPoints: item.keys.map(flat),
      traps: (item.traps ?? []).map(flat),
      source: { file: sourceFile, section: sourceSection(block) },
      lectures: item.lectures ?? [],
    };
  });

  if (new Set(questions.map((q) => q.title)).size !== questions.length) {
    throw new Error("В коллоквиуме повторяются вопросы — проверьте набор");
  }

  const tasks = buildTasks({
    sourceFile,
    blocks: parseSituations(path.join(REPO, sourceFile)),
    curation: taskCuration,
    topics,
  });

  const payload = { ...meta, topics, questions, tasks, quiz: [] };
  fs.mkdirSync(path.dirname(path.join(REPO, outFile)), { recursive: true });
  fs.writeFileSync(path.join(REPO, outFile), JSON.stringify(payload, null, 2) + "\n", "utf8");

  // Отчёт: сколько вопросов, покрытие источником, длина ответов и keyPoints.
  const withSource = questions.filter((q) => q.source.file && q.source.section).length;
  const lengths = questions.map((q) => q.answer.length);
  const keys = questions.map((q) => q.keyPoints.length);
  console.log(`\n${payload.title}`);
  console.log(`Источник: ${sourceFile} (блоков в файле: ${blocks.length})`);
  console.log(`Файл: ${outFile}`);
  console.log(`Тем: ${topics.length}, вопросов: ${questions.length}, задач: ${tasks.length}`);
  for (const topic of topics) {
    const count = questions.filter((q) => q.topic === topic.id).length;
    console.log(`  ${topic.id.padEnd(14)} ${topic.range.padEnd(7)} ${count}`);
  }
  console.log(`Источник указан: ${withSource}/${questions.length}`);
  console.log(
    `Задачи: ${tasks.length}; тем: ${new Set(tasks.map((task) => task.topic)).size}; keyPoints: ${Math.min(...tasks.map((task) => task.keyPoints.length))}–${Math.max(...tasks.map((task) => task.keyPoints.length))}`,
  );
  console.log(
    `answer: ${Math.min(...lengths)}–${Math.max(...lengths)} знаков; keyPoints: ${Math.min(...keys)}–${Math.max(...keys)}; без «Кратко»: ${questions.filter((q) => !q.simple).length}`,
  );
  return payload;
}
