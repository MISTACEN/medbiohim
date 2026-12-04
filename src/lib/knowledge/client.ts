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
      const result = await fetchJson(url, timeoutMs);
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
  warned.clear();
}
