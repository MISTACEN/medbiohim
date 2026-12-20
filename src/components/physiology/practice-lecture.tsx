"use client";

/**
 * Открытие лекции из практикума физиологии (У-377) и её читалка.
 *
 * В каталоге лекций тела больше нет — оно приходит только из GET /lectures/:id.
 * Здесь собраны обе части сценария: догрузка текста при открытии и честная
 * загрузка вместо пустой читалки, пока текст не пришёл. Вынесено из
 * PhysiologyPractice, чтобы не раздувать его сверх бюджета LOC.
 */
import { useCallback, type ComponentProps, type Dispatch, type SetStateAction } from "react";
import { Loader2 } from "lucide-react";
import { getLecture } from "@/lib/api";
import { LectureView } from "@/components/lectures/LectureView";

export type PracticeLectureRecord = ComponentProps<typeof LectureView>["lecture"];

type LectureViewTarget = { kind: "lecture"; lessonId: string; lectureId: string };

/** Догрузить текст лекции и подмешать его в строку каталога. */
export function useLectureOpener(
  goTo: (view: LectureViewTarget) => void,
  setLectures: Dispatch<SetStateAction<PracticeLectureRecord[]>>,
) {
  return useCallback(async (row: PracticeLectureRecord, lessonId: string) => {
    goTo({ kind: "lecture", lessonId, lectureId: String(row.id) });
    if (String(row.body_markdown || "").trim()) return;
    try {
      const result: any = await getLecture(String(row.id));
      const payload = result?.ok ? result.data?.lecture || result.data : null;
      if (!payload) return;
      setLectures((prev) => prev.map((item) => (String(item.id) === String(row.id) ? { ...item, ...payload } : item)));
    } catch {
      // Текст не пришёл — читалка покажет состояние загрузки, список остаётся.
    }
  }, [goTo, setLectures]);
}

/** Читалка лекции практикума: полный текст или ожидание детального запроса. */
export function PracticeLecture({ lecture, onBack }: { lecture: PracticeLectureRecord; onBack: () => void }) {
  if (!String(lecture?.body_markdown || "").trim()) {
    return (
      <div className="card flex items-center gap-3 p-6 text-sm text-[var(--muted)]">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" /> Открываем лекцию «{lecture?.title}»…
      </div>
    );
  }
  return (
    <LectureView
      lecture={lecture}
      lectureId={String(lecture.id)}
      backLabel="К занятию"
      onBack={onBack}
    />
  );
}
