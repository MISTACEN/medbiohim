"use client";

/**
 * Счётчики для плашек kind. Источники — те же, что у самих панелей:
 * listAttestations (control/credit), listExamQuestions (exam), банки билетов
 * (tickets). Коллоквиум считается по реестру разделов, без сети.
 *
 * Пока запрос не ответил, счётчик равен undefined — плашка видна без числа;
 * ответ 0 прячет плашку: мёртвая кнопка «0 работ» студенту ничего не даёт.
 */
import { useEffect, useState } from "react";
import { listAttestations, listExamQuestions, listTicketBanks } from "@/lib/api";

export type AttestationCounts = {
  control: number;
  credit: number;
  exam: number;
  tickets: number;
};

/**
 * Банки билетов предмета: сначала по slug, затем по названию — та же выборка,
 * что делает TicketGenerator, иначе счётчик обещал бы чужие банки.
 */
export function countSubjectTicketBanks(
  banks: readonly any[] | null | undefined,
  subjectSlug: string,
  subjectName?: string,
): number {
  const slug = String(subjectSlug || "").trim();
  const name = String(subjectName || "").toLowerCase().trim();
  return (banks || []).filter((bank: any) => {
    const bankSlug = String(bank?.subject_slug || "").trim();
    if (bankSlug) return Boolean(slug) && bankSlug === slug;
    const bankName = String(bank?.subject || bank?.subject_name || "").toLowerCase().trim();
    return Boolean(name) && (bankName === name || bankName.includes(name) || name.includes(bankName));
  }).length;
}

/** Сколько элементов пришло в списке аттестаций; ошибка — 0. */
function itemsCount(result: any): number {
  if (!result?.ok) return 0;
  const items = result.data?.items;
  return Array.isArray(items) ? items.length : 0;
}

export function useAttestationCounts({
  subjectSlug,
  subjectName,
}: {
  subjectSlug: string;
  subjectName?: string;
}): AttestationCounts | null {
  const [counts, setCounts] = useState<AttestationCounts | null>(null);

  useEffect(() => {
    if (!subjectSlug) return;
    let alive = true;
    setCounts(null);
    void Promise.all([
      listAttestations(subjectSlug, "control"),
      listAttestations(subjectSlug, "credit"),
      listExamQuestions({ subject: subjectSlug, limit: 1 }),
      listTicketBanks(),
    ])
      .then(([control, credit, exam, banks]) => {
        if (!alive) return;
        setCounts({
          control: itemsCount(control),
          credit: itemsCount(credit),
          exam: exam?.ok ? Number(exam.data?.total) || 0 : 0,
          tickets: banks?.ok ? countSubjectTicketBanks(banks.data?.items, subjectSlug, subjectName) : 0,
        });
      })
      .catch(() => {
        // Счётчики — подсказка, а не данные раздела: сбой сети не должен
        // ломать панель, просто плашки останутся без чисел.
        if (alive) setCounts(null);
      });
    return () => {
      alive = false;
    };
  }, [subjectSlug, subjectName]);

  return counts;
}
