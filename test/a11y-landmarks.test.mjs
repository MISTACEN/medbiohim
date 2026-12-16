/**
 * У-134. Подготовка к прогону NVDA: статические ориентиры и обход по клавиатуре.
 *
 * Держит то, что скринридер читает первым: язык документа, skip-link, один
 * ориентир main с id для перехода и tabIndex=-1 (чтобы после Enter фокус реально
 * вставал на main), именованные nav, вкладки с ролью tablist и стрелками.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { ROOT } from "./lib/inventory.mjs";

const read = (rel) => readFile(path.join(ROOT, rel), "utf8");

test("У-134: язык документа ru и skip-link «Перейти к содержимому» → #main", async () => {
  const layout = await read("src/app/layout.tsx");
  assert.match(layout, /<html[^>]*\blang="ru"/);
  assert.match(layout, /<a href="#main" className="skip-link">Перейти к содержимому<\/a>/);
});

test("У-134: main#main получает фокус после skip-link (tabIndex=-1)", async () => {
  const shell = await read("src/components/layout/AppShell.tsx");
  assert.match(shell, /<main\s+id="main"\s+tabIndex=\{-1\}/);
});

test("У-134: у всех ориентиров nav есть имя", async () => {
  const sidebar = await read("src/components/layout/Sidebar.tsx");
  const mobile = await read("src/components/layout/MobileNav.tsx");
  const crumbs = await read("src/components/layout/Breadcrumbs.tsx");
  assert.match(sidebar, /<nav aria-label="Разделы сайта"/);
  assert.match(mobile, /aria-label="Основная навигация"/);
  assert.match(crumbs, /<nav aria-label="Хлебные крошки"/);
});

test("У-134: вкладки предмета — tablist с именем, role=tab и стрелки клавиатуры", async () => {
  const tabs = await read("src/components/subjects/SubjectTabs.tsx");
  const nav = await read("src/components/subjects/tab-nav.ts");
  assert.match(tabs, /role="tablist"/);
  assert.match(tabs, /aria-label=\{label\}/);
  assert.match(tabs, /label = "Разделы предмета"/);
  assert.match(tabs, /role="tab"/);
  assert.match(nav, /ArrowRight/);
  assert.match(nav, /ArrowLeft/);
});
