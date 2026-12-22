/**
 * Рабочие пространства: подписи и проверки формы (OS-PERSONAL-SPACE, pack-256).
 *
 * Те же правила, что у воркера (`workers/api/src/routes/workspaces/shared.ts`):
 *  - название 1–120 символов после trim;
 *  - `personal` — без привязок, `subject` — предмет (или позиция плана),
 *    `group` — группа;
 *  - `link` — только URL `http(s)` в `text` (без `item_id`), остальные типы —
 *    обязательный `item_id` и необязательная подпись `text`.
 * Проверки на клиенте — ранние и с понятным текстом; последнее слово за сервером.
 */
import type { WorkspaceItemType, WorkspaceKind } from "@/lib/api/workspaces";

export type KindOption = { value: WorkspaceKind; label: string; hint: string };

export const WORKSPACE_KINDS: readonly KindOption[] = [
  { value: "personal", label: "Личное", hint: "Личные заметки и ссылки — видны только вам." },
  { value: "subject", label: "Учебное", hint: "Пространство по предмету: выберите предмет." },
  { value: "group", label: "Групповое", hint: "Общее пространство группы: участники видят, пишет владелец." },
];

export const TITLE_MAX = 120;
export const TEXT_MAX = 2000;
export const ITEM_ID_MAX = 200;

/** То же выражение, что `URL_RE` воркера: только http(s) без пробелов. */
export const HTTP_URL_RE = /^https?:\/\/\S+$/i;

export function isWorkspaceKind(value: string): value is WorkspaceKind {
  return value === "personal" || value === "subject" || value === "group";
}

export function kindLabel(kind: string): string {
  return WORKSPACE_KINDS.find((option) => option.value === kind)?.label ?? kind;
}

export type ItemTypeOption = { value: WorkspaceItemType; label: string };

export const WORKSPACE_ITEM_TYPES: readonly ItemTypeOption[] = [
  { value: "link", label: "Ссылка (URL)" },
  { value: "note", label: "Заметка" },
  { value: "file", label: "Файл" },
  { value: "card", label: "Карточка" },
  { value: "question", label: "Вопрос" },
  { value: "lecture", label: "Лекция" },
];

export function itemTypeLabel(type: string): string {
  return WORKSPACE_ITEM_TYPES.find((option) => option.value === type)?.label ?? type;
}

export function isHttpUrl(value: string): boolean {
  return HTTP_URL_RE.test(value.trim());
}

export type WorkspaceDraft = {
  kind: WorkspaceKind;
  title: string;
  subjectId: string;
  groupId: string;
};

/** Текст ошибки формы создания или null, если можно отправлять. */
export function validateWorkspaceDraft(draft: WorkspaceDraft): string | null {
  const title = draft.title.trim();
  if (!title) return "Введите название пространства";
  if (title.length > TITLE_MAX) return `Название — не длиннее ${TITLE_MAX} символов`;
  if (draft.kind === "subject" && !draft.subjectId) return "Для учебного пространства выберите предмет";
  if (draft.kind === "group" && !draft.groupId) return "Для группового пространства выберите группу";
  return null;
}

/** Тело POST /workspaces по черновику формы. */
export function buildWorkspacePayload(draft: WorkspaceDraft) {
  return {
    kind: draft.kind,
    title: draft.title.trim(),
    subject_id: draft.kind === "subject" ? draft.subjectId : null,
    group_id: draft.kind === "group" ? draft.groupId : null,
  };
}

export type ItemDraft = {
  itemType: WorkspaceItemType;
  itemId: string;
  text: string;
};

/** Текст ошибки формы элемента или null. */
export function validateItemDraft(draft: ItemDraft): string | null {
  const text = draft.text.trim();
  if (draft.itemType === "link") {
    if (!text) return "Введите ссылку http(s)://…";
    if (text.length > TEXT_MAX) return `Ссылка — не длиннее ${TEXT_MAX} символов`;
    if (!isHttpUrl(text)) return "Ссылка должна начинаться с http:// или https:// и не содержать пробелов";
    return null;
  }
  const itemId = draft.itemId.trim();
  if (!itemId) return "Укажите идентификатор объекта (item_id)";
  if (itemId.length > ITEM_ID_MAX) return `Идентификатор — не длиннее ${ITEM_ID_MAX} символов`;
  if (text.length > TEXT_MAX) return `Подпись — не длиннее ${TEXT_MAX} символов`;
  return null;
}

/** Тело POST /workspaces/:id/items по черновику формы. */
export function buildItemPayload(draft: ItemDraft) {
  const text = draft.text.trim();
  if (draft.itemType === "link") {
    return { item_type: draft.itemType, text };
  }
  return {
    item_type: draft.itemType,
    item_id: draft.itemId.trim(),
    ...(text ? { text } : {}),
  };
}

/** Человекочитаемая подпись элемента: URL для ссылки, id/подпись для объекта. */
export function itemHeadline(item: { item_type: string; item_id: string | null; text: string | null }): string {
  if (item.item_type === "link") return item.text || "Ссылка без адреса";
  return item.item_id || "Объект без идентификатора";
}
