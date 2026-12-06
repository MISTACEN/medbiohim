/**
 * B-120: «Хорошо SM-2» иногда отвечало ошибкой, а повторный прогон проходил.
 * Причина — сводка колоды (до 2000 карточек + счётчик новых вопросов)
 * считалась в том же запросе уже ПОСЛЕ записи карточки: падение или таймаут
 * сводки возвращали 503, хотя оценка сохранилась.
 *
 * Держим правило: карточка отдаётся всегда, сводка — best-effort, клиент
 * умеет жить без неё.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const read = (relative) => readFile(path.join(ROOT, relative), "utf8");

test("B-120: пересчёт сводки не роняет успешный повтор", async () => {
  const route = await read("workers/api/src/routes/srs/03-review.ts");

  assert.ok(
    route.includes('console.error("[srs:review] summary"'),
    "ошибка сводки логируется отдельно от ошибки записи",
  );
  assert.match(route, /let summary: ReturnType<typeof summarize> \| null = null;/, "сводка может быть пустой");
  assert.match(route, /\r?\n\s+summary,\r?\n/, "ответ отдаёт сводку как необязательное поле");

  // Запись карточки (update) должна идти до блока сводки, а не внутри него.
  const updateAt = route.indexOf('.from("srs_cards")');
  const summaryAt = route.indexOf("let summary: ReturnType<typeof summarize>");
  assert.ok(updateAt > -1 && summaryAt > updateAt, "сначала сохраняем карточку, потом считаем сводку");
});

test("B-120: клиент не требует сводку в ответе", async () => {
  const api = await read("src/lib/features-api.ts");
  assert.ok(api.includes("summary: SrsSummary | null"), "тип ответа допускает отсутствие сводки");

  const ui = await read("src/components/cards/SrsReview.tsx");
  assert.ok(ui.includes("if (payload.summary) setSummary"), "сводка применяется только если пришла");
});
