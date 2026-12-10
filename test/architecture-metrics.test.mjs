/**
 * У-653. Метрики архитектуры считает скрипт, а не человек.
 *
 * `scripts/architecture-metrics.mjs` — единственный источник цифр «сколько
 * страниц/компонентов/маршрутов/LOC». Тест прогоняет его как процесс
 * (быстро, < 5 c) и проверяет, что вывод действительно про этот репозиторий,
 * а не про пустой каталог или вчерашний снимок.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { ROOT, readAppRoutes, readControllers } from "./lib/inventory.mjs";

const run = promisify(execFile);
const SCRIPT = path.join(ROOT, "scripts", "architecture-metrics.mjs");
const OUT = path.join(ROOT, "test", "fixtures", ".metrics-check.md");

async function runScript(args = []) {
  try {
    return await run(process.execPath, [SCRIPT, ...args], {
      cwd: ROOT,
      // Скрипт сам по себе 2 с, но под параллельным пулом node --test на Windows
      // старт процесса и обход дерева съедают десятки секунд: 10 с давали
      // SIGTERM и два ложных падения «отчёт не содержит цифр». 30 с хватало,
      // пока `npm test` не запускали по два-три раза одновременно — тогда
      // дочерний процесс убивали по таймауту, а тест выглядел красным.
      timeout: 120_000,
      maxBuffer: 4 * 1024 * 1024,
    });
  } catch (error) {
    if (error && (error.killed || error.signal)) {
      throw new Error(
        `архитектурные метрики не успели посчитать за 120 с (${error.signal || "убит"}). ` +
          "Обычно это не поломка, а несколько параллельных `npm test` на одной машине: " +
          "дождитесь их и повторите `node --test test/architecture-metrics.test.mjs`.",
      );
    }
    throw error;
  }
}

test("markdown-отчёт содержит все разделы и живые цифры", async () => {
  const { stdout } = await runScript();
  for (const heading of [
    "# Метрики архитектуры MEDBIOHIM",
    "| Метрика | Значение |",
    "## Контроллеры сверх бюджета",
  ]) {
    assert.ok(stdout.includes(heading), `в отчёте нет «${heading}»`);
  }

  const routes = await readAppRoutes();
  assert.match(stdout, new RegExp(`Страницы \\(page\\.tsx\\) \\| ${routes.length} \\|`));
  const over = (await readControllers()).filter((item) => item.loc > 300).length;
  assert.match(stdout, new RegExp(`превышают бюджет 300 строк \\| ${over} \\|`));
  // Цифры не нулевые: пустой каталог дал бы 0 страниц и 0 LOC.
  assert.match(stdout, /\| LOC src\/components \| [1-9]\d{3,} \|/);
  // Отчёт детерминирован: никаких дат «сгенерировано сегодня».
  assert.ok(!/\b20\d{2}-\d{2}-\d{2}\b/.test(stdout), "в отчёт попала дата — diff будет шуметь");
});

test("--json отдаёт валидный JSON и сходится с инвентарём", async () => {
  const { stdout } = await runScript(["--json"]);
  const metrics = JSON.parse(stdout);
  assert.equal(metrics.pages, (await readAppRoutes()).length);
  assert.ok(metrics.endpointPaths >= 140);
  assert.ok(metrics.controllers >= 50);
  assert.equal(metrics.overBudgetControllers.length, (await readControllers()).filter((item) => item.loc > 300).length);
});

test("--out пишет markdown в файл", async () => {
  await runScript(["--out", path.relative(ROOT, OUT)]);
  const text = await readFile(OUT, "utf8");
  assert.ok(text.includes("# Метрики архитектуры MEDBIOHIM"));
  await rm(OUT, { force: true });
});
