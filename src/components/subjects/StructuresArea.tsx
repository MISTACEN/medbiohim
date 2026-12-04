"use client";

/**
 * «Структуры» — один раздел вместо двух параллельных входов.
 *
 * Раньше во вкладке «Химия» было два места про одно и то же: «Формулы»
 * (`StructureStudio` с конструктором) и «Ядро» (`ChemistryWorkbench` с 2D/3D и
 * проекциями). Студент не понимал, где рисовать, а где смотреть проекцию, и
 * набранная молекула терялась при переходе между разделами.
 *
 * Теперь: слева ввод (SMILES / брутто-формула / название / рисование по клеткам),
 * справа — вкладки 2D, 3D, VSEPR, Проекции, Механизмы и Карточка вещества по
 * одной и той же молекуле. Состояние — один объект: `query`, `molecule`,
 * `tab` (плюс проекция и служебные поля), поэтому переключение вкладки не
 * перезапрашивает вещество, а ввод не теряется.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import StructureCanvas, { type StructureCanvasChange } from "@/components/chemistry/StructureCanvas";
import { ConjugationListPanel } from "@/components/chemistry/ConjugationView";
import type { ChemStructure } from "@/lib/features-api";
import type { ChemicalMolecule } from "@/lib/chemistry/types";
import type { ProjectionKind } from "@/lib/chemistry/projections";
import { lookupStructure, type StructureInputMode } from "@/lib/chemistry/structureQuery";
import {
  StructurePanelBody,
  StructureTabStrip,
  type StructurePanelExtras,
  type StructureTab,
} from "@/modules/subjects/submodules/chemistry";

type InputMode = StructureInputMode | "draw";

const MODES: Array<{ id: InputMode; label: string; hint: string }> = [
  { id: "smiles", label: "SMILES", hint: "Структурная запись, например CC(=O)O" },
  { id: "formula", label: "Брутто-формула", hint: "Например C6H12O6 — формула и масса считаются локально" },
  { id: "name", label: "Название", hint: "Например аспирин или glucose — название ищется в PubChem" },
  { id: "draw", label: "Рисование по клеткам", hint: "Атомы в узлах решётки, связи к восьми соседям" },
];

/** Примеры для быстрой проверки: те же, что в старом конструкторе формул. */
const EXAMPLES: Array<{ label: string; smiles: string }> = [
  { label: "Аспирин", smiles: "CC(=O)Oc1ccccc1C(=O)O" },
  { label: "Бензол", smiles: "c1ccccc1" },
  { label: "Глюкоза (открытая форма)", smiles: "OCC(O)C(O)C(O)C(O)C=O" },
  { label: "Кофеин", smiles: "CN1C=NC2=C1C(=O)N(C)C(=O)N2C" },
  { label: "Парацетамол", smiles: "CC(=O)Nc1ccc(O)cc1" },
  { label: "Глицин", smiles: "NCC(=O)O" },
];

const PLACEHOLDERS: Record<StructureInputMode, string> = {
  smiles: "например CC(=O)O",
  formula: "например C6H12O6",
  name: "например аспирин",
};

type State = {
  mode: InputMode;
  /** Последний ввод студента: переживает переключение вкладок и способа ввода. */
  query: string;
  molecule: ChemicalMolecule | null;
  /** Состав, синонимы и ИЮПАК: их знает только сервер. */
  details: ChemStructure | null;
  tab: StructureTab;
  projection: ProjectionKind;
  loading: boolean;
  error: string;
};

const INITIAL: State = {
  mode: "smiles",
  query: "CC(=O)Oc1ccccc1C(=O)O",
  molecule: null,
  details: null,
  tab: "2d",
  projection: "fischer",
  loading: false,
  error: "",
};

const ACTIVE_CHIP = "border-[var(--primary)] bg-[var(--primary-dark)] font-semibold text-[var(--on-primary)]";
const IDLE_CHIP = "border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]";

