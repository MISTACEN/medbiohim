"use client";

/**
 * Импорт бонус-набора: предпросмотр сопоставления.
 *
 * Раньше набор разбирался скриптами (`tools/*`, SQL в `data/preparations-bonus-*`).
 * Здесь первый шаг переноса в кабинет: читаем манифест (12 препаратов, 42 файла)
 * и показываем, что уже есть в банке, а что нет. Ничего не пишет — публикация
 * отдельным шагом, чтобы нельзя было случайно залить дубли.
 *
 * «В банке» — только карточка, которая реально есть в ленте: архивная карточка
 * лентой не показывается и помечается отдельно («в архиве»). Счётчики считают
 * различные карточки (Set по id), а не ряды манифеста.
 */
import { useEffect, useMemo, useState } from "react";
import { adminContentManifest, adminListTrainerCards } from "@/lib/api/admin";
import { buildVersionedUrl } from "@/lib/build-version";

type BonusImage = { role: string; file: string };
type BonusItem = { exam: string; slug: string; name: string; stain?: string; images?: BonusImage[] };
type Manifest = { preparations: BonusItem[]; totals?: { preparations?: number; files?: number; micro?: number } };
type Card = {
  id?: string;
  name?: string;
  source_key?: string | null;
  is_archived?: boolean;
  preparation?: { name?: string; slug?: string };
};
type Match = { id: string; archived: boolean; exact?: boolean };

// source_key бонус-карточек: `histology-bonus-<slug>-NN`, встречается и без суффикса `-NN`.
const BONUS_SOURCE_PREFIX = "histology-bonus-";

