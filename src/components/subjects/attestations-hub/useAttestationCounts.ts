"use client";

/**
 * Счётчики для плашек kind. Источники — те же, что у самих панелей:
 * listAttestations (control/credit), listExamQuestions (exam), банки билетов
 * (tickets). Коллоквиум считается по реестру разделов, без сети.
 *
 * Три состояния, а не два (У-810):
 *   `undefined` — ещё не известно (загрузка или сбой API): плашку НЕ прячем,
 *                 иначе временная ошибка выглядит как «раздела нет»;
 *   `0`         — подтверждённый ноль: плашку прячем, мёртвая кнопка не нужна;
 *   `> 0`       — есть работы: плашка с числом.
 * Раньше сбой превращался в 0 и тип работы пропадал с экрана.
 */
import { useEffect, useMemo, useState } from "react";
import { listAttestations, listExamQuestions, listTicketBanks } from "@/lib/api";

export type AttestationCounts = {
  control?: number;
  credit?: number;
  exam?: number;
  tickets?: number;
};

export type AttestationCountsState = {
  counts: AttestationCounts | null;
  /** Хотя бы один источник не ответил — числа показаны не для всех плашек. */
  partial: boolean;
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

/** Сколько элементов в списке; сбой — `undefined`, а не ноль (У-810). */
function itemsCount(result: any): number | undefined {
  if (!result?.ok) return undefined;
  const items = result.data?.items;
  return Array.isArray(items) ? items.length : 0;
}

/**
 * Чистый расчёт счётчиков из четырёх ответов API. Вынесен, чтобы проверять
 * правило «сбой ≠ ноль» тестом без сети.
 */
export function buildAttestationCounts(
  results: { control: any; credit: any; exam: any; banks: any },
  subjectSlug: string,
  subjectName?: string,
): { counts: AttestationCounts; partial: boolean } {
  const examTotal = results.exam?.ok ? Number(results.exam.data?.total) || 0 : undefined;
  const ticketCount = results.banks?.ok
    ? countSubjectTicketBanks(results.banks.data?.items, subjectSlug, subjectName)
    : undefined;
  const counts: AttestationCounts = {
    control: itemsCount(results.control),
    credit: itemsCount(results.credit),
    exam: examTotal,
    tickets: ticketCount,
  };
  const partial = Object.values(counts).some((value) => value === undefined);
  return { counts, partial };
}

export function useAttestationCounts({
  subjectSlug,
  subjectName,
}: {
  subjectSlug: string;
  subjectName?: string;
}): AttestationCountsState {
  const [state, setState] = useState<AttestationCountsState>({ counts: null, partial: false });

  useEffect(() => {
    if (!subjectSlug) return;
    let alive = true;
    setState({ counts: null, partial: false });
    void Promise.all([
      listAttestations(subjectSlug, "control"),
      listAttestations(subjectSlug, "credit"),
      listExamQuestions({ subject: subjectSlug, limit: 1 }),
      listTicketBanks(),
    ])
      .then(([control, credit, exam, banks]) => {
        if (!alive) return;
        setState(buildAttestationCounts({ control, credit, exam, banks }, subjectSlug, subjectName));
      })
      .catch(() => {
        // Сеть упала целиком: чисел нет ни у одной плашки, но и прятать типы нельзя —
        // это состояние «не известно», а не «нет работ».
        if (alive) setState({ counts: {}, partial: true });
      });
    return () => {
      alive = false;
    };
  }, [subjectSlug, subjectName]);

  return state;
}
