"use client";

/**
 * Вкладка «Материалы» предмета (ЗАДАЧА A5 шаг 2): библиотека кафедры +
 * rich-материалы с чтением на месте. Вынесено из монолита subjects/[id]/page.tsx.
 *
 * Ф7-06: материал помнит свою тему плана (`topic_id`, `topic_title`) — в карточке
 * появляется ссылка «Тема: …» на вкладку плана, а `?topic=<id>` сужает список до
 * одной темы и показывает сброс «Все материалы». Обратное направление (из темы
 * плана в её материалы) адресуется тем же параметром:
 * `?tab=materials&topic=<id>` — см. `planTopicHref` ниже.
 */
import { FolderOpen, ExternalLink, Link2 } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import HistologyMaterials from "@/components/trainers/HistologyMaterials";
import { EmbryologyTimeline } from "@/components/embryology/EmbryologyTimeline";
import { materialTypeLabel, originalLinkLabel, previewText } from "./tabs-config";

type Props = {
  histology: boolean;
  materialsRich: any[];
  subjectLibrary: Array<{ href: string; title: string; type: string }>;
  onRead: (m: any) => void;
  onSelectTab: (tab: "practice" | "tests") => void;
};

/**
 * Адрес страницы ЭТОГО предмета с новым query.
 *
 * Путь берём из `location`, а не из props: вкладка не получает `subjectId`, а
 * компонент грузится только на клиенте (`dynamic(..., { ssr: false })` в
 * `SubjectStudyPanels`), поэтому расхождения с серверной разметкой нет.
 */
function subjectPageHref(search: string): string {
  const path = typeof window === "undefined" ? "" : window.location.pathname;
  return `${path || ""}${search}`;
}

/**
 * Адрес темы в учебном плане.
 *
 * Якорей у тем плана нет: `PlanTab` рисует темы обычными `div` без `id`, поэтому
 * `?tab=plan#topic-<id>` вёл бы в никуда. Адресуем тему query-параметром — тем же
 * `?topic=`, которым вкладка «Материалы» фильтрует список и который уже понимает
 * `TestsHub` (`?tab=tests&topic=`). Один формат на оба направления связи, без
 * второго способа адресовать тему.
 */
function planTopicHref(topicId: string): string {
  return subjectPageHref(`?tab=plan&topic=${encodeURIComponent(topicId)}`);
}

/** Сброс фильтра: та же вкладка без `?topic=`. */
function allMaterialsHref(): string {
  return subjectPageHref("?tab=materials");
}

