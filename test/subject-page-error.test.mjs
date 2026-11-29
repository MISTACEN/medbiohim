import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (p) => readFile(new URL(p, import.meta.url), "utf8");

test("P-01: ошибка ядра страницы предмета отключает скелетон", async () => {
  const hook = await read("../src/components/subjects/useSubjectPage.ts");
  // `ready` не выставляется при ошибке — значит loading не должен оставаться true.
  assert.match(hook, /const loading = !error && \(coreLoading \|\| !coreLoad\?\.ready\);/);

  const page = await read("../src/app/subjects/[id]/page.tsx");
  const loadingCheck = page.indexOf("if (page.loading)");
  const errorCheck = page.indexOf("if (page.error && !page.subject)");
  assert.ok(loadingCheck > 0 && errorCheck > loadingCheck, "ветка ошибки после проверки загрузки");
  assert.match(page, /К предметам/);
});
