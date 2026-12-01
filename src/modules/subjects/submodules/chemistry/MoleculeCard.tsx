"use client";

/**
 * «Карточка вещества»: учебная карточка найденной молекулы.
 *
 * Кроме названия, формулы и массы здесь то, ради чего карточку открывают перед
 * зачётом: класс соединения и функциональные группы, эффекты заместителей
 * (те же чипы, что в разборах механизмов), места в курсе и печать листа по
 * веществу. Разметка вынесена из `StructurePanels`: панели упираются в
 * архитектурный бюджет (test/architecture-fitness.test.mjs), а карточка растёт
 * отдельно от полосы вкладок.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Printer } from "lucide-react";
import type { ChemicalMolecule } from "@/lib/chemistry/types";
import { EffectChips } from "@/components/chemistry/EffectChips";
import { MoleculeCardSheet } from "./MoleculeCardPrint";
import {
  resolveMoleculeProfile,
  type MoleculeProfile,
  type StructurePanelExtras,
} from "./moleculeProfile";

const COPY_TIMEOUT = 1500;
const PLACE_KIND: Record<string, string> = {
  lecture: "лекция",
  assignment: "задание",
  test: "тест",
  lab: "лаборатория",
};

/** Подпись к блоку класса: откуда данные и что из них выведено. */
function classSourceNote(profile: MoleculeProfile): string {
  if (!profile.className) {
    return "Класс в данных вещества не указан — выберите вещество из словаря кафедры или передайте класс вместе с данными.";
  }
  if (profile.classSource === "dictionary") {
    return profile.derivedFromClass
      ? "Класс — из словаря кафедры; группы и эффекты ниже типичны для этого класса."
      : "Класс — из словаря кафедры.";
  }
  return profile.derivedFromClass
    ? "Группы и эффекты выведены из класса."
    : "Класс передан вместе с данными вещества.";
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-[var(--border)] p-4" data-card-block={title}>
      <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">{title}</h3>
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs">{children}</span>
  );
}

function NotDetermined({ children }: { children: ReactNode }) {
  return <span className="rounded border border-dashed border-[var(--border)] px-1.5 py-0.5 text-xs text-[var(--muted)]">{children}</span>;
}

/** Кнопка копирования одного поля: формула, масса или SMILES. */
function CopyButton({
  value,
  hint,
  copied,
  onCopy,
  withLabel = false,
}: {
  value: string;
  hint: string;
  copied: boolean;
  onCopy: (value: string, key: string) => void;
  withLabel?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={hint}
      title={copied ? "Скопировано" : hint}
      onClick={() => onCopy(value, hint)}
      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2 py-0.5 text-xs font-semibold"
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {withLabel ? (copied ? "Скопировано" : "Копировать") : null}
    </button>
  );
}

