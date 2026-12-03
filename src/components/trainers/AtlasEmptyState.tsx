"use client";

/**
 * Пустое состояние атласа (B-130).
 *
 * Раньше пустой каталог показывал «0 микропрепаратов и 0 электронограмм»,
 * «Показано 0 из 0» и обещание «атлас появится после импорта»: ноль читался
 * как сбой загрузки, а что делать студенту — не сказано ни слова. Здесь ноль
 * не показывается вовсе: вместо счётчиков экран называет следующий шаг —
 * разбор заданий диагностикума и свои снимки с микроскопа.
 */
import Link from "next/link";
import { ArrowRight, ImagePlus, Microscope } from "lucide-react";

export function AtlasEmptyState({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "card p-4" : "card p-6 sm:p-8"}>
      <Microscope className="h-8 w-8 text-indigo-500" />
      <h3 className="mt-3 text-lg font-bold text-slate-900">Атлас пока пуст</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">
        В банке нет ни одного микропрепарата. Это не фильтр и не ошибка загрузки — карточек нет совсем,
        поэтому вместо списка и счётчиков здесь следующий шаг.
      </p>

      <div className="mt-4 grid gap-2">
        <Link
          href="/trainers/feed/histology?section=diagnosticum"
          className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 transition hover:border-indigo-300"
        >
          <Microscope className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
          <span className="min-w-0">
            <span className="flex items-center gap-1 text-sm font-bold text-slate-900">
              Разбирать задания диагностикума <ArrowRight className="h-3.5 w-3.5" />
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-[var(--muted)]">
              Препараты с подписями, структурами и методичками — тот же материал, но с заданиями.
            </span>
          </span>
        </Link>

        <div className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <ImagePlus className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
          <span className="min-w-0">
            <span className="block text-sm font-bold text-slate-900">Добавить свой снимок</span>
            <span className="mt-0.5 block text-xs leading-5 text-[var(--muted)]">
              Вкладка «Свои препараты» на странице практики гистологии: фото с микроскопа, орган, окраска и
              описание. Одобренный снимок попадает в общий атлас.
            </span>
          </span>
        </div>
      </div>

      <p className="mt-3 text-xs leading-5 text-[var(--muted)]">
        Как только карточки появятся в банке, атлас заполнится сам — обновлять ничего не нужно.
      </p>
    </div>
  );
}

export default AtlasEmptyState;
