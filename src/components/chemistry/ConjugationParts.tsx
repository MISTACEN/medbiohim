"use client";

/**
 * Части вкладки «Сопряжение»: вердикт, список систем, легенда орбиталей и
 * готовые примеры. Вынесены из `ConjugationView`, чтобы файл оставался в
 * архитектурном бюджете; состояние и загрузка RDKit остались в самом виде.
 */
import type {
  ConjugationResult,
  ConjugationSystemType,
  ConjugationVerdict,
} from "@/lib/chemistry/conjugation";

export const PI_RGBA: [number, number, number, number] = [0.55, 0.36, 0.96, 0.5];
export const DONOR_RGBA: [number, number, number, number] = [0.02, 0.55, 0.93, 0.5];

export const VERDICT_TEXT: Record<ConjugationVerdict, string> = {
  "p-pi": "p,π-сопряжение",
  "pi-pi": "π,π-сопряжение",
  both: "оба типа сопряжения",
  aromatic: "ароматическая система",
  none: "сопряжения нет",
};

export const VERDICT_CLASS: Record<ConjugationVerdict, string> = {
  "p-pi": "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
  "pi-pi": "border-[var(--status-pending-border)] bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]",
  both: "border-[var(--status-pending-border)] bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]",
  aromatic: "border-[var(--status-pending-border)] bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]",
  none: "border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]",
};

export const TYPE_TEXT: Record<ConjugationSystemType, string> = {
  "pi-pi": "π,π",
  "p-pi": "p,π",
  aromatic: "ароматика",
};

export type Example = { label: string; smiles: string; expect: ConjugationVerdict };

/**
 * Готовые примеры: по одному на каждый тип плюс ловушки, на которых обычно
 * ошибаются (изолированный карбоксил, метил у кольца, кето-форма).
 */
export const EXAMPLES: Example[] = [
  { label: "CH₂=CH–OCH₃", smiles: "COC=C", expect: "p-pi" },
  { label: "CH₂=CH–COOH", smiles: "C=CC(=O)O", expect: "both" },
  { label: "CH₃–CO–CH₂–COOH (кето)", smiles: "CC(=O)CC(=O)O", expect: "none" },
  { label: "CH₃–C(OH)=CH–COOH (енол)", smiles: "CC(O)=CC(=O)O", expect: "both" },
  { label: "C₆H₅–OH", smiles: "Oc1ccccc1", expect: "p-pi" },
  { label: "C₆H₅–NO₂", smiles: "[O-][N+](=O)c1ccccc1", expect: "pi-pi" },
  { label: "бензол", smiles: "c1ccccc1", expect: "aromatic" },
  { label: "CH≡C–CH=CH₂", smiles: "C#CC=C", expect: "pi-pi" },
  { label: "циклопентадиен", smiles: "C1C=CC=C1", expect: "pi-pi" },
];

export type Analysis =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "invalid" }
  | { status: "text"; result: ConjugationResult }
  | {
      status: "ready";
      result: ConjugationResult;
      plainSvg: string | null;
      piSvg: string | null;
      donorSvg: string | null;
    };

export type Highlights = {
  pi: { atoms: number[]; bonds: number[] };
  donor: { atoms: number[]; bonds: number[] };
};

/** Какие атомы и связи красить: π-система отдельно, донор пары отдельно. */
export function planHighlights(result: ConjugationResult): Highlights {
  const piAtoms = new Set<number>();
  const piBonds = new Set<number>();
  const donorAtoms = new Set<number>();
  const donorBonds = new Set<number>();

  for (const system of result.systems) {
    for (const index of system.atomIdx) {
      if (index !== system.donorIdx) piAtoms.add(index);
    }
    for (const index of system.bondIdx) {
      if (index !== system.donorBondIdx) piBonds.add(index);
    }
    if (system.donorIdx != null) donorAtoms.add(system.donorIdx);
    if (system.donorBondIdx != null) donorBonds.add(system.donorBondIdx);
  }

  const sorted = (values: Set<number>) => [...values].sort((left, right) => left - right);
  return { pi: { atoms: sorted(piAtoms), bonds: sorted(piBonds) }, donor: { atoms: sorted(donorAtoms), bonds: sorted(donorBonds) } };
}

/** Одна картинка RDKit с подписью и цветовым маркером. */
export function StructureFigure({
  svg,
  caption,
  hint,
  swatch,
}: {
  svg: string;
  caption: string;
  hint: string;
  swatch: string;
}) {
  return (
    <figure className="rounded-xl border border-[var(--border)] p-2">
      <figcaption className="flex items-center gap-2 text-xs font-semibold">
        <span className={`inline-block h-2.5 w-2.5 rounded-full ${swatch}`} aria-hidden />
        {caption}
      </figcaption>
      <div className="mt-1 flex min-h-[180px] items-center justify-center rounded-lg bg-white p-1">
        <div
          role="img"
          aria-label={`Структура: ${caption}`}
          className="w-full [&_svg]:h-auto [&_svg]:w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
      <p className="mt-1 text-[11px] text-[var(--muted)]">{hint}</p>
    </figure>
  );
}

