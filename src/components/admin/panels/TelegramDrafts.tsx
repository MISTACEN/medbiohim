"use client";

/** Черновики ДЗ из Telegram-бота (Ф6-05): что понял бот, чего не хватает, подтвердить/отклонить. */
import { CheckCircle2, Inbox, XCircle } from "lucide-react";
import {
  TELEGRAM_DRAFT_STATUS_LABEL,
  telegramDraftHasMissing,
  telegramDraftMissingText,
  telegramDraftStatusClass,
  telegramShortDate,
  type TelegramDraftRow,
} from "@/components/admin/panels/model";

export function TelegramDrafts({
  drafts,
  confirming,
  rejecting,
  busy,
  onConfirm,
  onReject,
}: {
  drafts: TelegramDraftRow[];
  confirming: string | null;
  rejecting: string | null;
  busy: boolean;
  onConfirm: (draft: TelegramDraftRow) => void;
  onReject: (draft: TelegramDraftRow) => void;
}) {
  const pendingCount = drafts.filter((draft) => draft.status === "pending").length;
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <div className="font-semibold">Черновики из бота · {pendingCount} ожидают</div>
      </div>
      {drafts.length === 0 ? <div className="p-8 text-center text-sm text-[var(--muted)]">
        <Inbox className="mx-auto mb-2 h-6 w-6" />Черновиков пока нет. Распознанные задания появятся здесь после разбора сообщений ботом.
      </div> : <div className="divide-y">{drafts.map((draft) => {
        const status = draft.status || "pending";
        const complete = !telegramDraftHasMissing(draft.missing);
        return <div key={draft.id} className="space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
            <span className={"rounded-full border px-2 py-0.5 font-semibold " + telegramDraftStatusClass(status)}>
              {TELEGRAM_DRAFT_STATUS_LABEL[status] || status}
            </span>
            <span>{draft.groups?.name || draft.groups?.code || draft.group_id || "без группы"}</span>
            <span>· {telegramShortDate(draft.created_at)}</span>
            {draft.homework_id && <span>· задание {draft.homework_id.slice(0, 8)}</span>}
          </div>
          <p className="text-sm font-medium text-[var(--text)]">{draft.title || "Задание из Telegram"}</p>
          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--muted)]">
            {draft.subject_name && <span>Предмет: {draft.subject_name}</span>}
            {draft.due_at && <span>Срок: {telegramShortDate(draft.due_at)}</span>}
            {Array.isArray(draft.tasks) && draft.tasks.length > 0 && <span>Пунктов: {draft.tasks.length}</span>}
            {typeof draft.confidence === "number" && <span>Уверенность: {Math.round(Math.max(0, Math.min(1, draft.confidence)) * 100)}%</span>}
          </div>
          <div className={"text-xs " + (complete ? "text-[var(--status-ok-fg)]" : "text-[var(--status-warn-fg)]")}>
            {telegramDraftMissingText(draft.missing)}
          </div>
          {draft.description && <p className="line-clamp-2 whitespace-pre-wrap text-xs text-[var(--muted)]">{draft.description}</p>}
          {status === "pending" && <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onConfirm(draft)}
              disabled={busy || confirming === draft.id || rejecting === draft.id}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />{confirming === draft.id ? "Подтверждаем…" : "Подтвердить"}
            </button>
            <button
              type="button"
              onClick={() => onReject(draft)}
              disabled={busy || confirming === draft.id || rejecting === draft.id}
              className="inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-muted)] disabled:opacity-50"
            >
              <XCircle className="h-3.5 w-3.5" />{rejecting === draft.id ? "Отклоняем…" : "Отклонить"}
            </button>
          </div>}
        </div>;
      })}</div>}
    </div>
  );
}
