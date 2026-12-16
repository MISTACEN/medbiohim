"use client";

/**
 * Указатели на дополнительных снимках препарата (п. 29 кампании: «Завершить
 * редактор препаратов»).
 *
 * Редактор карточки (`TrainerCardEditor`) правит указатели только основного
 * снимка, хотя API принимает `hotspots` и у строк `trainer_card_images`. Этот
 * блок закрывает пробел: выбираем карточку → дополнительный снимок → кликаем
 * по структурам → сохраняем. Сохранение — только по кнопке; координаты —
 * доли 0–1, как и у основного снимка.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, ImageOff, Loader2, RotateCcw, Save, Trash2 } from "lucide-react";

import { adminGetTrainerCard, adminListTrainerCards, adminUpdateTrainerCardImage, getTrainerCardImageUrl } from "@/lib/api";
import {
  DRAFT_HOTSPOT_LIMIT,
  DRAFT_LABEL_LIMIT,
  addDraftHotspot,
  pointFromClick,
  prepareHotspotsForSave,
  removeDraftHotspot,
  toDraftHotspots,
  updateDraftHotspot,
  type DraftHotspot,
} from "@/lib/admin/hotspot-draft";
import { describeApiError } from "@/lib/errors";

type CardOption = { id: string; name: string; images: number };
type ExtraImage = { id: string; caption: string; sort_order: number; hotspots: DraftHotspot[] };

function toCardOption(row: Record<string, unknown>): CardOption {
  return {
    id: String(row.id || ""),
    name: String(row.name || row.organ || row.id || "Без названия"),
    images: Number(row.images || 0),
  };
}

export function TrainerImageHotspotsEditor() {
  const [cards, setCards] = useState<CardOption[]>([]);
  const [loadingCards, setLoadingCards] = useState(true);
  const [query, setQuery] = useState("");
  const [cardId, setCardId] = useState("");
  const [images, setImages] = useState<ExtraImage[]>([]);
  const [imageId, setImageId] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [spots, setSpots] = useState<DraftHotspot[]>([]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const loadCards = useCallback(async () => {
    setLoadingCards(true);
    const collected: CardOption[] = [];
    for (let offset = 0; offset < 5000; offset += 50) {
      const page = await adminListTrainerCards({ limit: 50, offset });
      if (!page.ok) {
        setError(describeApiError(page.error));
        break;
      }
      const items = Array.isArray(page.data?.items) ? (page.data.items as Record<string, unknown>[]) : [];
      collected.push(...items.map(toCardOption).filter((item) => item.id));
      const total = Number(page.data?.total ?? collected.length);
      if (items.length === 0 || collected.length >= total) break;
    }
    setCards(collected);
    setLoadingCards(false);
  }, []);

  useEffect(() => {
    void loadCards();
  }, [loadCards]);

  const visibleCards = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("ru-RU");
    if (!needle) return cards.slice(0, 80);
    return cards.filter((item) => item.name.toLocaleLowerCase("ru-RU").includes(needle)).slice(0, 80);
  }, [cards, query]);

  function resetImage() {
    setImageId("");
    setImageUrl(null);
    setSpots([]);
    setActiveIndex(null);
    setDirty(false);
    setError(null);
    setNotice(null);
  }

  async function openCard(id: string) {
    setCardId(id);
    resetImage();
    setImages([]);
    if (!id) return;
    setBusy(true);
    const result = await adminGetTrainerCard(id);
    setBusy(false);
    if (!result.ok) {
      setError(describeApiError(result.error));
      return;
    }
    const raw = Array.isArray(result.data?.item?.images) ? (result.data.item.images as Record<string, unknown>[]) : [];
    const list: ExtraImage[] = raw.map((row) => ({
      id: String(row.id || ""),
      caption: String(row.caption || ""),
      sort_order: Number(row.sort_order || 0),
      hotspots: toDraftHotspots(row.hotspots),
    }));
    setImages(list.sort((a, b) => a.sort_order - b.sort_order));
  }

  async function openImage(nextCardId: string, nextImageId: string) {
    const found = images.find((image) => image.id === nextImageId) || null;
    if (!found) return;
    setImageId(nextImageId);
    setSpots(found.hotspots);
    setActiveIndex(null);
    setDirty(false);
    setError(null);
    setNotice(null);
    setImageUrl(null);
    const url = await getTrainerCardImageUrl(nextCardId, nextImageId).catch(() => null);
    setImageUrl(url || null);
  }

  function changeSpots(next: DraftHotspot[], selectIndex: number | null) {
    setSpots(next);
    setActiveIndex(selectIndex);
    setDirty(true);
    setNotice(null);
    setError(null);
  }

  function addSpot(event: React.MouseEvent<HTMLDivElement>) {
    if (!imageUrl || !stageRef.current) return;
    if ((event.target as HTMLElement).closest("[data-span-marker]")) return;
    if (spots.length >= DRAFT_HOTSPOT_LIMIT) {
      setError(`Больше ${DRAFT_HOTSPOT_LIMIT} указателей на снимок не сохраняем`);
      return;
    }
    const rect = stageRef.current.getBoundingClientRect();
    const point = pointFromClick(event.clientX, event.clientY, rect);
    if (!point) return;
    const next = addDraftHotspot(spots, point);
    changeSpots(next, next.length - 1);
  }

  async function save() {
    if (!cardId || !imageId || busy) return;
    const prepared = prepareHotspotsForSave(spots);
    if ("error" in prepared) {
      setError(prepared.error);
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await adminUpdateTrainerCardImage(cardId, imageId, { hotspots: prepared.hotspots });
    setBusy(false);
    if (!result.ok) {
      setError(describeApiError(result.error));
      return;
    }
    const saved = toDraftHotspots(result.data?.item?.hotspots);
    setSpots(saved);
    setImages((current) => current.map((image) => (image.id === imageId ? { ...image, hotspots: saved } : image)));
    setDirty(false);
    setNotice(`Сохранено указателей: ${saved.length}`);
  }

  return (
    <section className="card space-y-4 p-4" aria-labelledby="extra-hints-heading">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="extra-hints-heading" className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
          <Crosshair className="h-5 w-5" aria-hidden="true" />
          Указатели на дополнительных снимках
        </h2>
        <span className="text-xs text-[var(--muted)]" role="status" aria-live="polite">
          {loadingCards ? "Загружаю карточки…" : `карточек: ${cards.length}`}
          {imageId ? ` · указателей: ${spots.length}` : ""}
          {dirty ? " · есть несохранённые изменения" : ""}
        </span>
      </div>
      <p className="text-sm text-[var(--muted)]">
        Редактор карточки ставит указатели на основной снимок; здесь — на дополнительные снимки того же
        препарата. Выберите карточку и снимок, кликните по структуре, подпишите и сохраните.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Поиск карточки: препарат"
          aria-label="Поиск карточки"
          className="w-full max-w-xs rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-sm text-[var(--text)]"
        />
        <select
          value={cardId}
          onChange={(event) => void openCard(event.target.value)}
          aria-label="Карточка препарата"
          className="w-full max-w-sm rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-sm text-[var(--text)]"
        >
          <option value="">— выберите карточку —</option>
          {visibleCards.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
              {item.images ? ` · снимков: +${item.images}` : " · без дополнительных снимков"}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void openCard(cardId)}
          disabled={!cardId || busy}
          className="rounded-xl border border-[var(--border)] px-2 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--primary-soft)] disabled:opacity-50"
        >
          <RotateCcw className="mr-1 inline h-3.5 w-3.5" /> Перечитать с сервера
        </button>
      </div>

      {cardId && !images.length && !busy ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] px-2 py-3 text-xs text-[var(--muted)]">
          У этой карточки нет дополнительных снимков — их добавляют в редакторе карточки выше.
        </p>
      ) : null}

      {images.length ? (
        <div className="flex flex-wrap gap-2">
          {images.map((image) => (
            <button
              key={image.id}
              type="button"
              onClick={() => void openImage(cardId, image.id)}
              className={
                "rounded-xl border px-2 py-1 text-xs font-semibold " +
                (imageId === image.id
                  ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--text)]"
                  : "border-[var(--border)] text-[var(--muted)] hover:bg-[var(--primary-soft)]")
              }
            >
              {image.caption || `Снимок ${image.sort_order + 1}`}
              {image.hotspots.length ? ` · указателей ${image.hotspots.length}` : ""}
            </button>
          ))}
        </div>
      ) : null}

      {error ? <p className="text-sm text-[var(--status-critical-fg)]">{error}</p> : null}
      {notice ? <p className="text-sm text-[var(--status-ok-fg)]">{notice}</p> : null}

      {imageId ? (
        <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
          <div
            ref={stageRef}
            data-hotspots-stage=""
            onClick={addSpot}
            className="relative w-full cursor-crosshair overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--primary-soft)]"
            role="presentation"
          >
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img loading="lazy" decoding="async" src={imageUrl} alt="Дополнительный снимок препарата" className="block w-full select-none" draggable={false} />
            ) : (
              <div className="flex h-52 flex-col items-center justify-center gap-1 text-xs text-[var(--muted)]">
                <ImageOff className="h-5 w-5" aria-hidden="true" />
                Загружаю снимок…
              </div>
            )}
            {imageUrl
              ? spots.map((spot, index) => (
                  <span
                    key={index}
                    data-span-marker=""
                    className={
                      "pointer-events-none absolute inline-flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border text-[10px] font-bold text-white shadow " +
                      (activeIndex === index
                        ? "border-[var(--primary-dark)] bg-[var(--primary-solid)]"
                        : "border-white/80 bg-[var(--primary-solid)]")
                    }
                    style={{ left: `${spot.x * 100}%`, top: `${spot.y * 100}%` }}
                  >
                    {index + 1}
                  </span>
                ))
              : null}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                Указатели ({spots.length})
              </p>
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy || !dirty}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-solid)] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[var(--primary-solid-hover)] disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Сохранить
              </button>
            </div>

            <div className="max-h-[28rem] space-y-1 overflow-auto pr-1">
              {spots.map((spot, index) => (
                <div
                  key={index}
                  className={
                    "flex items-start gap-1 rounded-xl border px-2 py-1 " +
                    (activeIndex === index ? "border-[var(--primary)] bg-[var(--primary-soft)]" : "border-[var(--border)]")
                  }
                >
                  <span className="mt-1.5 w-4 shrink-0 text-[11px] font-bold text-[var(--muted)]">{index + 1}</span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <input
                      value={spot.label}
                      onChange={(event) => changeSpots(updateDraftHotspot(spots, index, { label: event.target.value }), index)}
                      onFocus={() => setActiveIndex(index)}
                      maxLength={DRAFT_LABEL_LIMIT}
                      aria-label={`Подпись указателя ${index + 1}`}
                      placeholder="Подпись структуры (обязательно)"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--text)]"
                    />
                    <input
                      value={spot.structure}
                      onChange={(event) => changeSpots(updateDraftHotspot(spots, index, { structure: event.target.value }), index)}
                      onFocus={() => setActiveIndex(index)}
                      maxLength={80}
                      aria-label={`Структура указателя ${index + 1}`}
                      placeholder="Структура (slug, необязательно)"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-[11px] text-[var(--muted)]"
                    />
                    <p className="text-[10px] text-[var(--muted)]">
                      x {spot.x.toFixed(4)} · y {spot.y.toFixed(4)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => changeSpots(removeDraftHotspot(spots, index), null)}
                    aria-label={`Удалить указатель ${index + 1}`}
                    className="mt-1 rounded p-1 text-[var(--muted)] hover:text-[var(--status-critical-fg)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {!spots.length ? (
                <p className="rounded-xl border border-dashed border-[var(--border)] px-2 py-3 text-xs text-[var(--muted)]">
                  Указателей нет. Кликните по снимку, чтобы поставить первый.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
