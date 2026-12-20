"use client";

/**
 * Импорт бонус-набора: предпросмотр сопоставления.
 *
 * Раньше набор разбирался скриптами (`tools/*`, SQL в `data/preparations-bonus-*`).
 * Здесь первый шаг переноса в кабинет: читаем манифест (12 препаратов, 42 файла)
 * и показываем, что уже есть в банке, а что нет. Ничего не пишет — публикация
 * отдельным шагом, чтобы нельзя было случайно залить дубли.
 */
import { useEffect, useMemo, useState } from "react";
import { adminContentManifest, adminListTrainerCards } from "@/lib/api/admin";
import { buildVersionedUrl } from "@/lib/build-version";

type BonusImage = { role: string; file: string };
type BonusItem = { exam: string; slug: string; name: string; stain?: string; images?: BonusImage[] };
type Manifest = { preparations: BonusItem[]; totals?: { preparations?: number; files?: number; micro?: number } };
type Card = { id?: string; name?: string; source_key?: string | null; preparation?: { name?: string; slug?: string } };
// source_key бонус-карточек: histology-bonus-<slug>-NN
const BONUS_SOURCE_KEY = /^histology-bonus-(.+?)-\d+$/;

function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function BonusImportPreview() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    // MIGRATE-5: манифест из БД (GET /admin/content/bonus-manifest → site_content),
    // статика — запасной путь, пока строки в site_content нет.
    const manifestPromise = (async () => {
      try {
        const res = await adminContentManifest("bonus-manifest");
        const payload = res?.ok ? res.data?.payload : null;
        if (payload && Array.isArray(payload.preparations)) return payload as Manifest;
      } catch { /* ниже — статический запасной путь */ }
      const response = await fetch(buildVersionedUrl("/content/bonus-manifest.json"), { cache: "force-cache" });
      if (!response.ok) throw new Error(String(response.status));
      return (await response.json()) as Manifest;
    })();
    void Promise.all([
      manifestPromise,
      adminListTrainerCards("limit=500").catch(() => null),
    ])
      .then(([data, list]) => {
        if (!alive) return;
        setManifest(data as Manifest);
        if (list?.ok) setCards(list.data.items || []);
      })
      .catch(() => alive && setError("Не удалось прочитать манифест или карточки банка"))
      .finally(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(() => {
    const byName = new Map<string, string>();
    const bySlug = new Map<string, string>();
    const bySourceSlug = new Map<string, string>();
    for (const card of cards) {
      // adminListTrainerCards отдаёт плоский элемент {id, name, source_key, organ, ...};
      // preparation оставлен запасным путём для старых ответов.
      const name = String(card.name || card.preparation?.name || "");
      const slug = String(card.preparation?.slug || "");
      const id = String(card.id || "");
      if (name) byName.set(norm(name), id);
      if (slug) bySlug.set(slug, id);
      const sourceMatch = BONUS_SOURCE_KEY.exec(String(card.source_key || ""));
      if (sourceMatch && id) bySourceSlug.set(sourceMatch[1], id);
    }
    return (manifest?.preparations || []).map((item) => {
      const id = bySourceSlug.get(item.slug) || bySlug.get(item.slug) || byName.get(norm(item.name)) || null;
      const images = item.images || [];
      const micro = images.filter((image) => image.role !== "label").length;
      return { ...item, images: images.length, micro, cardId: id };
    });
  }, [manifest, cards]);

  const inBank = rows.filter((row) => row.cardId).length;

  if (error) return <p className="text-sm text-[var(--status-critical-fg)]">{error}</p>;
  if (!manifest) return <p className="text-sm text-slate-500">Читаю манифест…</p>;

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
        <span className="font-semibold text-slate-800">Бонус-набор</span>
        <span className="text-slate-500">
          препаратов: {manifest.preparations.length} · файлов: {manifest.totals?.files ?? "—"} · микро:{" "}
          {manifest.totals?.micro ?? "—"}
        </span>
        <span className="rounded-full bg-[var(--status-ok-bg)] px-2 py-0.5 text-xs font-bold text-[var(--status-ok-fg)]">
          в банке: {inBank}
        </span>
        <span className="rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-xs font-bold text-[var(--status-warn-fg)]">
          новых: {rows.length - inBank}
        </span>
        <span className="text-xs text-slate-500">публикация — отдельным шагом, здесь только предпросмотр</span>
      </div>

      <ul className="space-y-1.5">
        {rows.map((row) => (
          <li key={row.slug} className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm">
            <span className="w-10 text-xs text-slate-400">{row.exam}</span>
            <span className="min-w-52 flex-1 font-medium text-slate-800">{row.name}</span>
            <span className="text-xs text-slate-500">{row.images} файл(ов) · микро {row.micro}</span>
            {row.cardId ? (
              <span className="rounded-full bg-[var(--status-ok-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--status-ok-fg)]">
                в банке
              </span>
            ) : (
              <span className="rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--status-warn-fg)]">
                нет карточки
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
