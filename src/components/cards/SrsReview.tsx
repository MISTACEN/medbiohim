"use client";

/**
 * Повторение (SRS) (SM-2). Не экзаменационные билеты — они на /tickets.
 *
 * Личные карточки (scope=personal) можно править и удалять: серверного PATCH
 * для `srs_cards` нет, поэтому правка сохраняется как новая карточка, а старая
 * удаляется. Оценка уходит через офлайн-очередь: при сетевой ошибке ответ не
 * теряется, а ждёт связи на устройстве.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  srsSummary,
  srsDue,
  srsEnsure,
  srsAddCard,
  srsAddTrainerCards,
  srsDeleteCard,
  type SrsCard,
  type SrsSummary,
} from "@/lib/features-api";
import { Brain, Check, ChevronLeft, CloudOff, Flame, Loader2, RotateCcw } from "lucide-react";
import { resolveSubjectSlug } from "@/lib/subjectSlug";
import { describeApiError } from "@/lib/errors";
import { isQueuedResponse, pendingWrites, submitOrQueue } from "@/lib/offline";
import { CardText } from "@/components/cards/CardText";
import { ImageLightbox } from "@/components/media/ImageLightbox";
import {
  SrsCardEditor, SrsCardMenu, SrsDeleteConfirm, SrsHardCounter, SrsHardEmpty, SrsHardToggle, SrsRatingBar,
  type Rating,
} from "@/components/cards/SrsCardControls";
import { setQueryParam } from "@/lib/queryParam";

type Scope = "shared" | "personal";

/** Тот же путь, что у `srsReview`; очередь повторяет ровно этот запрос. */
const SRS_REVIEW_PATH = "/srs/review";

const SCOPE_BTNS: Array<{ id: Scope; label: string }> = [
  { id: "shared", label: "Общие" },
  { id: "personal", label: "Мои" },
];

