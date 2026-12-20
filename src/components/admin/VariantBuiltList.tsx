"use client";

/** Собранные варианты: выдача группе и печать (Ф9-12, Ф9-13, Ф9-14). */
import Link from "next/link";
import { Printer } from "lucide-react";

export type BuiltVariant = { id: string; title?: string; variant?: number; question_count?: number };

export default function VariantBuiltList({
  built,
  classGroups,
  assignTo,
  onPick,
  onAssign,
}: {
  built: BuiltVariant[];
  classGroups: Array<{ id: string; name: string }>;
  assignTo: Record<string, string>;
  onPick: (testId: string, groupId: string) => void;
  onAssign: (testId: string) => void;
}) {
  if (!built.length) return null;
  return (
    <div className="card p-4" data-testid="built-variants">
      <p className="text-sm font-semibold">Собранные варианты</p>
      <ul className="mt-2 space-y-2">
        {built.map((test) => (
          <li key={test.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-sm">
            <span>
              {test.title || "Вариант"}
              {test.variant ? ` · вариант ${test.variant}` : ""}
              {test.question_count ? ` · ${test.question_count} заданий` : ""}{" "}
              <span className="text-xs text-[var(--muted)]">{test.id.slice(0, 8)}</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={assignTo[test.id] || ""}
                onChange={(event) => onPick(test.id, event.target.value)}
                className="min-h-[36px] rounded-xl border border-[var(--border)] px-2 text-xs"
                aria-label="Группа для выдачи"
              >
                <option value="">— группа —</option>
                {classGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
              </select>
              <button
                type="button"
                onClick={() => onAssign(test.id)}
                disabled={!assignTo[test.id]}
                className="inline-flex min-h-[36px] items-center rounded-full border border-[var(--border)] px-3 text-xs font-bold disabled:opacity-40"
                data-testid="assign-variant"
              >
                Раздать
              </button>
              <Link href={`/admin/variants/${test.id}/print`} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[var(--ink-solid)] px-3 text-xs font-bold text-[var(--on-ink)]">
                <Printer className="h-3.5 w-3.5" /> Печать
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
