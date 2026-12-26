import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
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
  for (const name of ["health", "каталог без входа", "тесты без входа", "профиль без входа", "SRS-фото без входа"]) {
    assert.ok(output.includes(name), `в выводе нет проверки «${name}»`);
  }
  assert.equal(result.status, 1);
});

test("smoke повторяет health после таймаута холодного старта", { timeout: 15000 }, async () => {
  let healthHits = 0;
  const server = http.createServer((req, res) => {
    if (req.url === "/api/v1/health") {
      healthHits += 1;
      const delay = healthHits === 1 ? 450 : 0;
      setTimeout(() => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end('{"ok":true}');
      }, delay);
      return;
    }
    res.writeHead(401, { "content-type": "application/json" });
    res.end('{"ok":false}');
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    const child = spawn("node", ["tools/ops/smoke.mjs", `--base=http://127.0.0.1:${port}`, "--timeout=250"], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    const code = await new Promise((resolve) => child.on("close", resolve));
    assert.equal(code, 0, stderr || stdout);
    assert.match(stdout, /health\s+200/, "health должен пройти после повтора");
    assert.ok(healthHits >= 2, "первый health оборван таймаутом, второй — повтор");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
