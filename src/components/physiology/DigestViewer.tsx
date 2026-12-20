"use client";

/**
 * Чтение методички занятия (дайджест) в интерфейсе физиологии.
 *
 * Данные — `public/content/physiology/digests/<topic>.json`, разобраны из
 * `docs/physiology-digests/*.md`: занятия → разделы → пункты. Здесь только
 * показ: вопросы, задачи, практикум, ситуационные задачи, эссе и тестовые блоки
 * с количеством вопросов. Ничего не пишет.
 */
import { mediaUrl } from "@/lib/media-url";
import { useEffect, useMemo, useState } from "react";
import { buildVersionedUrl } from "@/lib/build-version";
import { loadCollection } from "@/lib/collectionContent";

type Item = { number: number | null; text: string; images: string[] };
type Section = { kind: string; title: string; items: Item[] };
type Lesson = { number: number; title: string; sections: Section[] };
type Digest = { source: string; lessons: Lesson[] };

const KIND_LABEL: Record<string, string> = {
  questions: "Контрольные вопросы",
  tasks: "Учебные задачи",
  practical: "Практические работы",
  situational: "Ситуационные задачи",
  essay: "Эссе",
  tests: "Тестовые задания",
  final: "Итоговое занятие",
  other: "Раздел",
};

export function DigestViewer({ topic }: { topic: string }) {
  const [digest, setDigest] = useState<Digest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openLesson, setOpenLesson] = useState<number | null>(1);

  useEffect(() => {
    let alive = true;
    void loadCollection<Digest>(
      `physiology:digests:${topic}`,
      buildVersionedUrl(`/content/physiology/digests/${encodeURIComponent(topic)}.json`),
    )
      .then((data) => {
        if (alive) {
          setDigest(data);
          setError(null);
        }
      })
      .catch(() => alive && setError("Методичка не найдена"));
    return () => {
      alive = false;
    };
  }, [topic]);

  const totals = useMemo(() => {
    if (!digest) return null;
    const items = digest.lessons.reduce(
      (sum, lesson) => sum + lesson.sections.reduce((inner, section) => inner + section.items.length, 0),
      0,
    );
    return { lessons: digest.lessons.length, items };
  }, [digest]);

  if (error) return <p className="text-sm text-[var(--status-critical-fg)]">{error}</p>;
  if (!digest) return <p className="text-sm text-[var(--muted)]">Загружаю методичку…</p>;

  return (
    <div className="space-y-3">
      {totals ? (
        <p className="text-sm text-[var(--muted)]">
          занятий: {totals.lessons} · пунктов: {totals.items}
        </p>
      ) : null}

      {digest.lessons.map((lesson) => {
        const open = openLesson === lesson.number;
        return (
          <section key={lesson.number} className="rounded-2xl border border-[var(--border)] bg-white">
            <button
              type="button"
              onClick={() => setOpenLesson(open ? null : lesson.number)}
              aria-expanded={open}
              className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left"
            >
              <span className="text-sm font-bold text-[var(--text)]">{lesson.title}</span>
              <span className="shrink-0 text-xs font-semibold text-indigo-600">
                {open ? "Свернуть" : `${lesson.sections.length} разд.`}
              </span>
            </button>
            {open ? (
              <div className="space-y-3 border-t border-[var(--border)] px-4 py-3">
                {lesson.sections.map((section, index) => (
                  <div key={`${lesson.number}-${index}`}>
                    <h3 className="text-sm font-semibold text-[var(--text)]">
                      {KIND_LABEL[section.kind] || section.title}
                      <span className="ml-2 text-xs font-normal text-[var(--muted)]">{section.items.length}</span>
                    </h3>
                    <ol className="mt-1 space-y-1.5 text-sm text-[var(--text)]">
                      {section.items.map((item, itemIndex) => (
                        <li key={itemIndex} className="flex gap-2">
                          <span className="shrink-0 text-xs text-[var(--muted)]">{item.number ?? "—"}</span>
                          <span>
                            {item.text}
                            {item.images.map((src) => (
                              <img
                                key={src}
                                src={mediaUrl(src)}
                                alt=""
                                loading="lazy"
                                className="mt-1 max-h-56 rounded-xl border border-[var(--border)]"
                              />
                            ))}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
