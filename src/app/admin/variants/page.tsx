"use client";

/**
 * «Собрать вариант» (Ф9-12) — три шага на одном экране:
 * предмет → темы (пул) → сколько заданий и вариантов. Перемешивание делает
 * сервер (RPC medbiohim_build_test_variants), клиент только передаёт пул.
 *
 * Рядом — уже собранные варианты с ссылкой на печать (Ф9-14).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Printer, Shuffle } from "lucide-react";
import { adminBuildTestVariants, listQuestionSubjects, listQuestionTopics, listQuestions, listGroups } from "@/lib/api";
import { createTestAssignment } from "@/lib/api/teacher";
import { describeApiError } from "@/lib/errors";
import VariantTopicPicker from "@/components/admin/VariantTopicPicker";
import VariantBuiltList from "@/components/admin/VariantBuiltList";

const SUBJECTS = [
  ["physiology", "Физиология"],
  ["chemistry_organic_physical", "Органическая и физическая химия"],
  ["histology", "Гистология"],
  ["biology", "Биология"],
  ["anatomy", "Анатомия"],
] as const;

type Group = { id: string; title: string; topics: Array<{ id: string; title: string; count: number }> };
type BuiltTest = { id: string; title?: string; variant?: number; question_count?: number };

export default function AdminVariantsPage() {
  const [slug, setSlug] = useState<string>(SUBJECTS[0][0]);
  const [subjectId, setSubjectId] = useState("");
  const [groups, setGroups] = useState<Group[]>([]);
  const [pickedTopics, setPickedTopics] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [perTest, setPerTest] = useState(10);
  const [variants, setVariants] = useState(1);
  const [publish, setPublish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [built, setBuilt] = useState<BuiltTest[]>([]);
  const [classGroups, setClassGroups] = useState<Array<{ id: string; name: string }>>([]);
  const [assignTo, setAssignTo] = useState<Record<string, string>>({});

  // slug → subject_id: темы и пул вопросов привязаны к строке предмета.
  useEffect(() => {
    let cancelled = false;
    listQuestionSubjects().then((result: any) => {
      if (cancelled || !result?.ok) return;
      const row = (result.data?.items || []).find((item: any) => item.subject_slug === slug);
      setSubjectId(String(row?.subject_id || ""));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [slug]);

  useEffect(() => {
    let cancelled = false;
    setGroups([]);
    setPickedTopics([]);
    if (!subjectId) return;
    listQuestionTopics(subjectId).then((result: any) => {
      if (cancelled || !result?.ok) return;
      const list = (result.data?.items || []) as Group[];
      setGroups(list.map((group) => ({
        ...group,
        topics: (group.topics || []).filter((topic) => Number(topic.count || 0) > 0),
      })).filter((group) => group.topics.length > 0));
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [subjectId]);

  useEffect(() => {
    listGroups().then((result: any) => {
      if (!result?.ok) return;
      const items = (result.data?.items || result.data?.groups || []) as Array<{ id: string; name: string }>;
      setClassGroups(items.filter((group) => group?.id));
    }).catch(() => {});
  }, []);

  // Раздача (Ф9-13): назначение на группу; чужой группе тест вернёт 403.
  async function assign(testId: string) {
    const groupId = assignTo[testId];
    if (!groupId) return;
    const result: any = await createTestAssignment({ test_id: testId, group_ids: [groupId] });
    if (!result?.ok) {
      // Черновик раздать нельзя: сервер отказывает «не опубликован». Говорим
      // это словами, иначе выглядит как поломка кнопки.
      const message = describeApiError(result?.error);
      setError(/опубликован/i.test(message)
        ? "Вариант собран как черновик. Чтобы раздать его группе, отметьте «Публиковать сразу» и соберите заново."
        : message);
      return;
    }
    setNote(`Выдано: ${classGroups.find((group) => group.id === groupId)?.name || "группа"}. Студенты этой группы увидят тест, остальные получат 403.`);
  }

  const poolTopics = useMemo(
    () => groups.flatMap((group) => group.topics).filter((topic) => pickedTopics.includes(topic.id)),
    [groups, pickedTopics],
  );

  const toggleTopic = (id: string) => setPickedTopics((prev) => prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]);

  const build = useCallback(async () => {
    if (!subjectId || !poolTopics.length) { setNote("Выберите предмет и хотя бы одну тему."); return; }
    setBusy(true);
    setError(null);
    setNote("");
    try {
      // Пул: по 50 последних вопросов каждой выбранной темы (сервер перемешает).
      const ids = new Set<string>();
      for (const topic of poolTopics) {
        const result: any = await listQuestions({ subject_id: subjectId, topic_id: topic.id, limit: 50, include_answer: 0 });
        for (const item of result?.data?.items || []) ids.add(String(item.id));
      }
      if (ids.size < perTest) {
        setNote(`В выбранных темах нашлось ${ids.size} вопросов — меньше, чем нужно на вариант (${perTest}). Уменьшите количество или добавьте темы.`);
        setBusy(false);
        return;
      }
      const result: any = await adminBuildTestVariants({
        title: title.trim() || `${poolTopics[0].title} — вариант`,
        subject_id: subjectId,
        question_ids: [...ids],
        variants,
        per_test: perTest,
        is_published: publish,
      });
      if (!result?.ok) { setError(describeApiError(result?.error)); return; }
      // RPC отвечает { created: [{id,title,variant,question_count}], variants, questions_per_test }.
      const created: BuiltTest[] = result.data?.created || result.data?.tests || result.data?.items || (Array.isArray(result.data) ? result.data : []);
      setBuilt(created);
      setNote(created.length ? `Собрано вариантов: ${created.length}.` : "Варианты собраны.");
    } catch (err: any) {
      setError(err?.message || "Не удалось собрать варианты");
    } finally {
      setBusy(false);
    }
  }, [subjectId, poolTopics, perTest, variants, title, publish]);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title">Собрать вариант</h1>
          <p className="page-subtitle">Предмет → темы → количество. Перемешивает сервер, лист печати — рядом.</p>
        </div>
        <Link href="/admin" className="inline-flex min-h-[44px] items-center text-indigo-600">← Админка</Link>
      </header>

      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-semibold">Предмет
          <select value={slug} onChange={(event) => setSlug(event.target.value)} className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border)] px-3" aria-label="Предмет">
            {SUBJECTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">Заданий в варианте
          <input type="number" min={1} max={100} value={perTest} onChange={(event) => setPerTest(Number(event.target.value) || 1)} className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border)] px-3" />
        </label>
        <label className="text-sm font-semibold">Вариантов
          <input type="number" min={1} max={20} value={variants} onChange={(event) => setVariants(Number(event.target.value) || 1)} className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border)] px-3" />
        </label>
        <label className="text-sm font-semibold">Название
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Например: Итоговая по пищеварению" className="mt-1 min-h-[44px] w-full rounded-xl border border-[var(--border)] px-3" />
        </label>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={publish} onChange={(event) => setPublish(event.target.checked)} data-testid="publish-variant" />
        Публиковать сразу (студенты увидят в «Тестах»)
      </label>

      <div className="card p-4">
        <p className="text-sm font-semibold">Темы для пула {pickedTopics.length > 0 && <span className="text-slate-500">· выбрано {pickedTopics.length}</span>}</p>
        <VariantTopicPicker groups={groups} picked={pickedTopics} onToggle={toggleTopic} />
      </div>

      {note && <div className="rounded-xl bg-[var(--status-ok-bg)] px-4 py-3 text-sm text-[var(--status-ok-fg)]">{note}</div>}
      {error && <div className="rounded-xl bg-[var(--status-warn-bg)] px-4 py-3 text-sm text-[var(--status-warn-fg)]">{error}</div>}

      <button type="button" onClick={() => void build()} disabled={busy} className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white disabled:opacity-50" data-testid="build-variant">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Shuffle className="h-4 w-4" />} Собрать вариант
      </button>

      <VariantBuiltList
        built={built}
        classGroups={classGroups}
        assignTo={assignTo}
        onPick={(testId, groupId) => setAssignTo((prev) => ({ ...prev, [testId]: groupId }))}
        onAssign={(testId) => void assign(testId)}
      />
    </div>
  );
}
