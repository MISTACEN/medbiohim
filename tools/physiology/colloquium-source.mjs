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
// Разборщик возвращает плоский список блоков и умеет находить блок по
// занятию (префикс заголовка), подразделу и номеру вопроса. Сборщики
// коллоквиумов не выдумывают текст: title/answer/simple берутся отсюда
// дословно, курируются только keyPoints/traps.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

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
export function buildColloquium({ sourceFile, outFile, meta, topics, items }) {
  const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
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

  const payload = { ...meta, topics, questions, tasks: [], quiz: [] };
  fs.mkdirSync(path.dirname(path.join(REPO, outFile)), { recursive: true });
  fs.writeFileSync(path.join(REPO, outFile), JSON.stringify(payload, null, 2) + "\n", "utf8");

  // Отчёт: сколько вопросов, покрытие источником, длина ответов и keyPoints.
  const withSource = questions.filter((q) => q.source.file && q.source.section).length;
  const lengths = questions.map((q) => q.answer.length);
  const keys = questions.map((q) => q.keyPoints.length);
  console.log(`\n${payload.title}`);
  console.log(`Источник: ${sourceFile} (блоков в файле: ${blocks.length})`);
  console.log(`Файл: ${outFile}`);
  console.log(`Тем: ${topics.length}, вопросов: ${questions.length}`);
  for (const topic of topics) {
    const count = questions.filter((q) => q.topic === topic.id).length;
    console.log(`  ${topic.id.padEnd(14)} ${topic.range.padEnd(7)} ${count}`);
  }
  console.log(`Источник указан: ${withSource}/${questions.length}`);
  console.log(
    `answer: ${Math.min(...lengths)}–${Math.max(...lengths)} знаков; keyPoints: ${Math.min(...keys)}–${Math.max(...keys)}; без «Кратко»: ${questions.filter((q) => !q.simple).length}`,
  );
  return payload;
}
