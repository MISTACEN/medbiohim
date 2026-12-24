import type { AppBlock } from "@/lib/api/apps";

/** Общий контракт блока мини-приложения: схема, сохранённое состояние и запись прогресса. */
export type BlockProps = {
  block: AppBlock;
  state: Record<string, any>;
  update: (patch: Record<string, unknown>) => void;
};

/** Список строк из параметра-массива (topics/tags/kinds). */
export function listParam(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : [];
}

/** Числовой параметр с запасным значением. */
export function intParam(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : fallback;
}

/** Детерминированный порядок (чтобы блок не перетасовывался на каждом рендере). */
export function seededOrder<T>(items: T[], seed: string): T[] {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    const j = hash % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
