"use client";

import { Check, ClipboardList, Loader2, Lock, Send, Settings2, Users, X } from "lucide-react";

import type { GroupManageView } from "./useGroupManage";

const EMPTY_STATE = "rounded-xl border border-dashed border-[var(--border)] p-5 text-center text-sm text-slate-500";

/** Параметры группы: семестр, поток и запрос администратору на курс/год. */
export function GroupSettingsPanel({ gm }: { gm: GroupManageView }) {
  const requestValueLabel = gm.request.kind === "course_change" ? "Новый курс" : "Новый год поступления";
  return (
    <section className="card space-y-3 p-4" aria-labelledby="group-settings-title">
      <h2 id="group-settings-title" className="flex items-center gap-2 font-bold"><Settings2 className="h-4 w-4" />Параметры группы</h2>
      <div className="grid gap-2 sm:grid-cols-3">
        <label htmlFor="group-semester" className="text-sm"><span className="mb-1 block text-xs font-semibold text-slate-500">Семестр</span>
          <input id="group-semester" value={gm.groupForm.semester} onChange={(event) => gm.setGroupForm({ ...gm.groupForm, semester: event.target.value })} inputMode="numeric" className="w-full rounded-xl border border-[var(--border)] px-3 py-2" />
        </label>
        <label htmlFor="group-stream" className="text-sm"><span className="mb-1 block text-xs font-semibold text-slate-500">Поток (в пределах курса)</span>
          <input id="group-stream" value={gm.groupForm.stream} onChange={(event) => gm.setGroupForm({ ...gm.groupForm, stream: event.target.value })} className="w-full rounded-xl border border-[var(--border)] px-3 py-2" />
        </label>
        <div className="flex items-end"><button type="button" onClick={() => void gm.saveGroup()} disabled={gm.busy === "group"} className="btn-primary inline-flex items-center gap-2 text-sm">{gm.busy === "group" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}Сохранить параметры</button></div>
      </div>
      <p className="flex items-center gap-1.5 rounded-xl bg-slate-50 p-2 text-xs text-slate-500"><Lock className="h-3.5 w-3.5" />Курс {gm.data.group.course_number ?? "—"} и год поступления {gm.data.group.admission_year ?? "—"} меняет только администратор по запросу.</p>
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-[var(--border)] p-3">
        <label htmlFor="admin-request-kind" className="text-sm"><span className="mb-1 block text-xs font-semibold text-slate-500">Запрос администратору</span>
          <select id="admin-request-kind" value={gm.request.kind} onChange={(event) => gm.setRequest({ ...gm.request, kind: event.target.value })} className="rounded-xl border border-[var(--border)] px-3 py-2">
            <option value="course_change">Сменить курс</option>
            <option value="admission_year_change">Сменить год поступления</option>
          </select>
        </label>
        <label htmlFor="admin-request-value" className="text-sm">
          <span className="sr-only">{requestValueLabel}</span>
          <input id="admin-request-value" value={gm.request.value} onChange={(event) => gm.setRequest({ ...gm.request, value: event.target.value })} inputMode="numeric" placeholder={requestValueLabel} aria-label={requestValueLabel} className="w-32 rounded-xl border border-[var(--border)] px-3 py-2 text-sm" />
        </label>
        <label htmlFor="admin-request-reason" className="min-w-[160px] flex-1 text-sm">
          <span className="sr-only">Причина запроса</span>
          <input id="admin-request-reason" value={gm.request.reason} onChange={(event) => gm.setRequest({ ...gm.request, reason: event.target.value })} placeholder="Причина" className="w-full rounded-xl border border-[var(--border)] px-3 py-2 text-sm" />
        </label>
        <button type="button" onClick={() => void gm.sendRequest()} disabled={gm.busy === "request"} className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-sm font-semibold"><Send className="h-4 w-4" />Отправить запрос</button>
      </div>
    </section>
  );
}

