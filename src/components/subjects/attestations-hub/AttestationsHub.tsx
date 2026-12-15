"use client";

/**
 * Единый раздел «Аттестации»: две оси навигации вместо трёх соседних экранов.
 *
 *   ЧТО СДАЁШЬ (kind):  Коллоквиумы · Контрольные · Зачёт · Экзамен · Билеты
 *   РАЗДЕЛ КУРСА (section): возбудимые · ЦНС · кровь · дыхание · …
 *
 * Обе оси живут в URL (`?tab=attestations&kind=colloquium&section=cns`):
 * ссылку можно дать коллеге, F5 и «назад» возвращают тот же экран. Смена kind
 * не сбрасывает section, недоступный kind заменяется первым доступным.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getColloquiums } from "@/components/physiology/colloquium/registry";
import {
  KIND_LABELS,
  attestationsQuery,
  availableKinds,
  kindCounter,
  parseKind,
  pickKind,
  pickSection,
  type AttestationKind,
} from "./config";
import { useAttestationCounts } from "./useAttestationCounts";
import {
  AttestationKindPanel,
  COLLOQUIUM_SECTION_CONTROL,
  ColloquiumPanel,
  ExamKindPanel,
} from "./panels";

export type AttestationsHubProps = {
  subjectSlug: string;
  subjectName?: string;
  /** `?kind=` из адреса на момент открытия (и после «назад/вперёд»). */
  initialKind?: string;
  /** `?section=` из адреса на момент открытия. */
  initialSection?: string;
};

type WriteMode = "push" | "replace";

