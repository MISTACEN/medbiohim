"use client";

/** Результаты поиска: конспекты портала, пустое состояние и карточки. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Eye, Search } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { OPEN_LABEL, TYPE_ICON, TYPE_LABEL, searchMetaLabel } from "@/components/search/model";
import type { SearchState } from "@/components/search/useSearchPage";
import { appendHighlightParam } from "@/lib/search-highlight";

export function SearchResults({ page }: { page: SearchState }) {
  const { items, lectureHits, partial } = page;
  const highlightQuery = String(page.q || "").trim();
  // Preview выбранного результата (OS-02, Том VII): на широком экране справа
  // от списка — панель с полным фрагментом, ответом и ссылками. Активный
  // результат — тот, на который навели мышь или увели фокус с клавиатуры;
  // пока ничего не выбрано, панель показывает подсказку. На узком экране
  // панель скрыта — там всё это и так в карточке.
  const [activeIdx, setActiveIdx] = useState(-1);
  useEffect(() => {
    setActiveIdx(-1);
  }, [items]);
  const preview = activeIdx >= 0 ? items[activeIdx] ?? null : null;
  const PreviewIcon = preview ? TYPE_ICON[preview.type] || BookOpen : BookOpen;

  return (
    <>
      {partial && partial.failed.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-2">
          <span className="text-[13px] text-[var(--status-warn-fg)]">
            Не проверили: {partial.failed.join(", ")} — часть платформы не ответила
          </span>
          <button
            type="button"
            onClick={page.retrySearch}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 text-[13px] font-semibold text-[var(--status-warn-fg)] transition hover:opacity-80"
          >
            Повторить
          </button>
        </div>
      )}

      {lectureHits.length > 0 && (
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-slate-400">
            Конспекты портала
          </h2>
          <ul className="grid gap-2 sm:grid-cols-2">
            {lectureHits.map((hit) => (
              <li key={hit.id}>
                <Link
                  href={appendHighlightParam(hit.href, highlightQuery)}
                  className="flex h-full items-start gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 transition hover:border-[var(--primary)]"
                >
                  <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-[var(--primary)]" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{hit.title}</span>
                    <span className="mt-0.5 block text-xs text-[var(--muted)]">
                      {hit.subject} · конспект портала
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {items.length === 0 && !page.error && (
        <div className="space-y-3">
          <EmptyState
            icon={Search}
            title="Ничего не найдено"
            description="Уточните запрос: ищите по названию препарата, учебника или предмета. Например: «препарат почка», «учебник по гистологии», «билет физиология»."
          />
          <div className="flex flex-wrap gap-2">
            {page.examples.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => page.applyExample(example)}
                className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-medium hover:border-[var(--primary)]"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <ul className="space-y-3">
        {items.map((hit, index) => {
          const Icon = TYPE_ICON[hit.type] || BookOpen;
          const resultHref = appendHighlightParam(hit.href, highlightQuery);
          return (
            <li
              key={hit.type + hit.id}
              onMouseEnter={() => setActiveIdx(index)}
              onFocus={() => setActiveIdx(index)}
              className={
                "rounded-2xl border bg-[var(--card)] p-4 shadow-sm transition hover:border-[var(--primary)]/40 " +
                (index === activeIdx ? "border-[var(--primary)]/60" : "border-[var(--border)]")
              }
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                    <span className="rounded-full bg-[var(--background)] px-2 py-0.5 font-medium">
                      {hit.type_label || TYPE_LABEL[hit.type] || hit.type}
                    </span>
                    {searchMetaLabel(hit.subject) && <span>{searchMetaLabel(hit.subject)}</span>}
                    {searchMetaLabel(hit.topic) && <span>· {searchMetaLabel(hit.topic)}</span>}
                    {hit.count && hit.count > 1 && <span>· {hit.count} шт.</span>}
                  </div>
                  <div className="mt-1 font-semibold leading-snug">{hit.title}</div>
                  <p className="mt-1 text-sm text-[var(--muted)] line-clamp-2">{hit.snippet}</p>
                  {hit.has_answer && hit.answer && (hit.type === "question" || hit.type === "ticket") && (
                    <details className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                      <summary className="cursor-pointer text-sm font-semibold text-[var(--primary)]">Показать ответ</summary>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{hit.answer}</p>
                    </details>
                  )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Link href={resultHref} className="text-xs font-semibold text-[var(--primary)] hover:underline">
                      {OPEN_LABEL[hit.type] || "Открыть раздел →"}
                    </Link>
                    <Link
                      href="/tutor"
                      className="text-xs text-[var(--muted)] hover:text-[var(--primary)]"
                      onClick={() => {
                        try {
                          sessionStorage.setItem("tutor_prefill", hit.title);
                        } catch {
                          /* ignore */
                        }
                      }}
                    >
                      Спросить тьютора
                    </Link>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {items.length > 0 && (
        <aside
          aria-label="Предпросмотр результата"
          data-testid="search-preview"
          className="sticky top-24 hidden max-h-[calc(100vh-7rem)] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm lg:block"
        >
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Предпросмотр
          </p>
          {!preview && (
            <p className="text-sm text-[var(--muted)]">
              Наведите на результат или перейдите к нему клавишей Tab — здесь появятся фрагмент и ответ.
            </p>
          )}
          {preview && (<>
          <div className="mb-2 flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
              <PreviewIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-snug">{preview.title}</p>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                {preview.type_label || TYPE_LABEL[preview.type] || preview.type}
                {searchMetaLabel(preview.subject) ? " · " + searchMetaLabel(preview.subject) : ""}
                {searchMetaLabel(preview.topic) ? " · " + searchMetaLabel(preview.topic) : ""}
              </p>
            </div>
          </div>
          {preview.snippet && (
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--muted)]">{preview.snippet}</p>
          )}
          {preview.answer && (preview.type === "question" || preview.type === "ticket") && (
            <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
              <p className="mb-1 text-xs font-semibold text-[var(--muted)]">Ответ</p>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{preview.answer}</p>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-3">
            <Link href={appendHighlightParam(preview.href, highlightQuery)} className="text-sm font-semibold text-[var(--primary)] hover:underline">
              {OPEN_LABEL[preview.type] || "Открыть раздел →"}
            </Link>
            <Link
              href="/tutor"
              className="text-sm text-[var(--muted)] hover:text-[var(--primary)]"
              onClick={() => {
                try {
                  sessionStorage.setItem("tutor_prefill", preview.title);
                } catch {
                  /* ignore */
                }
              }}
            >
              Спросить тьютора
            </Link>
          </div>
          </>)}
        </aside>
      )}
      </div>
    </>
  );
}