/** Состав группы: подгруппы и «заморозка» курса для академа/второгодничества. */
export function GroupMembersPanel({ gm }: { gm: GroupManageView }) {
  const members = gm.data.members || [];
  return (
    <section className="card p-4" aria-labelledby="group-members-title">
      <h2 id="group-members-title" className="mb-3 flex items-center gap-2 font-bold"><Users className="h-4 w-4" />Состав и подгруппы ({members.length})</h2>
      {members.length === 0 ? (
        <p className={EMPTY_STATE}>В группе пока нет студентов. Подтверждённые заявки и приглашённые студенты появятся здесь.</p>
      ) : (
        <div className="space-y-2">
          {members.map((member: any) => {
            const subgroupId = `subgroup-${member.user_id}`;
            const frozen = member.course_source === "override";
            const freezeLabel = frozen ? "Разморозить доступ" : "Заморозить доступ";
            return (
              <div key={member.user_id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] p-2 text-sm">
                <div className="min-w-0 flex-1">
                  <b className="block truncate">{member.name}</b>
                  <span className="text-[11px] text-slate-500">{member.role_in_group === "starosta" ? "староста" : member.email || "студент"} · курс {member.course_number ?? "—"}{frozen ? " (заморожен)" : ""}</span>
                </div>
                <label htmlFor={subgroupId} className="sr-only">Подгруппа: {member.name}</label>
                <input id={subgroupId} value={gm.subgroups[member.user_id] ?? ""} onChange={(event) => gm.setSubgroups((current) => ({ ...current, [member.user_id]: event.target.value }))} placeholder="Подгруппа" className="w-28 rounded-lg border border-[var(--border)] px-2 py-1 text-xs" />
                <button type="button" onClick={() => void gm.saveSubgroup(member.user_id)} disabled={gm.busy === member.user_id} aria-label={`Сохранить подгруппу: ${member.name}`} className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold">Сохранить</button>
                <button type="button" onClick={() => void gm.toggleCourseFreeze(member)} disabled={gm.courseBusy === member.user_id} aria-label={`${freezeLabel}: ${member.name}`} title="Академотпуск или второгодничество: курс перестанет пересчитываться 1 сентября" className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold disabled:opacity-50">{gm.courseBusy === member.user_id ? "…" : freezeLabel}</button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Заявки на вступление в группу этой группы (внутри кабинета старосты). */
export function GroupJoinRequestsPanel({ gm }: { gm: GroupManageView }) {
  const joins = gm.data.join_requests || [];
  return (
    <section className="card p-4" aria-labelledby="group-joins-title">
      <h2 id="group-joins-title" className="mb-3 flex items-center gap-2 font-bold"><ClipboardList className="h-4 w-4" />Заявки на вступление ({joins.length})</h2>
      {joins.length === 0 ? <p className={EMPTY_STATE}>Новых заявок нет. Когда студент попросится в группу, заявка появится здесь.</p> : (
        <div className="space-y-2">
          {joins.map((join: any) => (
            <div key={join.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] p-2 text-sm">
              <div className="min-w-0 flex-1">
                <b className="block truncate">{join.name}</b>
                <span className="text-[11px] text-slate-500">{join.message || "без комментария"}</span>
              </div>
              <button type="button" onClick={() => void gm.reviewJoin(join.id, true)} disabled={gm.busy === join.id} aria-label={`Принять заявку: ${join.name}`} className="rounded-lg bg-[var(--status-ok-fg)] px-2 py-1 text-xs font-semibold text-[var(--status-solid-ink)]">Принять</button>
              <button type="button" onClick={() => void gm.reviewJoin(join.id, false)} disabled={gm.busy === join.id} aria-label={`Отклонить заявку: ${join.name}`} className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold"><X className="h-3 w-3" />Отклонить</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Материалы группы в мастерской: скрыть/показать. */
export function GroupWorkshopPanel({ gm }: { gm: GroupManageView }) {
  const items = gm.data.workshop_items || [];
  return (
    <section className="card p-4" aria-labelledby="group-workshop-title">
      <h2 id="group-workshop-title" className="mb-3 font-bold">Материалы группы в мастерской ({items.length})</h2>
      {items.length === 0 ? <p className={EMPTY_STATE}>Материалов пока нет. Работы группы, отправленные в мастерскую, появятся здесь.</p> : (
        <div className="space-y-2">
          {items.map((item: any) => (
            <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] p-2 text-sm">
              <div className="min-w-0 flex-1"><b className="block truncate">{item.title}</b><span className="text-[11px] text-slate-500">{item.kind} · {item.status}</span></div>
              <button type="button" onClick={() => void gm.curateWorkshop(item.id, item.status !== "hidden")} disabled={gm.busy === item.id} aria-label={`${item.status === "hidden" ? "Показать" : "Скрыть"} материал: ${item.title}`} className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold">{item.status === "hidden" ? "Показать" : "Скрыть"}</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Домашние задания группы: правка названия и срока. */
export function GroupHomeworkPanel({ gm }: { gm: GroupManageView }) {
  const homeworks = gm.data.homeworks || [];
  return (
    <section className="card p-4" aria-labelledby="group-homework-title">
      <h2 id="group-homework-title" className="mb-3 font-bold">Домашние задания группы</h2>
      {homeworks.length === 0 ? <p className={EMPTY_STATE}>ДЗ пока нет. Когда появятся задания группы, здесь можно будет поправить название и срок.</p> : (
        <div className="space-y-2">
          {homeworks.map((homework: any) => {
            const titleId = `homework-title-${homework.id}`;
            const dueId = `homework-due-${homework.id}`;
            const draft = gm.homeworkDrafts[homework.id];
            return (
              <div key={homework.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] p-2 text-sm">
                <label htmlFor={titleId} className="sr-only">Название ДЗ: {homework.title || "без названия"}</label>
                <input id={titleId} value={draft?.title ?? ""} onChange={(event) => gm.setHomeworkDrafts((current) => ({ ...current, [homework.id]: { ...(current[homework.id] || { due: "" }), title: event.target.value } }))} className="min-w-[180px] flex-1 rounded-lg border border-[var(--border)] px-2 py-1" />
                <label htmlFor={dueId} className="sr-only">Срок сдачи ДЗ: {homework.title || "без названия"}</label>
                <input id={dueId} type="date" value={draft?.due ?? ""} onChange={(event) => gm.setHomeworkDrafts((current) => ({ ...current, [homework.id]: { ...(current[homework.id] || { title: "" }), due: event.target.value } }))} className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs" />
                <button type="button" onClick={() => void gm.saveHomework(homework.id)} disabled={gm.busy === homework.id} aria-label={`Сохранить ДЗ: ${homework.title || "без названия"}`} className="rounded-lg border border-[var(--border)] px-2 py-1 text-xs font-semibold">Сохранить</button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
