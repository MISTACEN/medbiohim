"use client";

import Link from "next/link";
import { useCatalogPage } from "@/components/subjects/catalog/useCatalogPage";
import { CatalogFilters } from "@/components/subjects/catalog/CatalogFilters";
import { CatalogToolGrid, SubjectCard } from "@/components/subjects/catalog/CatalogCards";

export default function SubjectsPage() {
  const page = useCatalogPage();
  const { q, examWindows, tools, note, filtered, grouped, loading, needsAuth, openTutor } = page;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">Начнём с главного</p>
        <h1 className="page-title mt-1">Какой предмет вы сейчас учите?</h1>
        <p className="page-subtitle">Каталог предметов: план, билеты, тесты и тренажёры каждого предмета. Сводка «Учёба» — в разделе /study, а тьютор и калькуляторы — в /tools. Поиск работает по названию.</p>
      </header>

      <CatalogFilters page={page} />

      {note && (
        <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-3 text-sm text-[var(--status-warn-fg)] dark:border-[var(--status-warn-border)] dark:bg-[var(--status-warn-fg)]/40 dark:text-[var(--status-warn-fg)]">{note}</div>
      )}

      {tools.length > 0 && <CatalogToolGrid tools={tools} />}

      {loading ? (
        <div className="cl-card p-6 text-sm text-[var(--muted)]">Загрузка предметов…</div>
      ) : needsAuth ? (
        <div className="cl-card space-y-3 p-6">
          <p className="text-base font-semibold text-[var(--foreground)]">Каталог виден после входа</p>
          <p className="text-sm text-[var(--muted)]">
            Предметы, планы и тесты привязаны к вашей группе и курсу — поэтому список
            открывается под аккаунтом. Вход по учётной записи университета.
          </p>
          <Link href="/login?next=%2Fsubjects" className="btn btn-primary inline-flex w-fit items-center gap-2 text-sm">
            Войти и открыть каталог
          </Link>
        </div>
      ) : filtered.length === 0 ? (
        note ? null : (
          <div className="cl-card p-6 text-sm text-[var(--muted)]">
            {q
              ? `Ничего не найдено по запросу «${q}».`
              : "Ничего не найдено: на этом курсе и семестре в учебном плане пока нет дисциплин."}
          </div>
        )
      ) : (
        grouped.map(({ category, items: list }) => (
          <section key={category} className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">{category}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((s) => (
                <SubjectCard key={s.id} item={s} examWindows={examWindows} openTutor={openTutor} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
