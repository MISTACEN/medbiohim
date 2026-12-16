"use client";

/**
 * Публичный changelog контента (У-792): что реально добавилось в банк за
 * последние недели — вопросы, тесты, материалы. Считает сервер по датам
 * создания; здесь только показ: счётчики и первые названия недели.
 *
 * Не смешивается со «Что нового» платформы (статический список изменений
 * сайта выше на странице).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Database, Loader2 } from "lucide-react";
import { getContentChangelog } from "@/lib/api/content";

type Entry = { id: string; label: string; href: string };
type Week = {
  from: string;
  to: string;
  counts: { questions: number; tests: number; materials: number };
  items: { questions: Entry[]; tests: Entry[]; materials: Entry[] };
};

const GROUPS: Array<{ key: "questions" | "tests" | "materials"; label: string; one: string }> = [
  { key: "questions", label: "Вопросы", one: "вопрос" },
  { key: "tests", label: "Тесты", one: "тест" },
  { key: "materials", label: "Материалы", one: "материал" },
];

function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function dayLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
}

export function ContentChangelog({ weeks = 4 }: { weeks?: number }) {
  const [list, setList] = useState<Week[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const response: any = await getContentChangelog(weeks);
        if (!alive) return;
        if (response?.ok && Array.isArray(response.data?.weeks)) {
          setList(response.data.weeks as Week[]);
          setFailed(false);
        } else {
          setFailed(true);
        }
      } catch {
        if (alive) setFailed(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [weeks]);

  if (loading) {
    return (
      <p className="mt-8 inline-flex items-center gap-2 text-sm text-[var(--muted)]" data-testid="content-changelog">
        <Loader2 className="h-4 w-4 animate-spin" /> Считаю, что добавилось за недели…
      </p>
    );
  }

  if (failed) {
    return (
      <p className="mt-8 text-sm text-[var(--muted)]" data-testid="content-changelog">
        Сводка по контенту сейчас недоступна — откройте позже.
      </p>
    );
  }

  const nonEmpty = list.filter((week) => week.counts.questions + week.counts.tests + week.counts.materials > 0);

  return (
    <section className="mt-10" data-testid="content-changelog" aria-labelledby="content-changelog-title">
      <h2 id="content-changelog-title" className="flex items-center gap-2 text-xl font-extrabold text-[var(--text)]">
        <Database className="h-5 w-5 text-[var(--primary)]" /> Что добавилось в банк
      </h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Факт из базы за последние {weeks} {plural(weeks, "неделю", "недели", "недель")}: только опубликованное, без анонсов и планов.
      </p>

      {nonEmpty.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm text-[var(--muted)]">
          За это время новых опубликованных вопросов, тестов и материалов не было.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {nonEmpty.map((week, index) => (
            <article key={week.from} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className="text-base font-bold text-[var(--text)]">
                  {index === 0 ? "Последние 7 дней" : `${dayLabel(week.from)} — ${dayLabel(week.to)}`}
                </h3>
                <span className="text-xs text-[var(--muted)]">
                  {GROUPS.filter((group) => week.counts[group.key] > 0)
                    .map((group) => `${week.counts[group.key]} ${plural(week.counts[group.key], group.one, group.one === "вопрос" ? "вопроса" : group.one === "тест" ? "теста" : "материала", group.one === "вопрос" ? "вопросов" : group.one === "тест" ? "тестов" : "материалов")}`)
                    .join(" · ")}
                </span>
              </div>
              <div className="mt-2 space-y-1.5">
                {GROUPS.map((group) => {
                  const total = week.counts[group.key];
                  if (!total) return null;
                  const shown = (week.items[group.key] || []).slice(0, 6);
                  const rest = total - shown.length;
                  return (
                    <div key={group.key} className="text-sm">
                      <span className="font-semibold text-[var(--text)]">{group.label}:</span>{" "}
                      {shown.length === 0 ? (
                        <span className="text-[var(--muted)]">{total} шт.</span>
                      ) : (
                        <span className="text-[var(--muted)]">
                          {shown.map((entry, i) => (
                            <span key={entry.id}>
                              {i > 0 ? " · " : ""}
                              <Link href={entry.href} className="text-[var(--primary)] hover:underline">
                                {entry.label}
                              </Link>
                            </span>
                          ))}
                          {rest > 0 ? ` · и ещё ${rest}` : ""}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