/** Вердикт: тип сопряжения + почему он такой. */
export function VerdictCard({ result, expected }: { result: ConjugationResult; expected?: ConjugationVerdict }) {
  const matches = expected ? result.verdict === expected : null;
  return (
    <div className={`rounded-xl border p-4 ${VERDICT_CLASS[result.verdict]}`}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xl font-bold sm:text-2xl">{VERDICT_TEXT[result.verdict]}</p>
        <span className="rounded-full border border-current px-2 py-0.5 text-[11px] font-semibold">
          {result.systems.length ? `систем: ${result.systems.length}` : "систем нет"}
        </span>
      </div>
      <p className="mt-2 text-xs leading-relaxed">{result.verdictWhy}</p>
      {matches != null && (
        <p className="mt-2 text-[11px] font-semibold">
          {matches
            ? "Сходится с эталоном этого примера."
            : `Этот пример задуман как «${VERDICT_TEXT[expected as ConjugationVerdict]}» — сверьтесь с разбором ниже.`}
        </p>
      )}
    </div>
  );
}

/** Короткий чип вердикта для карточек списка. */
export function VerdictChip({ verdict }: { verdict: ConjugationVerdict }) {
  return (
    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${VERDICT_CLASS[verdict]}`}>
      {VERDICT_TEXT[verdict]}
    </span>
  );
}

/** Список найденных систем: тип, подпись, атомы, объяснение. */
export function SystemList({ result }: { result: ConjugationResult }) {
  if (!result.systems.length) return null;
  return (
    <ul className="space-y-2">
      {result.systems.map((system, index) => (
        <li key={`${system.type}-${system.label}-${index}`} className="rounded-xl border border-[var(--border)] p-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] font-semibold">
              {TYPE_TEXT[system.type]}
            </span>
            {system.effect && (
              <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] font-semibold">
                {system.effect}
              </span>
            )}
            <span className="font-mono text-xs font-semibold">{system.label}</span>
            <span className="text-[11px] text-[var(--muted)]">атомы: {system.atomIdx.join(", ")}</span>
          </div>
          <p className="mt-1 text-xs text-[var(--muted)]">{system.why}</p>
        </li>
      ))}
    </ul>
  );
}

/** Отдельная строка про кето-енольную таутомерию. */
export function TautomerBlock({ result }: { result: ConjugationResult }) {
  const text = result.enolNote ?? result.tautomerNote;
  if (!text) return null;
  return (
    <p className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
      <strong>Кето-енольная таутомерия.</strong> {text}
    </p>
  );
}

/** Шпаргалка: что искать глазами. Стоит рядом с текстовым режимом без RDKit. */
export function RulesTable() {
  const rows: Array<{ type: string; sign: string; example: string }> = [
    { type: "p,π", sign: "Одинокая пара O/N/S рядом с sp²-атомом двойной связи", example: "CH₂=CH–OCH₃, Ar–NH₂" },
    { type: "π,π", sign: "Две двойные связи через одну σ-связь", example: "C=C–C=O, C=C–C=C" },
    { type: "π,π (−M)", sign: "Кратная связь заместителя через одну σ-связь от кольца", example: "Ph–NO₂, Ph–CH=CH₂" },
    { type: "ароматика", sign: "Замкнутое кольцо с делокализованными π-электронами", example: "бензол, пиридин" },
    { type: "нет", sign: "Только σ-связи или двойные разнесены на две σ-связи", example: "этанол, ацетоуксусная кислота" },
  ];
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
      <table className="w-full text-left text-xs">
        <thead className="bg-[var(--status-neutral-bg)] text-[var(--muted)]">
          <tr>
            <th className="px-3 py-2 font-semibold">Тип</th>
            <th className="px-3 py-2 font-semibold">Признак</th>
            <th className="px-3 py-2 font-semibold">Пример</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.type} className="border-t border-[var(--border)]">
              <td className="px-3 py-2 font-mono font-semibold">{row.type}</td>
              <td className="px-3 py-2">{row.sign}</td>
              <td className="px-3 py-2 font-mono text-[var(--muted)]">{row.example}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Кнопки готовых примеров: одна молекула — один тип сопряжения. */
export function ExampleButtons({ active, onPick }: { active: string | null; onPick: (smiles: string) => void }) {
  return (
    <div className="rounded-xl border border-[var(--border)] p-3">
      <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Готовые примеры</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {EXAMPLES.map((example) => {
          const selected = active === example.smiles;
          return (
            <button
              key={example.smiles}
              type="button"
              aria-pressed={selected}
              onClick={() => onPick(example.smiles)}
              title={`SMILES: ${example.smiles}`}
              className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                selected
                  ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                  : "border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]"
              }`}
            >
              {example.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Легенда: σ «лоб в лоб», π «бок о бок» и неподелённая пара — без библиотек.
 * Стрелки на схемах подписаны, чтобы не гадать, что куда идёт.
 */
export function OrbitalLegend() {
  return (
    <figure className="rounded-xl border border-[var(--border)] p-3">
      <figcaption className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
        Как читать подсветку и стрелки
      </figcaption>

      <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-[var(--muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--status-pending-fg)]" aria-hidden />
          фиолетовое — π-система: p-орбитали перекрываются бок о бок
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--status-info-fg)]" aria-hidden />
          синее — гетероатом, чья неподелённая пара уходит в π-систему
        </span>
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg border border-[var(--border)] p-2">
          <svg viewBox="0 0 200 118" role="img" aria-label="σ-перекрытие: орбитали лоб в лоб" className="h-auto w-full">
            <circle cx="46" cy="52" r="12" fill="var(--card)" stroke="var(--text)" strokeWidth="1.5" />
            <circle cx="154" cy="52" r="12" fill="var(--card)" stroke="var(--text)" strokeWidth="1.5" />
            <ellipse cx="100" cy="52" rx="36" ry="14" fill="var(--accent)" opacity="0.45" />
            <text x="46" y="56" textAnchor="middle" fontSize="11" fill="currentColor">C</text>
            <text x="154" y="56" textAnchor="middle" fontSize="11" fill="currentColor">C</text>
            <path d="M 100 96 L 100 72" stroke="currentColor" strokeWidth="1.5" />
            <path d="M 100 72 L 95 80 L 105 80 z" fill="currentColor" />
            <text x="100" y="111" textAnchor="middle" fontSize="11" fill="currentColor">σ-связь: вдоль оси</text>
          </svg>
          <p className="mt-1 text-[11px] text-[var(--muted)]">Стрелка — ось σ-связи. Вращение свободное, сопряжения нет.</p>
        </div>

        <div className="rounded-lg border border-[var(--border)] p-2">
          <svg viewBox="0 0 200 118" role="img" aria-label="π-перекрытие: p-орбитали бок о бок" className="h-auto w-full">
            <circle cx="72" cy="52" r="12" fill="var(--card)" stroke="var(--text)" strokeWidth="1.5" />
            <circle cx="128" cy="52" r="12" fill="var(--card)" stroke="var(--text)" strokeWidth="1.5" />
            <ellipse cx="72" cy="26" rx="13" ry="17" fill="var(--status-pending-fg)" opacity="0.45" />
            <ellipse cx="128" cy="26" rx="13" ry="17" fill="var(--status-pending-fg)" opacity="0.45" />
            <ellipse cx="72" cy="78" rx="13" ry="17" fill="var(--status-pending-fg)" opacity="0.45" />
            <ellipse cx="128" cy="78" rx="13" ry="17" fill="var(--status-pending-fg)" opacity="0.45" />
            <path d="M 86 26 L 114 26" stroke="var(--status-pending-fg)" strokeWidth="2" strokeDasharray="3 3" />
            <path d="M 114 26 L 106 22 L 106 30 z" fill="var(--status-pending-fg)" />
            <text x="100" y="104" textAnchor="middle" fontSize="11" fill="currentColor">π: бок о бок</text>
          </svg>
          <p className="mt-1 text-[11px] text-[var(--muted)]">Стрелка — боковое перекрывание p-орбиталей двойной связи.</p>
        </div>

        <div className="rounded-lg border border-[var(--border)] p-2">
          <svg viewBox="0 0 200 118" role="img" aria-label="p-орбиталь гетероатома с неподелённой парой" className="h-auto w-full">
            <circle cx="44" cy="52" r="12" fill="var(--card)" stroke="var(--text)" strokeWidth="1.5" />
            <ellipse cx="98" cy="52" rx="24" ry="19" fill="var(--status-info-fg)" opacity="0.3" stroke="var(--status-info-fg)" strokeWidth="1.5" />
            <circle cx="92" cy="47" r="2.2" fill="currentColor" />
            <circle cx="104" cy="57" r="2.2" fill="currentColor" />
            <path d="M 126 52 L 166 52" stroke="var(--status-info-fg)" strokeWidth="2" />
            <path d="M 166 52 L 156 47 L 156 57 z" fill="var(--status-info-fg)" />
            <text x="44" y="100" textAnchor="middle" fontSize="11" fill="currentColor">O/N/S</text>
            <text x="146" y="44" textAnchor="middle" fontSize="10" fill="currentColor">в π-систему</text>
          </svg>
          <p className="mt-1 text-[11px] text-[var(--muted)]">Стрелка — перенос пары в соседнюю π-систему (+M).</p>
        </div>
      </div>
    </figure>
  );
}
