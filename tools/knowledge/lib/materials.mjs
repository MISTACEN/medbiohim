/**
 * Материалы -> чанки (`public/content/knowledge-src/materials/<subject>.json`).
 *
 * Корпус собирает другой инструмент (`tools/knowledge-src/extract_materials.mjs`)
 * из `public.materials.content_html`. Здесь только чтение: заголовок страницы +
 * её текст. Пустая папка — нормальное состояние (корпус ещё не собран), это не
 * ошибка: возвращаем пустой список и пишем об этом в отчёте.
 *
 * Ссылка: страница материалов в приложении — `/materials?subject_slug=<slug>`
 * (`src/components/materials/useMaterialsPage.ts` читает `subject_slug`).
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { MAX_CHUNK, splitLongBlock } from "./text.mjs";

export const MATERIALS_DIR = "public/content/knowledge-src/materials";
export const MATERIAL_KIND = "material";

function listMaterialFiles(repo) {
  const dir = path.join(repo, MATERIALS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => `${MATERIALS_DIR}/${name}`);
}

export function buildMaterials({ repo }) {
  const buckets = new Map();
  const sources = [];
  const counters = {
    dir: MATERIALS_DIR,
    dirExists: existsSync(path.join(repo, MATERIALS_DIR)),
    files: 0,
    pages: 0,
    chunks: 0,
    skipped: 0,
    chars: 0,
    unparsed: [],
  };

  for (const rel of listMaterialFiles(repo)) {
    let payload;
    try {
      payload = JSON.parse(readFileSync(path.join(repo, rel), "utf8"));
    } catch {
      counters.unparsed.push(rel);
      continue;
    }
    counters.files += 1;
    const subject = String(payload?.subject ?? path.basename(rel, ".json"));
    const entries = Array.isArray(payload?.files) ? payload.files : [];
    const key = `${subject}\u0000materials`;
    if (!buckets.has(key)) buckets.set(key, []);
    const target = buckets.get(key);
    let fileChunks = 0;

    for (const entry of entries) {
      const text = String(entry?.text ?? "").trim();
      if (!text || entry?.placeholder || entry?.missing) {
        counters.skipped += 1;
        continue;
      }
      const title = String(entry.title ?? "").trim() || "(без названия)";
      const url = `/materials?subject_slug=${encodeURIComponent(subject)}`;
      const source = { kind: MATERIAL_KIND, title, file: rel, url };
      const body = `# ${title}\n\n${text}`;
      const pieces = body.length <= MAX_CHUNK ? [body] : splitLongBlock(body, MAX_CHUNK);
      pieces.forEach((piece, index) => {
        const id = index === 0 ? `mat:${subject}:${entry.id}` : `mat:${subject}:${entry.id}#${index + 1}`;
        target.push({ id, subject, section: "materials", source, text: piece });
        counters.chunks += 1;
        fileChunks += 1;
      });
      counters.pages += 1;
      counters.chars += text.length;
    }

    if (fileChunks) {
      sources.push({
        subject,
        section: "materials",
        kind: MATERIAL_KIND,
        file: rel,
        title: String(payload?.subject_title ?? subject),
        url: `/materials?subject_slug=${encodeURIComponent(subject)}`,
        chunks: fileChunks,
        pages: entries.length,
      });
    }
  }

  return { buckets, sources, counters };
}
