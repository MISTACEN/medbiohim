"use client";

/**
 * «Что рядом с темой» (Том II): граф связей, собранный из фактов базы —
 * тема связана с тестами (tests.topic_id) и материалами (materials.topic_id).
 * Показываем только то, что действительно есть: пустой граф молчит.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Link2 } from "lucide-react";
import { api } from "@/lib/api";
import { endpoints } from "@/lib/endpoints";

type LinkRow = {
  to_type: string;
  to_id: string;
  kind: string;
  to_title: string;
  to_href: string;
};

export function TopicLinksCard({ topicId }: { topicId: string }) {
  const [links, setLinks] = useState<LinkRow[]>([]);

  useEffect(() => {
    if (!topicId) return;
    let alive = true;
    void (async () => {
      try {
        const query = new URLSearchParams({ type: "topic", id: topicId, limit: "100" });
        const result: any = await api<any>(endpoints.content.contentLinks(query.toString()));
        const items = result?.ok ? (result.data?.items ?? []) : [];
        if (!alive) return;
        // Оставляем только исходящие из темы и только с известным адресом.
        setLinks((items as LinkRow[]).filter((item: any) => item.from_type === "topic" && item.to_href && item.to_title));
      } catch {
        /* граф — необязательный слой: молча ничего не показываем */
      }
    })();
    return () => { alive = false; };
  }, [topicId]);

  if (links.length === 0) return null;

  const tests = links.filter((link) => link.to_type === "test");
  const materials = links.filter((link) => link.to_type === "material");
  const others = links.filter((link) => !["test", "material"].includes(link.to_type));

  return (
    <section className="card p-5" data-testid="topic-links">
      <h2 className="section-title flex items-center gap-2">
        <Link2 className="h-5 w-5 text-[var(--primary)]" aria-hidden /> Что рядом с темой
      </h2>
      <p className="section-hint mt-1">Связи взяты из базы: тема → тесты и материалы. Ничего не додумано.</p>

      {tests.length > 0 && (
        <>
          <p className="meta-label mt-3">Тесты по теме · {tests.length}</p>
          <ul className="mt-1 space-y-1">
            {tests.map((link) => (
              <li key={link.to_id}>
                <Link
                  href={link.to_href}
                  className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[var(--border)] px-3 text-sm text-[var(--text)] transition hover:border-[var(--primary)]"
                >
                  <span className="min-w-0 truncate">{link.to_title}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {materials.length > 0 && (
        <>
          <p className="meta-label mt-3">Материалы · {materials.length}</p>
          <ul className="mt-1 space-y-1">
            {materials.map((link) => (
              <li key={link.to_id}>
                <Link
                  href={link.to_href}
                  className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[var(--border)] px-3 text-sm text-[var(--text)] transition hover:border-[var(--primary)]"
                >
                  <span className="min-w-0 truncate">{link.to_title}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {others.length > 0 && (
        <p className="mt-3 text-xs text-[var(--muted)]">Ещё связей: {others.length}</p>
      )}
    </section>
  );
}
