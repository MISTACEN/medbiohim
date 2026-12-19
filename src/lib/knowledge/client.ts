/**
 * Загрузка индекса знаний: манифест и шарды по требованию.
 *
 * Индекс — статика в `public/content/knowledge/`. Клиент держит разобранные
 * шарды в памяти на время сессии: страница предмета тянет только свой раздел,
 * повторный поиск по тому же разделу не ходит в сеть.
 *
 * Любая проблема (нет файла, битый JSON, таймаут) превращается в «нет данных»:
 * поиск по материалам — вспомогательная функция, ронять из-за неё ответ нельзя.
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

export const MANIFEST_URL = "/content/knowledge/manifest.json";
export const SHARD_BASE_URL = "/content/knowledge/";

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

/**
 * AbortSignal с таймаутом. В браузере и в jsdom доступен `AbortSignal.timeout`,
 * но в старых движках его нет — тогда собираем вручную.
 */
export function timeoutSignal(ms: number): AbortSignal | undefined {
  if (typeof AbortSignal === "undefined") return undefined;
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  if (typeof AbortController === "undefined") return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  // В Node таймер не должен держать процесс живым (в браузере unref нет).
  const handle = timer as unknown as { unref?: () => void };
  handle.unref?.();
  return controller.signal;
}

type JsonResult =
  | { ok: true; data: unknown }
  | { ok: false; reason: "missing" | "network" | "bad-json" };

async function fetchJson(url: string, timeoutMs: number): Promise<JsonResult> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: timeoutSignal(timeoutMs),
    });
  } catch {
    // Сеть, отмена, таймаут — для поиска это одно и то же «данных нет».
    return { ok: false, reason: "network" };
  }

  if (!response.ok) return { ok: false, reason: "missing" };

  try {
    return { ok: true, data: (await response.json()) as unknown };
  } catch {
    return { ok: false, reason: "bad-json" };
  }
}

/** Путь шарда из манифеста → URL на сайте. */
export function shardUrl(file: string): string {
  const clean = file.replace(/^\/+/, "");
  if (clean.startsWith("content/knowledge/")) return `/${clean}`;
  return `${SHARD_BASE_URL}${clean}`;
}

/**
 * Чтение из API (knowledge_shards, MIGRATE-3): API first, статика — fallback.
 * Любой отказ (не вошли, 404, сеть) возвращает `null` — вызывающая сторона
 * уходит в статический файл, поведение прежнее.
 */
async function readApiJson<T>(path: string, timeoutMs: number): Promise<T | null> {
  // Гость: API знаний за requireAuth — не шлём запрос (иначе лишний 401 → refresh → статика).
  if (!hasSessionMarker()) return null;
  try {
    const result = await api<T>(path, { timeoutMs: Math.max(timeoutMs, 8_000) });
    return result.ok ? (result.data ?? null) : null;
  } catch {
    return null;
  }
}

/**
 * Манифест индекса. `null` — индекса нет (ещё не собран, не задеплоен) или
 * он битый; вызывающая сторона просто не ищет по материалам.
 */
export async function loadManifest(options: LoadOptions = {}): Promise<KnowledgeManifest | null> {
  const cached = manifestEntry;
  if (cached && isFresh(cached)) return cached.value;
  if (manifestInFlight) return manifestInFlight;

  const timeoutMs = options.timeoutMs ?? DEFAULT_MANIFEST_TIMEOUT_MS;
  const task = (async (): Promise<KnowledgeManifest | null> => {
    try {
      // MIGRATE-3: сначала API (таблица knowledge_shards), статика — fallback.
      const apiValue = await readApiJson<KnowledgeManifest>(
        endpoints.content.knowledgeManifest(),
        timeoutMs
      );
      if (apiValue && isManifest(apiValue)) {
        manifestEntry = { value: apiValue, at: Date.now() };
        return apiValue;
      }

      const result = await fetchJson(MANIFEST_URL, timeoutMs);
      let value: KnowledgeManifest | null = null;

      if (result.ok) {
        if (isManifest(result.data)) {
          value = result.data;
        } else {
          warnOnce(
            `manifest:shape:${MANIFEST_URL}`,
            "knowledge: manifest.json имеет неожиданный формат — поиск по материалам отключён"
          );
        }
      } else if (result.reason === "bad-json") {
        warnOnce(
          `manifest:json:${MANIFEST_URL}`,
          "knowledge: manifest.json не разбирается как JSON — поиск по материалам отключён"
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
 * Один шард: с диска при первом обращении, дальше из памяти.
 * `null` — раздела нет в манифесте, файл не найден или битый.
 */
export async function loadShard(
  subject: string,
  sectionId: string,
  options: LoadOptions = {}
): Promise<KnowledgeShard | null> {
  const key = `${subject}/${sectionId}`;
  const cached = shardEntries.get(key);
  if (cached && isFresh(cached)) return cached.value;

  const pending = shardInFlight.get(key);
  if (pending) return pending;

  const timeoutMs = options.timeoutMs ?? DEFAULT_SHARD_TIMEOUT_MS;
  const task = (async (): Promise<KnowledgeShard | null> => {
    try {
      const manifest = await loadManifest(options);
      const ref = manifest?.subjects?.[subject]?.shards?.find((item) => item.id === sectionId);
      if (!ref) {
        shardEntries.set(key, { value: null, at: Date.now() });
        return null;
      }

      const url = shardUrl(ref.file);
      // MIGRATE-3: API first, статика — fallback (как у манифеста).
      const apiShard = await readApiJson<KnowledgeShard>(
        endpoints.content.knowledgeShard(subject, sectionId),
        timeoutMs
      );
      const result = apiShard && isShard(apiShard)
        ? ({ ok: true, data: apiShard } as JsonResult)
        : await fetchJson(url, timeoutMs);
      let value: KnowledgeShard | null = null;

      if (result.ok) {
        if (isShard(result.data)) {
          value = result.data;
        } else {
          warnOnce(
            `shard:shape:${url}`,
            `knowledge: шард ${ref.file} имеет неожиданный формат — раздел пропущен`
          );
        }
      } else if (result.reason === "bad-json") {
        warnOnce(
          `shard:json:${url}`,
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

  const key = `${subject}/${base}`;
  const cached = sectionEntries.get(key);
  if (cached && isFresh(cached)) return cached.value ?? [];

  const pending = sectionInFlight.get(key);
  if (pending) return pending;

  const task = (async (): Promise<KnowledgeShard[]> => {
    try {
      const manifest = await loadManifest(options);
      const seen = new Set<string>();
      const refs = (manifest?.subjects?.[subject]?.shards ?? []).filter((ref) => {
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
          for (const ref of manifest?.subjects?.[subject]?.shards ?? []) {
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
        refs.map((ref) => loadShard(subject, ref.id, options))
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
  const manifest = await loadManifest(options);
  const refs = manifest?.subjects?.[subject]?.shards ?? [];
  if (!refs.length) return [];

  const loaded = await Promise.all(refs.map((ref) => loadShard(subject, ref.id, options)));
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
