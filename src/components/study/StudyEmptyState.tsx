"use client";

/**
 * У-230: одно пустое состояние вместо разных текстов.
 *
 * До этого «пусто» на /study и /progress выглядело тремя способами: серый
 * абзац, карточка по центру и прочерк без пояснения. Здесь один компонент:
 * что произошло, почему и что сделать дальше (действие необязательно).
 */
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

export function StudyEmptyState({
  icon: Icon,
  title,
  body,
  action,
  tone = "muted",
}: {
  icon?: LucideIcon;
  title: string;
  /** Одна-две фразы: почему пусто и что это значит. */
  body?: string;
  action?: { href: string; label: string };
  tone?: "muted" | "ok" | "warn";
}) {
  const color =
    tone === "ok" ? "var(--status-ok-fg)" : tone === "warn" ? "var(--status-warn-fg)" : "var(--muted)";

  return (
    <div className="card flex flex-col items-center gap-2 px-4 py-8 text-center" role="status">
      {Icon ? <Icon className="h-8 w-8" style={{ color }} aria-hidden="true" /> : null}
      <p className="font-semibold text-[var(--text)]">{title}</p>
      {body ? <p className="max-w-md text-sm text-[var(--muted)]">{body}</p> : null}
      {action ? (
        <Link href={action.href} className="mt-1 text-sm font-semibold text-[var(--primary)] hover:underline">
          {action.label} →
        </Link>
      ) : null}
    </div>
  );
}
