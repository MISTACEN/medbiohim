/**
 * OS-CAT-04: список «Мои тесты» на /own-quiz с выбором предмета для фильтра.
 * Вынесен из страницы, чтобы page.tsx оставался в бюджете 200 строк.
 */
import { BookOpenCheck, RefreshCw } from "lucide-react";
import { SubjectSelect } from "@/components/SubjectSelect";

export type OwnQuizHistoryItem = { id: string; title: string; count: number };

export function OwnQuizHistory({
  history,
  listSubjectId,
  onListSubjectChange,
  onOpen,
}: {
  history: OwnQuizHistoryItem[];
  listSubjectId: string;
  onListSubjectChange: (next: string) => void;
  onOpen: (id: string) => void;
}) {
  if (history.length === 0) return null;
  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-bold"><BookOpenCheck className="h-4 w-4" /> Мои тесты</p>
        <div className="max-w-xs">
          <SubjectSelect
            value={listSubjectId}
            onChange={onListSubjectChange}
            label="Фильтр по предмету"
            emptyLabel="Все предметы"
            testId="own-quiz-subject-filter"
          />
        </div>
      </div>
      <ul className="mt-2 divide-y">
        {history.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => onOpen(item.id)} className="flex min-h-[44px] w-full items-center justify-between gap-2 py-2 text-left text-sm">
              <span className="truncate">{item.title}</span>
              <span className="shrink-0 text-xs text-slate-500">{item.count} вопр.</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400"><RefreshCw className="h-3 w-3" /> тесты хранятся в вашем профиле</p>
    </section>
  );
}
