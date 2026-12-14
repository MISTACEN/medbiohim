"use client";

/**
 * Панель «Контрольные» / «Зачёт» единого раздела «Аттестации».
 *
 * Показывает только работы своего типа: карточки читают тот же
 * `GET /api/v1/attestations`, что и старый список, отдельного API нет.
 * Сервер уже отдаёт опубликованные работы, но тип и доступность проверяем
 * ещё раз на клиенте — панель не должна показывать чужой тип, если фильтр
 * когда-нибудь перестанет применяться на бэкенде.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarClock,
  ClipboardList,
  Clock3,
  FileQuestion,
  ListChecks,
  Lock,
} from "lucide-react";
import { listAttestations } from "@/lib/api";
import type { AttestationStage, AttestationSummary } from "@/types/attestations";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { describeApiError } from "@/lib/errors";

export type AttestationKind = "control" | "credit";

/** Список отдаёт сводку; полный документ со `stages` принимаем, если он придёт. */
type AttestationCard = AttestationSummary & { stages?: AttestationStage[] | null };

const KIND_TEXT: Record<
  AttestationKind,
  { title: string; lead: string; emptyTitle: string; emptyHint: string }
> = {
  control: {
    title: "Контрольные работы",
    lead: "Работы по этапам: что уже открыто, сколько в них вопросов и когда они проходят.",
    emptyTitle: "Контрольные работы ещё не опубликованы",
    emptyHint:
      "Как только преподаватель опубликует работу, она появится здесь. Пока повторите материалы лекций и вопросы к экзамену — они открыты в соседних вкладках.",
  },
  credit: {
    title: "Зачёт",
    lead: "Зачётные работы по предмету: этапы, вопросы и сроки сдачи.",
    emptyTitle: "Зачёт ещё не опубликован",
    emptyHint:
      "Преподаватель пока не открыл зачётную работу. Следите за объявлениями и повторяйте материал по темам — зачёт появится здесь сразу после публикации.",
  },
};

type Availability = "available" | "soon" | "closed";

const AVAILABILITY_TEXT: Record<Availability, string> = {
  available: "Доступно",
  soon: "Скоро",
  closed: "Закрыто",
};

/** Статусы — только токены темы: сырые emerald/amber не проходят гейт F1–F2. */
const AVAILABILITY_STYLE: Record<Availability, { background: string; color: string }> = {
  available: { background: "var(--status-ok-bg)", color: "var(--status-ok-fg)" },
  soon: { background: "var(--status-warn-bg)", color: "var(--status-warn-fg)" },
  closed: { background: "var(--status-neutral-bg)", color: "var(--status-neutral-fg)" },
};

function plural(count: number, forms: [string, string, string]) {
  const value = Math.abs(count) % 100;
  const tail = value % 10;
  if (value > 10 && value < 20) return forms[2];
  if (tail > 1 && tail < 5) return forms[1];
  if (tail === 1) return forms[0];
  return forms[2];
}

function formatWindow(from: string | null | undefined, to: string | null | undefined) {
  const format = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? null
      : date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
  };
  const start = from ? format(from) : null;
  const end = to ? format(to) : null;
  if (start && end) return `${start} — ${end}`;
  if (start) return `с ${start}`;
  if (end) return `до ${end}`;
  return null;
}

function availabilityOf(item: AttestationCard, now: number): Availability {
  const from = item.available_from ? new Date(item.available_from).getTime() : null;
  const to = item.available_to ? new Date(item.available_to).getTime() : null;
  if (from != null && Number.isFinite(from) && from > now) return "soon";
  if (to != null && Number.isFinite(to) && to < now) return "closed";
  return "available";
}

/** Число вопросов: сначала из этапов, иначе — счётчик сводки. */
function questionsCount(item: AttestationCard) {
  if (Array.isArray(item.stages) && item.stages.length) {
    const fromStages = item.stages.reduce((sum, stage) => {
      if (typeof stage.question_count === "number") return sum + stage.question_count;
      return sum + (Array.isArray(stage.items) ? stage.items.length : 0);
    }, 0);
    if (fromStages > 0) return fromStages;
  }
  return Number(item.items_count) || 0;
}

function stagesCount(item: AttestationCard) {
  if (Array.isArray(item.stages) && item.stages.length) return item.stages.length;
  return Number(item.stages_count) || 0;
}

