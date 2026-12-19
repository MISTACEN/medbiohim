"use client";

import { createPortal } from "react-dom";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { getCaptionPoints, getTrainerCardImageUrl, getTrainerImageUrl, retryTrainerImage } from "@/lib/api";
import { ImageLightbox } from "@/components/media/ImageLightbox";
import { toCaptionMarks, type CaptionMark } from "@/shared/diagnosticum/caption-marks";
import { toHotspotMarks } from "@/shared/histology/hotspot-marks";
import { CaptionMarksLayer } from "@/components/trainers/CaptionMarksLayer";
import { HotspotLayer } from "@/components/trainers/HotspotLayer";
import { useDialogA11y } from "@/components/ui/dialogA11y";

/** Указатель на изображении: доли 0–1 от ширины/высоты картинки. */
export type TrainerHotspot = { x: number; y: number; label: string; structure?: string };
/** Дополнительный снимок того же препарата (trainer_card_images). */
export type TrainerCardImage = { id: string; caption: string; hotspots?: TrainerHotspot[] };

type Props = {
  id: string;
  title?: string;
  lesson?: string;
  captions?: string[];
  /** Указатели основной картинки (колонка trainer_feed_cards.hotspots). */
  hotspots?: TrainerHotspot[];
  /** Ф3-02: подпись снимка (название · увеличение · окраска). */
  imageCaption?: string;
  /** Ф3-02: откуда снимок — путь в учебном архиве. */
  imageSource?: string;
  /** Ф3-02: подпись не сверена с методичкой. */
  captionNeedsReview?: boolean;
  /** Дополнительные снимки: переключаются миниатюрами без выхода из атласа. */
  images?: TrainerCardImage[];
  onClose: () => void;
  /** Листание препаратов внутри атласа без возврата к сетке. */
  onPrev?: () => void;
  onNext?: () => void;
  position?: { index: number; total: number };
  /** Дополнительные действия в подвале просмотрщика. */
  actions?: ReactNode;
};

