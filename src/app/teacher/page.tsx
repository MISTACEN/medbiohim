"use client";

/**
 * Кабинет преподавателя (этап H плана).
 *
 * Один экран-дашборд: шапка области, четыре KPI по реальным данным API и вкладки
 * — состав групп, работы на проверку, тесты с назначениями, публикации в научном
 * редакторе. Показывает только свою область: назначенные группы, студентов,
 * авторские задания и работы по ним. Оценка и возврат на доработку идут через
 * те же серверные маршруты, что и раньше, — сервер заново проверяет область.
 * Пустой кабинет без назначений — нормальное состояние, а не ошибка.
 *
 * Состояние и запросы — в useTeacherWorkspace, разметка — в шапке, KPI,
 * вкладках и панели проверки работ.
 */
import Link from "next/link";
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";
import { hasToken } from "@/lib/api";
import { useTeacherWorkspace } from "@/components/teacher/useTeacherWorkspace";
import { TeacherWorkspaceHeader } from "@/components/teacher/TeacherWorkspaceHeader";
import { TeacherKpis, TeacherTabs } from "@/components/teacher/TeacherWorkspaceTabs";

// Тяжёлые вкладки кабинета (импорт тестов из DOCX/PDF, научный редактор лекций,
// банк вопросов, таблица студентов, назначения тестов) подтягиваются только
// при выборе вкладки: шапка и KPI рисуются сразу, без их JS.
const tabLoading = () => (
  <div className="space-y-3 py-6" aria-label="Загрузка вкладки">
    <div className="h-9 w-48 animate-pulse rounded-xl bg-slate-200" />
    <div className="card h-40 animate-pulse" />
  </div>
);
const ImportTest = dynamic(() => import("@/components/teacher/ImportTest").then((m) => m.ImportTest), { ssr: false, loading: tabLoading });
const MyLectures = dynamic(() => import("@/components/teacher/MyLectures").then((m) => m.MyLectures), { ssr: false, loading: tabLoading });
const MyQuestionBank = dynamic(() => import("@/components/teacher/MyQuestionBank").then((m) => m.MyQuestionBank), { ssr: false, loading: tabLoading });
const MyTests = dynamic(() => import("@/components/teacher/MyTests").then((m) => m.MyTests), { ssr: false, loading: tabLoading });
const MyStudents = dynamic(() => import("@/components/teacher/MyStudents").then((m) => m.MyStudents), { ssr: false, loading: tabLoading });
const TestAssignments = dynamic(() => import("@/components/teacher/TestAssignments").then((m) => m.TestAssignments), { ssr: false, loading: tabLoading });
const TeacherQueue = dynamic(() => import("@/components/teacher/TeacherQueue").then((m) => m.TeacherQueue), { ssr: false, loading: tabLoading });
const MnemonicReviewPanel = dynamic(() => import("@/components/teacher/MnemonicReviewPanel").then((m) => m.MnemonicReviewPanel), { ssr: false, loading: tabLoading });

export default function TeacherPage() {
  const tw = useTeacherWorkspace();

  if (tw.authLoading || (tw.loading && tw.allowed && hasToken())) {
    return (
      <div className="flex items-center gap-2 text-sm" aria-busy="true">
        <Loader2 className="h-4 w-4 animate-spin" />
        Загружаем кабинет преподавателя…
      </div>
    );
  }

  if (!hasToken()) {
    return (
      <div className="card mx-auto max-w-md p-8 text-center">
        <h1 className="page-title">Кабинет преподавателя</h1>
        <p className="page-subtitle">Сначала войдите в аккаунт.</p>
        <Link href="/login" className="btn-primary mt-4 inline-flex">
          Войти
        </Link>
      </div>
    );
  }

  if (!tw.allowed) {
    return (
      <div className="card mx-auto max-w-lg p-8 text-center" role="alert">
        <h1 className="page-title">Только для преподавателей</h1>
        <p className="page-subtitle">
          Раздел доступен роли «преподаватель» и администратору. Роль выдаёт
          администратор в разделе «Пользователи и роли».
        </p>
        <Link href="/" className="btn-secondary mt-4 inline-flex">
          На главную
        </Link>
      </div>
    );
  }

  const scope = tw.scope;

  return (
    <div className="space-y-5">
      <TeacherWorkspaceHeader tw={tw} />

      {tw.error ? (
        <div
          className="card p-4 text-sm"
          role="alert"
          style={{ borderLeft: "4px solid var(--status-critical-fg)", color: "var(--status-critical-fg)" }}
        >
          {tw.error}
        </div>
      ) : null}
      {tw.note ? (
        <div className="card p-3 text-sm" role="status">{tw.note}</div>
      ) : null}

      {scope && !scope.active ? (
        <div className="card p-4 text-sm">
          <strong>Область пока не назначена.</strong>{" "}
          {scope.available
            ? "Авторские задания доступны, но чужие группы и студенты — нет. Попросите администратора назначить группы в разделе «Преподаватели»."
            : "Таблица назначений ещё не применена на этом окружении: кабинет работает только с вашими заданиями."}
        </div>
      ) : null}

      <TeacherKpis tw={tw} />

      <TeacherTabs tw={tw} />

      {tw.tab === "roster" ? <MyStudents /> : null}

      {tw.tab === "queue" ? <TeacherQueue tw={tw} /> : null}
      {tw.tab === "mnemonics" ? <MnemonicReviewPanel /> : null}

      {tw.tab === "create" ? (
        <div className="space-y-6" role="tabpanel">
          <ImportTest onCreated={() => void tw.load()} />
        </div>
      ) : null}

      {tw.tab === "tests" ? (
        <div className="space-y-6" role="tabpanel">
          <MyTests />
          <TestAssignments />
        </div>
      ) : null}

      {tw.tab === "publications" ? (
        <div className="space-y-6" role="tabpanel">
          <MyLectures />
          <MyQuestionBank />
        </div>
      ) : null}
    </div>
  );
}
