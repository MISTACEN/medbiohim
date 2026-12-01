"use client";

/**
 * «Полный проход» в этапе самопроверки КР: все вопросы банка вместо случайных
 * тридцати.
 *
 * Раньше единственный вход в тест КР вёл на `?mode=solve&count=30`: студент
 * видел случайный срез и не мог закрыть тему целиком. Блок даёт два входа —
 * полный проход (`count=all`, навигация по темам в раннере) и быстрый срез
 * (`count=30`, как было).
 *
 * Сколько вопросов и тем, знает сервер: он присылает `question_count` /
 * `topic_count` либо `groups`/`topics` у этапа. Пока этих полей нет, блок сам
 * читает состав теста через `getTest` — и молчит, если у этапа нет `test_id`.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, BookOpenCheck, Layers, ListChecks } from "lucide-react";

import { getTest } from "@/lib/api";
import { groupQuestionsByTopic } from "@/lib/question-topics";
import type { AttestationStage, AttestationStageTopic } from "@/types/attestations";

/** Быстрый срез остаётся прежним: случайные 30 вопросов. */
export const QUICK_SLICE = 30;

/** Тест банка, к которому привязан этап: сервер может отдать по-разному. */
export function stageTestId(stage: AttestationStage): string {
  const direct = stage?.test_id ?? stage?.test?.id;
  return typeof direct === "string" ? direct.trim() : "";
}

function stageTopicList(stage: AttestationStage): AttestationStageTopic[] {
  const raw = stage?.groups ?? stage?.topics;
  return Array.isArray(raw) ? raw : [];
}

function positiveCount(value: unknown): number | null {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : null;
}

/** Размер темы: сервер шлёт счётчик или сами id вопросов. */
function topicSize(topic: AttestationStageTopic | null | undefined): number {
  return positiveCount(topic?.question_count)
    ?? positiveCount(topic?.count)
    ?? (Array.isArray(topic?.question_ids) ? topic.question_ids.length : 0);
}

/** Вопросы и темы этапа: из полей сервера, а если их нет — null (дочитаем). */
export function stageTotals(stage: AttestationStage): { total: number | null; topics: number | null } {
  const list = stageTopicList(stage);
  const counted = list.reduce((sum, topic) => sum + topicSize(topic), 0);
  return {
    total: positiveCount(stage?.question_count)
      ?? positiveCount(stage?.test?.question_count)
      ?? (counted > 0 ? counted : null),
    topics: positiveCount(stage?.topic_count)
      ?? positiveCount(stage?.test?.topic_count)
      ?? (list.length > 0 ? list.length : null),
  };
}

const PLURAL = new Intl.PluralRules("ru-RU");
function plural(count: number, one: string, few: string, many: string) {
  const rule = PLURAL.select(count);
  return rule === "one" ? one : rule === "few" ? few : many;
}

export function fullPassHref(testId: string, topicKeys?: string[] | null) {
  // scope=bank: сервер берёт опубликованный банк предмета теста, а не только
  // вопросы одного теста (иначе максимум — 98 вопросов из 1816).
  // topics=1.1,1.2 сужает банк до тем контрольной — это и есть собирательный
  // тест по теме КР; без тем получается проход по всему предмету.
  const base = `/tests/preparation/${encodeURIComponent(testId)}?mode=prepare&count=all&scope=bank`;
  const keys = (topicKeys || []).map((key) => String(key).trim()).filter(Boolean);
  return keys.length ? `${base}&topics=${encodeURIComponent(keys.join(","))}` : base;
}

export function quickSliceHref(testId: string) {
  return `/tests/preparation/${encodeURIComponent(testId)}?mode=prepare&count=${QUICK_SLICE}`;
}

