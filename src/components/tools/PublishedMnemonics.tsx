"use client";

/**
 * Проверенные мнемоники для студентов (У-788, завершение цикла): ИИ или
 * студент предлагает → teacher/admin одобряет → мнемоника появляется здесь.
 * Только «published» (approved + проверяющий teacher/admin) — читает
 * GET /teacher/mnemonics/published, очередь модерации студентам недоступна.
 */
import { Lightbulb, Loader2 } from "lucide-react";
import { useApiRequest } from "@/hooks/useApiRequest";
import { listPublishedMnemonics, type MnemonicProposalItem } from "@/lib/api/teacherMnemonics";
import { describeApiError } from "@/lib/errors";
import { ErrorState } from "@/components/ui/ErrorState";

const SOURCE_LABEL: Record<string, string> = {
  ai: "предложила нейросеть",
  user: "предложение студента",
};

type Payload = { items?: MnemonicProposalItem[] } | { error: string };

export function PublishedMnemonics() {
  const { data, loading, error, reload } = useApiRequest<Payload | null>(async () => {
    const res = await listPublishedMnemonics();
    return res.ok ? res.data : { error: describeApiError(res.error) };
  }, []);

  if (loading) {
    return (
      <div className="card flex items-center gap-2 p-4 text-sm text-[var(--muted)]" aria-busy="true">
        <Loader2 className="h-4 w-4 animate-spin" /> Загружаем проверенные мнемоники…
      </div>
    );
  }

  if (error || !data || "error" in (data ?? {})) {
    return (
      <ErrorState
        message={String((data as { error?: string })?.error || error || "Не удалось загрузить мнемоники")}
        retry={reload}
      />
    );
  }

  const items = Array.isArray((data as { items?: MnemonicProposalItem[] }).items)
    ? (data as { items: MnemonicProposalItem[] }).items
    : [];

  if (items.length === 0) {
    return (
      <div className="card p-6 text-center">
        <Lightbulb className="mx-auto h-6 w-6 text-[var(--primary)]" />
        <p className="mt-2 text-sm font-semibold text-[var(--text)]">Пока нет проверенных мнемоник</p>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Они появятся здесь после того, как преподаватель или администратор одобрят предложение.
          Предложить свою можно в кабинете преподавателя или через админку.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-3" aria-label="Проверенные мнемоники" data-testid="published-mnemonics">
      <p className="text-sm text-[var(--muted)]">
        Способы запомнить, одобренные преподавателем. Пользуйтесь — и предлагайте свои.
      </p>
      <ul className="space-y-3">
        {items.map((item) => (
          <li key={item.id} className="card p-4">
            {item.question ? (
              <h3 className="text-sm font-bold text-[var(--text)]">{item.question}</h3>
            ) : null}
            <p className={"text-sm leading-6 text-[var(--text)] " + (item.question ? "mt-1.5" : "")}>{item.text}</p>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
              <span
                className="rounded-full px-2 py-0.5 font-semibold"
                style={{ background: "var(--status-ok-bg)", color: "var(--status-ok-fg)" }}
              >
                проверено
              </span>
              {item.source && SOURCE_LABEL[item.source] ? <span>{SOURCE_LABEL[item.source]}</span> : null}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default PublishedMnemonics;
