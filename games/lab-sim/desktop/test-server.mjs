/**
 * Проверка настольной оболочки без окна: сервер отдаёт игру и модули.
 *
 * Electron на Windows — GUI-подсистема и в headless-сессии падает, поэтому
 * проверяем то, что от него не зависит: локальный сервер и типовая отдача
 * файлов (иначе в собранном приложении будет белый экран).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createStaticServer } = require("./server.js");

test("сервер отдаёт игру и ES-модули с правильными типами", async () => {
  const server = createStaticServer(new URL("..", import.meta.url).pathname.replace(/^\//, ""));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  try {
    const index = await fetch(base + "/");
    assert.equal(index.status, 200);
    assert.match(index.headers.get("content-type") || "", /text\/html/);
    const html = await index.text();
    assert.match(html, /Виртуальная лаборатория/);
    assert.match(html, /src\/main\.js/);

    const main = await fetch(base + "/src/main.js");
    assert.equal(main.status, 200);
    assert.match(main.headers.get("content-type") || "", /javascript/);

    const css = await fetch(base + "/styles.css");
    assert.match(css.headers.get("content-type") || "", /text\/css/);

    const missing = await fetch(base + "/nope.js");
    assert.equal(missing.status, 404);

    // Выход из папки игры наружу — 404, а не содержимое системы.
    const escape = await fetch(base + "/../package.json");
    assert.equal(escape.status, 404);
  } finally {
    server.close();
  }
});
