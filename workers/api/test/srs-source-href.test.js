import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFile(path.join(ROOT, rel), "utf8");

/**
 * У-798: контекстные SRS-карточки — ссылка на источник.
 * source_href хранится в карточке, отдаётся клиенту, принимается только
 * относительный путь сайта, фильтр по source_href есть, карточки из вопросов
 * сразу получают ссылку на вопрос.
 */
test("SRS: source_href в полях, формате, фильтре и валидации", async () => {
  const shared = await read("src/routes/srs/shared.ts");
  assert.match(shared, /image_url,source_href,created_at/);
  assert.match(shared, /export function safeSourceHref/);
  assert.match(shared, /raw\.startsWith\("\/"\) \|\| raw\.startsWith\("\/\/"\)/);
  assert.match(shared, /source_href: row\.source_href \? String\(row\.source_href\) : null/);
  assert.match(shared, /if \(sourceHref && String\(row\.source_href \|\| ""\) !== sourceHref\) return false;/);

  const cards = await read("src/routes/srs/02-cards.ts");
  assert.match(cards, /sourceHref: c\.req\.query\("source_href"\)/);
  assert.match(cards, /VALIDATION_ERROR", "Ссылка на источник должна быть путём сайта/);
  assert.match(cards, /source_href: sourceHref,/);

  const summary = await read("src/routes/srs/01-summary.ts");
  const links = summary.match(/source_href: `\/tests\?view=questions&id=\$\{encodeURIComponent\(/g) || [];
  assert.equal(links.length, 2, "оба пути создания карточек из вопросов ставят ссылку");
});
