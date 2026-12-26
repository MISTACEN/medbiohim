/**
 * Загрузка индекса знаний: манифест и шарды по требованию.
 *
 * MIGRATE-15 Wave 3: индекс читается только через API —
 * `/api/v1/knowledge/manifest` и `/api/v1/knowledge/:subject/:section`
 * (таблица `knowledge_shards`, наполняет
 * `tools/knowledge/import_knowledge_db.mjs`). Статика `seeds/content/knowledge/**`
 * клиентом больше не читается (она остаётся источником сборки индекса).
 *
 * Клиент держит разобранные шарды в памяти на время сессии: страница предмета
 * тянет только свой раздел, повторный поиск по тому же разделу не ходит в сеть.
 *
 * Любая проблема (записи нет, битый JSON, таймаут, БД недоступна) превращается
 * в «нет данных»: поиск по материалам — вспомогательная функция, ронять из-за
 * неё ответ нельзя (тьютор отвечает без источников).
 */

import type {
  KnowledgeChunk,
  KnowledgeManifest,
  KnowledgeShard,
  KnowledgeShardRef,
} from "./types";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/endpoints";
import { hasSessionMarker } from "@/lib/auth/session";
import { canonicalKnowledgeSubject } from "./subjects";

const DEFAULT_MANIFEST_TIMEOUT_MS = 5_000;
const DEFAULT_SHARD_TIMEOUT_MS = 8_000;
/** Отрицательный результат помним недолго: индекс мог доехать после деплоя. */
const NEGATIVE_TTL_MS = 60_000;

export type LoadOptions = {
  /** Таймаут запроса в миллисекундах; нужен тестам и медленным сетям. */
  timeoutMs?: number;
};

type CacheEntry<T> = {
  value: T | null;
  at: number;
};

let manifestEntry: CacheEntry<KnowledgeManifest> | null = null;
let manifestInFlight: Promise<KnowledgeManifest | null> | null = null;

const shardEntries = new Map<string, CacheEntry<KnowledgeShard>>();
const shardInFlight = new Map<string, Promise<KnowledgeShard | null>>();

/**
 * Кэш раздела целиком: раздел — это все его части (`cns`, `cns-2`, `cns-3`).
 * Ключ — `предмет/базовый id`, поэтому поиск со страницы части 2 попадает в
 * тот же кэш, что и со страницы части 1.
 */
const sectionEntries = new Map<string, CacheEntry<KnowledgeShard[]>>();
const sectionInFlight = new Map<string, Promise<KnowledgeShard[]>>();

/** Ключи уже показанных предупреждений: битый индекс не должен спамить консоль. */
const warned = new Set<string>();

function warnOnce(key: string, message: string): void {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(message);
}

function isFresh<T>(entry: CacheEntry<T>): boolean {
  if (entry.value !== null) return true;
  return Date.now() - entry.at < NEGATIVE_TTL_MS;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isShardRef(value: unknown): value is KnowledgeShardRef {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.file === "string" &&
    typeof value.title === "string"
  );
}

function isManifest(value: unknown): value is KnowledgeManifest {
  if (!isRecord(value) || typeof value.version !== "number" || !isRecord(value.subjects)) {
    return false;
  }
  for (const subject of Object.values(value.subjects)) {
    if (!isRecord(subject) || !Array.isArray(subject.shards)) return false;
    if (!subject.shards.every(isShardRef)) return false;
  }
  return true;
}

function isChunk(value: unknown): value is KnowledgeChunk {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.text === "string" &&
    isRecord(value.source) &&
    typeof value.source.title === "string"
  );
}

function isShard(value: unknown): value is KnowledgeShard {
  return isRecord(value) && Array.isArray(value.chunks) && value.chunks.every(isChunk);
}

type JsonResult =
  | { ok: true; data: unknown }
  | { ok: false; reason: "missing" | "network" | "bad-json" };

/**
 * Читение одной записи индекса из API (`knowledge_shards`, MIGRATE-3/MIGRATE-15).
 * Любой отказ (гость, не вошли, 404, битый ответ, сеть) возвращает `null`-
 * эквивалент — вызывающая сторона отвечает без источников, поведение щадящее.
 */
