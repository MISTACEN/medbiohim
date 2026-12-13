"use client";

/**
 * «Тест по своему конспекту» — идея, подсмотренная у Квизли.
 *
 * Студент вставляет текст или выбирает .txt/.md (PDF пока не разбираем на
 * клиенте — это следующий шаг), получает 5–10 вопросов с эталоном и тут же
 * проходит их. Генерация — на нашей стороне (Workers AI), вопросы опираются
 * только на присланный текст.
 */

import { useEffect, useRef, useState } from "react";
import { BookOpenCheck, FileText, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { OwnQuizRunner, type OwnQuiz } from "@/components/own-quiz/OwnQuizRunner";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/endpoints";
import { describeApiError } from "@/lib/errors";
import { extractPdfText } from "@/lib/pdf-text";
import { QuizKindSelect, type QuizKind } from "@/components/own-quiz/QuizKindSelect";

type QuizSummary = { id: string; title: string; count: number; created_at: string };

export default function OwnQuizPage() {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [count, setCount] = useState(5);
  // Квизли-паритет: закрытые варианты, открытые вопросы с эталоном или смесь.
  const [kind, setKind] = useState<QuizKind>("closed");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [quiz, setQuiz] = useState<OwnQuiz | null>(null);
  const [history, setHistory] = useState<QuizSummary[]>([]);
  const [pdfStatus, setPdfStatus] = useState("");

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void api<{ items: QuizSummary[] }>(endpoints.features.ownQuizList()).then((result: any) => {
      if (result?.ok) setHistory(result.data?.items || []);
    });
  }, []);

  function resetRun(next: OwnQuiz | null) {
    setQuiz(next);
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    const isPdf = /\.pdf$/i.test(file.name) || file.type === "application/pdf";
    if (!isPdf && file.size > 2 * 1024 * 1024) { setError("Файл больше 2 МБ — вставьте фрагмент конспекта текстом"); return; }
    if (isPdf) {
      // PDF разбираем в браузере: скан без текстового слоя вернёт пустоту —
      // честно говорим об этом, а не отправляем мусор в генератор.
      setPdfStatus("Читаю PDF…");
      try {
        const { text: extracted, pages, truncated } = await extractPdfText(file, {
          maxChars: 12000,
          onProgress: (done, total) => setPdfStatus(`Читаю PDF… ${done} из ${total} стр.`),
        });
        if (!extracted.trim() || extracted.trim().length < 300) {
          setPdfStatus("");
          setError("В этом PDF нет текстового слоя (скан). Вставьте текст вручную или возьмите другой файл.");
          return;
        }
        setText(extracted);
        setPdfStatus(`Готово: ${pages} стр., ${extracted.length} символов${truncated ? " (взяли начало)" : ""}`);
      } catch (error) {
        console.error("[own-quiz:pdf]", error);
        setPdfStatus("");
        setError("Не удалось прочитать PDF — попробуйте другой файл.");
      }
      if (!title) setTitle(file.name.replace(/\.pdf$/i, ""));
      return;
    }
    const content = await file.text();
    setText(content.slice(0, 12000));
    setPdfStatus("");
    if (!title) setTitle(file.name.replace(/\.(txt|md|markdown)$/i, ""));
  }

  async function generate() {
    setError("");
    setBusy(true);
    const result: any = await api(endpoints.features.ownQuizCreate(), {
      method: "POST",
      body: JSON.stringify({ text, title, count, kind }),
    });
    setBusy(false);
    if (!result?.ok) {
      setError(describeApiError(result?.error));
      return;
    }
    const created = result.data?.quiz;
    resetRun({ id: created.id, title: created.title, questions: created.questions || [] });
    setHistory((prev) => [{ id: created.id, title: created.title, count: (created.questions || []).length, created_at: created.created_at }, ...prev].slice(0, 20));
  }

  async function openQuiz(id: string) {
    setBusy(true);
    const result: any = await api<OwnQuiz>(endpoints.features.ownQuiz(id));
    setBusy(false);
    if (!result?.ok) { setError(describeApiError(result?.error)); return; }
    resetRun({ id: result.data.id, title: result.data.title, questions: result.data.questions || [] });
  }

  if (quiz) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Тест по конспекту</p>
          <h1 className="text-lg font-extrabold">{quiz.title}</h1>
        </div>
        <OwnQuizRunner
          quiz={quiz}
          onRestart={() => setQuiz(null)}
          onRegenerate={() => void generate()}
          regenerating={busy}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Своя подготовка</p>
        <h1 className="text-xl font-extrabold">Тест по своему конспекту</h1>
        <p className="mt-1 text-sm text-slate-500">
          Вставьте текст или выберите файл .txt/.md/.pdf — получите 5–10 вопросов с эталоном по нему.
        </p>
      </header>

      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept=".txt,.md,.markdown,.pdf,text/plain,application/pdf" onChange={onFile} className="hidden" />
          <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-sm font-semibold">
            <FileText className="h-4 w-4" /> Выбрать файл
          </button>
          <label className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3 text-sm">
            Вопросов
            <select value={count} onChange={(event) => setCount(Number(event.target.value))} className="rounded-lg border px-2 py-1">
              {[3, 5, 7, 10].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <QuizKindSelect value={kind} onChange={setKind} />
        </div>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Название (необязательно)"
          className="min-h-[44px] w-full rounded-xl border px-3 text-sm"
        />
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Вставьте конспект или выберите PDF: не меньше 300 символов. Вопросы будут только по этому тексту."
          className="min-h-[180px] w-full rounded-xl border p-3 text-sm"
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500">{pdfStatus || `${text.trim().length} символов`}</span>
          <button
            type="button"
            onClick={() => void generate()}
            disabled={busy || text.trim().length < 300}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white disabled:opacity-40"
            data-testid="own-quiz-generate"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {busy ? "Собираю вопросы…" : "Собрать тест"}
          </button>
        </div>
        {error && <p className="text-sm font-semibold text-[var(--status-critical-fg)]" data-testid="own-quiz-error">{error}</p>}
      </div>

      {history.length > 0 && (
        <section className="card p-4">
          <p className="flex items-center gap-2 text-sm font-bold"><BookOpenCheck className="h-4 w-4" /> Мои тесты</p>
          <ul className="mt-2 divide-y">
            {history.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => void openQuiz(item.id)} className="flex min-h-[44px] w-full items-center justify-between gap-2 py-2 text-left text-sm">
                  <span className="truncate">{item.title}</span>
                  <span className="shrink-0 text-xs text-slate-500">{item.count} вопр.</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400"><RefreshCw className="h-3 w-3" /> тесты хранятся в вашем профиле</p>
        </section>
      )}
    </div>
  );
}