export function StructuresArea() {
  // Один объект состояния и его синхронная копия: обработчики читают `stateRef`,
  // а не значение из замыкания. Иначе два действия в одном такте (выбрать
  // «Название» и сразу отправить) видят старый режим и теряют ввод.
  const [state, setStateView] = useState<State>(INITIAL);
  const stateRef = useRef<State>(INITIAL);

  const update = useCallback((patch: Partial<State>) => {
    const next = { ...stateRef.current, ...patch };
    stateRef.current = next;
    setStateView(next);
  }, []);

  // Номер последнего запроса: ответ на устаревший ввод не должен перезаписать
  // молекулу, которую студент уже набрал позже.
  const seqRef = useRef(0);
  // Последняя непустая схема с поля рисования: пустое поле при первом открытии
  // режима не должно стирать молекулу, найденную до этого через ввод.
  const drawnRef = useRef("");

  const run = useCallback(
    async (mode?: StructureInputMode, value?: string) => {
      const current = stateRef.current;
      const nextMode: StructureInputMode = mode ?? (current.mode === "draw" ? "smiles" : current.mode);
      const term = (value ?? current.query).trim();
      if (!term) {
        update({ error: "Введите запись: SMILES, брутто-формулу или название." });
        return;
      }
      const seq = ++seqRef.current;
      update({ loading: true, error: "" });
      const result = await lookupStructure({ mode: nextMode, value: term });
      if (seq !== seqRef.current) return;
      if (!result.ok) {
        update({ loading: false, molecule: null, details: null, error: result.error });
        return;
      }
      update({
        loading: false,
        molecule: result.value.molecule,
        details: result.value.details,
        error: "",
      });
    },
    [update],
  );

  // Схема с поля рисования: формула и масса уже посчитаны в браузере, поэтому
  // панели обновляются сразу, не дожидаясь PubChem.
  const onDrawChange = useCallback(
    (payload: StructureCanvasChange) => {
      const { smiles, formula, mass, info } = payload;
      const current = stateRef.current;
      if (!smiles) {
        // Схему стёрли инструментом «Очистить» — убираем и молекулу. Пустое поле
        // при самом переключении в режим рисования ничего не значит.
        if (drawnRef.current) {
          drawnRef.current = "";
          if (current.molecule) update({ molecule: null, details: null, loading: false, error: "" });
        }
        return;
      }
      drawnRef.current = smiles;
      if (current.molecule?.canonicalSmiles === smiles && current.details === info) return;

      const pubchem = info?.pubchem ?? null;
      const molecule: ChemicalMolecule = {
        name: pubchem?.name || pubchem?.iupacName || `Схема ${formula || smiles}`,
        formula: formula || info?.formula || undefined,
        molecularWeight: mass || info?.mass || undefined,
        cid: typeof pubchem?.cid === "string" ? Number(pubchem.cid) || undefined : pubchem?.cid ?? undefined,
        canonicalSmiles: smiles,
        isomericSmiles: pubchem?.isomericSmiles || smiles,
        provenance: {
          source: pubchem ? "pubchem" : "local",
          label: pubchem ? "PubChem" : "локальный расчёт по схеме",
          sourceUrl: pubchem?.url ?? undefined,
        },
      };
      update({ molecule, details: info, loading: false, error: "" });
    },
    [update],
  );

  // Первый экран — тот же аспирин, что открывался в старом конструкторе.
  useEffect(() => {
    void run();
    // один раз при открытии раздела
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const extras = useMemo<StructurePanelExtras>(
    () => ({
      atoms: state.details?.atoms,
      synonyms: state.details?.pubchem?.synonyms,
      iupacName: state.details?.pubchem?.iupacName,
    }),
    [state.details],
  );

  const activeMode = MODES.find((mode) => mode.id === state.mode) ?? MODES[0];
  const isDraw = state.mode === "draw";

  return (
    <section className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
        <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div>
            <h2 className="text-lg font-bold">Структуры</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Один ввод — все представления. Введите запись или нарисуйте схему, справа откроются 2D, 3D,
              VSEPR, проекции, механизмы и карточка вещества для одной и той же молекулы.
            </p>
          </div>

          <div role="tablist" aria-label="Способ ввода" className="flex flex-wrap gap-2">
            {MODES.map((mode) => (
              <button
                key={mode.id}
                type="button"
                role="tab"
                aria-selected={state.mode === mode.id}
                title={mode.hint}
                onClick={() => update({ mode: mode.id, error: "" })}
                className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  state.mode === mode.id ? ACTIVE_CHIP : IDLE_CHIP
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {isDraw ? (
            <div className="space-y-2">
              <StructureCanvas embedded onChange={onDrawChange} />
              <p className="text-xs text-[var(--muted)]">
                Формула и масса считаются из схемы локально; название ищется в PubChem, а если вещества нет —
                формула всё равно остаётся.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={state.query}
                  onChange={(event) => update({ query: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void run();
                  }}
                  placeholder={PLACEHOLDERS[state.mode as StructureInputMode]}
                  aria-label="Запись вещества"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 font-mono text-sm outline-none"
                />
                <button
                  type="button"
                  onClick={() => void run()}
                  disabled={state.loading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary-dark)] px-4 py-2 text-sm font-bold text-[var(--on-primary)] disabled:opacity-50"
                >
                  {state.loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  Показать
                </button>
              </div>

              {state.mode === "smiles" && (
                <div className="flex flex-wrap gap-2">
                  {EXAMPLES.map((example) => (
                    <button
                      key={example.smiles}
                      type="button"
                      onClick={() => {
                        update({ query: example.smiles, error: "" });
                        void run("smiles", example.smiles);
                      }}
                      className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--muted)] hover:border-[var(--accent)]"
                    >
                      {example.label}
                    </button>
                  ))}
                </div>
              )}

              <p className="text-xs text-[var(--muted)]">{activeMode.hint}</p>
            </div>
          )}

          {state.error && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-sm text-[var(--status-critical-fg)]"
            >
              {state.error}
            </p>
          )}
        </div>

        <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
          <StructureTabStrip value={state.tab} onChange={(tab) => update({ tab })} />
          <StructurePanelBody
            molecule={state.molecule}
            tab={state.tab}
            projection={state.projection}
            onProjectionChange={(projection) => update({ projection })}
            extras={extras}
          />
        </section>
      </div>

      <ConjugationListPanel />

      <p className="text-xs text-[var(--muted)]">
        Название, синонимы и ссылка на первоисточник приходят из PubChem; брутто-формула и масса считаются
        локально, поэтому ответ есть и без внешнего сервиса. Для самодельных схем названия может не быть —
        формула и масса при этом остаются.
      </p>
    </section>
  );
}

export default StructuresArea;