async function readApiJson(path: string, timeoutMs: number): Promise<JsonResult> {
  // Гость: API знаний за requireAuth — не шлём запрос (иначе лишний 401 → refresh).
  if (!hasSessionMarker()) return { ok: false, reason: "missing" };
  try {
    const result = await api<unknown>(path, { timeoutMs });
    if (result.ok) return { ok: true, data: result.data ?? null };
    const code = String(result.error?.code || "");
    if (code === "BAD_RESPONSE") return { ok: false, reason: "bad-json" };
    if (code === "NOT_FOUND") return { ok: false, reason: "missing" };
    return { ok: false, reason: "network" };
  } catch {
    return { ok: false, reason: "network" };
  }
}

/**
 * Манифест индекса. `null` — индекса нет (ещё не загружен в БД), он битый или
 * API недоступно; вызывающая сторона просто не ищет по материалам.
 */
export async function loadManifest(options: LoadOptions = {}): Promise<KnowledgeManifest | null> {
  const cached = manifestEntry;
  if (cached && isFresh(cached)) return cached.value;
  if (manifestInFlight) return manifestInFlight;

  const timeoutMs = options.timeoutMs ?? DEFAULT_MANIFEST_TIMEOUT_MS;
  const task = (async (): Promise<KnowledgeManifest | null> => {
    try {
      const path = endpoints.content.knowledgeManifest();
      const result = await readApiJson(path, timeoutMs);
      let value: KnowledgeManifest | null = null;

      if (result.ok) {
        if (isManifest(result.data)) {
          value = result.data;
        } else {
          warnOnce(
            `manifest:shape:${path}`,
            "knowledge: манифест индекса имеет неожиданный формат — поиск по материалам отключён"
          );
        }
      } else if (result.reason === "bad-json") {
        warnOnce(
          `manifest:json:${path}`,
          "knowledge: манифест индекса не разбирается как JSON — поиск по материалам отключён"
        );
      }

      manifestEntry = { value, at: Date.now() };
      return value;
    } finally {
      manifestInFlight = null;
    }
  })();

  manifestInFlight = task;
  return task;
}

/**
 * Один шард: по требованию, дальше из памяти.
 * `null` — раздела нет в манифесте, записи нет или она битая.
 */
export async function loadShard(
  subject: string,
  sectionId: string,
  options: LoadOptions = {}
): Promise<KnowledgeShard | null> {
  const canonical = canonicalKnowledgeSubject(subject);
  const key = `${canonical}/${sectionId}`;
  const cached = shardEntries.get(key);
  if (cached && isFresh(cached)) return cached.value;

  const pending = shardInFlight.get(key);
  if (pending) return pending;

  const timeoutMs = options.timeoutMs ?? DEFAULT_SHARD_TIMEOUT_MS;
  const task = (async (): Promise<KnowledgeShard | null> => {
    try {
      const manifest = await loadManifest(options);
      const ref = manifest?.subjects?.[canonical]?.shards?.find((item) => item.id === sectionId);
      if (!ref) {
        shardEntries.set(key, { value: null, at: Date.now() });
        return null;
      }

      const path = endpoints.content.knowledgeShard(canonical, sectionId);
      const result = await readApiJson(path, timeoutMs);
      let value: KnowledgeShard | null = null;

      if (result.ok) {
        if (isShard(result.data)) {
          value = result.data;
        } else {
          warnOnce(
            `shard:shape:${path}`,
            `knowledge: шард ${ref.file} имеет неожиданный формат — раздел пропущен`
          );
        }
      } else if (result.reason === "bad-json") {
        warnOnce(
          `shard:json:${path}`,
          `knowledge: шард ${ref.file} не разбирается как JSON — раздел пропущен`
        );
      }

      shardEntries.set(key, { value, at: Date.now() });
      return value;
    } finally {
      shardInFlight.delete(key);
    }
  })();

  shardInFlight.set(key, task);
  return task;
}

/** Раздел в реестре коллоквиума → раздел в индексе, когда имена расходятся. */
export const SECTION_ALIASES: Record<string, string> = { krov: "krov-endokrin" };

/** `cns-2` → `cns`: числовой суффикс — номер части, а не часть имени. */
export function sectionBaseId(id: string): string {
  return id.replace(/-\d+$/, "");
}

/**
 * Шард относится к разделу, если это он сам или его продолжение:
 * `cns` ↔ `cns`, `cns-2`, `cns-3`. Нечисловой суффикс — другое имя
 * (`cns` ≠ `cns-motor`), такие шарды не подмешиваем.
 */
export function belongsToSection(shardId: string, sectionId: string): boolean {
  return sectionBaseId(shardId) === sectionBaseId(sectionId);
}

