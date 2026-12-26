"use client";

/**
 * Экран главной для незалогиненного посетителя.
 * Спокойная карточка на токенах темы: один заголовок, одно действие входа
 * и вторичная регистрация; без градиентных плиток и декоративных теней.
 */
import Link from "next/link";
import { BookOpen } from "lucide-react";

export function HomeSignedOut() {
  return (
    <div className="mx-auto w-full max-w-md">
      <div className="cl-card px-6 py-8 text-center sm:px-10 sm:py-10">
        <div
          className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--on-primary-soft)]"
          aria-hidden="true"
        >
          <BookOpen className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)]">Медбиохим</h1>
        <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-[var(--muted)]">
          Войдите, чтобы видеть расписание, задания и прогресс
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/login" className="cl-btn cl-btn-primary px-6">
            Войти
          </Link>
          <Link href="/register" className="cl-btn cl-btn-secondary px-6">
            Регистрация
          </Link>
        </div>
      </div>
    </div>
  );
}
