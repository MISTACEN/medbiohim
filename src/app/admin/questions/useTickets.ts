"use client";

/**
 * Данные экрана «Экзаменационные билеты»: список с догрузкой и банки предметов.
 *
 * Сервер отдаёт не больше 200 билетов за запрос, а в базе их 885: без догрузки
 * 685 билетов недостижимы из интерфейса (P-175, P-96).
 */
import { useCallback, useEffect, useState } from "react";
import { adminListQuestions, listTicketBanks, type BankQuestion } from "@/lib/api";
import { describeApiError } from "@/lib/errors";

/** Размер страницы догрузки. */
export const TICKET_PAGE = 100;

export type TicketBank = { id: string; title: string; subject: string; count: number };

export function useTickets(q: string, subjectSlug: string) {
  const [items, setItems] = useState<BankQuestion[]>([]);
  const [total, setTotal] = useState(0);
  const [banks, setBanks] = useState<TicketBank[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    const [questions, bankRes] = await Promise.all([
      adminListQuestions({
        q: q || undefined,
        subject_slug: subjectSlug || undefined,
        kind: "ticket",
        limit: TICKET_PAGE,
        offset: 0,
      }),
      listTicketBanks(),
    ]);
    setLoading(false);
    if (questions.ok) {
      setItems(questions.data.items);
      setTotal(questions.data.total);
      setNote(null);
    } else setNote(describeApiError(questions.error));
    if (bankRes.ok) setBanks(bankRes.data.items);
  }, [q, subjectSlug]);

  useEffect(() => { void reload(); }, [reload]);

  /** Догружает следующую страницу: сервер режет выдачу, поэтому листаем сами. */
  async function loadMore() {
    setLoadingMore(true);
    const res = await adminListQuestions({
      q: q || undefined,
      subject_slug: subjectSlug || undefined,
      kind: "ticket",
      limit: TICKET_PAGE,
      offset: items.length,
    });
    setLoadingMore(false);
    if (!res.ok) { setNote(describeApiError(res.error)); return; }
    setItems((prev) => {
      const seen = new Set(prev.map((item) => item.id));
      return [...prev, ...res.data.items.filter((item: BankQuestion) => !seen.has(item.id))];
    });
    setTotal(res.data.total);
  }

  return { items, total, banks, loading, loadingMore, note, setNote, reload, loadMore };
}