/** Карточка вещества: всё, что известно о найденной молекуле, и печать листа. */
export function MoleculeCard({
  molecule,
  extras,
}: {
  molecule: ChemicalMolecule;
  extras?: StructurePanelExtras;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);

  const smiles = molecule.isomericSmiles || molecule.canonicalSmiles || "";
  const iupac = extras?.iupacName ?? null;
  const atoms = Object.entries(extras?.atoms ?? {});
  const synonyms = extras?.synonyms ?? [];
  const profile = useMemo(() => resolveMoleculeProfile(molecule, extras), [molecule, extras]);

  useEffect(() => {
    setPortalHost(document.body);
  }, []);

  /**
   * Печать: показываем печатный лист в портале и помечаем <html> областью
   * печати — CSS-модуль по этому атрибуту скрывает остальную страницу, иначе на
   * лист попали бы вкладки «Структур» и текст лекции под панелью.
   */
  useEffect(() => {
    if (!printing) return;
    const root = document.documentElement;
    root.dataset.printScope = "chem-molecule-card";
    const done = () => {
      delete root.dataset.printScope;
      setPrinting(false);
    };
    window.addEventListener("afterprint", done);
    let closeTimer: number | null = null;
    const timer = window.setTimeout(() => {
      if (typeof window.print === "function") window.print();
      // Safari не всегда присылает afterprint: закрываемся сами.
      closeTimer = window.setTimeout(done, 500);
    }, 80);
    return () => {
      window.clearTimeout(timer);
      if (closeTimer !== null) window.clearTimeout(closeTimer);
      window.removeEventListener("afterprint", done);
      delete root.dataset.printScope;
    };
  }, [printing]);

  async function copy(value: string, key: string) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? null : current)), COPY_TIMEOUT);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="space-y-4 text-sm" data-molecule-card="true">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold">{molecule.name}</h2>
          {iupac && iupac !== molecule.name && (
            <p className="mt-1 text-xs text-[var(--muted)]">ИЮПАК: {iupac}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => setPrinting(true)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold"
        >
          <Printer className="h-3.5 w-3.5" /> Печать
        </button>
      </div>

      <div className="grid gap-2 rounded-xl border border-[var(--border)] p-4 sm:grid-cols-2">
        {molecule.formula && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[var(--muted)]">Брутто-формула: </span>
            <span className="font-mono font-semibold">{molecule.formula}</span>
            <CopyButton
              value={molecule.formula}
              hint="Копировать формулу"
              copied={copied === "Копировать формулу"}
              onCopy={copy}
            />
          </div>
        )}
        {molecule.molecularWeight != null && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[var(--muted)]">Молярная масса: </span>
            <span className="font-mono font-semibold">{molecule.molecularWeight} г/моль</span>
            <CopyButton
              value={String(molecule.molecularWeight)}
              hint="Копировать массу"
              copied={copied === "Копировать массу"}
              onCopy={copy}
            />
          </div>
        )}
        <div>
          <span className="text-[var(--muted)]">Источник: </span>
          <span className="font-semibold">{molecule.provenance.label || molecule.provenance.source}</span>
        </div>
        {molecule.cid != null && (
          <div>
            <span className="text-[var(--muted)]">PubChem CID: </span>
            <span className="font-semibold">{molecule.cid}</span>
          </div>
        )}
      </div>

      <Block title="Класс и функциональные группы">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--muted)]">Класс:</span>
          {profile.className ? <Tag>{profile.className}</Tag> : <NotDetermined>не определено</NotDetermined>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--muted)]">Функциональные группы:</span>
          {profile.functionalGroups.length > 0 ? (
            profile.functionalGroups.map((group) => <Tag key={group}>{group}</Tag>)
          ) : (
            <NotDetermined>не определено</NotDetermined>
          )}
        </div>
        {profile.classNote && <p className="text-xs text-[var(--muted)]">{profile.classNote}</p>}
        <p className="text-xs text-[var(--muted)]">{classSourceNote(profile)}</p>
      </Block>

      <Block title="Эффекты заместителей">
        {profile.effects.length > 0 ? (
          <>
            <EffectChips effects={profile.effects.map((key) => ({ key }))} />
            <p className="text-xs text-[var(--muted)]">
              Наведите на чип: знаки эффекта и что из них следует для кислотности, основности и
              ориентации в кольце.
            </p>
          </>
        ) : (
          <p className="text-xs text-[var(--muted)]">
            не определено — эффект считается по конкретным заместителям, а не по брутто-формуле.
          </p>
        )}
      </Block>

      <Block title="Где встречается">
        {profile.places.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {profile.places.map((place) => {
              const kind = place.kind ? PLACE_KIND[place.kind] ?? place.kind : null;
              const key = `${place.kind ?? "place"}-${place.label}`;
              const body = (
                <>
                  {kind && <span className="text-[var(--muted)]">{kind}: </span>}
                  {place.label}
                </>
              );
              return place.href ? (
                <a
                  key={key}
                  href={place.href}
                  className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs font-semibold text-[var(--accent)] underline"
                >
                  {body}
                </a>
              ) : (
                <span key={key} className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs">
                  {body}
                </span>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-[var(--muted)]">
            не определено — пока не передано, в каких лекциях и заданиях разбирается вещество.
          </p>
        )}
      </Block>

      {smiles && (
        <div className="rounded-xl border border-[var(--border)] p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">SMILES</div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="break-all font-mono text-xs">{smiles}</code>
            <CopyButton
              value={smiles}
              hint="Копировать SMILES"
              copied={copied === "Копировать SMILES"}
              onCopy={copy}
              withLabel
            />
          </div>
        </div>
      )}

      {atoms.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Состав</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {atoms.map(([element, count]) => (
              <span
                key={element}
                className="rounded-full border border-[var(--border)] px-2 py-0.5 font-mono text-xs"
              >
                {element} × {count}
              </span>
            ))}
          </div>
        </div>
      )}

      {synonyms.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Синонимы</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {synonyms.slice(0, 8).map((synonym) => (
              <span key={synonym} className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs">
                {synonym}
              </span>
            ))}
          </div>
        </div>
      )}

      {molecule.provenance.sourceUrl && (
        <a
          className="inline-block text-xs font-semibold text-[var(--accent)] underline"
          href={molecule.provenance.sourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          Открыть в PubChem
        </a>
      )}

      {portalHost && printing
        ? createPortal(
            <MoleculeCardSheet molecule={molecule} profile={profile} extras={extras} />,
            portalHost,
          )
        : null}
    </div>
  );
}
