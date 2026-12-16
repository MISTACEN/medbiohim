/**
 * У-318: инвариант «никаких мёртвых контролов».
 *
 * Настройка либо меняет поведение, либо не показывается. B-174: «Плотность
 * таблиц» сохранялась и ничего не делала; переключатели уведомлений писались
 * в профиль без движка доставки. Чтобы это не вернулось, у каждой настройки в
 * реестре должен быть потребитель — файл, который её читает и применяет.
 *
 * Здесь только данные и чистые функции: инвариант-тест читает исходники,
 * собирает ключи, которые UI пишет в `preferences`, и сверяет с реестром.
 */

export type SettingConsumer = {
  /** Ключ в `preferences` (учётка) или в `localStorage` (браузер). */
  key: string;
  label: string;
  storage: "account" | "local";
  /** Файлы, где настройка читается и меняет поведение (а не просто хранится). */
  readers: readonly string[];
};

/** Каждая настройка — с потребителем. Новый ключ без потребителя ловится тестом. */
export const SETTING_CONSUMERS: readonly SettingConsumer[] = [
  {
    key: "trainer_layout",
    label: "Формат отображения тестов",
    storage: "account",
    readers: ["src/components/test-prep/useTestLayout.ts", "src/components/trainers/HistologyTrainer.tsx"],
  },
  {
    key: "ai_explain_provider",
    label: "ИИ-провайдер для «Объяснить · ИИ»",
    storage: "account",
    readers: ["src/components/tests/ExplainWithAi.tsx"],
  },
  {
    key: "theme",
    label: "Тема интерфейса",
    storage: "account",
    readers: ["src/components/theme/ThemeProvider.tsx"],
  },
  {
    key: "trainer_parts",
    label: "Части диагностикума",
    storage: "account",
    readers: ["src/components/trainers/use-diagnosticum-parts.ts"],
  },
  {
    key: "trainer_answer_mode",
    label: "Режим ответа в диагностикуме",
    storage: "account",
    readers: ["src/components/trainers/use-diagnosticum-text-mode.ts"],
  },
  {
    key: "home_layout",
    label: "Раскладка главной",
    storage: "account",
    readers: ["src/lib/home-layout.ts"],
  },
  {
    key: "home_note",
    label: "Заметка на главной",
    storage: "account",
    readers: ["src/lib/home-layout.ts"],
  },
  {
    key: "mb_density",
    label: "Плотность таблиц",
    storage: "local",
    readers: ["src/app/layout.tsx"],
  },
];

/** Ключи, которые пишутся в preferences через `saveAccountPreferences({ … })`. */
export function preferenceKeysInSource(source: string): string[] {
  const text = String(source ?? "");
  const found = new Set<string>();

  // Константы вроде `const PREF_KEY = "trainer_parts"` в этом же файле.
  const constants = new Map<string, string>();
  for (const match of text.matchAll(/const\s+([A-Z][A-Z0-9_]+)\s*=\s*["']([a-z0-9_]+)["']/g)) {
    constants.set(match[1], match[2]);
  }

  for (const call of text.matchAll(/saveAccountPreferences\(\s*\{([\s\S]*?)\}\s*\)/g)) {
    const body = call[1];
    for (const key of body.matchAll(/(?:^|[{,\s])([a-z][a-z0-9_]*)\s*:/g)) found.add(key[1]);
    for (const dynamic of body.matchAll(/\[\s*([A-Z][A-Z0-9_]+)\s*\]/g)) {
      const resolved = constants.get(dynamic[1]);
      if (resolved) found.add(resolved);
    }
  }
  return [...found];
}

/** Ключи, которые пишутся, но не описаны в реестре (новая настройка без потребителя). */
export function unknownSettingKeys(
  keys: readonly string[],
  registry: readonly SettingConsumer[] = SETTING_CONSUMERS,
): string[] {
  const known = new Set(registry.map((item) => item.key));
  return [...new Set(keys)].filter((key) => !known.has(key));
}
