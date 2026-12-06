import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/**
 * Раскладка тестовых банков физиологии по занятиям.
 *
 * Источник данных — те же JSON, что грузит сайт: `public/content/physiology/*.json`.
 * Инварианты:
 *  - подразделы банка делят его вопросы подряд, без дыр и перекрытий;
 *  - сумма подразделов равна числу вопросов банка;
 *  - `lessons[].tests` ссылается только на существующие банк/подраздел;
 *  - каждый подраздел привязан ровно к одному занятию.
 */

const ROOT = new URL("../", import.meta.url);
const CONTENT = new URL("public/content/physiology/", ROOT);

/** Методички, в которых раскладка по занятиям обязательна. */
const SLUGS = ["krov-endokrin", "pishchevarenie-obmen", "sensornye-vnd", "cns"];

function readJson(url) {
  return JSON.parse(readFileSync(url, "utf8"));
}

/** Вопросы банка в порядке массива: `number` и есть нумерация бланка. */
function bankNumbers(bank) {
  return (bank.questions || []).map((question) => Number(question?.number));
}

/** Раскладка одного банка: индексы начала/конца каждого подраздела. */
function layout(bank) {
  const numbers = bankNumbers(bank);
  const subsections = Array.isArray(bank.subsections) ? bank.subsections : [];
  const spans = [];
  let cursor = 0;
  for (const subsection of subsections) {
    const from = Number(subsection.from);
    const to = Number(subsection.to);
    assert.ok(Number.isInteger(from) && Number.isInteger(to), "подраздел без числовых границ");
    assert.ok(to > from, `${subsection.title}: пустой диапазон ${from}–${to}`);
    const count = to - from + 1;
    assert.ok(cursor < numbers.length, `${subsection.title}: подраздел за концом банка`);
    assert.equal(numbers[cursor], from, `${subsection.title}: ожидался вопрос ${numbers[cursor]}, а не ${from}`);
    const last = cursor + count - 1;
    assert.ok(last < numbers.length, `${subsection.title}: диапазон ${from}–${to} выходит за банк`);
    assert.equal(numbers[last], to, `${subsection.title}: диапазон не заканчивается вопросом ${to}`);
    spans.push({ index: spans.length, from, to, count, start: cursor, end: last });
    cursor = last + 1;
  }
  return { numbers, spans, tail: numbers.length - cursor };
}

for (const slug of SLUGS) {
  const manual = readJson(new URL(`${slug}.json`, CONTENT));
  const banks = Array.isArray(manual.banks) ? manual.banks : [];

  test(`${slug}: подразделы покрывают вопросы банка подряд, без дыр и перекрытий`, () => {
    for (const [bankIndex, bank] of banks.entries()) {
      const { numbers, spans, tail } = layout(bank);
      assert.ok(spans.length > 0, `${slug}: банк ${bankIndex} без подразделов`);
      assert.equal(tail, 0, `${slug}: банк ${bankIndex} — после последнего подраздела осталось ${tail} вопросов`);
      for (let index = 1; index < numbers.length; index += 1) {
        assert.ok(numbers[index] > numbers[index - 1], `${slug}: банк ${bankIndex} — номера вопросов не возрастают`);
      }
    }
  });

  test(`${slug}: сумма подразделов равна числу вопросов банка`, () => {
    for (const [bankIndex, bank] of banks.entries()) {
      const { spans } = layout(bank);
      const total = spans.reduce((sum, span) => sum + span.count, 0);
      assert.equal(total, bank.questions.length, `${slug}: банк ${bankIndex} — ${total} ≠ ${bank.questions.length}`);
    }
  });

  test(`${slug}: lessons[].tests ссылается на существующие банк и подраздел`, () => {
    for (const lesson of manual.lessons) {
      assert.ok(Array.isArray(lesson.tests), `${lesson.id}: tests не массив`);
      for (const entry of lesson.tests) {
        assert.ok(Number.isInteger(entry.bank), `${lesson.id}: нет индекса банка`);
        const bank = banks[entry.bank];
        assert.ok(bank, `${lesson.id}: банк ${entry.bank} не существует`);
        const spans = layout(bank).spans;
        if (entry.subsection === null) {
          // `null` — весь банк целиком; допустимо только если подразделов нет.
          assert.equal(spans.length, 0, `${lesson.id}: банк ${entry.bank} привязан целиком, хотя у него есть подразделы`);
          const numbers = bankNumbers(bank);
          assert.equal(entry.from, numbers[0], `${lesson.id}: from не совпадает с началом банка`);
          assert.equal(entry.to, numbers[numbers.length - 1], `${lesson.id}: to не совпадает с концом банка`);
          continue;
        }
        assert.ok(Number.isInteger(entry.subsection), `${lesson.id}: нет индекса подраздела`);
        const span = spans[entry.subsection];
        assert.ok(span, `${lesson.id}: подраздел ${entry.subsection} банка ${entry.bank} не существует`);
        assert.equal(entry.from, span.from, `${lesson.id}: from не совпадает с подразделом`);
        assert.equal(entry.to, span.to, `${lesson.id}: to не совпадает с подразделом`);
        assert.equal(entry.title, bank.subsections[entry.subsection].title, `${lesson.id}: title не совпадает с подразделом`);
        // Совместимость с прежним контрактом группы «{title, questions}»:
        // вопросы живут в банке, здесь дубликата нет — иначе они посчитаются дважды.
        if (entry.questions !== undefined) {
          assert.ok(Array.isArray(entry.questions), `${lesson.id}: questions не массив`);
          assert.equal(entry.questions.length, 0, `${lesson.id}: вопросы продублированы из банка`);
        }
      }
    }
  });

  test(`${slug}: каждый подраздел привязан ровно к одному занятию`, () => {
    const owners = new Map();
    for (const lesson of manual.lessons) {
      for (const entry of lesson.tests) {
        const key = `${entry.bank}:${entry.subsection}`;
        const previous = owners.get(key);
        assert.equal(previous, undefined, `${slug}: подраздел ${key} привязан и к занятию ${previous}, и к ${lesson.number}`);
        owners.set(key, lesson.number);
      }
    }
    for (const [bankIndex, bank] of banks.entries()) {
      for (const span of layout(bank).spans) {
        const key = `${bankIndex}:${span.index}`;
        assert.ok(owners.has(key), `${slug}: подраздел ${key} (${span.from}–${span.to}) не привязан ни к одному занятию`);
      }
    }
    assert.equal(owners.size, banks.reduce((sum, bank) => sum + (bank.subsections?.length || 0), 0));
  });
}
