"use client";

/**
 * ШОВ ИНТЕГРАЦИИ единого раздела «Аттестации».
 *
 * Панели принадлежат своим владельцам, а hub знает только этот узкий контракт:
 *   ColloquiumPanel   { subjectSlug, sectionId, onSectionChange, hideSectionSwitcher }
 *   AttestationKindPanel { subjectSlug, subjectName, type: "control" | "credit" }
 *   ExamKindPanel     { subjectSlug, mode: "exam" | "tickets" }
 *
 * Импорт в одном месте, чтобы оболочка не разрасталась зависимостями и чтобы
 * контракт можно было проверить тестом оболочки.
 */
import Colloquium from "@/components/physiology/Colloquium";

export { default as AttestationKindPanel } from "@/components/subjects/attestations-panels/AttestationKindPanel";
export { default as ExamKindPanel } from "@/components/subjects/attestations-panels/ExamKindPanel";

/**
 * Colloquium принимает раздел снаружи (агент B), поэтому ось `section` ведёт
 * оболочка, а внутренний переключатель коллоквиума скрыт.
 */
export const COLLOQUIUM_SECTION_CONTROL = true;

export function ColloquiumPanel({
  subjectSlug,
  sectionId,
  onSectionChange,
  hideSectionSwitcher = true,
}: {
  subjectSlug: string;
  sectionId?: string;
  onSectionChange?: (sectionId: string) => void;
  hideSectionSwitcher?: boolean;
}) {
  return (
    <Colloquium
      embedded
      subject={subjectSlug}
      sectionId={sectionId}
      onSectionChange={onSectionChange}
      hideSectionSwitcher={hideSectionSwitcher}
    />
  );
}
