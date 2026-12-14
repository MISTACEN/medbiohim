"use client";

/**
 * Страница «Типы ответа в банке» (Ф9-07): слева список вопросов предмета,
 * справа — редактор типа и эталона. Вся логика правки — в `AnswerTypeEditor`,
 * страница отвечает только за выборку и выбор вопроса.
 *
 * Появилось потому, что `short_answer` и `long_answer` можно было заполнить
 * только SQL-ом: кафедре нужен экран, а не запрос в базу.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Search } from "lucide-react";
import { listQuestions } from "@/lib/api";
import AnswerTypeEditor, { TYPE_LABELS, type BankQuestionForEditor } from "@/components/admin/AnswerTypeEditor";

const SUBJECTS = [
  ["physiology", "Физиология"],
  ["chemistry_organic_physical", "Органическая и физическая химия"],
  ["histology", "Гистология"],
  ["biology", "Биология"],
  ["anatomy", "Анатомия"],
] as const;

export default function AdminAnswersPage() {
  const [subject, setSubject] = useState<string>(SUBJECTS[0][0]);
  const [term, setTerm] = useState("");
  const [items, setItems] = useState<BankQuestionForEditor[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<BankQuestionForEditor | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result: any = await listQuestions({
        subject_slug: subject,
        limit: 40,
        include_answer: 1,
        q: term.trim() || undefined,
      });
      if (!result?.ok) throw new Error(result?.error?.message || "Не удалось загрузить вопросы");
      setItems((result.data?.items || []) as BankQuestionForEditor[]);
    } catch (err: any) {
      setItems([]);
      setError(err?.message || "Не удалось загрузить вопросы");
    } finally {
      setLoading(false);
    }
  }, [subject, term]);

  useEffect(() => { void load(); }, [load]);

  const shortCount = items.filter((item) => item.type === "short_answer").length;
  const longCount = items.filter((item) => item.type === "long_answer").length;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">Типы ответа в банке</h1>
          <p className="page-subtitle">Короткий ответ (строка цифр) и развёрнутый (эталон по шагам)</p>
        </div>
        <Link href="/admin" className="inline-flex min-h-[44px] items-center text-indigo-600">← Админка</Link>
      </header>

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <select value={subject} onChange={(event) => setSubject(event.target.value)} className="min-h-[44px] rounded-xl border border-[var(--border)] px-3" aria-label="Предмет">
          {SUBJECTS.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}
        </select>
        <label className="flex min-h-[44px] flex-1 items-center gap-2 rounded-xl border border-[var(--border)] px-3 sm:max-w-xs">
          <Search className="h-4 w-4 text-slate-400" />
          <input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Текст вопроса…" className="w-full bg-transparent text-sm outline-none" />
        </label>
        <span className="text-sm text-slate-500">В выборке: short {shortCount} · long {longCount}</span>
      </div>

      {error && <div className="rounded-xl bg-[var(--status-warn-bg)] px-4 py-3 text-sm text-[var(--status-warn-fg)]">{error}</div>}

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card max-h-[70vh] overflow-auto p-3" data-testid="answer-list">
          {loading ? (
            <div className="flex items-center gap-2 p-4 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Загружаю…</div>
          ) : items.length === 0 ? (
            <p className="p-4 text-sm text-slate-500">Для этого предмета вопросов нет.</p>
          ) : (
            <ul className="space-y-2">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(item)}
                    className={
                      "w-full rounded-xl border px-3 py-2 text-left text-sm " +
                      (selected?.id === item.id ? "border-indigo-500 bg-indigo-50" : "border-[var(--border)] hover:bg-slate-50")
                    }
                  >
                    <span className="mr-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">{TYPE_LABELS[item.type] || item.type}</span>
                    <span className="text-slate-800">{String(item.text).replace(/<[^>]*>/g, " ").slice(0, 90)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card space-y-3 p-4">
          <AnswerTypeEditor question={selected} onSaved={() => void load()} />
        </div>
      </div>
    </div>
  );
}
