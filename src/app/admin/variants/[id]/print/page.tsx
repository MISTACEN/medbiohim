"use client";

/**
 * Лист печати варианта (Ф9-14): задания без ответов на первых страницах и
 * отдельный лист «Ответы» после разрыва — чтобы распечатать и раздать группе.
 *
 * Источник — `GET /admin/tests/:id/print`: он отдаёт и неопубликованные
 * варианты и всегда с эталоном (обычный `/tests/:id` прячет ответы до сдачи).
 */
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Download, Loader2, Printer } from "lucide-react";
import { adminTestPrint } from "@/lib/api";

type PrintQuestion = {
  id: string;
  type: string;
  text: string;
  options: Array<{ key?: string; label?: string; text?: string }>;
  answer: string;
  explanation?: string;
  topic?: string;
};

const LETTERS = "АБВГДЕ";

export default function VariantPrintPage() {
  const params = useParams<{ id: string }>();
  const id = String(params?.id || "");
  const [test, setTest] = useState<any>(null);
  const [questions, setQuestions] = useState<PrintQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    adminTestPrint(id)
      .then((result: any) => {
        if (cancelled) return;
        if (!result?.ok) { setError(result?.error?.message || "Не удалось загрузить вариант"); return; }
        setTest(result.data?.test || null);
        setQuestions((result.data?.questions || []) as PrintQuestion[]);
      })
      .catch(() => !cancelled && setError("Не удалось загрузить вариант"))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [id]);

  function downloadWord() {
    // Word открывает HTML с расширением .doc — этого достаточно для кафедры,
    // настоящий .docx требует отдельной сборки (см. заметку в vault).
    const rows = questions.map((q, index) => {
      const options = (q.options || []).map((option, optionIndex) =>
        `${LETTERS[optionIndex]}) ${String(option.label || option.text || "")}`).join("<br/>");
      return `<p><b>${index + 1}.</b> ${q.text}</p>${options ? `<p>${options}</p>` : "<p>Ответ: ______________</p>"}`;
    }).join("");
    const answers = questions.map((q, index) => `<p>${index + 1}. ${q.answer}</p>`).join("");
    const html = `<html><head><meta charset="utf-8"><title>${test?.title || "Вариант"}</title></head><body>
      <h2>${test?.title || "Вариант"}</h2>${rows}
      <div style="page-break-before:always"></div><h3>Ответы</h3>${answers}</body></html>`;
    const blob = new Blob([html], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(test?.title || "variant").replace(/[\\/:*?"<>|]+/g, "-")}.doc`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return <div className="flex items-center gap-2 p-6 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Готовлю лист…</div>;
  }
  if (error) return <div className="rounded-xl bg-[var(--status-warn-bg)] px-4 py-3 text-sm text-[var(--status-warn-fg)]">{error}</div>;

  return (
    <div className="print-page space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/admin/variants" className="text-sm text-indigo-600">← К сборке вариантов</Link>
          <h1 className="page-title mt-1">{test?.title || "Вариант"}</h1>
          <p className="text-sm text-slate-500">Заданий: {questions.length}{test?.is_published ? "" : " · черновик"}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => window.print()} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white">
            <Printer className="h-4 w-4" /> Печать / PDF
          </button>
          <button type="button" onClick={downloadWord} className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border)] px-4 text-sm font-bold">
            <Download className="h-4 w-4" /> Скачать для Word
          </button>
        </div>
      </div>

      <ol className="space-y-4">
        {questions.map((question, index) => (
          <li key={question.id} className="break-inside-avoid">
            <p className="text-[15px] leading-relaxed text-slate-900"><span className="font-bold">{index + 1}.</span> {question.text}</p>
            {(question.options || []).length > 0 && (
              <ul className="mt-1 space-y-1 pl-5 text-[15px] text-slate-800">
                {question.options.map((option, optionIndex) => (
                  <li key={optionIndex}>{LETTERS[optionIndex]}) {String(option.label || option.text || "")}</li>
                ))}
              </ul>
            )}
            {question.type === "short_answer" && <p className="mt-1 text-[15px] text-slate-600">Ответ: ______________________</p>}
            {question.type === "long_answer" && (
              <div className="mt-1 space-y-2 text-[15px] text-slate-400">
                <p>________________________________________________________________</p>
                <p>________________________________________________________________</p>
                <p>________________________________________________________________</p>
              </div>
            )}
          </li>
        ))}
      </ol>

      <div className="answers-sheet mt-8">
        <h2 className="text-base font-bold">Ответы</h2>
        <ol className="mt-2 space-y-1 text-sm">
          {questions.map((question, index) => (
            <li key={question.id}>{index + 1}. {question.answer || "—"}</li>
          ))}
        </ol>
      </div>

      <style jsx global>{`
        @media print {
          .no-print { display: none !important; }
          .answers-sheet { page-break-before: always; }
          .print-page { color: #000; }
          ol { padding-left: 1.1rem; }
        }
      `}</style>
    </div>
  );
}
