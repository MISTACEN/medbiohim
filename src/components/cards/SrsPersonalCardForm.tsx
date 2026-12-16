"use client";

/**
 * Форма личной карточки повторения (вынесена из SrsReview: там файл уже у
 * лимита 600 строк). У-798: можно приложить ссылку на источник — вопрос,
 * лекцию или материал; сервер принимает только путь сайта.
 */
import { useState } from "react";
import { srsAddCard } from "@/lib/features-api";
import { describeApiError } from "@/lib/errors";

export function SrsPersonalCardForm({
  subjectSlug,
  onAdded,
  onError,
}: {
  subjectSlug?: string;
  onAdded: () => Promise<void> | void;
  onError: (message: string) => void;
}) {
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [sourceHref, setSourceHref] = useState("");
  const [adding, setAdding] = useState(false);

  async function add() {
    if (!front.trim() || adding) return;
    setAdding(true);
    const href = sourceHref.trim();
    const res = await srsAddCard({
      front: front.trim(),
      back: back.trim(),
      subject_slug: subjectSlug,
      ...(href ? { source_href: href } : {}),
    });
    setAdding(false);
    if (!res.ok) {
      onError(describeApiError(res.error));
      return;
    }
    setFront("");
    setBack("");
    setSourceHref("");
    await onAdded();
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="mb-3 text-sm font-semibold">Создать личную карточку</div>
      <div className="grid gap-2">
        <textarea id="srs-personal-front" value={front} onChange={(e) => setFront(e.target.value)} placeholder="Вопрос / термин" className="min-h-20 rounded-xl border px-3 py-2 text-sm" />
        <textarea value={back} onChange={(e) => setBack(e.target.value)} placeholder="Ответ / определение" className="min-h-20 rounded-xl border px-3 py-2 text-sm" />
        <input
          value={sourceHref}
          onChange={(e) => setSourceHref(e.target.value)}
          placeholder="Ссылка на источник (необязательно), например /lectures/physio-01"
          aria-label="Ссылка на источник"
          data-testid="srs-personal-source"
          className="rounded-xl border px-3 py-2 text-sm"
        />
        <button type="button" disabled={adding || !front.trim()} onClick={() => void add()} className="btn-primary">{adding ? "Сохраняем…" : "Добавить карточку"}</button>
      </div>
    </div>
  );
}
