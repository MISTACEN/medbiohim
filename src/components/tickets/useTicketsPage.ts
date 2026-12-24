"use client";

/**
 * Экзаменационные билеты — отдельно от SRS.
 * ?subject_slug= со страницы предмета; только строгий match.
 */
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { generateTicket, listTicketBanks, type BankQuestion } from "@/lib/api";
import { resolveSubjectSlug, subjectSlugMatches } from "@/lib/subjectSlug";
import { describeApiError } from "@/lib/errors";
import { compareRu } from "@/lib/collation";
import { type Bank } from "@/components/tickets/model";

/** Старые банки с пометкой legacy: эталон мог переноситься из старой базы. */
function isLegacyBank(bank: Bank): boolean {
  return /legacy/i.test(String(bank.title || ""));
}

export function useTicketsPage() {
  const search = useSearchParams();
  const fromSubject = useMemo(() => {
    const slug = search.get("subject_slug") || search.get("slug") || "";
    const id = search.get("subject") || "";
    return resolveSubjectSlug(slug || id);
  }, [search]);

  const [banks, setBanks] = useState<Bank[]>([]);
  const [bankId, setBankId] = useState("");
  const [count, setCount] = useState(3);
  const [mode, setMode] = useState<"practice" | "exam">("exam");
  const [loading, setLoading] = useState(false);
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [title, setTitle] = useState("");
  const [reveal, setReveal] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    listTicketBanks().then((res) => {
      if (!res.ok) {
        setNote(describeApiError(res.error));
        return;
      }
      const items = (res.data.items || []) as Bank[];
      // Пустые банки (0 опубликованных вопросов) не предлагаем выбрать:
      // генерация из них всё равно вернёт «в банке нет вопросов».
      const usable = items.filter((b) => Number(b.count) > 0);
      setBanks([...items].sort((a, b) => compareRu(String(a.title || ""), String(b.title || ""))));
      if (fromSubject) {
        const hit = usable.find((b) => subjectSlugMatches(b.subject_slug, fromSubject))
          || items.find((b) => subjectSlugMatches(b.subject_slug, fromSubject));
        if (hit && Number(hit.count) > 0) {
          setBankId(hit.id);
          setNote(
            isLegacyBank(hit)
              ? `Банк «${hit.title}» — legacy: вопросы перенесены из старой базы, эталон может быть неполным.`
              : `Банк: ${hit.title}`,
          );
        } else if (hit) {
          setBankId("");
          setNote(`Для «${fromSubject}» банк билетов пока пуст: опубликованных вопросов в нём нет.`);
        } else {
          setBankId("");
          setNote(`Для «${fromSubject}» своего банка билетов нет. Чужой предмет не подставляем.`);
        }
      } else {
        setBankId("");
        const hidden = items.length - usable.length;
        setNote(
          hidden > 0
            ? `Выберите банк билетов вручную. Скрыто пустых банков: ${hidden}.`
            : "Выберите банк билетов вручную.",
        );
      }
    });
  }, [fromSubject]);

  async function generate() {
    if (!bankId) return;
    setLoading(true);
    setReveal({});
    const res = await generateTicket(bankId, count, mode);
    setLoading(false);
    if (!res.ok) {
      setNote(describeApiError(res.error));
      return;
    }
    setQuestions(res.data.questions);
    setTitle(res.data.bank.title);
    setNote(null);
  }

  const selected = banks.find((b) => b.id === bankId);
  const usableBanks = banks.filter((b) => Number(b.count) > 0);
  const hiddenEmpty = banks.length - usableBanks.length;

  return {
    fromSubject,
    banks,
    usableBanks,
    hiddenEmpty,
    legacySelected: selected ? isLegacyBank(selected) : false,
    bankId,
    setBankId,
    count,
    setCount,
    mode,
    setMode,
    loading,
    questions,
    title,
    reveal,
    setReveal,
    note,
    generate,
    selected,
  };
}

export type TicketsPageState = ReturnType<typeof useTicketsPage>;
