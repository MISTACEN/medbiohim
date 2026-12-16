"use client";

/**
 * У-798: из материала — к связанным карточкам повторения. Страница материала
 * показывает свои карточки, если студент их завёл (source_href = ссылка на
 * материал). Карточек нет — блока нет: пустой блок только мешает.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Layers } from "lucide-react";
import { srsListCards, type SrsCard } from "@/lib/features-api";

export function MaterialCardsBlock({ materialId }: { materialId: string }) {
  const [cards, setCards] = useState<SrsCard[]>([]);
  const href = `/materials?open=${encodeURIComponent(materialId)}`;

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await srsListCards(50, undefined, undefined, undefined, href);
        if (alive && res.ok) setCards(res.data?.items || []);
      } catch {
        /* блок необязательный: молча ничего не показываем */
      }
    })();
    return () => { alive = false; };
  }, [href]);

  if (!cards.length) return null;

  return (
    <section
      data-testid="material-cards"
      aria-label="Мои карточки по этому материалу"
      className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4"
    >
      <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
        <Layers className="h-4 w-4 text-[var(--primary)]" /> Мои карточки: {cards.length}
      </h3>
      <ul className="mt-2 space-y-1.5 text-sm">
        {cards.slice(0, 5).map((card) => (
          <li key={card.id} className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2">
            <span className="font-medium text-[var(--text)]">{card.front}</span>
            {card.back ? <span className="block text-xs text-[var(--muted)] line-clamp-2">{card.back}</span> : null}
          </li>
        ))}
      </ul>
      {cards.length > 5 ? <p className="mt-1 text-xs text-[var(--muted)]">и ещё {cards.length - 5}</p> : null}
      <Link href="/cards" className="mt-2 inline-flex text-xs font-semibold text-[var(--primary)] hover:underline">
        Открыть повторение →
      </Link>
    </section>
  );
}
