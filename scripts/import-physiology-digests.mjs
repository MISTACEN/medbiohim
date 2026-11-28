/**
 * Разбор «дайджестов» физиологии в структурированные данные для сайта.
 *
 * Источник — `docs/physiology-digests/<topic>-2026-11-28.md`: методичка, разбитая
 * на занятия (`##`), внутри — разделы (`###`): контрольные вопросы, учебные
 * задачи, практические работы, ситуационные задачи, эссе, тестовые задания.
 *
 * Результат — `data/physiology-digests/<topic>.json`: занятия → разделы →
 * пункты. Изображения внутри пункта сохраняются ссылкой (`/content/physiology/...`).
 * Ничего не публикует: это данные, которые дальше читает страница сайта.
 *
 *   node scripts/import-physiology-digests.mjs
 */
import fs from "node:fs";
import path from "node:path";

const SRC = "docs/physiology-digests";
const OUT = "public/content/physiology/digests";

/** Заголовок раздела → тип, чтобы UI мог группировать и подписывать. */
function sectionKind(title) {
  const value = title.toLowerCase();
  if (value.includes("контрольные вопросы")) return "questions";
  if (value.includes("учебные задачи")) return "tasks";
  if (value.includes("практические работы")) return "practical";
  if (value.includes("ситуационные задачи")) return "situational";
  if (value.includes("эссе")) return "essay";
  if (value.includes("тестовые задания")) return "tests";
  if (value.includes("итог") || value.includes("коллоквиум")) return "final";
  return "other";
}

/** Пункт: строка «1. текст» + возможные продолжения и картинки. */
function parseItems(lines) {
  const items = [];
  let current = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) continue;
    const numbered = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    if (numbered) {
      if (current) items.push(current);
      current = { n: Number(numbered[1]), text: numbered[2].trim(), images: [] };
      continue;
    }
    if (bullet && !current) {
      current = { n: null, text: bullet[1].trim(), images: [] };
      continue;
    }
    const image = line.match(/!\[[^\]]*]\(([^)]+)\)/);
    if (image && current) {
      current.images.push(image[1]);
      continue;
    }
    if (current) current.text = `${current.text} ${line.trim()}`.trim();
  }
  if (current) items.push(current);
  // Картинка может стоять отдельным пунктом: переносим её к предыдущему.
  const merged = [];
  for (const item of items) {
    const imageOnly = item.text.match(/^!\[[^\]]*]\(([^)]+)\)$/);
    if (imageOnly && merged.length) {
      merged[merged.length - 1].images.push(imageOnly[1]);
      continue;
    }
    merged.push(item);
  }
  return merged.map((item) => ({
    number: item.n,
    text: item.text.replace(/!\[[^\]]*]\([^)]+\)/g, "").trim(),
    images: item.images,
  }));
}

const files = fs.existsSync(SRC) ? fs.readdirSync(SRC).filter((file) => file.endsWith(".md")) : [];
if (!files.length) {
  console.error("нет .md в", SRC);
  process.exit(2);
}
fs.mkdirSync(OUT, { recursive: true });

const report = [];
for (const file of files) {
  const slug = file.replace(/-2026-\d\d-\d\d\.md$/, "").replace(/\.md$/, "");
  const lines = fs.readFileSync(path.join(SRC, file), "utf8").split(/\r?\n/);
  const lessons = [];
  let lesson = null;
  let section = null;

  for (const line of lines) {
    const h2 = line.match(/^##\s+(.*)$/);
    const h3 = line.match(/^###\s+(.*)$/);
    if (h3 && lesson) {
      if (section) section.items.push(...parseItems(section.buffer));
      section = { kind: sectionKind(h3[1]), title: h3[1].trim(), items: [], buffer: [] };
      lesson.sections.push(section);
      continue;
    }
    if (h2) {
      if (section && lesson) section.items.push(...parseItems(section.buffer));
      section = null;
      lesson = { title: h2[1].trim(), sections: [] };
      lessons.push(lesson);
      continue;
    }
    if (section) section.buffer.push(line);
  }
  if (section && lesson) section.items.push(...parseItems(section.buffer));

  const clean = lessons
    .filter((entry) => entry.sections.length)
    .map((entry, index) => ({
      number: index + 1,
      title: entry.title,
      sections: entry.sections.map(({ kind, title, items }) => ({ kind, title, items })),
    }));

  const payload = {
    source: path.join(SRC, file),
    generated_at: new Date().toISOString(),
    lessons: clean,
  };
  fs.writeFileSync(path.join(OUT, `${slug}.json`), JSON.stringify(payload, null, 2) + "\n", "utf8");

  const items = clean.reduce(
    (sum, entry) => sum + entry.sections.reduce((inner, part) => inner + part.items.length, 0),
    0,
  );
  report.push({ file: `${slug}.json`, lessons: clean.length, sections: clean.reduce((s, l) => s + l.sections.length, 0), items });
}

console.log(JSON.stringify(report, null, 2));