export function AttestationsHub({
  subjectSlug,
  subjectName,
  initialKind,
  initialSection,
}: AttestationsHubProps) {
  const sections = useMemo(
    () => getColloquiums(subjectSlug).map((entry) => ({ id: entry.id, title: entry.title })),
    [subjectSlug],
  );
  const { counts, partial: countsPartial } = useAttestationCounts({ subjectSlug, subjectName });

  const [requestedKind, setRequestedKind] = useState<AttestationKind | null>(() => parseKind(initialKind));
  const [requestedSection, setRequestedSection] = useState<string | null>(initialSection || null);

  // Источник истины при открытии — сам адрес: проп searchParams может быть
  // снят до канонизации алиаса (?tab=exam), а ссылка с ?kind= должна открыть
  // именно этот тип работы и после F5, и после возврата с другой вкладки.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const urlKind = parseKind(params.get("kind"));
    if (urlKind) setRequestedKind(urlKind);
    const urlSection = params.get("section");
    if (urlSection) setRequestedSection(urlSection);
  }, []);

  // Родитель присылает kind/section из адреса (в т.ч. после popstate). Реагируем
  // только на реальную смену пропа, иначе любой ререндер страницы затирал бы
  // выбор студента старым значением.
  const lastKindProp = useRef(initialKind);
  useEffect(() => {
    if (lastKindProp.current === initialKind) return;
    lastKindProp.current = initialKind;
    setRequestedKind(parseKind(initialKind));
  }, [initialKind]);
  const lastSectionProp = useRef(initialSection);
  useEffect(() => {
    if (lastSectionProp.current === initialSection) return;
    lastSectionProp.current = initialSection;
    setRequestedSection(initialSection || null);
  }, [initialSection]);

  // Плашка kind видна, если у неё есть содержимое. Пока счётчики грузятся —
  // не прячем: иначе экран «прыгает» после ответа API. Ноль — прячем всегда.
  const available = useMemo(() => availableKinds(sections.length, counts), [sections.length, counts]);

  const kind = pickKind(requestedKind, available);
  const section = pickSection(requestedSection, sections);

  const writeUrl = useCallback((nextKind: AttestationKind | null, nextSection: string | null, mode: WriteMode) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "attestations");
    if (nextKind) url.searchParams.set("kind", nextKind);
    else url.searchParams.delete("kind");
    if (nextSection) url.searchParams.set("section", nextSection);
    else url.searchParams.delete("section");
    if (url.toString() === window.location.href) return;
    const state = { tab: "attestations", kind: nextKind, section: nextSection };
    if (mode === "push") window.history.pushState(state, "", url.toString());
    else window.history.replaceState(state, "", url.toString());
  }, []);

  // Адрес всегда называет открытый экран: старый `?tab=exam` уже превращён
  // хуком в `?tab=attestations&kind=exam`, а сюда добавляется kind по
  // умолчанию и вычищается несуществующий раздел. replace, а не push:
  // нормализация не должна добавлять шаг в историю.
  useEffect(() => {
    if (typeof window === "undefined" || !kind) return;
    const url = new URL(window.location.href);
    const inUrlKind = url.searchParams.get("kind");
    const inUrlSection = url.searchParams.get("section");
    // Раздел в адресе имеет смысл только у коллоквиума: у остальных kind
    // сохраняем его как есть, но мусорный id вычищаем.
    let nextSection = inUrlSection;
    if (kind === "colloquium") {
      nextSection = section;
    } else if (inUrlSection && sections.length && !sections.some((entry) => entry.id === inUrlSection)) {
      nextSection = null;
    }
    if (inUrlKind !== kind || nextSection !== inUrlSection) {
      writeUrl(kind, nextSection, "replace");
    }
  }, [kind, section, sections, writeUrl]);

  // «Назад/вперёд»: раздел и тип работы читаются из адреса, панель не
  // перезагружается.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => {
      const params = new URLSearchParams(window.location.search);
      setRequestedKind(parseKind(params.get("kind")));
      setRequestedSection(params.get("section"));
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  function chooseKind(next: AttestationKind) {
    setRequestedKind(next);
    // section намеренно сохраняется: смена типа работы не сбрасывает раздел.
    writeUrl(next, section, "push");
  }

  function chooseSection(next: string) {
    setRequestedSection(next);
    writeUrl(kind, next, "push");
  }

  function counterFor(candidate: AttestationKind): number | null {
    if (candidate === "colloquium") return sections.length;
    // undefined — «не известно» (загрузка или сбой): число не показываем, но плашку не прячем.
    return counts ? counts[candidate] ?? null : null;
  }

  const showSectionAxis = COLLOQUIUM_SECTION_CONTROL && kind === "colloquium" && sections.length > 1;

  return (
    <section className="space-y-4" aria-labelledby="attestations-hub-title" data-attestations-hub="">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <h2 id="attestations-hub-title" className="font-serif text-xl font-semibold">
          Аттестации
        </h2>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">
          Здесь — коллоквиум, контрольные, зачёт, экзамен и билеты. Тренировочные тесты — в разделе «Тесты».
        </p>
      </div>

      {countsPartial && (
        <p
          className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn-fg)]"
          data-testid="attestations-counts-partial"
        >
          Часть счётчиков не загрузилась — показаны все доступные типы работ, числа могут отсутствовать.
        </p>
      )}

      {available.length > 0 && (
        <div role="group" aria-label="Что сдаёшь" className="flex flex-wrap gap-2">
          {available.map((candidate) => {
            const selected = kind === candidate;
            const counter = kindCounter(candidate, counterFor(candidate));
            return (
              <button
                key={candidate}
                type="button"
                aria-pressed={selected}
                onClick={() => chooseKind(candidate)}
                className={
                  "flex min-h-11 flex-col items-start justify-center rounded-xl border px-4 py-1.5 text-left text-sm transition " +
                  (selected
                    ? "border-[var(--primary)] bg-[var(--primary-soft)] font-bold text-[var(--text)]"
                    : "border-[var(--border)] bg-[var(--card)] font-semibold text-[var(--muted)] hover:text-[var(--text)]")
                }
              >
                <span>{KIND_LABELS[candidate]}</span>
                {counter && <span className="text-[11px] font-normal text-[var(--muted)]">{counter}</span>}
              </button>
            );
          })}
        </div>
      )}

      {showSectionAxis && (
        <div className="space-y-2">
          {/* Мобильный — select на 44 px, широкий — второй ряд чипов. */}
          <select
            aria-label="Раздел курса"
            value={section ?? ""}
            onChange={(event) => chooseSection(event.target.value)}
            className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-semibold sm:hidden"
          >
            {sections.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.title}
              </option>
            ))}
          </select>
          <div role="group" aria-label="Раздел курса" className="hidden flex-wrap gap-2 sm:flex">
            {sections.map((entry) => {
              const selected = section === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => chooseSection(entry.id)}
                  className={
                    "min-h-11 rounded-xl border px-4 text-sm font-semibold transition " +
                    (selected
                      ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--text)]"
                      : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--text)]")
                  }
                >
                  {entry.title}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {kind === "colloquium" && sections.length > 0 && (
        <ColloquiumPanel
          subjectSlug={subjectSlug}
          sectionId={section ?? undefined}
          onSectionChange={chooseSection}
          hideSectionSwitcher={COLLOQUIUM_SECTION_CONTROL}
        />
      )}
      {kind === "control" && (
        <AttestationKindPanel subjectSlug={subjectSlug} subjectName={subjectName} type="control" />
      )}
      {kind === "credit" && (
        <AttestationKindPanel subjectSlug={subjectSlug} subjectName={subjectName} type="credit" />
      )}
      {kind === "exam" && <ExamKindPanel subjectSlug={subjectSlug} mode="exam" />}
      {kind === "tickets" && <ExamKindPanel subjectSlug={subjectSlug} mode="tickets" />}
      {!kind && (
        <p className="rounded-2xl border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">
          Аттестации по этому предмету пока не опубликованы.
        </p>
      )}
    </section>
  );
}

/** Адрес раздела — для ссылок «перейти к аттестациям» из других панелей. */
export function attestationsHref(kind?: AttestationKind | null, section?: string | null): string {
  return `?${attestationsQuery(kind, section)}`;
}
