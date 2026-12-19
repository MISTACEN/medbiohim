/**
 * У-650: доставка Telegram-уведомления о новом ДЗ (`notifyGroupNewHomework`).
 *
 * Проверяем то, что раньше не покрывалось тестами: запрос уходит на
 * `TELEGRAM_NOTIFY_URL` через binding бота (не публичным fetch), с заголовком
 * `x-medbiohim-internal`, в теле — `chat_id` каждого активного чата группы и
 * экранированный HTML; без чатов/секрета/группы запросов нет; ошибка бота не
 * роняет создание ДЗ.
 *
 * Run: node --test test/notifications-telegram.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through */
      }
    }
    return nextResolve(specifier, context);
  },
});
test.after(() => hooks.deregister());

const { notifyGroupNewHomework, escapeHwHtml } = await import("../src/routes/homework/shared.ts");

const GROUP = "a1000000-0000-4000-8000-000000000001";

const HOMEWORK = {
  id: "hw-1",
  title: "Реферат <ЦНС> & задачи",
  due_date: "2026-12-20",
  group_id: GROUP,
  subjects: { name: "Гистология" },
};

function dbWithChats(chats) {
  const calls = [];
  return {
    calls,
    db: {
      from(table) {
        const query = {
          table,
          select() { return query; },
          eq() { return query; },
          limit() { return query; },
          then(onFulfilled, onRejected) {
            calls.push(table);
            const data = table === "telegram_bot_chats" ? chats : [];
            return Promise.resolve({ data, error: null }).then(onFulfilled, onRejected);
          },
        };
        return query;
      },
    },
  };
}

function makeEnv(requests, extra = {}) {
  return {
    TELEGRAM_NOTIFY_URL: "https://bot.example/api/notify",
    TELEGRAM_INTERNAL_SECRET: "internal-secret",
    TELEGRAM_BOT: {
      async fetch(url, init) {
        requests.push({ url, init });
        return { ok: true, status: 200 };
      },
    },
    ...extra,
  };
}

async function deliver(env, homework, chats) {
  const { db, calls } = dbWithChats(chats);
  const pending = [];
  const executionCtx = { waitUntil: (promise) => pending.push(promise) };
  await notifyGroupNewHomework(env, executionCtx, homework, db);
  await Promise.all(pending);
  return { chatsQueried: calls, pending };
}

test("escapeHwHtml экранирует только служебные символы Telegram HTML", () => {
  assert.equal(escapeHwHtml("a < b & c > d"), "a &lt; b &amp; c &gt; d");
  assert.equal(escapeHwHtml(""), "");
});

test("новое ДЗ: запрос в бота на каждый активный чат группы, с секретом и HTML", async () => {
  const requests = [];
  const { chatsQueried } = await deliver(makeEnv(requests), HOMEWORK, [
    { telegram_chat_id: -100123456 },
    { telegram_chat_id: -100654321 },
  ]);

  assert.deepEqual(chatsQueried, ["telegram_bot_chats"]);
  assert.equal(requests.length, 2);

  for (const [index, expectedChat] of [-100123456, -100654321].entries()) {
    const { url, init } = requests[index];
    assert.equal(url, "https://bot.example/api/notify");
    assert.equal(init.method, "POST");
    assert.equal(init.headers["content-type"], "application/json");
    assert.equal(init.headers["x-medbiohim-internal"], "internal-secret");
    const body = JSON.parse(init.body);
    assert.equal(body.chat_id, expectedChat);
    assert.match(body.html, /<b>📝 Новое задание<\/b>/);
    assert.match(body.html, /Реферат &lt;ЦНС&gt; &amp; задачи/);
    assert.match(body.html, /📚 Гистология/);
    assert.match(body.html, /⏰ Срок: <b>20\.12\.2026<\/b>/);
  }
});

test("WEBHOOK_SECRET — фолбэк общего секрета, если INTERNAL_SECRET не задан", async () => {
  const requests = [];
  const env = makeEnv(requests, { TELEGRAM_INTERNAL_SECRET: undefined, TELEGRAM_WEBHOOK_SECRET: "hook-secret" });
  await deliver(env, HOMEWORK, [{ telegram_chat_id: -100123456 }]);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].init.headers["x-medbiohim-internal"], "hook-secret");
});

test("без привязанных чатов, секрета, URL или группы запросов нет", async () => {
  const requests = [];
  const env = makeEnv(requests);

  await deliver(env, HOMEWORK, []);
  assert.equal(requests.length, 0, "нет чатов — нет запросов");

  await deliver(makeEnv(requests, { TELEGRAM_INTERNAL_SECRET: undefined, TELEGRAM_WEBHOOK_SECRET: undefined }), HOMEWORK, [
    { telegram_chat_id: -100123456 },
  ]);
  assert.equal(requests.length, 0, "нет секрета — нет запросов");

  await deliver(makeEnv(requests, { TELEGRAM_NOTIFY_URL: "" }), HOMEWORK, [{ telegram_chat_id: -100123456 }]);
  assert.equal(requests.length, 0, "нет URL — нет запросов");

  await deliver(env, { ...HOMEWORK, group_id: null }, [{ telegram_chat_id: -100123456 }]);
  assert.equal(requests.length, 0, "личное ДЗ в чат группы не шлётся");
});

test("ответ бота не 2xx и сетевая ошибка не роняют создание ДЗ", async () => {
  const logs = [];
  const originalError = console.error;
  console.error = (...args) => logs.push(args.join(" "));
  try {
    const failing = makeEnv([], {
      TELEGRAM_BOT: {
        async fetch() {
          return { ok: false, status: 500 };
        },
      },
    });
    const { pending } = await deliver(failing, HOMEWORK, [{ telegram_chat_id: -100123456 }]);
    assert.equal(pending.length, 1);
    await assert.doesNotReject(Promise.all(pending));
    assert.match(logs.join("\n"), /\[homework:notify\] 500/);

    logs.length = 0;
    const throwing = makeEnv([], {
      TELEGRAM_BOT: {
        async fetch() {
          throw new Error("network down");
        },
      },
    });
    const second = await deliver(throwing, HOMEWORK, [{ telegram_chat_id: -100123456 }]);
    await assert.doesNotReject(Promise.all(second.pending));
    assert.match(logs.join("\n"), /network down/);
  } finally {
    console.error = originalError;
  }
});
