"use client";

import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { useSubjectPage } from "@/components/subjects/useSubjectPage";
import { SubjectHeader } from "@/components/subjects/SubjectHeader";
import { SubjectPortalPanels } from "@/components/subjects/SubjectPortalPanels";
import { SubjectStudyPanels } from "@/components/subjects/SubjectStudyPanels";
import { SubjectPracticePanels } from "@/components/subjects/SubjectPracticePanels";
import { MaterialReader } from "@/components/subjects/MaterialReader";
import { SubjectModeNav } from "@/components/subjects/SubjectModeNav";
import { SUBJECT_PANEL_ID, subjectTabId } from "@/components/subjects/SubjectTabs";

/**
 * Карточка предмета: страница собирает шапку и панели вкладок. Данные и
 * действия — `components/subjects/useSubjectPage`, разметка — по файлам панелей.
 */
function SubjectPageInner({ params }: { params: Promise<{ id: string }> }) {
  const page = useSubjectPage({ params });

  // Ф1-17 / B-251: несуществующий предмет — экран «Страница не найдена»,
  // а не пустая оболочка предмета с ошибкой запроса.
  if (page.subjectMissing) notFound();

  if (page.loading) return (
    <div className="mx-auto max-w-6xl space-y-4" aria-label="Загрузка">
      <div className="h-4 w-28 animate-pulse rounded-full bg-[var(--border)]" />
      <div className="card space-y-3 p-5">
        <div className="h-3 w-32 animate-pulse rounded bg-[var(--border)]" />
        <div className="h-8 w-2/3 animate-pulse rounded bg-[var(--border)]" />
        <div className="h-4 w-40 animate-pulse rounded bg-[var(--border)]" />
      </div>
      <div className="flex gap-2 overflow-hidden">
        {[1, 2, 3, 4].map((n) => <div key={n} className="h-11 w-28 shrink-0 animate-pulse rounded-xl bg-[var(--border)]" />)}
      </div>
      <div className="card min-h-48 animate-pulse p-5" />
    </div>
  );
  if (page.error && !page.subject) {
    return (
      <div className="card space-y-3 p-6">
        <div className="text-sm text-[var(--status-critical-fg)]">{page.error}</div>
        <Link href="/subjects" className="btn-secondary inline-flex text-sm">
          К предметам
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SubjectHeader page={page} />

      {/*
        B-229: одна панель на все вкладки — aria-controls вкладок всегда ведёт
        на существующий узел, aria-labelledby называет её активной вкладкой.
        B-157: режимы раздела («Тесты / База вопросов») — внутри панели, а не
        второй строкой вкладок.
        B-159: у секции есть id, совпадающий с ?tab=/hash, и scroll-mt — якорь
        останавливается под закреплённой шапкой, а не под ней.
      */}
      <div
        id={SUBJECT_PANEL_ID}
        role="tabpanel"
        aria-labelledby={subjectTabId(page.group)}
        tabIndex={0}
        className="min-h-[12rem] rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
      >
        <SubjectModeNav items={page.subnav} active={page.tab} onSelect={page.selectTab} />
        <div id={page.tab} className="scroll-mt-24">
          <SubjectPortalPanels page={page} />
          <SubjectStudyPanels page={page} />
          <SubjectPracticePanels page={page} />
        </div>
      </div>

      <MaterialReader page={page} />
    </div>
  );
}

export default function SubjectPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<div className="mx-auto max-w-6xl space-y-4 p-8 text-sm text-[var(--muted)]">Загрузка…</div>}>
      <SubjectPageInner params={params} />
    </Suspense>
  );
}
