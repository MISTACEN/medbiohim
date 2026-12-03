import type { Question, Topic, Verdict } from "./types";
import { entryKey, type ProgressMap } from "./storage";

export type Summary = { total: number; passed: number; attempted: number; percent: number };

export type TopicStat = Topic & {
  total: number;
  attempted: number;
  passed: number;
  /** Доля pass среди попыток темы, 0..1. */
  share: number;
  weak: boolean;
};

export const WEAK_THRESHOLD = 0.6;

export function summarize(items: Question[], map: ProgressMap): Summary {
  const total = items.length;
  let passed = 0;
  let attempted = 0;
  for (const item of items) {
    const entry = map[entryKey(item.kind, item.id)];
    if (entry) {
      attempted += 1;
      if (entry.verdict === "pass") passed += 1;
    }
  }
  return { total, passed, attempted, percent: total === 0 ? 0 : Math.round((passed / total) * 100) };
}

export function topicStats(items: Question[], topics: Topic[], map: ProgressMap): TopicStat[] {
  return topics
    .map((topic) => {
      const scoped = items.filter((item) => item.topic === topic.id);
      let attempted = 0;
      let passed = 0;
      for (const item of scoped) {
        const entry = map[entryKey(item.kind, item.id)];
        if (!entry) continue;
        attempted += 1;
        if (entry.verdict === "pass") passed += 1;
      }
      const share = attempted === 0 ? 0 : passed / attempted;
      return {
        ...topic,
        total: scoped.length,
        attempted,
        passed,
        share,
        weak: attempted > 0 && share < WEAK_THRESHOLD,
      };
    })
    .filter((stat) => stat.total > 0);
}

export function weakTopics(items: Question[], topics: Topic[], map: ProgressMap): TopicStat[] {
  return topicStats(items, topics, map).filter((stat) => stat.weak);
}

/** Следующий вопрос без pass: по кругу от текущего, затем с начала списка. */
export function nextUnworked(items: Question[], map: ProgressMap, afterId?: number): Question | null {
  if (items.length === 0) return null;
  const isDone = (item: Question) => map[entryKey(item.kind, item.id)]?.verdict === "pass";
  const start = afterId === undefined ? -1 : items.findIndex((item) => item.id === afterId);
  for (let step = 1; step <= items.length; step += 1) {
    const index = (start + step + items.length) % items.length;
    const candidate = items[index];
    if (!isDone(candidate)) return candidate;
  }
  return null;
}

export function verdictOf(map: ProgressMap, kind: Question["kind"], id: number): Verdict | null {
  return map[entryKey(kind, id)]?.verdict ?? null;
}
