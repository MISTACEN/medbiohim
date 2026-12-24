"use client";

/**
 * S1-E — «Допуски и долги» первым блоком подготовки к зачёту/коллоквиуму:
 * часто не сдают не потому, что не знают, а потому, что закрыт допуск
 * (несданные ДЗ, отработки, академические долги по предмету события).
 */
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { AcademicDebt, MyAssignment } from "@/lib/api/types";

export type PrepDebtRow = {
  id: string;
  title: string;
  detail: string;
  href: string;
  tone: "critical" | "warn";
};

/** Просроченные/требующие отработки задания с дедлайном не позже события. */
export function collectPrepDebts(input: {
  debts?: AcademicDebt[] | null;
  assignments?: MyAssignment[] | null;
  eventDate: string | null;
  subjectName?: string | null;
}): PrepDebtRow[] {
  const rows: PrepDebtRow[] = [];
  const eventDate = input.eventDate || "";
  const subject = (input.subjectName || "").toLowerCase();

  for (const debt of input.debts ?? []) {
    const debtSubject = String(debt.subject_name || "");
    if (subject && debtSubject && !debtSubject.toLowerCase().includes(subject.split(" ")[0] ?? "")) continue;
    rows.push({
      id: `debt:${debt.id ?? debtSubject}`,
      title: `${debtSubject || "Предмет"} — закрыть академический долг`,
      detail: String(debt.note || "Академическое требование не закрыто."),
      href: "/study#assignments",
      tone: "critical",
    });
  }

  for (const item of input.assignments ?? []) {
    if (item.status === "passed") continue;
    const overdue = Boolean(item.due_date && eventDate && item.due_date <= eventDate);
    const needsWork = item.status === "retake_needed" || item.status === "failed";
    if (!overdue && !needsWork) continue;
    rows.push({
      id: `assignment:${item.id}`,
      title: `Отработка: ${item.topic}`,
      detail: [
        item.subject || null,
        item.due_date ? `срок ${item.due_date.split("-").reverse().join(".")}` : null,
        needsWork ? "требуется пересдача" : "до события",
      ].filter(Boolean).join(" · "),
      href: "/study#assignments",
      tone: needsWork ? "critical" : "warn",
    });
  }

  return rows.slice(0, 6);
}

export default function PrepDebts({ rows }: { rows: PrepDebtRow[] }) {
  if (!rows.length) return null;
  return (
    <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2">
      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--status-warn-fg)]">
        <AlertTriangle className="h-3.5 w-3.5" /> Допуски и долги
      </p>
      <p className="mt-0.5 text-[11px] text-[var(--muted)]">Закройте до события: без допуска могут не допустить к сдаче.</p>
      <ul className="mt-1.5 space-y-1.5">
        {rows.map((row) => (
          <li key={row.id} className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2">
            <div className="min-w-0">
              <p className={"text-sm font-semibold " + (row.tone === "critical" ? "text-[var(--status-critical-fg)]" : "text-[var(--text)]")}>{row.title}</p>
              <p className="mt-0.5 text-[11px] text-[var(--muted)]">{row.detail}</p>
            </div>
            <Link href={row.href} className="shrink-0 text-xs font-semibold text-[var(--primary)]">
              Открыть →
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
