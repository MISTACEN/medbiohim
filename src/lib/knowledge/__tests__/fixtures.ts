/**
 * Стенд для тестов поиска: настоящие лекции с сайта превращаются в маленький
 * индекс по той же схеме, что описана в docs/KNOWLEDGE-INDEX.md.
 *
 * Нарезаем грубо (заголовки `##`/`###`, фрагменты до ~900 знаков), но на
 * реальном тексте — иначе тест BM25 проверял бы выдуманные слова.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import type { KnowledgeChunk, KnowledgeManifest, KnowledgeShard } from "../types";

// MIGRATE-15 Wave 3: мокаем транспорт API, поэтому и маршруты берём из
// прод-модуля (`endpoints`), а не дублируем литералы путей.
import { endpoints } from "@/lib/endpoints";

export const MANIFEST_ROUTE = endpoints.content.knowledgeManifest();

const LECTURES = [
  { file: "cardio-01.md", shard: "cardio", section: "Кровообращение" },
  { file: "resp-01.md", shard: "resp", section: "Дыхание" },
  { file: "digest-01.md", shard: "digest", section: "Пищеварение" },
] as const;

const MAX_PIECE = 900;
const MIN_PIECE = 120;

/** vitest запускается из корня репозитория — от него и берём public/. */
function lecturePath(file: string): string {
  return path.join(process.cwd(), "public", "content", "lectures", "physiology", file);
}

function stripFrontmatter(markdown: string): { frontmatter: string; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(markdown);
  if (!match) return { frontmatter: "", body: markdown };
  return { frontmatter: match[1], body: markdown.slice(match[0].length) };
}

type Section = { title: string; text: string };

/** Заголовки — границы разделов; код-блоки и таблицы выбрасываем. */
function splitSections(markdown: string): Section[] {
  const sections: Section[] = [];
  let title = "Введение";
  let buffer: string[] = [];
  let inFence = false;

  const flush = () => {
    const text = buffer.join(" ").replace(/\s+/g, " ").trim();
    if (text) sections.push({ title, text });
    buffer = [];
  };

  for (const line of markdown.split(/\r?\n/)) {
    if (line.trimStart().startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const heading = /^(#{2,3})\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      title = heading[2].trim();
      continue;
    }

    if (line.trimStart().startsWith("|")) continue;
    if (!line.trim()) continue;
    buffer.push(line.trim());
  }

  flush();
  return sections;
}

/** Длинный раздел режем по предложениям, чтобы чанк оставался читаемым. */
function splitLongText(text: string): string[] {
  const sentences = text.match(/[^.!?]+[.!?]+\s*/g) ?? [text];
  const pieces: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence.trim()}` : sentence.trim();
    if (candidate.length > MAX_PIECE && current) {
      pieces.push(current.trim());
      current = sentence.trim();
    } else {
      current = candidate;
    }
  }
  if (current.trim()) pieces.push(current.trim());
  return pieces;
}

export type KnowledgeFixture = {
  manifest: KnowledgeManifest;
  shards: Record<string, KnowledgeShard>;
  chunks: KnowledgeChunk[];
};

export function buildKnowledgeIndex(): KnowledgeFixture {
  const shards: Record<string, KnowledgeShard> = {};
  const all: KnowledgeChunk[] = [];
  const manifest: KnowledgeManifest = {
    version: 1,
    subjects: { physiology: { chunks: 0, shards: [] } },
  };

  for (const lecture of LECTURES) {
    const { body } = stripFrontmatter(readFileSync(lecturePath(lecture.file), "utf8"));

    const chunks: KnowledgeChunk[] = [];
    let number = 0;
    for (const section of splitSections(body)) {
      for (const piece of splitLongText(section.text)) {
        if (piece.length < MIN_PIECE) continue;
        number += 1;
        chunks.push({
          id: `lec:${lecture.shard}#${number}`,
          subject: "physiology",
          section: lecture.shard,
          source: {
            kind: "lecture",
            title: `${lecture.section} · ${section.title}`,
            file: `lectures/physiology/${lecture.file}`,
            anchor: `#${number}`,
            url: `/subjects/physiology?tab=lectures&lecture=${lecture.shard}#${number}`,
          },
          text: piece,
        });
      }
    }

    shards[lecture.shard] = { chunks };
    all.push(...chunks);
    manifest.subjects.physiology.shards.push({
      id: lecture.shard,
      title: lecture.section,
      file: `physiology/${lecture.shard}.json`,
      chunks: chunks.length,
    });
    manifest.subjects.physiology.chunks = (manifest.subjects.physiology.chunks ?? 0) + chunks.length;
    if (!chunks.length) throw new Error(`fixture: пустой шард для ${lecture.file}`);
  }

  return { manifest, shards, chunks: all };
}

export function shardRoute(id: string): string {
  return endpoints.content.knowledgeShard("physiology", id);
}

/** Маршруты для мока fetch: манифест + все шарды стенда. */
export function routesOf(fixture: KnowledgeFixture): Record<string, unknown> {
  const routes: Record<string, unknown> = { [MANIFEST_ROUTE]: fixture.manifest };
  for (const [id, shard] of Object.entries(fixture.shards)) routes[shardRoute(id)] = shard;
  return routes;
}

export type ApiLike = (
  path: string,
  options?: { timeoutMs?: number }
) => Promise<
  | { ok: true; data: unknown; requestId: string }
  | { ok: false; error: { code: string; message: string }; requestId: string }
>;

/** «Сервер молчит до таймаута» — транспорт вернул ошибку TIMEOUT. */
export const HANG = Symbol("hang");

/**
 * Мок транспорта `api()` по маршрутам `endpoints.content.*`.
 * Объект — успешный ответ `data`; строка — мусор вместо JSON (BAD_RESPONSE);
 * отсутствие маршрута — 404 NOT_FOUND; `HANG` — таймаут по `timeoutMs`.
 */
export function serveApi(routes: Record<string, unknown>): ApiLike {
  return async (path, options) => {
    const body = routes[path];
    if (body === (HANG as unknown)) {
      const ms = options?.timeoutMs ?? 25;
      await new Promise((resolve) => setTimeout(resolve, ms));
      return { ok: false, error: { code: "TIMEOUT", message: "timeout" }, requestId: "test" };
    }
    if (body === undefined) {
      return { ok: false, error: { code: "NOT_FOUND", message: "нет записи" }, requestId: "test" };
    }
    if (typeof body === "string") {
      // Мусор вместо JSON: транспорт не смог разобрать тело → BAD_RESPONSE.
      return { ok: false, error: { code: "BAD_RESPONSE", message: "битый ответ" }, requestId: "test" };
    }
    return { ok: true, data: body, requestId: "test" };
  };
}
