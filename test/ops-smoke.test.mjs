import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";

/**
 * Smoke-тест — это то, что запускают после деплоя и читают глазами в CI.
 * Значит главное свойство: он обязан ПАДАТЬ, когда API отвечает не так.
 * Здесь проверяем именно это — на заведомо мёртвом адресе код возврата 1.
 */
test("smoke падает на мёртвом адресе", () => {
  const result = spawnSync("node", ["tools/ops/smoke.mjs", "--base=http://localhost:1", "--timeout=300"], {
    cwd: process.cwd(),
    encoding: "utf8",
    timeout: 30000,
  });
  assert.equal(result.status, 1, "код возврата должен быть 1");
  assert.match(String(result.stderr || ""), /провалено/, "в stderr должно быть объяснение провала");
});

test("smoke принимает base из SMOKE_BASE и показывает пять проверок", () => {
  const result = spawnSync("node", ["tools/ops/smoke.mjs", "--timeout=300"], {
    cwd: process.cwd(),
    encoding: "utf8",
    env: { ...process.env, SMOKE_BASE: "http://localhost:1" },
    timeout: 30000,
  });
  const output = String(result.stdout || "");
  for (const name of ["health", "каталог предметов", "тесты без входа", "профиль без входа", "SRS-фото без входа"]) {
    assert.ok(output.includes(name), `в выводе нет проверки «${name}»`);
  }
  assert.equal(result.status, 1);
});