export function FullPassBlock({
  stage,
  fallbackTestId,
  fallbackTopicKeys,
}: {
  stage: AttestationStage;
  /** Тест всей аттестации: этап может его не задавать, тогда берём общий. */
  fallbackTestId?: string | null;
  /** Темы контрольной: этап может не задавать свои, берём общие для КР. */
  fallbackTopicKeys?: string[] | null;
}) {
  // Без теста банка полный проход запускать не из чего — блок не нужен.
  const testId = stageTestId(stage) || String(fallbackTestId ?? "").trim();
  if (!testId) return null;
  const topicKeys = (stage.topic_keys?.length ? stage.topic_keys : fallbackTopicKeys) || [];
  return <FullPassCard stage={stage} testId={testId} topicKeys={topicKeys} />;
}

function FullPassCard({ stage, testId, topicKeys }: { stage: AttestationStage; testId: string; topicKeys: string[] }) {
  const server = stageTotals(stage);
  const [fetched, setFetched] = useState<{ total: number; topics: number } | null>(null);

  useEffect(() => {
    if (server.total != null && server.topics != null) return;
    let alive = true;
    void (async () => {
      const response: any = await getTest(testId);
      if (!alive || !response?.ok) return;
      const questions = Array.isArray(response.data?.questions) ? response.data.questions : [];
      setFetched({ total: questions.length, topics: groupQuestionsByTopic(questions).length });
    })();
    return () => {
      alive = false;
    };
  }, [testId, server.total, server.topics]);

  const total = server.total ?? fetched?.total ?? null;
  const topics = server.topics ?? fetched?.topics ?? null;
  const empty = total === 0;

  return (
    <section
      aria-label={topicKeys.length ? "Собирательный тест по темам контрольной" : "Полный проход по банку предмета"}
      className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50/80 via-[var(--card)] to-[var(--card)] p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-indigo-600">
            <BookOpenCheck className="h-3.5 w-3.5" /> Полный проход
          </div>
          <h3 className="mt-1 text-[15px] font-semibold leading-6 text-[var(--text)]">
            {topicKeys.length ? "Собирательный тест по темам контрольной" : "Весь банк предмета — по темам и с прогрессом"}
          </h3>
          <p className="mt-1 max-w-xl text-xs leading-5 text-slate-500">
            {topicKeys.length
              ? `Только вопросы банка по темам этой работы (${topicKeys.join(", ")}): всё, что к ней относится, и ничего из соседних тем. Порядок — по темам, прогресс сохраняется.`
              : "Все опубликованные вопросы предмета, без привязки к одному тесту: видно, в какой теме вы сейчас и сколько осталось."}
          </p>
        </div>

        <div className="flex shrink-0 gap-2">
          <div className="rounded-xl bg-[var(--card)] px-3 py-2 text-center ring-1 ring-indigo-100">
            <div className="font-mono text-lg font-bold leading-none text-[var(--text)]">{total ?? "—"}</div>
            <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {plural(total ?? 0, "вопрос", "вопроса", "вопросов")}
            </div>
          </div>
          <div className="rounded-xl bg-[var(--card)] px-3 py-2 text-center ring-1 ring-indigo-100">
            <div className="font-mono text-lg font-bold leading-none text-[var(--text)]">{topics ?? "—"}</div>
            <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {plural(topics ?? 0, "тема", "темы", "тем")}
            </div>
          </div>
        </div>
      </div>

      {empty ? (
        <p className="mt-3 rounded-xl bg-[var(--status-warn-bg)] px-3 py-2 text-xs font-semibold text-[var(--status-warn-fg)]">
          В банке пока нет опубликованных вопросов — полный проход начнётся, когда они появятся.
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link
          href={fullPassHref(testId, topicKeys)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-indigo-700"
        >
          <Layers className="h-4 w-4" />
          {topicKeys.length ? "Пройти тест по темам КР" : "Пройти весь банк предмета"}{total != null ? ` (${total})` : ""}
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          href={quickSliceHref(testId)}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-2 text-sm font-semibold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700"
        >
          <ListChecks className="h-4 w-4" /> Быстрый срез · {QUICK_SLICE}
        </Link>
      </div>
    </section>
  );
}
