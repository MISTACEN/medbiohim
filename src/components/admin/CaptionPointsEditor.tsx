"use client";

/**
 * Ф3-02: ручная расстановка подписей на снимке диагностикума.
 *
 * Автоматически координаты взять неоткуда: имя файла даёт текст подписи, но не
 * место структуры на изображении. Поэтому админ/преподаватель кликает по
 * снимку, перетаскивает маркер мышью или пальцем и правит текст справа.
 * Сохранение — только по кнопке; координаты хранятся долями 0–1, чтобы снимок
 * масштабировался без пересчёта.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, ImageOff, Loader2, MapPin, RotateCcw, Save, Trash2 } from "lucide-react";
import { adminListTrainerCards } from "@/lib/api/admin";
import { getCaptionPoints, getTrainerImageUrl, saveCaptionPoints } from "@/lib/api";
import { describeApiError } from "@/lib/errors";

type CardOption = { id: string; name: string; organ: string; images: number; is_archived: boolean };
type Point = { id?: string; caption_text: string; x: number; y: number };

const COORDINATE_SCALE = 100_000;
const POINT_LIMIT = 40;
const TEXT_LIMIT = 200;

function clampCoordinate(value: number): number {
  const clamped = Math.min(1, Math.max(0, value));
  return Math.round(clamped * COORDINATE_SCALE) / COORDINATE_SCALE;
}

function toCardOption(row: Record<string, unknown>): CardOption {
  return {
    id: String(row.id || ""),
    name: String(row.name || row.organ || row.id || "Без названия"),
    organ: String(row.organ || ""),
    images: Number(row.images || 0),
    is_archived: row.is_archived === true,
  };
}

export function CaptionPointsEditor() {
  const [cards, setCards] = useState<CardOption[]>([]);
  const [loadingCards, setLoadingCards] = useState(true);
  const [query, setQuery] = useState("");
  const [cardId, setCardId] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [points, setPoints] = useState<Point[]>([]);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [migrated, setMigrated] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragIndex = useRef<number | null>(null);
  // Клик после перетаскивания не должен ставить новый маркер.
  const suppressClick = useRef(false);

  const loadCards = useCallback(async () => {
    setLoadingCards(true);
    const collected: CardOption[] = [];
    for (let offset = 0; offset < 1000; offset += 50) {
      const page = await adminListTrainerCards({ limit: 50, offset });
      if (!page.ok) {
        setError(describeApiError(page.error));
        break;
      }
      const items = Array.isArray(page.data?.items) ? page.data.items : [];
      const rows = (items as Record<string, unknown>[]).map((row) => toCardOption(row));
      collected.push(...rows.filter((item) => item.id));
      const total = Number(page.data?.total ?? collected.length);
      if (items.length === 0 || collected.length >= total) break;
    }
    setCards(collected);
    setLoadingCards(false);
  }, []);

  useEffect(() => {
    void loadCards();
  }, [loadCards]);

  const card = useMemo(() => cards.find((item) => item.id === cardId) || null, [cards, cardId]);
  const visibleCards = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("ru-RU");
    if (!needle) return cards.slice(0, 80);
    return cards
      .filter((item) => `${item.name} ${item.organ}`.toLocaleLowerCase("ru-RU").includes(needle))
      .slice(0, 80);
  }, [cards, query]);

  const openCard = useCallback(async (id: string) => {
    if (!id) return;
    setCardId(id);
    setBusy(true);
    setError(null);
    setNotice(null);
    setDirty(false);
    setPoints([]);
    setActiveIndex(null);
    setImageUrl(null);
    const [image, result] = await Promise.all([
      getTrainerImageUrl(id).catch(() => null),
      getCaptionPoints(id),
    ]);
    setImageUrl(image || null);
    if (!result.ok) {
      setError(describeApiError(result.error));
    } else {
      const rows = Array.isArray(result.data?.points) ? result.data.points : [];
      setPoints(
        rows.map((row: Record<string, unknown>) => ({
          id: row.id ? String(row.id) : undefined,
          caption_text: String(row.caption_text || ""),
          x: Number(row.x),
          y: Number(row.y),
        })),
      );
      setMigrated(result.data?.migrated !== false);
    }
    setBusy(false);
  }, []);

  function updatePoints(next: Point[]) {
    setPoints(next);
    setDirty(true);
    setNotice(null);
  }

  function coordinatesFrom(clientX: number, clientY: number): { x: number; y: number } | null {
    const stage = stageRef.current;
    if (!stage) return null;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: clampCoordinate((clientX - rect.left) / rect.width),
      y: clampCoordinate((clientY - rect.top) / rect.height),
    };
  }

  function addPoint(event: React.MouseEvent<HTMLDivElement>) {
    if (suppressClick.current) return;
    if ((event.target as HTMLElement).closest("[data-marker]")) return;
    if (points.length >= POINT_LIMIT) {
      setError(`Больше ${POINT_LIMIT} подписей на снимок не сохраняем`);
      return;
    }
    const coordinates = coordinatesFrom(event.clientX, event.clientY);
    if (!coordinates) return;
    const next = [...points, { caption_text: `Подпись ${points.length + 1}`, ...coordinates }];
    updatePoints(next);
    setActiveIndex(next.length - 1);
  }

  function movePoint(index: number, clientX: number, clientY: number) {
    const coordinates = coordinatesFrom(clientX, clientY);
    if (!coordinates) return;
    updatePoints(points.map((point, i) => (i === index ? { ...point, ...coordinates } : point)));
  }

  function finishDrag(event: React.PointerEvent<HTMLSpanElement>, index: number) {
    if (dragIndex.current !== index) return;
    event.stopPropagation();
    dragIndex.current = null;
    // Гасим click, который браузер пришлёт после pointerup.
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
  }

  function renamePoint(index: number, value: string) {
    updatePoints(points.map((point, i) => (i === index ? { ...point, caption_text: value } : point)));
  }

  function removePoint(index: number) {
    updatePoints(points.filter((_, i) => i !== index));
    setActiveIndex(null);
  }

  async function save() {
    if (!cardId || busy) return;
    const clean = points.map((point) => ({
      caption_text: point.caption_text.trim(),
      x: point.x,
      y: point.y,
    }));
    if (clean.some((point) => !point.caption_text)) {
      setError("У каждой подписи должен быть текст");
      return;
    }
    if (clean.some((point) => point.caption_text.length > TEXT_LIMIT)) {
      setError(`Текст подписи длиннее ${TEXT_LIMIT} символов`);
      return;
    }
    if (new Set(clean.map((point) => point.caption_text)).size !== clean.length) {
      setError("Тексты подписей повторяются: переименуйте дубль");
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await saveCaptionPoints(cardId, clean);
    if (!result.ok) {
      setError(describeApiError(result.error));
      setBusy(false);
      return;
    }
    const rows = Array.isArray(result.data?.points) ? result.data.points : [];
    setPoints(
      rows.map((row: Record<string, unknown>) => ({
        id: row.id ? String(row.id) : undefined,
        caption_text: String(row.caption_text || ""),
        x: Number(row.x),
        y: Number(row.y),
      })),
    );
    setDirty(false);
    setMigrated(true);
    setNotice(`Сохранено подписей: ${Number(result.data?.saved ?? clean.length)}`);
    setBusy(false);
  }

  return (
    <section className="card space-y-4 p-4" aria-labelledby="caption-points-heading">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="caption-points-heading" className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
          <Crosshair className="h-5 w-5" aria-hidden="true" />
          Подписи на снимке
        </h2>
        <span className="text-xs text-[var(--muted)]" role="status" aria-live="polite">
          {loadingCards ? "Загружаю карточки…" : `карточек: ${cards.length}`}
          {card ? ` · подписей: ${points.length}` : ""}
          {dirty ? " · есть несохранённые изменения" : ""}
        </span>
      </div>
      <p className="text-sm text-[var(--muted)]">
        Выберите карточку, кликните по снимку — появится маркер. Маркер перетаскивается мышью и
        пальцем, текст правится справа. «Сохранить» заменяет набор подписей снимка.
      </p>

      <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Поиск карточки: препарат или орган"
              aria-label="Поиск карточки"
              className="w-full max-w-xs rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-sm text-[var(--text)]"
            />
            <select
              value={cardId}
              onChange={(event) => void openCard(event.target.value)}
              aria-label="Карточка препарата"
              className="w-full max-w-sm rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1.5 text-sm text-[var(--text)]"
            >
              <option value="">— выберите карточку —</option>
              {visibleCards.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.is_archived ? " (архив)" : ""}
                  {item.images ? ` · снимков: +${item.images}` : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void openCard(cardId)}
              disabled={!cardId || busy}
              className="rounded-lg border border-[var(--border)] px-2 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--primary-soft)] disabled:opacity-50"
            >
              <RotateCcw className="mr-1 inline h-3.5 w-3.5" /> Перечитать с сервера
            </button>
          </div>

          {!migrated ? (
            <p className="rounded-lg border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2 py-1 text-xs text-[var(--status-warn-fg)]">
              Таблица подписей ещё не создана: примените миграцию
              20261207170000_diagnosticum_caption_points.sql. Пока читается пустой список.
            </p>
          ) : null}

          <div
            ref={stageRef}
            onClick={addPoint}
            className="relative w-full cursor-crosshair overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--primary-soft)]"
            role="presentation"
          >
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img loading="lazy" decoding="async" src={imageUrl} alt={card?.name || "Снимок препарата"} className="block w-full select-none" draggable={false} />
            ) : (
              <div className="flex h-52 flex-col items-center justify-center gap-1 text-xs text-[var(--muted)]">
                <ImageOff className="h-5 w-5" aria-hidden="true" />
                {busy ? "Загружаю снимок…" : cardId ? "У этой карточки нет снимка" : "Сначала выберите карточку"}
              </div>
            )}

            {imageUrl
              ? points.map((point, index) => (
                  <span
                    key={point.id || `${index}-${point.caption_text}`}
                    data-marker
                    role="button"
                    tabIndex={0}
                    aria-label={`Подпись ${index + 1}: ${point.caption_text}. Перетащите, чтобы сдвинуть.`}
                    title={point.caption_text}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      event.currentTarget.setPointerCapture?.(event.pointerId);
                      dragIndex.current = index;
                      setActiveIndex(index);
                    }}
                    onPointerMove={(event) => {
                      if (dragIndex.current !== index) return;
                      event.stopPropagation();
                      movePoint(index, event.clientX, event.clientY);
                    }}
                    onPointerUp={(event) => finishDrag(event, index)}
                    onPointerCancel={(event) => finishDrag(event, index)}
                    onClick={(event) => {
                      event.stopPropagation();
                      setActiveIndex(index);
                    }}
                    className={
                      "absolute inline-flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 touch-none select-none items-center justify-center rounded-full border text-[10px] font-bold shadow " +
                      (activeIndex === index
                        ? "border-[var(--primary-dark)] bg-[var(--primary-solid)] text-white"
                        : "border-white/80 bg-[var(--primary-solid)] text-white")
                    }
                    style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%`, cursor: "grab" }}
                  >
                    {index + 1}
                  </span>
                ))
              : null}
          </div>
          <p className="text-[11px] text-[var(--muted)]">
            Координаты — доли 0–1: {points.length ? `последняя x=${points[points.length - 1].x}, y=${points[points.length - 1].y}` : "поставьте маркер"}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
              Подписи ({points.length})
            </p>
            <button
              type="button"
              onClick={() => void save()}
              disabled={!cardId || busy || !dirty}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary-solid)] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[var(--primary-solid-hover)] disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Сохранить
            </button>
          </div>

          {notice ? <p className="text-sm text-[var(--status-ok-fg)]">{notice}</p> : null}
          {error ? <p className="text-sm text-[var(--status-critical-fg)]">{error}</p> : null}

          <div className="max-h-[28rem] space-y-1 overflow-auto pr-1">
            {points.map((point, index) => (
              <div
                key={point.id || `${index}-row`}
                className={
                  "flex items-start gap-1 rounded-lg border px-2 py-1 " +
                  (activeIndex === index ? "border-[var(--primary)] bg-[var(--primary-soft)]" : "border-[var(--border)]")
                }
              >
                <span className="mt-1.5 w-4 shrink-0 text-[11px] font-bold text-[var(--muted)]">{index + 1}</span>
                <div className="min-w-0 flex-1">
                  <input
                    value={point.caption_text}
                    onChange={(event) => renamePoint(index, event.target.value)}
                    onFocus={() => setActiveIndex(index)}
                    maxLength={TEXT_LIMIT}
                    aria-label={`Текст подписи ${index + 1}`}
                    placeholder="Что это на снимке"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--text)]"
                  />
                  <p className="mt-0.5 text-[10px] text-[var(--muted)]">
                    x {point.x.toFixed(4)} · y {point.y.toFixed(4)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => removePoint(index)}
                  aria-label={`Удалить подпись ${index + 1}`}
                  className="mt-1 rounded p-1 text-[var(--muted)] hover:text-[var(--status-critical-fg)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {!points.length ? (
              <p className="rounded-lg border border-dashed border-[var(--border)] px-2 py-3 text-xs text-[var(--muted)]">
                Подписей нет. Кликните по снимку, чтобы поставить первую.
              </p>
            ) : null}
          </div>

          {card ? (
            <p className="flex items-start gap-1 text-[11px] text-[var(--muted)]">
              <MapPin className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              {card.name}
              {card.organ ? ` · ${card.organ}` : ""} · id: {card.id}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