/**
 * Все части раздела: `cns` → шарды `cns`, `cns-2`, `cns-3` из манифеста.
 *
 * Части грузятся параллельно и делят in-flight запросы с `loadShard`, поэтому
 * страница с уже загруженной первой частью не скачивает её повторно. Кэш — на
 * раздел, а не на отдельный шард: `cns` и `cns-2` дают один и тот же набор.
 *
 * Никогда не бросает. Если раздела нет в манифесте — `[]`; если часть битая
 * или не скачалась — возвращаем уцелевшие части (частичная деградация).
 */
export async function loadSectionShards(
  subject: string,
  sectionId: string,
  options: LoadOptions = {}
): Promise<KnowledgeShard[]> {
  const base = sectionBaseId(sectionId);
  if (!base) return [];

  const canonical = canonicalKnowledgeSubject(subject);
  const key = `${canonical}/${base}`;
  const cached = sectionEntries.get(key);
  if (cached && isFresh(cached)) return cached.value ?? [];

  const pending = sectionInFlight.get(key);
  if (pending) return pending;

  const task = (async (): Promise<KnowledgeShard[]> => {
    try {
      const manifest = await loadManifest(options);
      const seen = new Set<string>();
      const refs = (manifest?.subjects?.[canonical]?.shards ?? []).filter((ref) => {
        if (!belongsToSection(ref.id, sectionId) || seen.has(ref.id)) return false;
        seen.add(ref.id);
        return true;
      });

      // Реестр разделов и индекс называют раздел по-разному: в коллоквиуме
      // это `krov`, а шард — `krov-endokrin`. Алиасы держим явным списком, а
      // не префиксом: `cns` не должен подтягивать `cns-motor` — это другая
      // тема, и её выдача в разделе ЦНС была бы мусором.
      if (!refs.length) {
        const alias = SECTION_ALIASES[base];
        if (alias) {
          for (const ref of manifest?.subjects?.[canonical]?.shards ?? []) {
            if (sectionBaseId(ref.id) === alias && !seen.has(ref.id)) {
              seen.add(ref.id);
              refs.push(ref);
            }
          }
        }
      }

      if (!refs.length) {
        // Раздела нет: помним недолго — индекс мог доехать после деплоя.
        sectionEntries.set(key, { value: null, at: Date.now() });
        return [];
      }

      const loaded = await Promise.all(
        refs.map((ref) => loadShard(canonical, ref.id, options))
      );
      const shards = loaded.filter((shard): shard is KnowledgeShard => shard !== null);

      // Уцелела хотя бы одна часть — кэшируем её. Ни одной — отрицательный
      // кэш, чтобы после починки индекса раздел стал доступен без перезагрузки.
      sectionEntries.set(key, { value: shards.length ? shards : null, at: Date.now() });
      return shards;
    } finally {
      sectionInFlight.delete(key);
    }
  })();

  sectionInFlight.set(key, task);
  return task;
}

/** Все шарды предмета — для поиска без открытого раздела. */
export async function loadSubjectShards(
  subject: string,
  options: LoadOptions = {}
): Promise<KnowledgeShard[]> {
  const canonical = canonicalKnowledgeSubject(subject);
  const manifest = await loadManifest(options);
  const refs = manifest?.subjects?.[canonical]?.shards ?? [];
  if (!refs.length) return [];

  const loaded = await Promise.all(refs.map((ref) => loadShard(canonical, ref.id, options)));
  return loaded.filter((shard): shard is KnowledgeShard => shard !== null);
}

/** Все шарды всех предметов — когда предмет не выбран (общий тьютор). */
export async function loadAllShards(options: LoadOptions = {}): Promise<KnowledgeShard[]> {
  const manifest = await loadManifest(options);
  if (!manifest) return [];

  const refs = Object.entries(manifest.subjects).flatMap(([subject, index]) =>
    (index.shards ?? []).map((ref) => ({ subject, id: ref.id }))
  );
  if (!refs.length) return [];

  const loaded = await Promise.all(
    refs.map((ref) => loadShard(ref.subject, ref.id, options))
  );
  return loaded.filter((shard): shard is KnowledgeShard => shard !== null);
}

/**
 * Сброс кэша: тесты и случай, когда индекс пересобрали в текущей сессии
 * (после деплоя обычно достаточно перезагрузки страницы).
 */
export function resetKnowledgeCache(): void {
  manifestEntry = null;
  manifestInFlight = null;
  shardEntries.clear();
  shardInFlight.clear();
  sectionEntries.clear();
  sectionInFlight.clear();
  warned.clear();
}
