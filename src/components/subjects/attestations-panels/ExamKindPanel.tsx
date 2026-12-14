"use client";

/**
 * Панель «Экзамен / Билеты» единого раздела «Аттестации».
 *
 * Никакого нового API: `exam` показывает существующие вопросы к экзамену,
 * `tickets` — существующий генератор билетов. Обёртка нужна только чтобы
 * студент не путал вопросы экзамена с коллоквиумом и понимал, что перед ним.
 */
import { GraduationCap, Ticket } from "lucide-react";
import ExamQuestionsPanel from "@/components/subjects/ExamQuestionsPanel";
import TicketGenerator from "@/components/subjects/TicketGenerator";

export type ExamKind = "exam" | "tickets";

const COPY: Record<ExamKind, { title: string; lead: string; hint: string }> = {
  exam: {
    title: "Экзамен",
    lead: "Это вопросы к экзамену, а не коллоквиум.",
    hint:
      "Перечень вопросов кафедры для подготовки к экзамену: ищите по тексту и повторяйте по темам. Вопросы коллоквиума — во вкладке «Коллоквиумы», они устроены иначе.",
  },
  tickets: {
    title: "Билеты",
    lead: "Генератор экзаменационных билетов.",
    hint:
      "Билет собирается из банка вопросов: выберите число вопросов и режим. Это не коллоквиум — вопросы коллоквиума смотрите во вкладке «Коллоквиумы».",
  },
};

export default function ExamKindPanel({
  subjectSlug,
  mode,
}: {
  subjectSlug: string;
  mode: ExamKind;
}) {
  const copy = COPY[mode];
  const isExam = mode === "exam";

  return (
    <section className="space-y-4" aria-labelledby={`exam-kind-${mode}`}>
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
          {isExam ? <GraduationCap className="h-4 w-4" /> : <Ticket className="h-4 w-4" />} Аттестации
        </div>
        <h2 id={`exam-kind-${mode}`} className="mt-1.5 font-serif text-xl font-semibold">
          {copy.title}
        </h2>
        <p className="mt-1 text-sm font-semibold text-[var(--text)]">{copy.lead}</p>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">{copy.hint}</p>
      </div>

      {isExam ? (
        <ExamQuestionsPanel subjectSlug={subjectSlug} />
      ) : (
        <TicketGenerator slug={subjectSlug} />
      )}
    </section>
  );
}

export { ExamKindPanel };
