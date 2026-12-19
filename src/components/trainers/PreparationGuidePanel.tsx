"use client";

import { useEffect, useState } from "react";
import { BookOpenCheck, CheckCircle2, Loader2, RotateCcw, ShieldAlert, X } from "lucide-react";
import { getPreparationGuide, type PreparationGuideDetail } from "@/lib/content-api";
import { describeApiError } from "@/lib/errors";
import { srsAddTrainerCard } from "@/lib/features-api";
// Ф3-07: источник и честный статус проверки методички.
import { guideSourceLines, guideVerification } from "@/components/trainers/guide-verification";
import { useDialogA11y } from "@/components/ui/dialogA11y";

/**
 * Ф3-07: блок «Источник» и плашка статуса проверки.
 *
 * Текст и статус берутся из данных гида (`sources`, `plan_status`); если
 * отметки о сверке нет — так и написано «требует сверки», а не «проверено».
 */
function SourceBlock({ guide }: { guide: PreparationGuideDetail }) {
  const sources = guideSourceLines(guide.sources);
  const verification = guideVerification(guide);
  const verified = verification.state === "verified";
  return (
    <section
      className={
        "rounded-xl border px-3 py-2 " +
        (verified
          ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]"
          : "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)]")
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Источник</h3>
        <span
          className={
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide " +
            (verified
              ? "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
              : "bg-white/70 text-[var(--status-warn-fg)]")
          }
        >
          {verified ? <CheckCircle2 className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
          {verification.label}
        </span>
      </div>
      {sources.length ? (
        <ul className="mt-1 space-y-0.5 text-xs leading-5 text-slate-700">
          {sources.map((source, index) => (
            <li key={index}>
              {source.href ? (
                <a
                  href={source.href}
                  target="_blank"
                  rel="noreferrer"
                  className="underline decoration-dotted underline-offset-2"
                >
                  {source.label}
                </a>
              ) : (
                source.label
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs leading-5 text-slate-600">
          Запись об источнике в карточке отсутствует.
        </p>
      )}
      <p className="mt-1 text-[11px] leading-5 text-slate-600">{verification.hint}</p>
    </section>
  );
}

/**
 * Методическая карточка препарата: как искать структуры, что считать
 * диагностическим признаком и что обычно путают. Источник — гид из
 * /preparations/guides/<key>, а не текст, пересказанный ИИ.
 */
export function PreparationGuidePanel({
  guideKey,
  title,
  onClose,
}: {
  guideKey: string;
  title: string;
  onClose: () => void;
}) {
  const [guide, setGuide] = useState<PreparationGuideDetail | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  // Панель — единственная точка, откуда препарат уходит в повторение: ею
  // пользуются атлас, разбор и тренировка по карточкам.
  const [repeat, setRepeat] = useState<"idle" | "busy" | "saved" | "exists">("idle");

  // Доступность панели-методички (A11Y-MODALS): Escape, Tab-ловушка, возврат фокуса.
  const dialogRef = useDialogA11y<HTMLDivElement>({
    open: true,
    onEscape: onClose,
  });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    setRepeat("idle");
    getPreparationGuide(guideKey)
      .then((result) => {
        if (!alive) return;
        if (result.ok) setGuide(result.data.item);
        else setError(describeApiError(result.error) || "Методическая карточка недоступна.");
      })
      .catch(() => {
        if (alive) setError("Методическая карточка недоступна.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [guideKey]);

  /** Идемпотентно: сервер не создаёт дубль по тому же ключу гида. */
  async function addToRepeat() {
    if (!guideKey || repeat === "busy" || repeat === "saved" || repeat === "exists") return;
    setRepeat("busy");
    const res = await srsAddTrainerCard(guideKey);
    if (!res.ok) {
      setRepeat("idle");
      setError(describeApiError(res.error));
      return;
    }
    setRepeat(res.data.added > 0 ? "saved" : "exists");
  }

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      className="fixed inset-0 flex items-end justify-center bg-slate-950/60 p-0 sm:items-center sm:p-6"
      style={{ zIndex: 2147483100 }}
      role="dialog"
      aria-modal="true"
      aria-label={"Методика поиска: " + title}
    >
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <BookOpenCheck className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">{title}</h2>
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Методика поиска</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть методичку"
            className="rounded-xl border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <p className="mt-4 flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Загружаем методичку…
          </p>
        ) : error ? (
          <p className="mt-4 rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3 py-2 text-sm text-[var(--status-critical-fg)]">
            {error}
          </p>
        ) : guide ? (
          <div className="mt-4 space-y-4 text-sm text-slate-700">
            <div className="flex flex-wrap gap-2 text-xs">
              {[guide.section, guide.organ, guide.tissue, guide.stain].filter(Boolean).map((value) => (
                <span key={String(value)} className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-600">
                  {value}
                </span>
              ))}
            </div>

            <SourceBlock guide={guide} />

            <div className="grid gap-3 sm:grid-cols-2">
              <section>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Малое увеличение</h3>
                <p className="mt-1 leading-6">{guide.low_magnification || "—"}</p>
              </section>
              <section>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Большое увеличение</h3>
                <p className="mt-1 leading-6">{guide.high_magnification || "—"}</p>
              </section>
            </div>

            {Array.isArray(guide.steps) && guide.steps.length ? (
              <section>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Как искать структуры</h3>
                <ol className="mt-2 list-decimal space-y-1 pl-5 leading-6">
                  {guide.steps.map((step, index) => (
                    <li key={index}>{step}</li>
                  ))}
                </ol>
              </section>
            ) : null}

            {Array.isArray(guide.features) && guide.features.length ? (
              <section>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Диагностические признаки</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 leading-6">
                  {guide.features.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {Array.isArray(guide.inclusions) && guide.inclusions.length ? (
              <section>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Включения и структуры</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 leading-6">
                  {guide.inclusions.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {Array.isArray(guide.differential) && guide.differential.length ? (
              <section>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Дифференциальная диагностика</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 leading-6">
                  {guide.differential.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            {Array.isArray(guide.mistakes) && guide.mistakes.length ? (
              <section>
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">Частые ошибки</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 leading-6">
                  {guide.mistakes.map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void addToRepeat()}
                disabled={repeat !== "idle"}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-3 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60"
              >
                <RotateCcw className="h-4 w-4" />
                {repeat === "busy"
                  ? "Добавляю…"
                  : repeat === "saved"
                    ? "В повторении"
                    : repeat === "exists"
                      ? "Уже в колоде"
                      : "В повторение"}
              </button>
              <span className="text-xs text-slate-500">
                Карточка повторения строится по признакам этого препарата.
              </span>
            </div>

            <p className="rounded-xl bg-[var(--status-warn-bg)] px-3 py-2 text-xs leading-5 text-[var(--status-warn-fg)]">
              Не все включения видны при обычной окраске: гид описывает то, что действительно
              определяется на этом препарате при указанном методе.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
