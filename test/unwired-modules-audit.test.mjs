/**
 * Аудит «модули в main, но не подключены» (tools/ops/unwired-modules-audit.mjs).
 *
 * 1) Алгоритм достижимости проверяется на временном дереве: страница тянет
 *    компонент статически, тот — динамическим import(), а «сирота» остаётся
 *    в отчёте.
 * 2) Регрессия волн: модули, которые лежали в main без подключения, теперь
 *    достижимы со страниц — MnemonicQueue (У-788, через MnemonicReviewPanel на
 *    /teacher и /admin/mnemonics), OcclusionEditor (У-805, через OcclusionStudio
 *    на /tools) и PreClassPackCard (У-783, через PreClassPackSection в панели
 *    занятия на /schedule); LibraryPreviewBadge (список «Мои файлы»),
 *    CurriculumFilters/CurriculumItemCard (CurriculumPlanList в блоке
 *    «Официальный учебный план» на /study#plan) и TrainerStatsCard (вкладка
 *    «Тренажёр» на /subjects/[id]).
 * 3) Мёртвый ProgressSection удалён, его виджет симуляций переехал в ProgressPage.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { auditUnwiredModules } from "../tools/ops/unwired-modules-audit.mjs";

async function write(root, rel, text) {
  const file = path.join(root, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text, "utf8");
}

test("аудит находит сироту и не считает подключёнными только статические импорты", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "mbh-unwired-"));
  try {
    await write(
      root,
      "src/app/page.tsx",
      [
        'import { Shell } from "@/components/Shell";',
        'const Dyn = dynamic(() => import("@/components/Dyn"), { ssr: false });',
        "export default function Page() { return <Shell />; }",
      ].join("\n"),
    );
    await write(
      root,
      "src/components/Shell.tsx",
      'import { Inner } from "./Inner";\nexport function Shell() { return <Inner />; }\n',
    );
    await write(root, "src/components/Inner.tsx", "export function Inner() { return null; }\n");
    await write(root, "src/components/Dyn.tsx", "export function Dyn() { return null; }\n");
    await write(root, "src/components/Orphan.tsx", "export function Orphan() { return null; }\n");
    await write(
      root,
      "src/components/__tests__/Orphan.test.tsx",
      'import { Orphan } from "../Orphan";\n',
    );

    const unwired = await auditUnwiredModules(root);
    assert.deepEqual(
      unwired.map((item) => item.relative),
      ["src/components/Orphan.tsx"],
      "достижимые через static/dynamic импорт компоненты не попадают в отчёт",
    );
    assert.deepEqual(unwired[0].components, ["Orphan"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("У-788/У-805/У-783 и волна сирот: подключённые модули достижимы со страниц", async () => {
  const unwired = await auditUnwiredModules();
  const files = unwired.flatMap((item) => item.components.map((name) => ({ name, relative: item.relative })));
  const byName = new Map(files.map((item) => [item.name, item.relative]));

  const wired = [
    "MnemonicQueue",
    "OcclusionEditor",
    "PreClassPackCard",
    "LibraryPreviewBadge",
    "CurriculumFilters",
    "CurriculumItemCard",
    "TrainerStatsCard",
  ];
  for (const name of wired) {
    assert.equal(
      byName.get(name),
      undefined,
      `${name} снова не подключён (${byName.get(name)}) — верните его на страницу или обновите контракт`,
    );
  }
});

test("мёртвый ProgressSection удалён и не числится в сиротах", async () => {
  const unwired = await auditUnwiredModules();
  assert.ok(
    !unwired.some((item) => item.relative.includes("ProgressSection")),
    "ProgressSection не должен возвращаться: его виджет симуляций живёт в ProgressPage",
  );
  const { existsSync } = await import("node:fs");
  assert.equal(
    existsSync(new URL("../src/components/learning/ProgressSection.tsx", import.meta.url)),
    false,
    "src/components/learning/ProgressSection.tsx удалён — не восстанавливайте его без подключения к экрану",
  );
});

test("отчёт не путает тестовые файлы с подключением", async () => {
  const unwired = await auditUnwiredModules();
  for (const item of unwired) {
    assert.ok(!item.relative.includes("__tests__"), `${item.relative}: тестовый файл в отчёте`);
    assert.ok(item.components.length > 0, `${item.relative}: пустой список компонентов`);
  }
});
