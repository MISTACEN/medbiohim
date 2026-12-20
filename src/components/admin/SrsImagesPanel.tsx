"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Search } from "lucide-react";
import { srsAdminGetImages, srsUpdateCardImage } from "@/lib/features-api";
import { describeApiError } from "@/lib/errors";

type SrsCardWithoutImage = {
  id: string;
  source_key: string | null;
  front: string;
  back: string;
  topic: string | null;
  subject_slug: string | null;
};

type PreparationCandidate = {
  id: string;
  name: string;
  image_url: string;
};

export function SrsImagesPanel() {
  const [cards, setCards] = useState<SrsCardWithoutImage[]>([]);
  const [preparations, setPreparations] = useState<PreparationCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [searchByCard, setSearchByCard] = useState<Record<string, string>>({});

  async function load() {
    setLoading(true);
    setError("");
    const res = await srsAdminGetImages();
    if (res.ok) {
      setCards(res.data.items || res.data.cards || []);
      setPreparations(res.data.preparations || []);
    } else {
      setError(describeApiError(res.error));
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function assignImage(cardId: string, imageUrl: string) {
    setBusyId(cardId);
    setError("");
    setMessage("");
    const res = await srsUpdateCardImage(cardId, imageUrl);
    if (res.ok) {
      setCards((current) => current.filter((c) => c.id !== cardId));
      setMessage("Изображение успешно привязано к карточке");
    } else {
      setError(describeApiError(res.error));
    }
    setBusyId(null);
  }

  return (
    <div className="space-y-4">
      {message ? (
        <div className="rounded-xl border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-4 py-3 text-sm text-[var(--status-ok-fg)] flex items-center gap-2">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{message}</span>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-4 py-3 text-sm text-[var(--status-critical-fg)]">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="card flex items-center justify-center p-12 text-[var(--muted)]">
          <Loader2 className="h-6 w-6 animate-spin mr-2" /> Загрузка карточек…
        </div>
      ) : cards.length === 0 ? (
        <div className="card text-center py-12 space-y-2">
          <CheckCircle2 className="h-12 w-12 text-[var(--success)] mx-auto" />
          <h2 className="text-lg font-bold text-[var(--text)]">Все карточки с фото</h2>
          <p className="text-sm text-[var(--muted)]">Нет SRS-карточек, нуждающихся в привязке изображений.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm font-semibold text-[var(--muted)]">
            Карточек без фото: {cards.length}
          </p>
          {cards.map((card) => {
            const query = (searchByCard[card.id] || card.source_key || card.back || "").trim().toLowerCase();
            const candidates = preparations.filter((p) => !query || p.name.toLowerCase().includes(query));

            return (
              <div key={card.id} className="card space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="badge inline-block mb-1 text-xs font-semibold bg-[var(--primary-soft)] text-[var(--primary)] px-2 py-0.5 rounded">
                      {card.subject_slug || "общая"} {card.topic ? `· ${card.topic}` : ""}
                    </span>
                    <h3 className="text-sm font-bold text-[var(--text)]">{card.front}</h3>
                    <p className="text-xs text-[var(--muted)] mt-1">Ответ: <strong className="text-[var(--text)]">{card.back}</strong> {card.source_key ? `(ключ: ${card.source_key})` : ""}</p>
                  </div>
                </div>

                <div className="space-y-2 border-t border-[var(--border)] pt-3">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[var(--muted)]" />
                      <input
                        value={searchByCard[card.id] ?? ""}
                        onChange={(e) => setSearchByCard({ ...searchByCard, [card.id]: e.target.value })}
                        placeholder="Поиск препарата по названию среди кандидатов…"
                        className="w-full rounded-xl border border-[var(--border)] py-1.5 pl-8 pr-3 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 max-h-64 overflow-auto p-1">
                    {candidates.slice(0, 24).map((prep) => (
                      <button
                        key={prep.id}
                        type="button"
                        disabled={busyId === card.id}
                        onClick={() => void assignImage(card.id, prep.image_url)}
                        className="group relative flex flex-col items-center rounded-xl border border-[var(--border)] p-2 text-left hover:border-[var(--primary)] hover:bg-indigo-50/50 transition disabled:opacity-50"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img loading="lazy" decoding="async" src={prep.image_url} alt={prep.name} className="h-20 w-full rounded-xl object-cover bg-[var(--surface-muted)]" />
                        <span className="mt-1.5 text-[11px] font-semibold text-[var(--text)] line-clamp-2 w-full text-center">
                          {prep.name}
                        </span>
                        {busyId === card.id ? (
                          <div className="absolute inset-0 bg-white/70 flex items-center justify-center rounded-xl">
                            <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" />
                          </div>
                        ) : null}
                      </button>
                    ))}
                    {!candidates.length ? (
                      <p className="col-span-full py-4 text-center text-xs text-[var(--muted)]">Препараты не найдены.</p>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
