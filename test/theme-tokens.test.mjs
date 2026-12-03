import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * B-163: подложка страницы обязана идти от темы.
 *
 * `bg-background` в AppShell — единственное место, где фон каркаса берётся
 * Tailwind-утилитой. Захардкоженный #F8FAFC в tailwind.config оставлял фон
 * светлым в тёмных темах, а текст красится `var(--text)` (#E5E7EB): контраст
 * 1.18:1 — заголовки и подписи не читаются. Гейт держит связку «утилита →
 * переменная темы», чтобы правку не откатили обратно в литерал.
 */
const ROOT = path.resolve(import.meta.dirname, "..");

test("bg-background и bg-card берутся из переменных темы, а не из литералов", async () => {
  const cfg = await readFile(path.join(ROOT, "tailwind.config.ts"), "utf8");
  assert.match(cfg, /background:\s*"var\(--background\)"/, "background должен ссылаться на var(--background)");
  assert.match(cfg, /card:\s*"var\(--card\)"/, "card должен ссылаться на var(--card)");
  assert.doesNotMatch(cfg, /\bbackground:\s*"#[0-9A-Fa-f]{3,8}"/, "литерал фона вернёт дефект B-163");
});

test("в globals.css каждая тема задаёт фон и карточку переменными", async () => {
  const css = await readFile(path.join(ROOT, "src/app/globals.css"), "utf8");
  // Тёмные темы — те, где текст светлый: у них фон обязан быть тёмным литералом.
  const dark = [
    { theme: "classic-dark", bg: /--background:\s*#0b1220/i },
    { theme: "midnight", bg: /--background:\s*#0f0a1a/i },
  ];
  for (const { theme, bg } of dark) {
    const at = css.indexOf(`html[data-theme="${theme}"]`);
    assert.ok(at > 0, `нет блока темы ${theme}`);
    const slice = css.slice(at, at + 2500);
    assert.match(slice, bg, `тёмная тема ${theme} должна задавать свой тёмный --background`);
    assert.match(slice, /--card:\s*#/, `тёмная тема ${theme} должна задавать --card`);
    assert.match(slice, /--text:\s*#/, `тёмная тема ${theme} должна задавать --text`);
  }
});
