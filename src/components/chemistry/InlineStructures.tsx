"use client";

/**
 * Структуры веществ прямо в вопросе теста.
 *
 * Студент видит «глицериновый альдегид» и не понимает, что это такое; уходить
 * за этим в «Химию» на середине вопроса — терять попытку. Компонент находит
 * названия в тексте, показывает их чипами и по клику раскрывает карточку с
 * 2D-структурой.
 *
 * RDKit (WASM с CDN) грузится только при первом клике: на маунте ничего не
 * тянется, а если CDN недоступен — карточка берёт PNG из PubChem по названию.
 * Открытых карточек не больше пяти: иначе на телефоне они выдавливают ответы.
 *
 * Раскрытие — только в потоке страницы, внутри карточки вопроса: никаких
 * модалок, оверлеев, `fixed`/`z-index` и автопрокрутки. Вопрос и варианты
 * остаются на своих местах и кликабельными, даже когда структура открыта.
 */
import { useEffect, useMemo, useRef, useState } from "react";

import { smilesToSvg } from "@/lib/chemistry/rdkitClient";
import { findSubstances, type FoundSubstance } from "@/lib/chemistry/substanceIndex";

const MAX_OPEN = 5;

type CardState = { status: "loading" | "ready" | "fallback"; svg: string | null };

function pubchemPngUrl(name: string): string {
  return `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(name)}/PNG`;
}

export function InlineStructures({ text, className }: { text: string; className?: string }) {
  const substances = useMemo(() => {
    const unique: FoundSubstance[] = [];
    const seen = new Set<string>();
    for (const hit of findSubstances(text)) {
      if (seen.has(hit.name)) continue;
      seen.add(hit.name);
      unique.push(hit);
    }
    return unique;
  }, [text]);

  const [open, setOpen] = useState<string[]>([]);
  const [cards, setCards] = useState<Record<string, CardState>>({});
  const requested = useRef<Set<string>>(new Set());
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // Ленивая загрузка: smilesToSvg инициализирует RDKit WASM лишь здесь,
  // то есть при первом клике по чипу, а не при открытии вопроса.
  function load(substance: FoundSubstance) {
    if (requested.current.has(substance.name)) return;
    requested.current.add(substance.name);
    setCards((prev) => ({ ...prev, [substance.name]: { status: "loading", svg: null } }));
    void smilesToSvg(substance.smiles, 220, 160).then((svg) => {
      if (!alive.current) return;
      setCards((prev) => ({
        ...prev,
        [substance.name]: svg ? { status: "ready", svg } : { status: "fallback", svg: null },
      }));
    });
  }

  function toggle(substance: FoundSubstance) {
    if (open.includes(substance.name)) {
      setOpen(open.filter((name) => name !== substance.name));
      return;
    }
    load(substance);
    const next = [...open, substance.name];
    setOpen(next.length > MAX_OPEN ? next.slice(next.length - MAX_OPEN) : next);
  }

  if (!substances.length) return null;

  return (
    <section className={className} aria-label="Структуры веществ из вопроса">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Структуры:</span>
        {substances.map((substance) => {
          const isOpen = open.includes(substance.name);
          return (
            <button
              key={substance.name}
              type="button"
              onClick={() => toggle(substance)}
              aria-expanded={isOpen}
              title={isOpen ? "Скрыть структуру" : "Показать структуру"}
              className={
                isOpen
                  ? "rounded-full border border-indigo-400 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700"
                  : "rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700"
              }
            >
              {substance.name}
            </button>
          );
        })}
      </div>

      {open.length ? (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {open.map((name) => {
            const substance = substances.find((item) => item.name === name);
            if (!substance) return null;
            return (
              <StructureCard
                key={name}
                substance={substance}
                state={cards[name]}
                onClose={() => setOpen(open.filter((item) => item !== name))}
              />
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

function StructureCard({
  substance,
  state,
  onClose,
}: {
  substance: FoundSubstance;
  state?: CardState;
  onClose: () => void;
}) {
  const source = state?.status === "fallback" ? "PubChem" : state?.status === "ready" ? "RDKit" : "";
  return (
    <figure className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
      <div className="flex items-start justify-between gap-2">
        <figcaption className="text-sm font-semibold text-slate-700">{substance.name}</figcaption>
        <button
          type="button"
          onClick={onClose}
          aria-label={`Закрыть структуру: ${substance.name}`}
          className="rounded-md px-1.5 text-slate-400 transition hover:text-slate-700"
        >
          ✕
        </button>
      </div>
      <div className="mt-2 flex min-h-[104px] items-center justify-center rounded-lg bg-white p-2">
        {state?.status === "ready" && state.svg ? (
          <div
            className="w-full [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-h-32 [&_svg]:w-full"
            dangerouslySetInnerHTML={{ __html: state.svg }}
          />
        ) : state?.status === "fallback" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pubchemPngUrl(substance.name)}
            alt={`Структурная формула: ${substance.name}`}
            className="max-h-32 max-w-full object-contain"
            loading="lazy"
          />
        ) : (
          <span className="text-xs text-slate-400">Загружаем структуру…</span>
        )}
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2 text-xs text-slate-500">
        <span className="font-mono">{substance.formula}</span>
        {source ? <span className="opacity-70">{source}</span> : null}
      </div>
    </figure>
  );
}
