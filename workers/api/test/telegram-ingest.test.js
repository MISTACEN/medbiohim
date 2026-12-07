import { readTelegramIngestDomain } from "./telegram-ingest-source.js";
import { adminRoutesSource } from "./helpers/admin-routes.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("Telegram ingest is mounted and protected by a shared secret", async () => {
  const index = await source("../src/index.ts");
  const route = await readTelegramIngestDomain();
  assert.match(index, /v1\.route\("\/telegram", telegramIngest\)/);
  assert.match(route, /telegramIngest\.post\("\/ingest"/);
  assert.match(route, /env\.TELEGRAM_INGEST_SECRET \|\| env\.TELEGRAM_WEBHOOK_SECRET/);
  assert.match(route, /TELEGRAM_BOT_VERIFY_INGEST_URL/);
  assert.match(route, /verifyRateLimited/);
  assert.match(route, /x-telegram-bot-api-secret-token/);
  assert.match(route, /constantTimeEqual/);
  assert.doesNotMatch(route, /console\.log\([^)]*secret/i);
  // Workers не поддерживает redirect "error": health и фолбэк-проверка падали.
  assert.doesNotMatch(route, /redirect: "error"/);
});

test("ingest classifies every text message and creates a draft only above threshold", async () => {
  const route = await readTelegramIngestDomain();
  assert.match(route, /classifyMessage\(c\.env/);
  assert.match(route, /HOMEWORK_THRESHOLD = 0\.65/);
  assert.match(route, /classification\.category !== "homework" \|\| classification\.confidence < HOMEWORK_THRESHOLD/);
  assert.match(route, /createHomeworkDraft/);
  assert.match(route, /material_candidate/);
});

test("homework above threshold becomes a draft, never a direct homework", async () => {
  // Ф6-05: в ДЗ группы задание попадает только после подтверждения черновика.
  const route = await readTelegramIngestDomain();
  assert.match(route, /status: "draft_created"/);
  assert.match(route, /await createHomeworkDraft\(db, messageRow, chat, classification\)/);
  assert.doesNotMatch(route, /await publishTelegramHomework\(db, stored, chat, classification\)/);
  assert.match(route, /replyForDraft\(classification\)/);
  assert.doesNotMatch(route, /status: published\.created \? "homework_created"/);
});

test("ordinary chatter never triggers a bot reply", async () => {
  const route = await readTelegramIngestDomain();
  assert.match(route, /classification\.category === "homework" \|\| classification\.category === "material_candidate"/);
  assert.doesNotMatch(route, /category === "other" && classification\.confidence <= 0\.6/);
});

test("admin can see AI status, messages and publish a missed homework", async () => {
  const admin = await adminRoutesSource();
  for (const contract of [
    'admin.get("/telegram/ai-status"',
    'admin.get("/telegram/messages"',
    'admin.post("/telegram/messages/:id/publish"',
    'admin.post("/telegram/set-webhook"',
  ]) assert.ok(admin.includes(contract), "missing admin contract: " + contract);
  assert.match(admin, /workersAiConfigured\(c\.env\)/);
  assert.match(admin, /publishTelegramHomework\(db, message, chat, classification\)/);
});

test("Workers AI is bound without API keys; GigaChat is optional", async () => {
  const wrangler = await source("../wrangler.toml");
  const env = await source("../src/env.ts");
  assert.match(wrangler, /\[ai\]\r?\nbinding = "AI"/);
  assert.match(wrangler, /AI_SORT_PROVIDER = "cloudflare"/);
  assert.match(wrangler, /@cf\/meta\/llama-3\.1-8b-instruct-fp8/);
  assert.doesNotMatch(wrangler, /GIGACHAT_RELAY_URL/);
  assert.match(env, /AI\?: Ai/);
  assert.match(env, /AI_SORT_PROVIDER\?: string/);
});

test("вебхук по умолчанию указывает на боевой маршрут /api/v1/telegram/ingest", async () => {
  // Найдено 07.12: админка ставила /telegram/webhook, а маршрут — /telegram/ingest.
  // Telegram получал 404 и уходил в бесконечные повторы.
  const admin = await adminRoutesSource();
  assert.match(admin, /\/api\/v1\/telegram\/ingest/);
  assert.doesNotMatch(admin, /\/api\/v1\/telegram\/webhook/);
  assert.doesNotMatch(admin, /origin \+ "\/api\/webhook"/);
});

test("повторная доставка не теряет сообщение: незавершённое обрабатывается заново", async () => {
  // Раньше любой повтор возвращал duplicate: если первый проход падал между
  // INSERT и классификацией, сообщение навсегда оставалось в processing.
  const route = await readTelegramIngestDomain();
  assert.match(route, /status === "received" \|\| status === "processing"/);
  assert.match(route, /textChanged/);
  assert.match(route, /Failed to resume Telegram message/);
  assert.match(route, /processing_status: "received"/);
});