function norm(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Ключи для сопоставления с манифестом: хвост source_key как есть и он же без
 * суффикса `-NN`. Первый ключ — точный, второй — запасной алиас.
 */
function bonusSourceSlugs(sourceKey: string | null | undefined): string[] {
  const raw = String(sourceKey || "").trim();
  if (!raw.startsWith(BONUS_SOURCE_PREFIX)) return [];
  const rest = raw.slice(BONUS_SOURCE_PREFIX.length);
  if (!rest) return [];
  const stripped = rest.replace(/-\d+$/, "");
  return stripped && stripped !== rest ? [rest, stripped] : [rest];
}

/**
 * Какую карточку оставить для одного ключа: активная важнее архивной, точный
 * ключ важнее алиаса без `-NN`, при равенстве — первая встреченная.
 */
function preferMatch(prev: Match | undefined, next: Match): boolean {
  if (!prev) return true;
  if (prev.archived !== next.archived) return prev.archived;
  if (Boolean(prev.exact) !== Boolean(next.exact)) return !prev.exact;
  return false;
}

export function BonusImportPreview() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [cards, setCards] = useState<Card[]>([]);
  const [listTotal, setListTotal] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    // MIGRATE-15: манифест из БД (GET /admin/content/bonus-manifest → site_content),
    // статика — запасной путь, пока строки в site_content нет.
    const manifestPromise = (async () => {
      try {
        const res = await adminContentManifest("bonus-manifest");
        const payload = res?.ok ? res.data?.payload : null;
        if (payload && Array.isArray(payload.preparations)) return payload as Manifest;
      } catch { /* манифест недоступен */ }
      throw new Error("Манифест bonus-manifest недоступен (API)");
    })();
    void Promise.all([
      manifestPromise,
      // 1000 — максимум сервера (GET /admin/trainer-cards): весь банк одной страницей.
      adminListTrainerCards("limit=1000").catch(() => null),
    ])
      .then(([data, list]) => {
        if (!alive) return;
        setManifest(data as Manifest);
        if (list?.ok) {
          setCards(list.data?.items || []);
          const total = Number(list.data?.total);
          setListTotal(Number.isFinite(total) ? total : null);
        }
      })
      .catch(() => alive && setError("Не удалось прочитать манифест или карточки банка"))
      .finally(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(() => {
    const bySource = new Map<string, Match>();
    const bySlug = new Map<string, Match>();
    const byName = new Map<string, Match>();
    const put = (map: Map<string, Match>, key: string, match: Match) => {
      if (key && preferMatch(map.get(key), match)) map.set(key, match);
    };
    for (const card of cards) {
      // adminListTrainerCards отдаёт плоский элемент {id, name, source_key, organ, is_archived, ...};
      // preparation оставлен запасным путём для старых ответов.
      const id = String(card.id || "");
      if (!id) continue;
      const archived = card.is_archived === true;
      const slugs = bonusSourceSlugs(card.source_key);
      slugs.forEach((slug, index) => put(bySource, slug, { id, archived, exact: index === 0 }));
      put(bySlug, String(card.preparation?.slug || ""), { id, archived });
      const name = norm(String(card.name || card.preparation?.name || ""));
      put(byName, name, { id, archived });
    }
    return (manifest?.preparations || []).map((item) => {
      const matches = [bySource.get(item.slug), bySlug.get(item.slug), byName.get(norm(item.name))].filter(
        (match): match is Match => Boolean(match),
      );
      // Активная карточка важнее архивной, даже если архивная нашлась по более точному ключу.
      const match = matches.find((candidate) => !candidate.archived) || matches[0] || null;
      const images = item.images || [];
      const micro = images.filter((image) => image.role !== "label").length;
      return {
        ...item,
        images: images.length,
        micro,
        // cardId — карточка, которая есть в ленте; архивная лентой не отдаётся.
        cardId: match && !match.archived ? match.id : null,
        archivedCardId: match && match.archived ? match.id : null,
      };
    });
  }, [manifest, cards]);

  // Счётчики — по различным карточкам: один ряд может совпасть с карточкой двумя
  // способами (source_key и имя), а две карточки с одним именем делят один ряд.
  const inBank = new Set(rows.map((row) => row.cardId).filter((id): id is string => Boolean(id))).size;
  const archivedCount = new Set(rows.map((row) => row.archivedCardId).filter((id): id is string => Boolean(id))).size;
  const newCount = rows.filter((row) => !row.cardId && !row.archivedCardId).length;
  // Сервер отдал total больше, чем строк: список обрезан (лимит страницы), часть
  // препаратов может быть помечена «нет карточки» ошибочно.
  const truncated = listTotal !== null && listTotal > cards.length;

  if (error) return <p className="text-sm text-[var(--status-critical-fg)]">{error}</p>;
  if (!manifest) return <p className="text-sm text-[var(--muted)]">Читаю манифест…</p>;

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center gap-3 p-4 text-sm">
        <span className="font-semibold text-[var(--text)]">Бонус-набор</span>
        <span className="text-[var(--muted)]">
          препаратов: {manifest.preparations.length} · файлов: {manifest.totals?.files ?? "—"} · микро:{" "}
          {manifest.totals?.micro ?? "—"}
        </span>
        <span className="rounded-full bg-[var(--status-ok-bg)] px-2 py-0.5 text-xs font-bold text-[var(--status-ok-fg)]">
          в банке: {inBank}
        </span>
        {archivedCount > 0 && (
          <span className="rounded-full bg-[var(--status-neutral-bg)] px-2 py-0.5 text-xs font-bold text-[var(--status-neutral-fg)]">
            в архиве: {archivedCount}
          </span>
        )}
        <span className="rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-xs font-bold text-[var(--status-warn-fg)]">
          новых: {newCount}
        </span>
        <span className="text-xs text-[var(--muted)]">публикация — отдельным шагом, здесь только предпросмотр</span>
      </div>

      {truncated && (
        <p
          role="status"
          className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn-fg)]"
        >
          В банке {listTotal} карточек, загружено {cards.length} — список обрезан. Препараты, чьи карточки не попали в
          выборку, могут быть ошибочно помечены «нет карточки».
        </p>
      )}

      <ul className="space-y-1.5">
        {rows.map((row) => (
          <li key={row.slug} className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm">
            <span className="w-10 text-xs text-[var(--muted)]">{row.exam}</span>
            <span className="min-w-52 flex-1 font-medium text-[var(--text)]">{row.name}</span>
            <span className="text-xs text-[var(--muted)]">{row.images} файл(ов) · микро {row.micro}</span>
            {row.cardId ? (
              <span className="rounded-full bg-[var(--status-ok-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--status-ok-fg)]">
                в банке
              </span>
            ) : row.archivedCardId ? (
              <span className="rounded-full bg-[var(--status-neutral-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--status-neutral-fg)]">
                в архиве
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
