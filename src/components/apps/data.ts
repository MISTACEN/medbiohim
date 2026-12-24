"use client";

/**
 * MEDBIOHIM OS — загрузчики реальных данных для блоков мини-приложений.
 *
 * Каждый источник кэшируется на время сессии страницы (один запрос на все
 * блоки одного типа). Ошибка источника не роняет приложение: блок покажет
 * честное пустое состояние.
 */
import { listMyQuestions } from "@/lib/api/myQuestions";
import { listMyLectures } from "@/lib/api/myLectures";
import { listReferences } from "@/lib/api/references";
import { getProgressMastery, getStudySummary } from "@/lib/api/misc";
import { listWorkspaces, getWorkspace } from "@/lib/api/workspaces";
import { srsListCards, type SrsCard } from "@/lib/features-api";

export type DrillQuestion = {
  id: string;
  text: string;
  kind: string;
  options: string[];
  answer: string;
  explanation: string;
  topic: string;
  subject_slug: string;
};

export type RefPair = { term: string; definition: string };

export type LectureItem = { id: string; title: string; subject: string };

export type WorkspaceResource = {
  id: string;
  title: string;
  workspace: string;
  kind: string;
  href: string;
};

export type MasteryPayload = {
  subject?: { name?: string | null } | null;
  summary?: { mastery_percent?: number; remaining?: number; weak_from_source?: number; questions_tracked?: number };
  topics?: Array<{ topic_id?: string; title?: string; percent?: number }>;
};

const cache = new Map<string, Promise<unknown>>();

function cached<T>(key: string, loader: () => Promise<T>): Promise<T> {
  if (!cache.has(key)) cache.set(key, loader());
  return cache.get(key) as Promise<T>;
}

export function loadDrillQuestions(): Promise<DrillQuestion[]> {
  return cached("drill-questions", async () => {
    try {
      const res: any = await listMyQuestions();
      const items: any[] = res?.ok ? res.data?.items || [] : [];
      return items.map((q) => ({
        id: String(q.id || ""),
        text: String(q.text || ""),
        kind: String(q.kind || "open"),
        options: Array.isArray(q.options) ? q.options.map(String) : [],
        answer: String(q.answer || ""),
        explanation: String(q.explanation || ""),
        topic: String(q.topic || ""),
        subject_slug: String(q.subject_slug || ""),
      }));
    } catch {
      return [];
    }
  });
}

export function loadRefPairs(): Promise<RefPair[]> {
  return cached("ref-pairs", async () => {
    try {
      const res = await listReferences();
      const items = res.ok ? res.data?.items || [] : [];
      return items
        .map((row) => ({ term: String(row.term || ""), definition: String(row.definition || "") }))
        .filter((pair) => pair.term && pair.definition);
    } catch {
      return [];
    }
  });
}

export function loadSrsCards(): Promise<SrsCard[]> {
  return cached("srs-cards", async () => {
    try {
      const res = await srsListCards(100);
      return res.ok ? res.data?.items || [] : [];
    } catch {
      return [];
    }
  });
}

export function loadLectureItems(): Promise<LectureItem[]> {
  return cached("lecture-items", async () => {
    try {
      const res: any = await listMyLectures();
      const items: any[] = res?.ok ? res.data?.items || [] : [];
      return items.map((lecture) => ({
        id: String(lecture.id || ""),
        title: String(lecture.title || lecture.topic || "Лекция"),
        subject: String(lecture.subject_slug || ""),
      }));
    } catch {
      return [];
    }
  });
}

export function loadMastery(): Promise<MasteryPayload | null> {
  return cached("mastery", async () => {
    try {
      const res = await getProgressMastery({ limit: 20 });
      return res.ok ? (res.data as MasteryPayload) : null;
    } catch {
      return null;
    }
  });
}

export function loadStreakCurrent(): Promise<number | null> {
  return cached("streak-current", async () => {
    try {
      const res = await getStudySummary();
      const streak = (res.ok ? (res.data as any)?.streak : null) as { current?: number } | null;
      return typeof streak?.current === "number" ? streak.current : null;
    } catch {
      return null;
    }
  });
}

export function loadWorkspaceResources(): Promise<WorkspaceResource[]> {
  return cached("workspace-resources", async () => {
    try {
      const list = await listWorkspaces();
      if (!list.ok) return [];
      const spaces = (list.data?.items || []).slice(0, 3);
      const details = await Promise.all(spaces.map((space) => getWorkspace(space.id)));
      const out: WorkspaceResource[] = [];
      details.forEach((detail, index) => {
        if (!detail.ok) return;
        for (const item of detail.data?.items || []) {
          const text = String(item.text || "");
          out.push({
            id: item.id,
            title: text || String(item.item_id || item.item_type),
            workspace: spaces[index].title,
            kind: item.item_type,
            href: item.item_type === "link" && /^https?:\/\//i.test(text) ? text : "",
          });
        }
      });
      return out;
    } catch {
      return [];
    }
  });
}