function CardBody({ item, availability }: { item: AttestationCard; availability: Availability }) {
  const stages = stagesCount(item);
  const questions = questionsCount(item);
  const window = formatWindow(item.available_from, item.available_to);

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--muted)]">
            {item.type === "credit" ? "Зачёт" : "Контрольная"}
          </span>
          <h3 className="mt-1.5 font-serif text-lg font-semibold leading-6 text-[var(--text)]">{item.title}</h3>
        </div>
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
          style={AVAILABILITY_STYLE[availability]}
        >
          {availability === "available" && <ArrowUpRight className="h-3 w-3" />}
          {availability === "soon" && <Clock3 className="h-3 w-3" />}
          {availability === "closed" && <Lock className="h-3 w-3" />}
          {AVAILABILITY_TEXT[availability]}
        </span>
      </div>

      {item.description && (
        <p className="mt-2 line-clamp-2 text-[13px] leading-6 text-[var(--muted)]">{item.description}</p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-dashed border-[var(--border)] pt-3 text-[11px] font-semibold text-[var(--muted)]">
        <span className="inline-flex items-center gap-1">
          <ClipboardList className="h-3.5 w-3.5" /> {stages} {plural(stages, ["этап", "этапа", "этапов"])}
        </span>
        <span className="inline-flex items-center gap-1">
          <FileQuestion className="h-3.5 w-3.5" /> {questions} {plural(questions, ["вопрос", "вопроса", "вопросов"])}
        </span>
        {item.course_number != null && (
          <span className="inline-flex items-center gap-1">
            <ListChecks className="h-3.5 w-3.5" /> {item.course_number} курс
          </span>
        )}
      </div>

      {window && (
        <div className="mt-2 inline-flex items-center gap-1 text-[11px] text-[var(--muted)]">
          <CalendarClock className="h-3.5 w-3.5" /> {window}
        </div>
      )}

      <div className="mt-3 flex min-h-11 items-center justify-between">
        <span className="text-xs font-semibold text-[var(--muted)]">
          {availability === "available"
            ? "Открыть работу →"
            : availability === "soon"
              ? "Откроется позже"
              : "Приём закрыт"}
        </span>
      </div>
    </>
  );
}

export default function AttestationKindPanel({
  subjectSlug,
  subjectName,
  type,
}: {
  subjectSlug: string;
  subjectName?: string | null;
  type: AttestationKind;
}) {
  const [items, setItems] = useState<AttestationCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const copy = KIND_TEXT[type];

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    listAttestations(subjectSlug, type).then((result) => {
      if (!alive) return;
      setLoading(false);
      if (!result.ok) {
        setError(
          result.error.code === "ROUTE_NOT_IMPLEMENTED"
            ? "Раздел аттестаций ещё не подключён. Загляните позже."
            : describeApiError(result.error),
        );
        return;
      }
      const list = Array.isArray(result.data?.items) ? (result.data.items as AttestationCard[]) : [];
      setItems(list.filter((item) => item && item.type === type));
    });
    return () => {
      alive = false;
    };
  }, [subjectSlug, type, reloadKey]);

  const now = Date.now();

  return (
    <section className="space-y-4" aria-labelledby={`attestation-kind-${type}`}>
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
          <ClipboardList className="h-4 w-4" /> Аттестации
        </div>
        <h2 id={`attestation-kind-${type}`} className="mt-1.5 font-serif text-xl font-semibold">
          {copy.title}
          {subjectName ? <span className="text-[var(--muted)]"> · {subjectName}</span> : null}
        </h2>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">{copy.lead}</p>
      </div>

      {loading && (
        <div className="grid gap-3" role="status" aria-label="Загрузка работ">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="h-44 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--card)]"
            />
          ))}
        </div>
      )}

      {!loading && error && (
        <ErrorState
          title={type === "control" ? "Контрольные работы не загрузились" : "Зачёт не загрузился"}
          message={error}
          retry={() => setReloadKey((key) => key + 1)}
        />
      )}

      {!loading && !error && items.length === 0 && (
        <EmptyState icon={ClipboardList} title={copy.emptyTitle} description={copy.emptyHint} />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {items.map((item) => {
            const availability = availabilityOf(item, now);
            const href = `/subjects/${encodeURIComponent(item.subject_slug || subjectSlug)}/attestations/${encodeURIComponent(item.slug)}`;
            const cardClass =
              "relative flex min-h-11 flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5";
            if (availability !== "available") {
              return (
                <article key={`${item.subject_slug}-${item.slug}`} className={cardClass}>
                  <CardBody item={item} availability={availability} />
                </article>
              );
            }
            return (
              <Link
                key={`${item.subject_slug}-${item.slug}`}
                href={href}
                className={`${cardClass} group transition hover:-translate-y-0.5 hover:border-[var(--border)] hover:shadow-[0_24px_48px_-32px_rgba(15,23,42,0.4)]`}
              >
                <CardBody item={item} availability={availability} />
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

export { AttestationKindPanel };
