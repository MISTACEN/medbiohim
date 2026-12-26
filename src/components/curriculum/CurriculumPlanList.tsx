"use client";

/**
 * Учебный план в блоке «Официальный учебный план» на /study#plan.
 *
 * Список пунктов с фильтрами и отметкой «пройдено» раньше жил на отдельной
 * странице /curriculum; после её переезда в /study (редирект) компоненты
 * CurriculumFilters/CurriculumItemCard остались без экрана. Здесь они
 * возвращаются: список грузится только по кнопке, чтобы /study не делал
 * лишних запросов при каждом открытии.
 */
import { useState } from "react";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { CurriculumFilters } from "./CurriculumFilters";
import { CurriculumItemCard } from "./CurriculumItemCard";
import { useCurriculumData } from "./useCurriculumData";

function CurriculumPlanBody() {
  const data = useCurriculumData();
  if (data.loading) {
    return (
      <p className="mt-4 flex items-center gap-2 text-sm text-[var(--muted)]" aria-busy="true">
        <Loader2 className="h-4 w-4 animate-spin" /> Загружаем пункты учебного плана…
      </p>
    );
  }
  return (
    <div className="mt-4 space-y-3" data-testid="curriculum-plan">
      {data.error ? (
        <p
          role="alert"
          className="rounded-xl px-4 py-3 text-sm"
          style={{ background: "var(--status-warn-bg)", color: "var(--status-warn-fg)" }}
        >
          {data.error}
        </p>
      ) : null}
      <CurriculumFilters data={data} />
      <p className="text-sm text-[var(--muted)]" data-testid="curriculum-plan-totals">
        Пройдено <b className="text-[var(--text)]">{data.totals.completed}</b> из {data.totals.total} · осталось{" "}
        {data.totals.remaining}
        {data.visible.length !== data.items.length ? ` · показано ${data.visible.length}` : ""}
      </p>
      {data.visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] px-4 py-6 text-sm text-[var(--muted)]">
          {data.items.length === 0 ? "В плане пока нет пунктов." : "Под фильтр ничего не подошло."}
        </p>
      ) : (
        <ul className="space-y-3">
          {data.visible.map((item) => (
            <li key={item.id}>
              <CurriculumItemCard data={data} item={item} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CurriculumPlanList() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="curriculum-plan-region"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold hover:border-[var(--primary)]"
      >
        {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        {open ? "Скрыть пункты плана" : "Пункты плана и отметки о прохождении"}
      </button>
      {open ? (
        <div id="curriculum-plan-region">
          <CurriculumPlanBody />
        </div>
      ) : null}
    </div>
  );
}

export default CurriculumPlanList;
