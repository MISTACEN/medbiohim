"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Plus, Save, Trash2, Ticket, Database } from "lucide-react";
import {
  adminCreateQuestion,
  adminDeleteQuestion,
  adminUpdateQuestion,
  type BankQuestion,
} from "@/lib/api";
import { useTickets } from "./useTickets";
import { DataTable, useConfirm, type DataTableColumn } from "@/components/ui";
import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { describeApiError } from "@/lib/errors";

const SUBJECTS = [
  ["biology", "Биология"],
  ["chemistry_organic_physical", "Органическая и физическая химия"],
  ["inorganic_chemistry", "Неорганическая химия"],
  // physics-контейнер остаётся активным (22 общих вопроса), этап 2 добавил
  // отдельные дисциплины оптика и механика, электричество.
  ["physics", "Физика"],
  ["optics", "Оптика, атомная физика"],
  ["mechanics_electricity", "Механика, электричество"],
  ["history", "История России"],
  ["математический_анализ", "Математический анализ"],
  ["physiology", "Физиология"],
] as const;

type EditState = Partial<BankQuestion>;

export default function AdminQuestionsPage() {
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [subjectSlug, setSubjectSlug] = useState("");
  const [edit, setEdit] = useState<EditState | null>(null);
  const { items, total, banks, loading, loadingMore, note, setNote, reload, loadMore } = useTickets(q, subjectSlug);
  const { confirm, dialog } = useConfirm();

  const selectedSubject = useMemo(() => SUBJECTS.find(([slug]) => slug === subjectSlug)?.[1] || "", [subjectSlug]);
  const slugForBank = (subject: string) => SUBJECTS.find(([, name]) => name === subject)?.[0] || "";

  async function save() {
    if (!edit?.text?.trim()) { setNote("Текст билета обязателен"); return; }
    setBusy(true);
    const payload = {
      text: edit.text.trim(),
      subject: selectedSubject || edit.subject || "Биология",
      subject_slug: subjectSlug || edit.subject_slug || "biology",
      topic: edit.topic || "",
      kind: "ticket",
      type: "open",
      answer: edit.answer || "",
      is_published: true,
    };
    const res = edit.id ? await adminUpdateQuestion(edit.id, payload) : await adminCreateQuestion(payload);
    setBusy(false);
    if (!res.ok) { setNote(describeApiError(res.error)); return; }
    setEdit(null);
    await reload();
  }

  const columns: Array<DataTableColumn<BankQuestion>> = [
    {
      key: "text",
      header: "Билет",
      sortValue: (item) => String(item.text || ""),
      render: (item) => <div className="max-w-[46rem] leading-6" title={item.text}>{item.text}</div>,
    },
    {
      key: "subject",
      header: "Предмет",
      sortValue: (item) => String(item.subject || ""),
      render: (item) => <span className="text-xs text-slate-600">{item.subject || "—"}</span>,
    },
    {
      key: "topic",
      header: "Тема",
      sortValue: (item) => String(item.topic || ""),
      render: (item) => <span className="text-xs text-slate-500">{item.topic || "—"}</span>,
    },
    {
      key: "actions",
      header: "Действия",
      align: "right",
      render: (item) => (
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-semibold" onClick={() => setEdit(item)}>Изменить</button>
          <button type="button" aria-label={`Удалить билет «${item.text.slice(0, 40)}»`} className="rounded-xl bg-[var(--status-critical-bg)] px-2.5 py-1.5 text-xs text-[var(--status-critical-fg)]" onClick={() => void remove(item.id)}><Trash2 className="h-3.5 w-3.5" /></button>
        </div>
      ),
    },
  ];

  async function remove(id: string) {
    const agreed = await confirm({
      title: "Удалить экзаменационный билет?",
      description: "Билет исчезнет из подготовки и банка. Восстановить его можно только из журнала версий.",
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!agreed) return;
    const res = await adminDeleteQuestion(id);
    if (!res.ok) setNote(describeApiError(res.error)); else await reload();
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin" className="inline-flex min-h-[44px] items-center text-sm text-primary">← CMS</Link>
          <div className="mt-2 flex items-center gap-2"><Ticket className="h-6 w-6" style={{ color: "var(--primary)" }} /><h1 className="page-title">Экзаменационные билеты</h1></div>
          <p className="page-subtitle">Общий банк билетов · хранится в базе и сразу виден студентам</p>
        </div>
        <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => { setSubjectSlug(subjectSlug || "biology"); setEdit({ text: "", answer: "", topic: "", subject: selectedSubject || "Биология", subject_slug: subjectSlug || "biology", kind: "ticket", type: "open" }); }}><Plus className="h-4 w-4" /> Новый билет</button>
      </header>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="card"><div className="text-xs uppercase tracking-wide text-slate-400">В БД</div><div className="mt-1 text-2xl font-bold">{total}</div><div className="text-xs text-slate-500">в текущем фильтре</div></div>
        <div className="card"><div className="text-xs uppercase tracking-wide text-slate-400">Банки</div><div className="mt-1 text-2xl font-bold">{banks.length}</div><div className="text-xs text-slate-500">по учебным дисциплинам</div></div>
        <div className="card md:col-span-2"><div className="flex items-center gap-2 text-sm font-semibold"><Database className="h-4 w-4" /> Единая база билетов</div><p className="mt-1 text-xs text-slate-500">Все билеты сохраняются в общей базе данных: изменения сразу видны студентам. Локальные файлы не используются как источник данных.</p></div>
      </div>

      <section className="card space-y-4">
        <div className="flex flex-wrap gap-2">
          <input className="min-w-64 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Поиск по билету…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="rounded-xl border border-slate-200 px-3 py-2 text-sm" value={subjectSlug} onChange={(e) => setSubjectSlug(e.target.value)}><option value="">Все предметы</option>{SUBJECTS.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}</select>
          <button type="button" className="rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold" onClick={reload}>Обновить</button>
        </div>
        <div className="flex flex-wrap gap-2">{banks.map((bank) => <button key={bank.id} type="button" className="rounded-full border px-3 py-1.5 text-xs font-semibold hover:bg-slate-50" onClick={() => setSubjectSlug(slugForBank(bank.subject))}>{bank.subject} · {bank.count}</button>)}</div>
      </section>

      {note && <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-3 text-sm text-[var(--status-warn-fg)]">{note}</div>}
      {edit && <section className="card space-y-3 p-5"><div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold">{edit.id ? "Редактирование билета" : "Новый экзаменационный билет"}</h2><p className="text-xs text-slate-500">kind=ticket · for_exam=true · for_ticket=true</p></div><span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">Общая база</span></div><div className="grid gap-3 md:grid-cols-2"><select className="rounded-xl border px-3 py-2 text-sm" value={edit.subject_slug || subjectSlug} onChange={(e) => { const slug = e.target.value; setEdit({ ...edit, subject_slug: slug, subject: SUBJECTS.find(([s]) => s === slug)?.[1] || "" }); setSubjectSlug(slug); }}>{SUBJECTS.map(([slug, name]) => <option key={slug} value={slug}>{name}</option>)}</select><input className="rounded-xl border px-3 py-2 text-sm" placeholder="Тема" value={edit.topic || ""} onChange={(e) => setEdit({ ...edit, topic: e.target.value })} /></div><textarea className="min-h-[120px] w-full rounded-xl border px-3 py-2 text-sm" placeholder="Формулировка вопроса" value={edit.text || ""} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />{edit.text ? <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600"><ChemRichText text={edit.text} /></div> : null}<textarea className="min-h-[100px] w-full rounded-xl border px-3 py-2 text-sm" placeholder="Эталонный ответ (виден в режиме подготовки)" value={edit.answer || ""} onChange={(e) => setEdit({ ...edit, answer: e.target.value })} />{edit.answer ? <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600"><ChemRichText text={edit.answer} /></div> : null}<div className="flex gap-2"><button type="button" disabled={busy} className="btn-primary inline-flex items-center gap-2 text-sm" onClick={save}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Сохранить</button><button type="button" className="rounded-xl bg-slate-100 px-4 py-2 text-sm" onClick={() => setEdit(null)}>Отмена</button></div></section>}
      {/* Поиск и листание уже серверные: поле выше шлёт `q` в API, кнопка
          «Загрузить ещё» листает offset. Второй поиск и вторая пагинация
          внутри таблицы только сбивали с толку (B-034). */}
      <DataTable
        rows={items}
        columns={columns}
        rowKey={(item) => item.id}
        loading={loading}
        empty="Билетов нет"
        caption="Экзаменационные билеты"
        paginate={false}
        initialSort={{ key: "subject", dir: "asc" }}
      />
      {items.length < total && (
        <button
          type="button"
          disabled={loadingMore}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-2 text-sm font-semibold"
          onClick={loadMore}
        >
          {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Загрузить ещё · показано {items.length} из {total}
        </button>
      )}
      {dialog}
    </div>
  );
}