export function MaterialsTab({ histology, materialsRich, subjectLibrary, onRead, onSelectTab }: Props) {
  // useSearchParams, а не window.location.search: фильтр должен переживать
  // клиентский переход по ссылке (next/link) без перезагрузки страницы.
  const searchParams = useSearchParams();
  const topicFilter = String(searchParams?.get("topic") || "").trim();

  if (histology) {
    return (
      <div className="space-y-4">
        {/* Эмбриология — раздел гистологии, а не отдельная страница /embryology.
            Держим свёрнутым, чтобы не отодвигать материалы; режим определения
            стадии живёт здесь же. */}
        <details className="card p-5">
          <summary className="cursor-pointer text-lg font-bold">
            Эмбриология: этапы развития
          </summary>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Десять стадий от гаметогенеза до плацентации: срок, механизм и термины, плюс режим
            определения стадии по описанию.
          </p>
          <div className="mt-4">
            <EmbryologyTimeline />
          </div>
        </details>
        <HistologyMaterials />
      </div>
    );
  }

  // Материалы вне плана (без topic_id) при фильтре не показываются: выбран
  // ровно один раздел плана. Без фильтра список не меняется вообще.
  const visibleMaterials = topicFilter
    ? materialsRich.filter((m: any) => String(m?.topic_id || "") === topicFilter)
    : materialsRich;
  const filteredTopicTitle = topicFilter
    ? String(visibleMaterials.find((m: any) => String(m?.topic_title || "").trim())?.topic_title || "").trim()
    : "";
  const topicName = filteredTopicTitle || topicFilter;

  return (
    <section className="card p-5">
      <h2 className="text-lg font-bold">Материалы</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        {topicFilter
          ? visibleMaterials.length
            ? `${visibleMaterials.length} материалов по теме «${topicName}» — читаются прямо здесь, оригинал доступен отдельно.`
            : `По теме «${topicName}» материалов пока нет.`
          : materialsRich.length
            ? materialsRich.length + " материалов — читаются прямо здесь, оригинал доступен отдельно."
            : subjectLibrary.length
              ? subjectLibrary.length + " исходных пособий кафедры — открываются здесь же."
              : "Материалы пока не найдены."}
      </p>
      {topicFilter && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--primary)]">
            <Link2 className="h-3.5 w-3.5" aria-hidden /> Фильтр по теме «{topicName}»
          </span>
          <Link
            href={allMaterialsHref()}
            className="rounded-xl border px-3 py-1.5 text-xs font-semibold text-[var(--muted)] hover:bg-[var(--background)]"
            style={{ background: "var(--card)", borderColor: "var(--border)" }}
          >
            Все материалы
          </Link>
          <Link
            href={planTopicHref(topicFilter)}
            className="text-xs font-semibold text-[var(--primary)] hover:underline"
          >
            ← К теме в плане
          </Link>
        </div>
      )}
      {subjectLibrary.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {subjectLibrary.map((file) => (
            <a
              key={file.href}
              href={file.href}
              target="_blank"
              rel="noreferrer"
              className="flex gap-3 rounded-xl border bg-[var(--background)] p-4 transition hover:border-[var(--primary)] hover:bg-white"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                <FolderOpen className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold leading-snug">{file.title}</span>
                <span className="mt-1 block text-xs text-[var(--muted)]">{file.type}</span>
              </span>
            </a>
          ))}
        </div>
      )}
      {visibleMaterials.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {visibleMaterials.map((m: any) => {
            // В карточке — только превью: полный распознанный текст (до 82 534
            // символов) под `line-clamp` всё равно оставался в DOM (B-208), а
            // читается он в читалке — туда приходит отдельным запросом.
            const preview = previewText(m.content_preview || m.content_html);
            const original = String(m.source?.download_url || "");
            const fileName = String(m.source?.file_name || m.source?.original_name || m.source?.name || "");
            // Материал может быть вне плана: тогда блока темы просто нет.
            const topicId = String(m.topic_id || "").trim();
            const topicTitle = String(m.topic_title || "").trim();
            return (
              <article key={m.id} className="rounded-xl border bg-[var(--background)] p-4">
                <div className="font-semibold leading-snug">{m.title}</div>
                <div className="mt-1 text-xs text-[var(--muted)]">
                  {materialTypeLabel(m.type)}
                  {fileName ? " · " + fileName : ""}
                </div>
                {topicId ? (
                  <Link
                    href={planTopicHref(topicId)}
                    className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                  >
                    <Link2 className="h-3.5 w-3.5" aria-hidden /> {topicTitle ? `Тема: ${topicTitle}` : "Тема плана"}
                  </Link>
                ) : null}
                {preview && <p className="mt-2 line-clamp-2 text-sm text-[var(--muted)]">{preview}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-primary text-xs"
                    onClick={() => onRead(m)}
                    aria-label={`Читать материал «${m.title}»`}
                  >
                    Читать
                  </button>
                  {original ? (
                    <a
                      href={original}
                      target="_blank"
                      rel="noreferrer"
                      title={fileName || undefined}
                      aria-label={`${originalLinkLabel(m.source)}${fileName ? ` «${fileName}»` : ` — ${m.title}`}`}
                      className="inline-flex items-center gap-1 rounded-xl border bg-[var(--card)] px-3 py-2 text-xs font-semibold text-[var(--muted)] hover:bg-[var(--background)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden /> {originalLinkLabel(m.source)}
                    </a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {!visibleMaterials.length && !subjectLibrary.length && !topicFilter && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => onSelectTab("practice")} className="btn-primary inline-flex">Открыть базу вопросов</button>
          <button
            type="button"
            onClick={() => onSelectTab("tests")}
            className="rounded-xl border bg-[var(--card)] px-4 py-2 text-sm font-semibold text-[var(--primary)] hover:border-[var(--primary)]"
            style={{ background: "var(--card)", borderColor: "var(--border)" }}
          >
            Перейти к тестам
          </button>
        </div>
      )}
    </section>
  );
}

