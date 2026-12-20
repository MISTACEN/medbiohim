const test = require("node:test");
const assert = require("node:assert/strict");
const { parseCommand, getCommandResponse } = require("../lib/commands");

test("parses supported slash commands case-insensitively", () => {
  assert.equal(parseCommand("/START"), "start");
  assert.equal(parseCommand("/schedule"), "schedule");
  assert.equal(parseCommand("/help some text"), "help");
});

test("ignores ordinary text and commands addressed to another or unknown bot", () => {
  const previous = process.env.TELEGRAM_BOT_USERNAME;
  delete process.env.TELEGRAM_BOT_USERNAME;
  assert.equal(parseCommand("hello"), null);
  assert.equal(parseCommand("/start@some_bot"), null);
  process.env.TELEGRAM_BOT_USERNAME = "medbiohim_bot";
  assert.equal(parseCommand("/start@another_bot"), null);
  assert.equal(parseCommand("/start@MEDBIOHIM_BOT"), "start");
  if (previous === undefined) delete process.env.TELEGRAM_BOT_USERNAME;
  else process.env.TELEGRAM_BOT_USERNAME = previous;
});

test("creates canonical same-origin-independent platform links", () => {
  const previous = process.env.MEDBIOHIM_APP_URL;
  process.env.MEDBIOHIM_APP_URL = "https://app.example.test/";
  try {
    assert.equal(getCommandResponse("/schedule").url, "https://app.example.test/schedule");
    assert.equal(getCommandResponse("/tests").url, "https://app.example.test/tests");
    assert.equal(getCommandResponse("/subjects").url, "https://app.example.test/subjects");
  } finally {
    if (previous === undefined) delete process.env.MEDBIOHIM_APP_URL;
    else process.env.MEDBIOHIM_APP_URL = previous;
  }
});

test("returns no site links when MEDBIOHIM_APP_URL is not configured", () => {
  const previous = process.env.MEDBIOHIM_APP_URL;
  delete process.env.MEDBIOHIM_APP_URL;
  try {
    assert.equal(getCommandResponse("/schedule").url, null);
    assert.equal(getCommandResponse("/start").webAppUrl, null);
  } finally {
    if (previous === undefined) delete process.env.MEDBIOHIM_APP_URL;
    else process.env.MEDBIOHIM_APP_URL = previous;
  }
});

test("unknown commands return help guidance without private data", () => {
  const result = getCommandResponse("/delete_my_account");
  assert.match(result.text, /\/help/);
  assert.equal(result.url, null);
});

test("privacy response explicitly avoids account-bound data", () => {
  const result = getCommandResponse("/privacy");
  assert.match(result.text, /не связывает Telegram с аккаунтом/);
  assert.equal(result.url, null);
});


test("/start and /app offer the Telegram Web App entry point", () => {
  const previous = process.env.MEDBIOHIM_APP_URL;
  process.env.MEDBIOHIM_APP_URL = "https://app.example.test";
  try {
    const start = getCommandResponse("/start");
    const app = getCommandResponse("/app");
    assert.equal(start.webAppUrl, "https://app.example.test/");
    assert.equal(app.webAppUrl, "https://app.example.test/");
    assert.equal(start.url, null);
  } finally {
    if (previous === undefined) delete process.env.MEDBIOHIM_APP_URL;
    else process.env.MEDBIOHIM_APP_URL = previous;
  }
});
