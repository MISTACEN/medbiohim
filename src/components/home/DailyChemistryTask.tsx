"use client";

/**
 * «Химия: задача дня» — одна случайная задача с готовым ответом прямо на
 * главной. Сервер отдаёт только задания с ответом, поэтому кнопка «Ответ»
 * никогда не упирается в пустоту. «Ещё задача» просит следующую и не повторяет
 * уже показанные (exclude).
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, FlaskConical, Loader2, RefreshCw } from "lucide-react";
import { getRandomChemistryTask, type ChemistryRandomItem } from "@/lib/api/tests";
import { ChemRichText } from "@/modules/subjects/submodules/chem-text";

export function DailyChemistryTask() {
  const [item, setItem] = useState<ChemistryRandomItem | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [empty, setEmpty] = useState(false);

  const load = useCallback(async (exclude: string[]) => {
    setLoading(true);
    setRevealed(false);
    const response = await getRandomChemistryTask(exclude);
    setLoading(false);
    if (response.ok && response.data?.item) {
      setItem(response.data.item);
      setEmpty(false);
      setSeen((current) => [...current, String(response.data.item?.item_id || "")].filter(Boolean));
      return;
    }
    setItem(null);
    setEmpty(true);
  }, []);

  useEffect(() => {
    void load([]);
  }, [load]);

  return (
    <section className="cl-card flex h-full flex-col p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="section-title inline-flex items-center gap-1.5">
          <FlaskConical className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Химия: задача дня
        </h2>
        <button
          type="button"
          className="cl-btn cl-btn-quiet min-h-[44px] px-3 text-xs"
          disabled={loading}
          onClick={() => void load(seen)}
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />} Ещё
        </button>
      </div>

      {loading && !item ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Подбираем задачу…
        </p>
      ) : !item ? (
        <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
          {empty ? "В банке пока нет задач с готовым ответом." : "Задача не загрузилась."}{" "}
          <Link href="/tests?view=chemistry" className="font-semibold text-[var(--on-primary-soft)] underline-offset-2 hover:underline">
            Открыть банк
          </Link>
        </p>
      ) : (
        <>
          <p className="cl-eyebrow mt-3">
            {item.topic || (item.kind === "test_question" ? "тестовый вопрос" : "открытое задание")}
          </p>
          <div className="mt-1 text-sm leading-relaxed text-[var(--text)]">
            <ChemRichText text={item.question} />
          </div>

          {revealed ? (
            <div className="cl-sunk mt-3 p-3 text-sm text-[var(--muted)]">
              <p className="cl-eyebrow">Ответ</p>
              {item.answer ? <ChemRichText text={item.answer} className="mt-1" /> : null}
            </div>
          ) : (
            <button type="button" onClick={() => setRevealed(true)} className="cl-btn cl-btn-secondary mt-4 self-start">
              Показать ответ
            </button>
          )}

          <Link href="/tests?view=chemistry" className="cl-link mt-2 self-start text-xs">
            Весь банк по химии <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </>
      )}
    </section>
  );
}
