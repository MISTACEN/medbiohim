/**
 * Прогресс на устройстве. Игра обязана работать без интернета и без аккаунта
 * — это самостоятельное приложение; на сайте результат дополнительно уходит
 * в журнал лабораторных (см. submit.js).
 */
const KEY = "medbiohim.labsim.v1";

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveRun(store, levelId, run) {
  const prev = store[levelId];
  if (!prev || run.stars > prev.stars || (run.stars === prev.stars && run.error < prev.error)) {
    store[levelId] = run;
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* приватный режим */ }
  }
  return store;
}
