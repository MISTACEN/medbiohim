/**
 * Заглушка next/navigation для тестов поиска: push/replace реально меняют
 * searchParams и будят подписчиков, а `back()` откатывает историю — так
 * проверяются синхронизация URL ↔ выдача и «назад/вперёд» браузера.
 */
import { useSyncExternalStore } from "react";
import { vi } from "vitest";

type Listener = () => void;

const listeners = new Set<Listener>();
let params = new URLSearchParams();
let snapshot = params;
const history: string[] = [];

function emit() {
  snapshot = new URLSearchParams(params.toString());
  listeners.forEach((listener) => listener());
}

function toParams(url: string): URLSearchParams {
  const at = url.indexOf("?");
  return new URLSearchParams(at === -1 ? "" : url.slice(at + 1));
}

export const nav = {
  push: vi.fn((url: string) => {
    history.push(params.toString());
    params = toParams(url);
    emit();
  }),
  replace: vi.fn((url: string) => {
    params = toParams(url);
    emit();
  }),
  /** history.back(): возвращаем предыдущий адрес из стека. */
  back() {
    const previous = history.pop();
    params = new URLSearchParams(previous ?? "");
    emit();
  },
  /** Переход по прямой ссылке / F5. */
  set(search: string) {
    params = new URLSearchParams(search);
    emit();
  },
  reset(search = "") {
    history.length = 0;
    params = new URLSearchParams(search);
    emit();
  },
  read(key: string): string {
    return params.get(key) || "";
  },
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot() {
    return snapshot;
  },
};

export function useMockSearchParams() {
  return useSyncExternalStore(nav.subscribe, nav.getSnapshot, nav.getSnapshot);
}