export function SrsReview() {
  const search = useSearchParams();
  const fromUrl = useMemo(() => {
    const slug = search.get("subject_slug") || search.get("slug") || "";
    const id = search.get("subject") || "";
    return resolveSubjectSlug(slug || id);
  }, [search]);
  const scopeFromUrl = search.get("scope") === "personal" ? "personal" : "shared";
  const hardFromUrl = search.get("mode") === "hard";

// Стрик SRS живёт в localStorage: раньше он был только в useState и умирал
// вместе с перезагрузкой страницы (FD5).
function readStreak(): { streak: number; doneToday: number; day: string } {
  try {
    const raw = JSON.parse(localStorage.getItem("mbh:srs_streak") || "{}");
    const today = new Date().toISOString().slice(0, 10);
    if (raw?.day === today) return { streak: Number(raw.streak) || 0, doneToday: Number(raw.doneToday) || 0, day: today };
    return { streak: 0, doneToday: 0, day: today };
  } catch {
    return { streak: 0, doneToday: 0, day: new Date().toISOString().slice(0, 10) };
  }
}

  const [summary, setSummary] = useState<SrsSummary | null>(null);
  const [queue, setQueue] = useState<SrsCard[]>([]);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [doneToday, setDoneToday] = useState(() => readStreak().doneToday);
  const [streak, setStreak] = useState(() => readStreak().streak);

  // Персистентность стрика: обновили счётчики — сохранили за сегодня (FD5).
  useEffect(() => {
    try {
      localStorage.setItem("mbh:srs_streak", JSON.stringify({
        day: new Date().toISOString().slice(0, 10),
        streak,
        doneToday,
      }));
    } catch {}
  }, [streak, doneToday]);
  const [subjectSlug, setSubjectSlug] = useState("");
  const [scope, setScope] = useState<Scope>(scopeFromUrl);
  /** Режим «только трудные»: ease < 2.0, срывы или давняя просрочка. */
  const [hardOnly, setHardOnly] = useState(hardFromUrl);
  const [hard, setHard] = useState<{ count: number; total: number } | null>(null);
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [adding, setAdding] = useState(false);

  // Действия с личной карточкой: меню, инлайн-подтверждение удаления и правка.
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editFront, setEditFront] = useState("");
  const [editBack, setEditBack] = useState("");
  const [cardBusy, setCardBusy] = useState(false);
  /** Сколько ответов ждёт сети в офлайн-очереди (B-233). */
  const [queued, setQueued] = useState(0);

  const refresh = useCallback(async (
    slug?: string,
    selectedScope: Scope = scopeFromUrl,
    selectedHard: boolean = hardFromUrl,
  ) => {
    setLoading(true);
    setError(null);
    // ВАЖНО: у srsDue третий параметр — subject_slug. Раньше слаг уходил
    // вторым аргументом в subject_id, из-за чего очередь повторения была
    // всегда пуста («На сейчас карточек нет») при живом счётчике «К повторению».
    // Обычная очередь запрашивается ровно тем же вызовом, что и раньше.
    const dueRequest = selectedHard
      ? srsDue(25, undefined, slug || undefined, selectedScope, "hard")
      : srsDue(25, undefined, slug || undefined, selectedScope);
    const [sumRes, dueRes] = await Promise.all([srsSummary(), dueRequest]);
    setLoading(false);
    if (!sumRes.ok) {
      setError(describeApiError(sumRes.error));
      return;
    }
    setSummary(sumRes.data);
    if (dueRes.ok) {
      setQueue(dueRes.data.items || []);
      setHard(dueRes.data.hard ?? null);
      setIdx(0);
      setFlipped(false);
    } else {
      setError(describeApiError(dueRes.error));
    }
  }, [scopeFromUrl, hardFromUrl]);

  useEffect(() => {
    if (fromUrl) setSubjectSlug(fromUrl);
    setScope(scopeFromUrl);
    setHardOnly(hardFromUrl);
    void refresh(fromUrl || undefined, scopeFromUrl, hardFromUrl);
  }, [refresh, fromUrl, scopeFromUrl, hardFromUrl]);

  // Состояние офлайн-очереди: показываем остаток и обновляем его, когда сеть
  // возвращается (отправкой занимается глобальный OfflineIndicator).
  useEffect(() => {
    void pendingWrites().then(setQueued);
    const onOnline = () => { void pendingWrites().then(setQueued); };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  const card = queue[idx] || null;

  // B-234: после оценки кнопки рейтинга исчезают вместе с ответом, и фокус
  // проваливается в `document.body`. Держим фокус на карточке: ставим его, как
  // только React отрисовал следующую карточку (в том числе после `refresh`).
  // Если очередь опустела — фокус уходит на действие пустого состояния.
  const cardButtonRef = useRef<HTMLButtonElement | null>(null);
  const emptyActionRef = useRef<HTMLButtonElement | null>(null);
  const editFrontRef = useRef<HTMLTextAreaElement | null>(null);
  const focusCardAfterRating = useRef(false);
  useEffect(() => {
    if (!focusCardAfterRating.current) return;
    const target = cardButtonRef.current ?? emptyActionRef.current;
    if (!target) return;
    focusCardAfterRating.current = false;
    target.focus({ preventScroll: true });
  }, [card?.id, idx, loading, queue.length]);

  // Правка начинается с поля «Вопрос», а не с тела документа.
  useEffect(() => {
    if (editing) editFrontRef.current?.focus();
  }, [editing]);

  async function loadMore() {
    if (scope === "personal") return;
    setBusy(true);
    const res = await srsEnsure(20, subjectSlug || undefined);
    setBusy(false);
    if (!res.ok) {
      setError(describeApiError(res.error));
      return;
    }
    await refresh(subjectSlug || undefined, scope, hardOnly);
  }

  async function addTrainerCards() {
    if (busy) return;
    setBusy(true);
    const res = await srsAddTrainerCards(10);
    setBusy(false);
    if (!res.ok) {
      setError(describeApiError(res.error));
      return;
    }
    await refresh(subjectSlug || undefined, scope, hardOnly);
    // Сообщение ставим после refresh: сам refresh сбрасывает прошлую ошибку.
    if (res.data.added === 0) setError("Все доступные микропрепараты уже в колоде");
  }

  /** Переключатель «Общие / Мои»: состояние и в aria-pressed, и в URL (B-135). */
  function switchScope(next: Scope) {
    if (next === scope) return;
    setScope(next);
    setMenuOpen(false);
    setConfirmDelete(false);
    setEditing(false);
    setNotice(null);
    setError(null);
    setFlipped(false);
    setQueryParam("scope", next === "personal" ? "personal" : null);
    void refresh(subjectSlug || fromUrl || undefined, next, hardOnly);
  }

  /** «Только трудные»: режим в aria-pressed и в URL (`?mode=hard`). */
  function switchHard(next: boolean) {
    if (next === hardOnly) return;
    setHardOnly(next);
    setMenuOpen(false);
    setConfirmDelete(false);
    setEditing(false);
    setNotice(null);
    setError(null);
    setFlipped(false);
    setQueryParam("mode", next ? "hard" : null);
    void refresh(subjectSlug || fromUrl || undefined, scope, next);
  }

  async function rate(r: Rating) {
    if (!card || busy) return;
    setBusy(true);
    setError(null);
    // B-233: оценка идёт через офлайн-очередь. При сетевой ошибке ответ
    // сохраняется в outbox и уходит, когда связь вернётся, — карточка при этом
    // уже не теряет выставленную оценку.
    const res = await submitOrQueue<{ card: SrsCard; summary: SrsSummary }>(SRS_REVIEW_PATH, {
      card_id: card.id,
      rating: r,
    });
    setBusy(false);
    if (!res.ok) {
      setError(describeApiError(res.error));
      return;
    }
    const offline = isQueuedResponse(res.data);
    if (offline) {
      setNotice("Нет сети — ответ сохранён в очередь и отправится, когда связь вернётся.");
    } else {
      const payload = res.data as { summary?: SrsSummary };
      if (payload.summary) setSummary(payload.summary);
      setNotice(null);
    }
    void pendingWrites().then(setQueued);
    focusCardAfterRating.current = true;
    setDoneToday((n) => n + 1);
    setStreak((s) => s + 1);
    setFlipped(false);
    setMenuOpen(false);
    if (idx + 1 < queue.length) setIdx(idx + 1);
    else await refresh(subjectSlug || undefined, scope, hardOnly);
  }

  function startEdit() {
    if (!card) return;
    setEditFront(card.front);
    setEditBack(card.back);
    setEditing(true);
    setMenuOpen(false);
    setConfirmDelete(false);
    setError(null);
  }

  function cancelEdit() {
    setEditing(false);
    setMenuOpen(false);
    focusCardAfterRating.current = true;
  }

  async function saveEdit() {
    if (!card || cardBusy) return;
    const nextFront = editFront.trim();
    const nextBack = editBack.trim();
    if (!nextFront) {
      setError("Вопрос не может быть пустым.");
      return;
    }
    if (nextFront === card.front && nextBack === card.back) {
      cancelEdit();
      return;
    }
    setCardBusy(true);
    setError(null);
    // Серверного PATCH для карточки нет: сохраняем новую версию и убираем старую.
    const created = await srsAddCard({
      front: nextFront,
      back: nextBack,
      subject_slug: card.subject_slug || subjectSlug || fromUrl || undefined,
    });
    if (!created.ok) {
      setCardBusy(false);
      setError(describeApiError(created.error));
      return;
    }
    const removed = await srsDeleteCard(card.id);
    setCardBusy(false);
    setEditing(false);
    setMenuOpen(false);
    setFlipped(false);
    if (!removed.ok) {
      setError(`${describeApiError(removed.error)} Старая версия карточки осталась — удалите её вручную.`);
      await refresh(subjectSlug || undefined, scope, hardOnly);
      return;
    }
    setNotice("Карточка сохранена. Прогресс повторений начнётся заново — это новая версия.");
    focusCardAfterRating.current = true;
    // Держим пользователя на той же позиции: подменяем строку новой версией,
    // а не перезапрашиваем всю деку (иначе он прыгает на первую карточку).
    const createdCard = (created.data as { card?: SrsCard } | undefined)?.card;
    if (createdCard?.id) {
      setQueue((current) => current.map((row) => (row.id === card.id ? createdCard : row)));
      return;
    }
    await refresh(subjectSlug || undefined, scope, hardOnly);
  }

  async function removeCard() {
    if (!card || cardBusy) return;
    setCardBusy(true);
    setError(null);
    const res = await srsDeleteCard(card.id);
    setCardBusy(false);
    if (!res.ok) {
      setError(describeApiError(res.error));
      return;
    }
    const rest = queue.filter((row) => row.id !== card.id);
    setQueue(rest);
    setIdx((current) => Math.min(current, Math.max(0, rest.length - 1)));
    setConfirmDelete(false);
    setMenuOpen(false);
    setEditing(false);
    setFlipped(false);
    setSummary((current) => (current
      ? { ...current, total: Math.max(0, current.total - 1), due: Math.max(0, current.due - 1) }
      : current));
    setNotice("Карточка удалена.");
    focusCardAfterRating.current = true;
  }

  async function addPersonal() {
    if (!front.trim() || adding) return;
    setAdding(true); setError(null);
    const res = await srsAddCard({ front: front.trim(), back: back.trim(), subject_slug: subjectSlug || fromUrl || undefined });
    setAdding(false);
    if (!res.ok) { setError(describeApiError(res.error)); return; }
    setFront(""); setBack("");
    setNotice("Карточка добавлена.");
    await refresh(subjectSlug || fromUrl || undefined, "personal", hardOnly);
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-8 text-[var(--muted)]">
        <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin" /> Загрузка колоды…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 page-above-nav">
      {fromUrl && (
        <Link
          href={`/subjects/${encodeURIComponent(fromUrl)}`}
          className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4" />К предмету
        </Link>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Brain aria-hidden="true" className="h-7 w-7 text-[var(--primary)]" />
            Повторение (SRS)
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Интервальное повторение (SM-2 — интервалы растут по оценке). {scope === "personal" ? "Личные карточки" : "Карточки из общего банка"} — отдельно от билетов.
            {subjectSlug ? ` · ${subjectSlug}` : ""}
          </p>
        </div>
        {summary && (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-[var(--primary-soft)] px-3 py-1 font-semibold text-[var(--primary)]">
              К повторению: {summary.due}
            </span>
            {hard && <SrsHardCounter stats={hard} />}
            <span className="rounded-full border border-[var(--border)] px-3 py-1">
              В колоде: {summary.total}
            </span>
            {streak > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-3 py-1 font-medium text-orange-800">
                <Flame aria-hidden="true" className="h-3.5 w-3.5" /> стрик: {streak} {streak === 1 ? "день" : streak < 5 ? "дня" : "дней"}
              </span>
            )}
            {doneToday > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-3 py-1">
                сегодня {doneToday}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* B-135: переключатель источника карточек — состояние в aria-pressed,
            а не только в цвете. */}
        <div
          role="group"
          aria-label="Источник карточек"
          className="inline-flex overflow-hidden rounded-xl border border-[var(--border)]"
        >
          {SCOPE_BTNS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={scope === item.id}
              onClick={() => switchScope(item.id)}
              className={
                "inline-flex min-h-11 items-center px-3 py-2 text-sm font-semibold transition " +
                (scope === item.id
                  ? "bg-[var(--primary)] text-white"
                  : "text-[var(--muted)] hover:text-[var(--text)]")
              }
            >
              {item.label}
            </button>
          ))}
        </div>
        <SrsHardToggle active={hardOnly} onToggle={() => switchHard(!hardOnly)} />
        <select
          className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
          value={subjectSlug}
          onChange={(e) => {
            setSubjectSlug(e.target.value);
            void refresh(e.target.value || undefined, scope, hardOnly);
          }}
        >
          <option value="">Все предметы</option>
          {(summary?.subjects || []).map((s) => (
            <option key={s.subject_slug} value={s.subject_slug}>
              {s.subject} ({s.count})
            </option>
          ))}
        </select>
        {scope === "personal" ? (
          <button
            type="button"
            onClick={() => document.getElementById("srs-personal-front")?.focus()}
            className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm"
          >
            Новая личная карточка
          </button>
        ) : (
        <>
        <button
          type="button"
          onClick={() => void loadMore()}
          disabled={busy}
          className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-3 py-2 text-sm hover:bg-[var(--primary-soft)] disabled:opacity-40"
        >
          +20 новых в колоду
        </button>
        <button
          type="button"
          onClick={() => void addTrainerCards()}
          disabled={busy}
          className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-3 py-2 text-sm hover:bg-[var(--primary-soft)] disabled:opacity-40"
          title="Карточки из методичек: признаки → название препарата"
        >
          +10 микропрепаратов
        </button>
        </>
        )}
      </div>

      {scope === "personal" && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="mb-3 text-sm font-semibold">Создать личную карточку</div>
          <div className="grid gap-2">
            <textarea id="srs-personal-front" value={front} onChange={(e) => setFront(e.target.value)} placeholder="Вопрос / термин" className="min-h-20 rounded-xl border px-3 py-2 text-sm" />
            <textarea value={back} onChange={(e) => setBack(e.target.value)} placeholder="Ответ / определение" className="min-h-20 rounded-xl border px-3 py-2 text-sm" />
            <button type="button" disabled={adding || !front.trim()} onClick={() => void addPersonal()} className="btn-primary">{adding ? "Сохраняем…" : "Добавить карточку"}</button>
          </div>
        </div>
      )}

      {notice && (
        <div role="status" className="rounded-xl bg-[var(--status-ok-bg)] px-4 py-3 text-sm text-[var(--status-ok-fg)]">{notice}</div>
      )}

      {queued > 0 && (
        <div role="status" className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-xs text-[var(--muted)]">
          <CloudOff aria-hidden="true" className="h-4 w-4" /> Ждут сети: {queued} {queued === 1 ? "ответ" : "ответов"} — отправятся сами, когда связь вернётся.
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {!card ? (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-10 text-center shadow-sm">
          <Check aria-hidden="true" className="mx-auto h-10 w-10 text-[var(--success)]" />
          <p className="mt-3 font-semibold">
            {hardOnly ? "Трудных нет — обычная очередь" : "На сейчас карточек нет"}
          </p>
          {hardOnly ? (
            <SrsHardEmpty actionRef={emptyActionRef} onShowRegular={() => switchHard(false)} />
          ) : scope === "personal" ? (
            <button ref={emptyActionRef} type="button" onClick={() => document.getElementById("srs-personal-front")?.focus()} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white">Создать личную карточку</button>
          ) : (
            <button ref={emptyActionRef} type="button" onClick={() => void loadMore()} className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white">Набрать колоду</button>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-[var(--muted)]" aria-live="polite">
              {idx + 1} / {queue.length}
              {card.subject ? ` · ${card.subject}` : ""}
            </div>
            {/* B-134: у личной карточки есть действия — раньше был только
                «Показать ответ», и карточку нельзя было ни исправить, ни убрать. */}
            {scope === "personal" ? (
              <SrsCardMenu
                open={menuOpen}
                onToggle={() => setMenuOpen((open) => !open)}
                onEdit={startEdit}
                onDelete={() => { setMenuOpen(false); setConfirmDelete(true); }}
              />
            ) : null}
          </div>

          {scope === "personal" && editing ? (
            <SrsCardEditor
              front={editFront}
              back={editBack}
              busy={cardBusy}
              frontRef={editFrontRef}
              onFrontChange={setEditFront}
              onBackChange={setEditBack}
              onSave={() => void saveEdit()}
              onCancel={cancelEdit}
            />
          ) : (
            <>
              {/* Ф3-03: изображение микропрепарата над текстом. Показывается на
                  обеих сторонах (вопрос и ответ — это один и тот же препарат);
                  лайтбокс — существующий ImageLightbox, без вложенной кнопки
                  внутрь кнопки-карточки. */}
              {card.image_url ? (
                <ImageLightbox
                  src={card.image_url}
                  alt="Микропрепарат к карточке"
                  caption="Микропрепарат"
                  className="overflow-hidden rounded-xl border border-[var(--border)]"
                  imageClassName="max-h-[420px] w-full object-contain"
                />
              ) : null}
              <button
                ref={cardButtonRef}
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="min-h-[220px] w-full rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8 text-left shadow-sm"
              >
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                  {flipped ? "Ответ" : "Вопрос"}
                </div>
                <CardText text={flipped ? card.back || "—" : card.front} className="text-base leading-relaxed" />
              </button>

              {!flipped ? (
                <button
                  type="button"
                  onClick={() => setFlipped(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border)] py-3 text-sm font-semibold"
                >
                  <RotateCcw aria-hidden="true" className="h-4 w-4" /> Показать ответ
                </button>
              ) : (
                <SrsRatingBar disabled={busy} onRate={(next) => void rate(next)} />
              )}
            </>
          )}

          {scope === "personal" && confirmDelete ? (
            <SrsDeleteConfirm
              name={card.front}
              busy={cardBusy}
              onConfirm={() => void removeCard()}
              onCancel={() => setConfirmDelete(false)}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
