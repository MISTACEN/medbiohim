// Ф3-03: изображение микропрепарата в карточках повторения.
// Проверяем формат ответа formatCard (реальный код), перенос картинки из
// вопроса при создании карточки и SQL-строку миграции.
import { readSrsDomain } from "./srs-source.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

let formatCard = null;
try {
  // formatCard вырезаем точечно из shared.ts (как формулы FSRS в srs-fsrs.test.js):
  // сам модуль импортирует только чистые утилиты, его можно исполнить.
  const src = await source("../src/routes/srs/shared.ts");
  const start = src.indexOf("export function formatCard");
  const end = src.indexOf("export async function subjectNames");
  if (start >= 0 && end > start) {
    let body = "function toEpoch(v, f) { const p = Date.parse(String(v || \"\")); return Number.isFinite(p) ? Math.round(p / 1000) : f; }\n" +
      src.slice(start, end)
      .replace(/: SrsRow/g, "")
      .replace(/: Map<string, string>/g, "")
      .replace(/: number/g, "")
      .replace(/export function formatCard/, "function formatCard");
    body += "\nexport { formatCard };";
    const moduleUrl = "data:text/javascript;base64," + Buffer.from(body, "utf8").toString("base64");
    ({ formatCard } = await import(moduleUrl));
  }
} catch (error) {
  console.error("[srs-card-image] formatCard extraction failed:", String(error));
  formatCard = null;
}

test("formatCard returns image_url, null when the card has no image", () => {
  assert.ok(formatCard, "formatCard was not extracted");
  const names = new Map();
  const now = 1700000000;

  const withImage = formatCard(
    { id: "u1", front: "Признак", back: "Почка", image_url: "https://cdn.example.com/kidney.jpg" },
    names,
    now,
  );
  assert.equal(withImage.image_url, "https://cdn.example.com/kidney.jpg");
  // Новое поле добавлено, существующий формат не сломан.
  assert.equal(withImage.front, "Признак");
  assert.equal(withImage.back, "Почка");
  assert.ok("due_at" in withImage && "source" in withImage);

  const withoutImage = formatCard({ id: "u2", front: "Термин", back: "" }, names, now);
  assert.equal(withoutImage.image_url, null, "card without image must answer null, not undefined");

  const emptyImage = formatCard({ id: "u3", front: "x", back: "", image_url: "" }, names, now);
  assert.equal(emptyImage.image_url, null);
});

test("question cards copy the image from the question media at creation", async () => {
  const srs = await readSrsDomain();
  // questions.media (jsonb) читается при наборе колоды (/srs/ensure)...
  assert.match(srs, /\.select\("id,text,answer,subject_id,media"\)/);
  // ...и первый непустой url переносится в image_url новой карточки.
  assert.match(srs, /image_url:\s*questionImageUrl\(/);
  assert.match(srs, /function questionImageUrl\(/);
});

test("card fields include image_url for reads and the created card echo", async () => {
  const srs = await readSrsDomain();
  assert.match(srs, /CARD_FIELDS\s*=\s*"id,user_id,source_type,source_id,front,back,subject_id,subject_slug,topic,ease,interval,reps,due_at,reviewed_at,stability,difficulty,state,lapses,image_url,source_href,created_at,updated_at"/);
});

test("migration adds the image_url column with a documented source", async () => {
  const migration = await source("../../../database/migrations/20261206120000_srs_card_image.sql");
  assert.ok(migration.includes("add column if not exists image_url text"));
  // В шапке объяснено, откуда берётся адрес (media вопроса).
  assert.match(migration, /questions/);
  assert.match(migration, /media/);
});
