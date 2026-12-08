#!/usr/bin/env node
/**
 * Публикация чернового банка: проверка схемы → банк в порталы → запись в mc-index.
 *
 * Черновики делают агенты/OCR (`data/chemistry/book/*.json`), а сайт читает только
 * `public/content/portals/mc-<id>.json` + запись в `mc-index.json`. Без этого шага
 * банк существует, но нигде не показывается — руками такую связку легко забыть.
 *
 *   node tools/chem/promote_bank.mjs --file data/chemistry/book/mc-chem-book-3-4.json
 *   node tools/chem/promote_bank.mjs --file <draft> --apply
 *
 * Правила проверки:
 *  * id — только латиница/цифры/дефис: кириллица в имени файла ломает хранилище;
 *  * count == questions.length;
 *  * id вопросов уникальны внутри банка;
 *  * choice-вопрос: ≥2 варианта и correct в диапазоне; text-вопрос: answer + acceptedAnswers;
 *  * selfCheck-вопрос (нет эталона): только непустой текст — он не должен притворяться заданием с ответом;
 *  * у банка должен быть source: без источника банк не публикуется.
 *
 * Код возврата: 0 — проверка прошла (и записано при --apply), 1 — ошибки схемы.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORTALS = path.join(REPO, "public", "content", "portals");
const INDEX = path.join(PORTALS, "mc-index.json");
const APPLY = process.argv.includes("--apply");
const FILE = (() => {
  const inline = process.argv.find((value) => value.startsWith("--file="));
  if (inline) return inline.slice(7);
  const index = process.argv.indexOf("--file");
  return index >= 0 ? process.argv[index + 1] : null;
})();

const ID_OK = /^[a-z0-9][a-z0-9-]{2,60}$/;

/** Возвращает список ошибок; пустой список — банк годен к публикации. */
export function validateBank(bank, { strictText = false } = {}) {
  const errors = [];
  if (!bank || typeof bank !== "object") return ["банк не объект"];
  if (!ID_OK.test(String(bank.id ?? ""))) {
    errors.push(`id «${bank.id}»: только латиница, цифры и дефис (кириллица ломает хранилище)`);
  }
  if (!String(bank.title ?? "").trim()) errors.push("пустой title");
  if (!String(bank.source ?? "").trim()) errors.push("нет source: банк без источника не публикуется");
  if (bank.subjectId !== "chemistry") errors.push(`subjectId «${bank.subjectId}», ожидалось chemistry`);
  const questions = Array.isArray(bank.questions) ? bank.questions : [];
  if (!questions.length) errors.push("нет вопросов");
  if (bank.count !== questions.length) errors.push(`count ${bank.count} ≠ questions ${questions.length}`);

  const seen = new Set();
  for (const question of questions) {
    const id = String(question?.id ?? "");
    if (!id) errors.push("вопрос без id");
    else if (seen.has(id)) errors.push(`повтор id «${id}»`);
    seen.add(id);
    const text = String(question?.text ?? "").trim();
    // Короткие, но валидные формулировки встречаются («Витамин PP:», «Тубазид:»),
    // поэтому порог низкий: пустое и односложное — ошибка, остальное решают варианты.
    if (text.length < 4) errors.push(`${id}: пустой или слишком короткий текст`);
    // OCR обрывает условие не «отсутствием точки» (в сборнике её часто нет), а
    // висячим дефисом или обрубком слова в 1–2 буквы. Именно это и блокируем.
    const dangling = /[-–—]$/.test(text);
    const stub = /\b[а-яa-z]{1,2}$/i.test(text) && !/\b(и|в|на|с|к|о|у|по|из|за|от|до|не|же)$/i.test(text);
    if (strictText && (dangling || stub)) {
      errors.push(`${id}: похоже на обрыв OCR (слово или перенос оборван) — дособерите текст по странице`);
    }

    if (question?.selfCheck === true) {
      if (question.answer) errors.push(`${id}: selfCheck с ответом — либо эталон, либо самопроверка`);
      continue;
    }
    const kind = question?.kind ?? "choice";
    if (kind === "choice") {
      const options = Array.isArray(question?.options) ? question.options : [];
      if (options.length < 2) errors.push(`${id}: вариантов меньше двух`);
      if (!Number.isInteger(question?.correct) || question.correct < 0 || question.correct >= options.length) {
        errors.push(`${id}: correct вне диапазона вариантов`);
      }
    } else if (kind === "text") {
      if (!String(question?.answer ?? "").trim()) errors.push(`${id}: пустой ответ`);
      if (!Array.isArray(question?.acceptedAnswers) || !question.acceptedAnswers.length) {
        errors.push(`${id}: нет acceptedAnswers`);
      }
    } else {
      errors.push(`${id}: неизвестный kind «${kind}»`);
    }
  }
  return errors;
}

/** Запись банка и индекса. Только после успешной проверки. */
export function promote(bank) {
  const target = path.join(PORTALS, `mc-${bank.id}.json`);
  const index = JSON.parse(fs.readFileSync(INDEX, "utf8"));
  fs.writeFileSync(target, `${JSON.stringify(bank, null, 1)}\n`, "utf8");
  const entry = {
    id: bank.id,
    title: bank.title,
    subject: bank.subject,
    subjectId: bank.subjectId,
    topic: bank.topic,
    count: bank.questions.length,
  };
  index.tests = (index.tests ?? []).filter((item) => item.id !== bank.id);
  index.tests.push(entry);
  index.count = index.tests.length;
  fs.writeFileSync(INDEX, `${JSON.stringify(index, null, 1)}\n`, "utf8");
  return { target, entry };
}

function main() {
  if (!FILE) {
    console.error("Укажите --file <черновик банка>");
    return 1;
  }
  if (!fs.existsSync(FILE)) {
    console.error(`Нет файла: ${FILE}`);
    return 1;
  }
  const bank = JSON.parse(fs.readFileSync(FILE, "utf8"));
  const errors = validateBank(bank, { strictText: true });
  if (errors.length) {
    console.error(`банк «${bank.id ?? "?"}» не проходит проверку (${errors.length} ошибок):`);
    for (const error of errors.slice(0, 20)) console.error(`  - ${error}`);
    return 1;
  }
  console.log(`банк «${bank.id}»: ${bank.questions.length} вопросов, проверка пройдена`);
  if (!APPLY) {
    console.log("режим отчёта: ничего не записано. Добавьте --apply");
    return 0;
  }
  const { target, entry } = promote(bank);
  console.log(`записано: ${path.relative(REPO, target)}`);
  console.log(`индекс: добавлена запись ${entry.id} (${entry.count})`);
  console.log("дальше: npm run knowledge:build && npm test");
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  process.exit(main());
}
