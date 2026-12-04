"use client";

import { useCallback, useEffect, useState } from "react";
import {
  adminCreateHomework, adminDeleteCommunity, adminDeleteHomework,
  adminListCommunity, adminListHomeworks, adminUpdateCommunity,
  listGroups, listSubjects, api,
} from "@/lib/api";
import { MaterialsPanel } from "@/components/admin/MaterialsPanel";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { describeApiError } from "@/lib/errors";

type Props = { onMessage?: (message: string, error?: boolean) => void };
type AdminRow = Record<string, any>;

export function AdminMissingTools({ onMessage }: Props) {
  const { confirm, dialog } = useConfirm();
  const [section, setSection] = useState<"homework" | "materials" | "community">("homework");
  const [homeworks, setHomeworks] = useState<AdminRow[]>([]);
  const [posts, setPosts] = useState<AdminRow[]>([]);
  const [groups, setGroups] = useState<AdminRow[]>([]);
  const [subjects, setSubjects] = useState<AdminRow[]>([]);
  const [title, setTitle] = useState(""); const [description, setDescription] = useState("");
  const [subjectId, setSubjectId] = useState(""); const [groupId, setGroupId] = useState(""); const [dueAt, setDueAt] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async (kind = section) => {
    if (kind === "homework") { const r = await adminListHomeworks(); if (r.ok) setHomeworks(r.data.items || []); }
    if (kind === "community") { const r = await adminListCommunity(); if (r.ok) setPosts(r.data.items || []); }
  }, [section]);
  useEffect(() => { void reload(section); void (async()=>{ const [g,s]=await Promise.all([listGroups(),listSubjects()]); if(g.ok)setGroups(g.data.items as AdminRow[]); if(s.ok)setSubjects(s.data.items as AdminRow[]); })(); }, [section, reload]);

  async function createHomework() {
    if (!title.trim()) return onMessage?.("Укажите название ДЗ", true); setBusy(true);
    const r=await adminCreateHomework({title:title.trim(),description,subject_id:subjectId||undefined,group_id:groupId||undefined,due_at:dueAt||undefined}); setBusy(false);
    if(!r.ok)return onMessage?.(describeApiError(r.error),true); setTitle("");setDescription("");setDueAt("");await reload("homework");onMessage?.("Домашнее задание создано");
  }
  async function moderate(id:string,patch:Record<string,unknown>){const r=await adminUpdateCommunity(id,patch);if(!r.ok)return onMessage?.(describeApiError(r.error),true);await reload("community");onMessage?.("Пост обновлён");}

  return <div className="card space-y-5">
    <div><h2 className="text-lg font-semibold">ДЗ, файлы и сообщество</h2><p className="text-sm text-slate-500">Проверка заданий, загрузка материалов и модерация — без JSON и SQL.</p></div>
    <div className="flex flex-wrap gap-2">{([['homework','ДЗ и проверка'],['materials','Материалы'],['community','Сообщество']] as const).map(([id,label])=><button key={id} type="button" aria-pressed={section===id} onClick={()=>setSection(id)} className={section===id?"rounded-full bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white":"rounded-full border px-3 py-1.5 text-xs"}>{label}</button>)}</div>

    {section==="homework"&&<div className="space-y-4">
      <div className="grid gap-2 md:grid-cols-2">
        <label htmlFor="admin-hw-title" className="sr-only">Название домашнего задания</label>
        <input id="admin-hw-title" value={title} onChange={e=>setTitle(e.target.value)} placeholder="Название ДЗ" className="rounded-xl border px-3 py-2 text-sm"/>
        <label htmlFor="admin-hw-due" className="sr-only">Срок сдачи</label>
        <input id="admin-hw-due" type="datetime-local" value={dueAt} onChange={e=>setDueAt(e.target.value)} className="rounded-xl border px-3 py-2 text-sm"/>
        <label htmlFor="admin-hw-subject" className="sr-only">Предмет</label>
        <select id="admin-hw-subject" value={subjectId} onChange={e=>setSubjectId(e.target.value)} className="rounded-xl border px-3 py-2 text-sm"><option value="">Предмет — любой</option>{subjects.map(s=><option key={String(s.id)} value={String(s.id)}>{String(s.name)}</option>)}</select>
        <label htmlFor="admin-hw-group" className="sr-only">Группа</label>
        <select id="admin-hw-group" value={groupId} onChange={e=>setGroupId(e.target.value)} className="rounded-xl border px-3 py-2 text-sm"><option value="">Группа — все</option>{groups.map(g=><option key={String(g.id)} value={String(g.id)}>{String(g.name||g.code)}</option>)}</select>
      </div>
      <label htmlFor="admin-hw-description" className="sr-only">Условие и описание задания</label>
      <textarea id="admin-hw-description" value={description} onChange={e=>setDescription(e.target.value)} rows={3} placeholder="Условие / описание" className="w-full rounded-xl border px-3 py-2 text-sm"/>
      <button type="button" disabled={busy} onClick={createHomework} className="btn-primary">Создать ДЗ</button>
      <div className="space-y-2">{homeworks.map((h,i)=><div key={String(h.id||i)} className="rounded-xl border p-3"><div className="flex items-start justify-between gap-3"><div><div className="font-medium">{String(h.title)}</div><div className="text-xs text-slate-500">{String(h.subject_name||"Без предмета")} · {String(h.group_name||"Все группы")}</div></div><button type="button" className="text-xs text-[var(--status-critical-fg)]" aria-label={`Удалить задание «${String(h.title)}»`} onClick={async()=>{const agreed=await confirm({title:"Удалить задание?",description:"Студенты больше не увидят его в расписании.",confirmLabel:"Удалить",danger:true});if(!agreed)return;const r=await adminDeleteHomework(String(h.id));if(!r.ok)return onMessage?.(describeApiError(r.error),true);await reload("homework");onMessage?.("Задание удалено")}}>Удалить</button></div>
      {h.submission_id&&<div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm"><b>{String(h.student_name||h.student_email||"Студент")}</b> · {String(h.submission_status||"submitted")} {h.grade!=null?`· оценка ${String(h.grade)}`:""}<p className="mt-1 whitespace-pre-wrap">{String(h.text_answer||"")}</p><GradeBox id={String(h.submission_id)} onDone={()=>reload("homework")} onMessage={onMessage}/></div>}</div>)}{homeworks.length===0&&<div className="text-sm text-slate-500">ДЗ пока нет.</div>}</div>
    </div>}

    {section==="materials"&&<MaterialsPanel onMessage={onMessage}/>}

    {section==="community"&&<div className="space-y-3">{posts.map((p,i)=><div key={String(p.id||i)} className={`rounded-xl border p-3 ${p.hidden?"opacity-50":""}`}><div className="flex items-start justify-between gap-3"><div><div className="font-medium">{String(p.title)}</div><div className="text-xs text-slate-500">{String(p.author_name||"Студент")} {p.pinned?"· закреплено":""}</div></div><button type="button" className="text-xs text-[var(--status-critical-fg)]" aria-label={`Удалить публикацию «${String(p.title)}»`} onClick={async()=>{const agreed=await confirm({title:"Удалить публикацию?",description:"Пост и его обсуждение исчезнут из сообщества.",confirmLabel:"Удалить",danger:true});if(!agreed)return;const r=await adminDeleteCommunity(String(p.id));if(!r.ok)return onMessage?.(describeApiError(r.error),true);await reload("community");onMessage?.("Публикация удалена")}}>Удалить</button></div><p className="mt-2 text-sm whitespace-pre-wrap">{String(p.body)}</p><div className="mt-3 flex gap-2"><button type="button" disabled title="В текущей схеме community_posts нет поля закрепления" className="rounded-lg border px-3 py-1 text-xs opacity-50 cursor-not-allowed">Закрепление недоступно</button><button type="button" className="rounded-lg border px-3 py-1 text-xs" onClick={()=>moderate(String(p.id),{hidden:!Boolean(p.hidden)})}>{p.hidden?"Показать":"Скрыть"}</button></div></div>)}{posts.length===0&&<div className="text-sm text-slate-500">Публикаций пока нет.</div>}</div>}
    {dialog}
  </div>;
}

function GradeBox({id,onDone,onMessage}:{id:string;onDone:()=>void;onMessage?:Props['onMessage']}){const[g,setG]=useState("");const[c,setC]=useState("");const[b,setB]=useState(false);async function save(){if(!g)return onMessage?.("Укажите оценку",true);setB(true);const r=await api(`/submissions/${id}/grade`,{method:"POST",body:JSON.stringify({grade:Number(g),comment:c})});setB(false);if(!r.ok)return onMessage?.(describeApiError(r.error),true);onDone();onMessage?.("Работа оценена")}return <div className="mt-2 flex flex-wrap gap-2"><label htmlFor={`grade-${id}`} className="sr-only">Оценка за работу</label><input id={`grade-${id}`} type="number" min="0" max="100" step="0.1" value={g} onChange={e=>setG(e.target.value)} placeholder="Оценка" className="w-24 rounded border px-2 py-1 text-xs"/><label htmlFor={`grade-comment-${id}`} className="sr-only">Комментарий к оценке</label><input id={`grade-comment-${id}`} value={c} onChange={e=>setC(e.target.value)} placeholder="Комментарий" className="min-w-48 flex-1 rounded border px-2 py-1 text-xs"/><button type="button" disabled={b} onClick={save} className="rounded-lg bg-blue-600 px-3 py-1 text-xs text-white">Проверить</button></div>}