export function TrainerImageViewer({
  id,
  title,
  lesson,
  captions = [],
  hotspots = [],
  imageCaption = "",
  imageSource = "",
  captionNeedsReview = false,
  images = [],
  onClose,
  onPrev,
  onNext,
  position,
  actions,
}: Props) {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retrying, setRetrying] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [activeImageId, setActiveImageId] = useState<string | null>(null);
  const [imageUrls, setImageUrls] = useState<Record<string, string | null>>({});
  /** П. 30: подписи структур на основном снимке (таблица caption_points). */
  const [captionMarks, setCaptionMarks] = useState<CaptionMark[]>([]);
  const [showCaptionMarks, setShowCaptionMarks] = useState(false);
  /** П. 31: выбранный указатель — подсвечивается на снимке и в легенде. */
  const [activeSpot, setActiveSpot] = useState<number | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Подписи читаются только для основного кадра: у дополнительных снимков
  // своих точек в caption_points нет (ключ таблицы — карточка).
  useEffect(() => {
    let alive = true;
    setCaptionMarks([]);
    setShowCaptionMarks(false);
    void getCaptionPoints(id)
      .then((result) => {
        if (alive && result?.ok) setCaptionMarks(toCaptionMarks(result.data?.points));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id]);

  useEffect(() => {
    setActiveSpot(null);
  }, [id, activeImageId]);

  const load = async (retry = false) => {
    setLoading(true);
    setRetrying(retry);
    const value = retry ? await retryTrainerImage(id) : await getTrainerImageUrl(id);
    setSrc(value);
    setLoading(false);
    setRetrying(false);
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setActiveImageId(null);
    void getTrainerImageUrl(id).then((value) => {
      if (!alive) return;
      setSrc(value);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [id]);

  // Дополнительные снимки подгружаются только когда они есть: лишних запросов
  // у 236 карточек без галереи не появляется.
  useEffect(() => {
    if (!images.length) return;
    let alive = true;
    for (const image of images) {
      void getTrainerCardImageUrl(id, image.id).then((url) => {
        if (alive) setImageUrls((current) => ({ ...current, [image.id]: url }));
      });
    }
    return () => { alive = false; };
  }, [id, images]);

  const activeImage = activeImageId ? images.find((image) => image.id === activeImageId) || null : null;
  const activeSrc = activeImage ? imageUrls[activeImage.id] || null : src;

  // Доступность состояний загрузки/недоступности (A11Y-MODALS). Основной
  // просмотр идёт через `ImageLightbox`, где хук подключён к его окну.
  const loadingDialogRef = useDialogA11y<HTMLDivElement>({
    open: mounted && loading && !activeImageId,
    onEscape: onClose,
  });
  const unavailableDialogRef = useDialogA11y<HTMLDivElement>({
    open: mounted && !(loading && !activeImageId) && !activeSrc,
    onEscape: onClose,
  });

  if (!mounted) return null;

  const activeHotspots = activeImage ? (activeImage.hotspots || []) : hotspots;
  const activeCaption = activeImage?.caption || "";
  const hotspotMarks = toHotspotMarks(activeHotspots);

  const gallery = images.length ? (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        onClick={() => setActiveImageId(null)}
        className={
          "rounded-xl border px-2 py-1 text-[11px] font-semibold " +
          (!activeImageId ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600")
        }
      >
        Основной снимок
      </button>
      {images.map((image, index) => (
        <button
          key={image.id}
          type="button"
          onClick={() => setActiveImageId(image.id)}
          className={
            "rounded-xl border px-2 py-1 text-[11px] font-semibold " +
            (activeImageId === image.id ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 bg-white text-slate-600")
          }
        >
          {image.caption || `Снимок ${index + 2}`}
        </button>
      ))}
    </div>
  ) : null;

  // П. 30: подписи структур лежат в caption_points и по умолчанию скрыты —
  // иначе снимок для диагностики сразу выдаёт ответ.
  const captionToggle =
    !activeImage && captionMarks.length > 0 ? (
      <button
        type="button"
        onClick={() => setShowCaptionMarks((value) => !value)}
        aria-pressed={showCaptionMarks}
        className="w-fit rounded-xl border border-white/30 bg-white/10 px-2 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
      >
        {showCaptionMarks ? "Скрыть подписи" : `Показать подписи структур (${captionMarks.length})`}
      </button>
    ) : null;

  const details = (
    <div className="flex flex-col gap-3 pb-1">
      {gallery}
      {captionToggle}
      {/* Ф3-02: подпись снимка под изображением — препарат, увеличение, окраска. */}
      {!activeImage && imageCaption ? (
        <figure className="m-0">
          <figcaption className="text-xs font-semibold text-white/80">{imageCaption}</figcaption>
          {imageSource ? (
            <p className="mt-0.5 text-[11px] leading-5 text-white/50">Источник: {imageSource}</p>
          ) : null}
          {captionNeedsReview ? (
            // Статус — семантическим бейджем темы, а не сырым цветом (F1–F2 DoD).
            <p className="badge-warning mt-1 inline-block">
              Подпись требует сверки: имя файла в архиве записано сокращённо.
            </p>
          ) : null}
        </figure>
      ) : null}
      {activeCaption ? <p className="text-xs font-semibold text-white/70">{activeCaption}</p> : null}
      {hotspotMarks.length > 0 ? (
        <ol className="grid gap-1 sm:grid-cols-2">
          {hotspotMarks.map((spot, position) => (
            <li key={spot.index}>
              <button
                type="button"
                onClick={() => setActiveSpot(activeSpot === position ? null : position)}
                aria-pressed={activeSpot === position}
                className={
                  "flex w-full gap-1.5 rounded-xl px-1 py-0.5 text-left text-[11px] leading-5 " +
                  (activeSpot === position ? "bg-white/20 text-white" : "text-white/90 hover:bg-white/10")
                }
              >
                <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-indigo-500/80 text-[9px] font-bold text-white">
                  {spot.index}
                </span>
                <span>
                  {spot.label}
                  {spot.structure ? <span className="text-white/50"> · {spot.structure}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {captions.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5">
          {captions.map((caption, index) => <li key={index}>{caption}</li>)}
        </ul>
      ) : null}
      {onPrev || onNext || position ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPrev}
            disabled={!onPrev}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" /> Назад
          </button>
          {position ? (
            <span className="px-1 text-xs font-semibold text-slate-500">
              {position.index} / {position.total}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onNext}
            disabled={!onNext}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-40"
          >
            Далее <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      ) : null}
      {actions}
      <div className="flex flex-wrap gap-2">
        <Link
          href="/subjects/histology?tab=materials"
          onClick={onClose}
          className="inline-flex w-fit rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
        >
          Подробный материал и файлы
        </Link>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex w-fit rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Закрыть атлас
        </button>
      </div>
    </div>
  );

  if (loading && !activeImageId) {
    return createPortal(
      <div
        ref={loadingDialogRef}
        tabIndex={-1}
        className="fixed inset-0 flex items-center justify-center p-6 text-sm text-white"
        style={{ zIndex: 2147483000, width: "100vw", height: "100dvh", background: "rgba(15,23,42,0.92)" }}
        role="dialog"
        aria-modal="true"
        aria-label="Загрузка изображения"
      >
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
        Загрузка изображения...
      </div>,
      document.body,
    );
  }

  if (!activeSrc) {
    return createPortal(
      <div
        ref={unavailableDialogRef}
        tabIndex={-1}
        className="fixed inset-0 flex items-center justify-center p-6 text-center text-white"
        style={{ zIndex: 2147483000, width: "100vw", height: "100dvh", background: "rgba(15,23,42,0.92)" }}
        role="dialog"
        aria-modal="true"
        aria-label="Изображение временно недоступно"
      >
        <div>
          <div className="text-lg font-bold">Изображение временно недоступно</div>
          <p className="mt-2 text-sm text-white/60">Можно повторить загрузку, не закрывая страницу.</p>
          <button
            type="button"
            disabled={retrying}
            onClick={() => void load(true)}
            className="mt-4 rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/20 disabled:opacity-50"
          >
            <RefreshCw className="mr-2 inline h-4 w-4" /> Повторить
          </button>
          <button type="button" onClick={onClose} className="ml-2 rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/20">
            Закрыть
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  // Указатели и подписи рисуются поверх картинки внутри той же сцены, поэтому
  // они масштабируются и перемещаются вместе с изображением при зуме.
  const stage =
    hotspotMarks.length || (showCaptionMarks && !activeImage && captionMarks.length) ? (
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={activeSrc}
          alt={title || "Гистологический препарат"}
          className="block max-h-[calc(100dvh-6.6rem)] max-w-[calc(100vw-1rem)] select-none object-contain sm:max-h-[calc(100dvh-7.1rem)] sm:max-w-[calc(100vw-1.5rem)]"
          draggable={false}
        />
        <HotspotLayer marks={hotspotMarks} active={activeSpot} onSelect={setActiveSpot} />
        {!activeImage ? <CaptionMarksLayer marks={captionMarks} visible={showCaptionMarks} /> : null}
      </div>
    ) : null;

  return (
    <ImageLightbox
      src={stage ? undefined : activeSrc}
      alt={title || "Гистологический препарат"}
      title={title || "Гистологический препарат"}
      caption={lesson ? `Занятие: ${lesson}` : "Атлас гистологических препаратов"}
      openOnMount
      showTrigger={false}
      onClose={onClose}
      details={details}
    >
      {stage}
    </ImageLightbox>
  );
}