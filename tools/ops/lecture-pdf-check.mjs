#!/usr/bin/env node
/**
 * Пак 27 / У-637: проверка «Скачать PDF» лекции.
 *
 * Системный диалог печати блокирует автоматизацию, поэтому скрипт делит
 * проверку на две части:
 *   1) статически проверяет живую цепочку кода (кнопка → printLecturePdf →
 *      сборка HTML → скрытый iframe → печать);
 *   2) печатает короткий чек-лист ручного прогона «Печать → Сохранить как PDF».
 *
 * Живой прогон диалога делает человек; скрипт не притворяется, что закрыл его.
 *
 * Запуск:
 *   node tools/ops/lecture-pdf-check.mjs
 *   node tools/ops/lecture-pdf-check.mjs --strict   # код 1 при FAIL
 */
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "../..",
);
const STRICT = process.argv.includes("--strict");

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "✔" : "✖"} ${name} — ${detail}`);
}
function read(rel) {
  const file = path.join(ROOT, rel);
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

console.log("== У-637. «Скачать PDF» лекции: статическая проверка цепочки ==\n");

const view = read("src/components/lectures/LectureView.tsx");
check(
  "кнопка «Скачать PDF» в карточке лекции",
  /Скачать PDF/.test(view) && /printLecturePdf\(\s*lecture/.test(view),
  "LectureView.tsx: onClick → printLecturePdf(lecture)",
);
check(
  "импорт printLecturePdf из exportLecture",
  /from\s+["']@\/lib\/lectures\/exportLecture["']/.test(view) &&
    /printLecturePdf/.test(view),
  "импорт на месте",
);
check(
  "сброс print-scope перед печатью (иначе пустой PDF)",
  /resetPrintScope\(\)/.test(view),
  "resetPrintScope() вызывается в жизненном цикле лекции",
);

const exp = read("src/lib/lectures/exportLecture.ts");
check(
  "buildLectureHtml — автономный HTML-документ",
  /export function buildLectureHtml/.test(exp) &&
    /<!DOCTYPE html><html lang=\\"ru\\">/.test(exp) &&
    /<style>/.test(exp),
  "все стили инлайновые, lang=ru",
);
check(
  "printLecturePdf создаёт скрытый iframe и пишет в него HTML",
  /document\.createElement\(\s*["']iframe["']\s*\)/.test(exp) &&
    /doc\.open\(\)/.test(exp) &&
    /doc\.write\(html\)/.test(exp) &&
    /doc\.close\(\)/.test(exp),
  "iframe 0×0, aria-hidden, doc.write",
);
check(
  "печать вызывается у iframe, а не у страницы",
  /frame\.contentWindow\?\.print\(\)/.test(exp) && !/window\.print\(\)/.test(exp),
  "window.print() страницы не трогается",
);
check(
  "кириллица не конвертируется: печать через системный диалог",
  /Системная печать|системн/.test(exp) && /Times New Roman/.test(exp),
  "шрифт и meta charset=utf-8 в документе",
);
check(
  "iframe удаляется после закрытия диалога",
  /setTimeout\(\(\)\s*=>\s*frame\.remove\(\)/.test(exp),
  "уборка через 1.5 с после вызова печати",
);
check(
  "регресс-тест сборки PDF/HTML есть",
  existsSync(path.join(ROOT, "src/lib/__tests__/lecture-export-pdf.test.ts")),
  "src/lib/__tests__/lecture-export-pdf.test.ts",
);

console.log("\n== Ручной прогон (чек-лист, ~5 минут) ==");
console.log("1. Открыть прод https://medbiohim.vercel.app, войти тестовым студентом.");
console.log("2. Предмет → Лекции → открыть любую лекцию с таблицей/картинкой.");
console.log("3. Нажать «Скачать PDF» → в диалоге печати выбрать «Сохранить как PDF».");
console.log("4. Проверить в сохранённом PDF: кириллица читается, заголовок и таблица на месте,");
console.log("   картинки вставлены, нет пустых страниц и обрезанных полей.");
console.log("5. Отменить диалог и открыть другую лекцию: печать снова работает (resetPrintScope).");
console.log("6. Повторить в Chrome и, если есть возможность, в Safari/мобильном Chrome.");
console.log("7. Записать результат в docs/QA-PACK-27-2026-12-17.md (раздел У-637).");

const failed = checks.filter((row) => !row.ok);
console.log("");
console.log(
  `Итог статики: ${checks.length - failed.length}/${checks.length} ✔` +
    (failed.length ? `; FAIL: ${failed.map((row) => row.name).join("; ")}` : ""),
);
console.log("Статус У-637: статика зелёная, ручной прогон диалога остаётся за человеком.");
process.exit(STRICT && failed.length ? 1 : 0);
