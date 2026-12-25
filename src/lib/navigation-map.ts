/**
 * Единая карта навигации MEDBIOHIM (пак 11, стр. 73–76).
 *
 * До этого файла знание «какая страница куда ведёт» жило в трёх местах:
 * в nav-config (меню), в разметке каждой страницы (ссылки) и в редиректах
 * старых маршрутов. Здесь оно собрано в один модуль без побочных эффектов,
 * чтобы его можно было проверить тестом:
 *
 *  - SITE_IA            — единая информационная архитектура (стр. 74);
 *  - LEARNING_SURFACES  — объединение «Главной» и «Учёбы» (стр. 73);
 *  - PAGE_TRANSITIONS   — все связи страниц и переходы (стр. 75);
 *  - LEGACY_REDIRECTS,
 *    DUPLICATE_RESOLUTIONS — снятые дубли разделов (стр. 76).
 *
 * Модуль намеренно не импортирует React и компоненты: это чистая карта.
 * Инварианты (маршрут существует, пункт меню есть в ИА, якорь есть на /study)
 * проверяет src/lib/__tests__/navigation-map.test.ts по файлам репозитория.
 */

export type IaAnchor = { id: string; label: string };

export type IaItem = {
  id: string;
  label: string;
  /** Базовый маршрут без якорей и query — ровно один раздел на адрес. */
  href: string;
  description: string;
  moduleKey?: string;
  /** Якоря внутри страницы: переходы ведут на /study#<id>. */
  anchors?: readonly IaAnchor[];
};

export type IaSection = {
  id: string;
  label: string;
  purpose: string;
  entry: string;
  items: readonly IaItem[];
};

/** Единая ИА: пять разделов, у каждого один вход и плоский список страниц. */
export const SITE_IA: readonly IaSection[] = [
  {
    id: "now",
    label: "Сейчас",
    purpose: "Что делать прямо сейчас: один шаг, расписание, задания, уведомления.",
    entry: "/today",
    items: [
      { id: "today", label: "Сегодня", href: "/today", description: "Один экран с одним действием на день." },
      { id: "home", label: "Главная", href: "/", description: "Следующий шаг, сводка дня и настраиваемые виджеты." },
      { id: "schedule", label: "Расписание", href: "/schedule", moduleKey: "schedule", description: "Пары, звонки и изменения на неделе." },
      { id: "homework", label: "Домашние задания", href: "/homework", description: "Сроки, статус сдачи и проверка." },
      { id: "notifications", label: "Уведомления", href: "/notifications", description: "Напоминания и события по учёбе." },
    ],
  },
  {
    id: "learn",
    label: "Учёба",
    purpose: "Полный учебный контур: план дня, отработки, тесты, прогресс.",
    entry: "/study",
    items: [
      {
        id: "study",
        label: "Учёба",
        href: "/study",
        description: "Хаб: сводка, план дня, лента «Ближайшее», отработки и учебный план.",
        anchors: [
          { id: "day-goal", label: "Серия, цель дня и XP" },
          { id: "today", label: "План на сегодня" },
          { id: "timeline", label: "Ближайшее" },
          { id: "prep", label: "Подготовка" },
          { id: "plan", label: "Учебный план" },
          { id: "progress", label: "Переход к прогрессу" },
          { id: "assignments", label: "Отработки" },
          { id: "import", label: "Конспект из файла" },
        ],
      },
      { id: "progress", label: "Прогресс", href: "/progress", description: "Единственное место подробной статистики: точность, посещаемость, темы к повторению." },
      { id: "tests", label: "Тесты", href: "/tests", description: "Назначенные, рекомендации, банк вопросов и история попыток." },
      { id: "practice", label: "Тренажёр", href: "/practice", description: "Быстрые вопросы и разбор ошибок по темам." },
      { id: "cards", label: "Карточки", href: "/cards", description: "Интервальное повторение (SRS) и очередь на сегодня." },
      { id: "attestations", label: "Аттестации", href: "/attestations", moduleKey: "attestations", description: "Контрольные точки, допуск и сроки." },
      { id: "own-quiz", label: "Тест по конспекту", href: "/own-quiz", description: "Тест по своему тексту или файлу." },
    ],
  },
  {
    id: "materials",
    label: "Предметы и материалы",
    purpose: "Предметы, конспекты, библиотека, инструменты и хранение знаний.",
    entry: "/subjects",
    items: [
      { id: "subjects", label: "Предметы", href: "/subjects", moduleKey: "subjects", description: "Кафедры, курсы, методички, тренировки и тесты предмета." },
      { id: "chemistry", label: "Химия", href: "/subjects/chemistry_organic_physical", description: "Органика и физхимия: вход в химический предмет." },
      { id: "labs", label: "Лаборатории", href: "/labs", description: "Интерактивные лабораторные и симуляции." },
      { id: "lectures", label: "Лекции", href: "/lectures", description: "Личные и общие конспекты лекций." },
      { id: "materials", label: "Материалы", href: "/materials", description: "Учебные материалы и файлы группы." },
      { id: "library", label: "Библиотека", href: "/library", moduleKey: "library", description: "Библиотека группы: документы, версии, поиск." },
      { id: "search", label: "Поиск", href: "/search", moduleKey: "search", description: "Сквозной поиск по разделам и материалам." },
      { id: "university", label: "Вуз и ЕИОС", href: "/university", moduleKey: "university", description: "Интеграция с университетскими сервисами." },
      { id: "mentor", label: "PdfMentor", href: "/mentor", description: "Работа с документами: вопросы по загруженному файлу." },
      { id: "tools", label: "Инструменты", href: "/tools", description: "Атлас, калькуляторы, тьютор — одним хабом." },
      { id: "workshop", label: "Мастерская", href: "/workshop", moduleKey: "workshop", description: "Конструкторы схем и учебных рисунков." },
    ],
  },
  {
    id: "group",
    label: "Группа и преподавание",
    purpose: "Общее пространство группы и роли: студент, староста, преподаватель, администратор.",
    entry: "/community",
    items: [
      { id: "community", label: "Сообщество", href: "/community", moduleKey: "community", description: "Общая лента и объявления." },
      { id: "group", label: "Кабинет старосты", href: "/group", moduleKey: "group", description: "Группа, участники и материалы." },
      { id: "teacher", label: "Кабинет преподавателя", href: "/teacher", description: "Задания, тесты и работы студентов." },
      { id: "admin", label: "Администрирование", href: "/admin", description: "Контент, доступы, система." },
    ],
  },
  {
    id: "account",
    label: "Аккаунт и помощь",
    purpose: "Личные настройки, справка и состояние платформы.",
    entry: "/settings",
    items: [
      { id: "settings", label: "Настройки", href: "/settings", description: "Профиль, оформление, данные." },
      { id: "workspaces", label: "Пространства", href: "/workspaces", description: "Личные, учебные и групповые рабочие пространства." },
      { id: "apps", label: "Приложения", href: "/apps", description: "Мини-приложения из готовых блоков: тренажёры, карточки, план, прогресс." },
      { id: "automation", label: "Автоматизации", href: "/automation", description: "Личные правила: триггер, условие, действие и журнал срабатываний." },
      { id: "bookmarks", label: "Закладки", href: "/bookmarks", description: "Сохранённые страницы и вопросы." },
      { id: "changelog", label: "Что нового", href: "/changelog", description: "Изменения на платформе." },
      { id: "help", label: "Помощь", href: "/help", description: "Инструкции и ответы на вопросы." },
      { id: "about", label: "О проекте", href: "/about", description: "Назначение и команда." },
      { id: "tech", label: "Как устроен сайт", href: "/tech", description: "Технологический обзор." },
    ],
  },
];

/** Базовый путь без query и якоря, с ведущим слешем и без хвостового слеша. */
export function normalizeRoute(href: string | null | undefined): string {
  const raw = String(href || "").trim();
  if (!raw) return "/";
  const path = raw.split(/[?#]/)[0] || "/";
  const rooted = path.startsWith("/") ? path : `/${path}`;
  return rooted.length > 1 ? rooted.replace(/\/+$/, "") : rooted;
}

/** Все страницы ИА в порядке разделов. */
export function iaItems(): IaItem[] {
  return SITE_IA.flatMap((section) => [...section.items]);
}

/** Все базовые маршруты ИА — для инварианта «один раздел на адрес». */
export function iaHrefs(): string[] {
  return iaItems().map((item) => item.href);
}

/** Раздел и пункт ИА, к которому относится адрес (якорь и query отбрасываются). */
export function iaFind(href: string): { section: IaSection; item: IaItem } | null {
  const path = normalizeRoute(href);
  for (const section of SITE_IA) {
    const item = section.items.find((candidate) => candidate.href === path);
    if (item) return { section, item };
  }
  return null;
}

/** Раздел ИА верхнего уровня для адреса. */
export function iaSectionFor(href: string): IaSection | null {
  return iaFind(href)?.section ?? null;
}

/**
 * Хлебные крошки из ИА: раздел → страница. Для динамических маршрутов
 * (`/subjects/…`, `/tests/…`) возвращает ближайший известный предок.
 */
export function iaBreadcrumb(href: string): Array<{ label: string; href: string }> {
  const path = normalizeRoute(href);
  const direct = iaFind(path);
  if (direct) {
    const trail = [{ label: direct.section.label, href: direct.section.entry }];
    if (direct.item.href !== direct.section.entry) {
      trail.push({ label: direct.item.label, href: direct.item.href });
    }
    return trail;
  }
  // Динамический маршрут: ищем самый длинный известный префикс по сегментам.
  const segments = path.split("/").filter(Boolean);
  for (let take = segments.length - 1; take > 0; take -= 1) {
    const prefix = `/${segments.slice(0, take).join("/")}`;
    const found = iaFind(prefix);
    if (found) {
      const trail = [{ label: found.section.label, href: found.section.entry }];
      if (found.item.href !== found.section.entry) {
        trail.push({ label: found.item.label, href: found.item.href });
      }
      return trail;
    }
  }
  return [{ label: "Главная", href: "/" }];
}

// --- стр. 73: «Главная» и «Учёба» — один учебный контур ---------------------

export type LearningSurfaceRole = "shot" | "lens" | "hub" | "detail";

export type LearningSurface = {
  href: string;
  role: LearningSurfaceRole;
  title: string;
  /** Что именно показывается на поверхности (совпадает с блоками страниц). */
  shows: readonly string[];
};

/**
 * Четыре поверхности одного контура, от «одного шага» к подробностям.
 * Правило объединения: блок живёт там, где его роль, а с других поверхностей
 * на него ведёт ссылка — поэтому одни и те же данные не рисуются дважды.
 */
export const LEARNING_SURFACES: readonly LearningSurface[] = [
  {
    href: "/",
    role: "shot",
    title: "Главная",
    shows: ["next-step", "today-summary", "widgets-preview"],
  },
  {
    href: "/today",
    role: "lens",
    title: "Сегодня",
    shows: ["one-action", "daily-goal", "nearest-lesson"],
  },
  {
    href: "/study",
    role: "hub",
    title: "Учёба",
    shows: ["study-summary", "today-plan", "agenda-timeline", "weak-topics", "srs-due", "prep", "plan", "assignments"],
  },
  {
    href: "/progress",
    role: "detail",
    title: "Прогресс",
    shows: ["tests-stats", "accuracy", "attendance", "topics-to-review"],
  },
];

/** Переходы внутри контура по возрастанию глубины: шаг → линза → хаб → детали. */
export const LEARNING_FLOW: readonly string[] = LEARNING_SURFACES.map((surface) => surface.href);

export function isLearningSurface(href: string): boolean {
  const path = normalizeRoute(href);
  return LEARNING_SURFACES.some((surface) => surface.href === path);
}

export function learningSurface(href: string): LearningSurface | null {
  const path = normalizeRoute(href);
  return LEARNING_SURFACES.find((surface) => surface.href === path) ?? null;
}

// --- стр. 75: связи страниц и переходы -------------------------------------

export type TransitionKind = "primary" | "next" | "related" | "back";

export type PageTransition = {
  href: string;
  label: string;
  kind: TransitionKind;
};

/** Основные переходы со страниц: откуда — куда и зачем. */
export const PAGE_TRANSITIONS: Readonly<Record<string, readonly PageTransition[]>> = {
  "/": [
    { href: "/study#today", label: "План на сегодня", kind: "next" },
    { href: "/today", label: "Режим «Сегодня»", kind: "related" },
    { href: "/schedule", label: "Расписание", kind: "related" },
    { href: "/homework", label: "Домашние задания", kind: "related" },
    { href: "/tests", label: "Тесты", kind: "related" },
    { href: "/subjects", label: "Предметы", kind: "related" },
  ],
  "/today": [
    { href: "/study#today", label: "План на сегодня", kind: "next" },
    { href: "/schedule", label: "Расписание", kind: "related" },
    { href: "/homework", label: "Домашние задания", kind: "related" },
    { href: "/", label: "Вся главная", kind: "back" },
  ],
  "/study": [
    { href: "/progress", label: "Подробный прогресс", kind: "next" },
    { href: "/tests", label: "Тесты", kind: "related" },
    { href: "/practice", label: "Тренажёр", kind: "related" },
    { href: "/cards", label: "Карточки", kind: "related" },
    { href: "/attestations", label: "Аттестации", kind: "related" },
    { href: "/own-quiz", label: "Тест по конспекту", kind: "related" },
    { href: "/study/import", label: "Конспект из файла", kind: "related" },
    { href: "/", label: "Главная", kind: "back" },
  ],
  "/study/import": [
    { href: "/study#prep", label: "К подготовке", kind: "back" },
    { href: "/lectures", label: "Мои лекции", kind: "related" },
  ],
  "/subjects": [
    { href: "/study", label: "Учёба", kind: "back" },
    { href: "/tests", label: "Тесты", kind: "related" },
    { href: "/practice", label: "Тренажёр", kind: "related" },
    { href: "/attestations", label: "Аттестации", kind: "related" },
  ],
  "/tests": [
    { href: "/practice", label: "Тренажёр", kind: "next" },
    { href: "/progress", label: "Прогресс", kind: "related" },
    { href: "/study#assignments", label: "Отработки", kind: "related" },
    { href: "/cards", label: "Карточки", kind: "related" },
  ],
  "/practice": [
    { href: "/tests", label: "Тесты", kind: "next" },
    { href: "/progress", label: "Прогресс", kind: "related" },
    { href: "/study", label: "Учёба", kind: "back" },
  ],
  "/progress": [
    { href: "/study", label: "Учёба", kind: "back" },
    { href: "/tests", label: "Тесты", kind: "related" },
    { href: "/practice", label: "Тренажёр", kind: "related" },
  ],
  "/homework": [
    { href: "/study#assignments", label: "Отработки", kind: "next" },
    { href: "/schedule", label: "Расписание", kind: "related" },
    { href: "/", label: "Главная", kind: "back" },
  ],
  "/schedule": [
    { href: "/today", label: "Сегодня", kind: "next" },
    { href: "/homework", label: "Домашние задания", kind: "related" },
    { href: "/study#timeline", label: "Лента «Ближайшее»", kind: "related" },
  ],
  "/attestations": [
    { href: "/subjects", label: "Предметы", kind: "next" },
    { href: "/study#plan", label: "Учебный план", kind: "related" },
    { href: "/progress", label: "Прогресс", kind: "related" },
  ],
  "/cards": [
    { href: "/practice", label: "Тренажёр", kind: "next" },
    { href: "/study", label: "Учёба", kind: "related" },
    { href: "/subjects", label: "Предметы", kind: "related" },
  ],
  "/library": [
    { href: "/search", label: "Поиск", kind: "next" },
    { href: "/subjects", label: "Предметы", kind: "related" },
    { href: "/materials", label: "Материалы", kind: "related" },
  ],
  "/search": [
    { href: "/subjects", label: "Предметы", kind: "related" },
    { href: "/library", label: "Библиотека", kind: "related" },
    { href: "/study", label: "Учёба", kind: "related" },
  ],
};

/** Шаблоны для динамических разделов: один сегмент `[x]` — любой сегмент. */
export const PAGE_TRANSITION_PATTERNS: ReadonlyArray<{
  pattern: string;
  transitions: readonly PageTransition[];
}> = [
  {
    pattern: "/subjects/[id]",
    transitions: [
      { href: "/tests", label: "Тесты предмета", kind: "related" },
      { href: "/practice", label: "Тренажёр", kind: "related" },
      { href: "/attestations", label: "Аттестации", kind: "related" },
      { href: "/study#plan", label: "Учебный план", kind: "related" },
      { href: "/subjects", label: "Все предметы", kind: "back" },
    ],
  },
  {
    pattern: "/tests/attempt/[testId]",
    transitions: [
      { href: "/progress", label: "Прогресс", kind: "next" },
      { href: "/tests", label: "К списку тестов", kind: "back" },
    ],
  },
  {
    pattern: "/tests/review/[attemptId]",
    transitions: [
      { href: "/progress", label: "Прогресс", kind: "next" },
      { href: "/tests", label: "К списку тестов", kind: "back" },
    ],
  },
];

/** Совпадает ли конкретный путь с шаблоном вида `/subjects/[id]`. */
export function matchRoutePattern(pattern: string, href: string): boolean {
  const target = normalizeRoute(href).split("/");
  const parts = pattern.split("/");
  if (target.length !== parts.length) return false;
  return parts.every((part, index) => {
    if (/^\[.+\]$/.test(part)) return Boolean(target[index]);
    return part === target[index];
  });
}

/** Переходы страницы: точное совпадение, затем шаблон динамического раздела. */
export function transitionsFor(href: string): PageTransition[] {
  const path = normalizeRoute(href);
  const exact = PAGE_TRANSITIONS[path];
  if (exact) return [...exact];
  for (const entry of PAGE_TRANSITION_PATTERNS) {
    if (matchRoutePattern(entry.pattern, path)) return [...entry.transitions];
  }
  return [];
}

/** Все адреса, на которые ведут переходы (для инварианта «маршрут существует»). */
export function transitionTargets(): string[] {
  const all = [
    ...Object.values(PAGE_TRANSITIONS).flat(),
    ...PAGE_TRANSITION_PATTERNS.flatMap((entry) => [...entry.transitions]),
  ];
  return all.map((transition) => transition.href);
}

// --- стр. 76: дубли разделов сняты -----------------------------------------

export type DuplicateFate = "redirect" | "link-out" | "keep-as-view" | "preview";

export type DuplicateResolution = {
  id: string;
  label: string;
  /** Где раздел остаётся жить по-настоящему. */
  canonical: string;
  /** Адреса и блоки, которые дублировали канон. */
  surfaces: readonly string[];
  fate: DuplicateFate;
  reason: string;
};

/**
 * У-323: единый реестр алиасов навигации (LEGACY_REDIRECTS).
 *
 * Раньше часть старых адресов редиректила тонкая `page.tsx`, а часть —
 * блок `redirects()` в `next.config.ts`; списки нигде не сверялись и не
 * хранили дату снятия адреса. Теперь источник один — `ALIAS_REDIRECTS`:
 * у каждой записи есть `destination`, `permanent`, дата `deprecatedAt`
 * (когда адрес признан устаревшим) и `delivery` — где отдаётся редирект
 * (тонкая страница, `next.config.ts` или оба места). `next.config.ts`
 * строит свой блок `redirects()` из `nextConfigRedirects()`, поэтому
 * добавить редирект в обход реестра больше нельзя (это ловит тест).
 */
export type AliasDelivery = "page" | "next-config" | "both";

export type AliasRedirectEntry = {
  /** Старый адрес. */
  source: string;
  /** Канонический адрес. */
  destination: string;
  permanent: boolean;
  /** Дата, когда адрес признан устаревшим и занесён в реестр (YYYY-MM-DD). */
  deprecatedAt: string;
  /** Где отдаётся редирект: тонкая страница, next.config или оба места. */
  delivery: AliasDelivery;
};

/** Дата фиксации адресов в реестре (волна 10, 20.12.2026). */
const ALIAS_RECORDED_AT = "2026-12-20";

/** Все старые адреса: и тонкие страницы, и редиректы next.config. */
export const ALIAS_REDIRECTS: readonly AliasRedirectEntry[] = [
  { source: "/academic", destination: "/study#plan", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "page" },
  { source: "/curriculum", destination: "/study#plan", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "both" },
  { source: "/assignments", destination: "/study#assignments", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "page" },
  { source: "/atlas", destination: "/subjects/histology", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "page" },
  {
    source: "/chemistry/lab",
    destination: "/subjects/chemistry_organic_physical?tab=chem&section=lab",
    permanent: false,
    deprecatedAt: ALIAS_RECORDED_AT,
    delivery: "page",
  },
  {
    source: "/chemistry",
    destination: "/subjects/chemistry_organic_physical?tab=chem",
    permanent: false,
    deprecatedAt: ALIAS_RECORDED_AT,
    delivery: "page",
  },
  { source: "/constructors", destination: "/builder", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "both" },
  { source: "/embryology", destination: "/subjects/histology?tab=materials", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "page" },
  { source: "/english", destination: "/subjects/english?tab=english", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "page" },
  { source: "/latin", destination: "/subjects/latin?tab=latin", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "page" },
  {
    source: "/periodic",
    destination: "/subjects/chemistry_organic_physical?tab=chem&section=elements",
    permanent: false,
    deprecatedAt: ALIAS_RECORDED_AT,
    delivery: "page",
  },
  { source: "/trainers", destination: "/subjects/histology?tab=trainers", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "both" },
  { source: "/tutor", destination: "/tools?tab=tutor", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "both" },
  // Эти три адреса отдаются только next.config.ts — тонких page.tsx у них нет.
  { source: "/me", destination: "/settings", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "next-config" },
  { source: "/certifications", destination: "/attestations", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "next-config" },
  { source: "/whats-new", destination: "/help?tab=news", permanent: false, deprecatedAt: ALIAS_RECORDED_AT, delivery: "next-config" },
];

/**
 * Старые адреса-дубли, которые уже отдают редирект (`next.config` не нужен:
 * у каждого свой тонкий page.tsx). Тест сверяет цель с исходником редиректа.
 */
export const LEGACY_REDIRECTS: Readonly<Record<string, string>> = Object.fromEntries(
  ALIAS_REDIRECTS.filter((entry) => entry.delivery !== "next-config").map((entry) => [entry.source, entry.destination]),
);

/** Блок redirects() для next.config.ts — строится только из реестра алиасов. */
export function nextConfigRedirects(): Array<{ source: string; destination: string; permanent: boolean }> {
  return ALIAS_REDIRECTS
    .filter((entry) => entry.delivery === "next-config" || entry.delivery === "both")
    .map(({ source, destination, permanent }) => ({ source, destination, permanent }));
}

/** Запись реестра по старому адресу. */
export function aliasRedirectFor(source: string): AliasRedirectEntry | undefined {
  return ALIAS_REDIRECTS.find((entry) => entry.source === source);
}

export const DUPLICATE_RESOLUTIONS: readonly DuplicateResolution[] = [
  ...Object.entries(LEGACY_REDIRECTS).map(
    ([alias, target]): DuplicateResolution => ({
      id: `legacy:${alias}`,
      label: `Старый адрес ${alias}`,
      canonical: target,
      surfaces: [alias],
      fate: "redirect",
      reason: "Адрес заменён редиректом на канонический раздел; в меню не показывается.",
    }),
  ),
  {
    id: "progress",
    label: "Прогресс: раздел в «Учёбе» и отдельная страница",
    canonical: "/progress",
    surfaces: ["/study#progress"],
    fate: "link-out",
    reason: "Ф6-03: /study держит только короткий переход, подробный расчёт живёт на /progress.",
  },
  {
    id: "today",
    label: "Режим «Сегодня» и сводка дня на главной",
    canonical: "/today",
    surfaces: ["/"],
    fate: "keep-as-view",
    reason: "Один расчёт, две поверхности: главная показывает всё, /today — только сегодняшние дела.",
  },
  {
    id: "home-widgets",
    label: "Виджеты главной (учебный прогресс, долги, тесты, ДЗ)",
    canonical: "/study",
    surfaces: ["homeWidget:academic", "homeWidget:debts", "homeWidget:tests", "homeWidget:homeworkList"],
    fate: "preview",
    reason: "Виджет — компактный предпросмотр с переходом в канонический раздел, а не второй расчёт.",
  },
];

/** Все адреса-дубли, которые не должны появляться в ИА как отдельные разделы. */
export function duplicateSurfaces(): string[] {
  return DUPLICATE_RESOLUTIONS.flatMap((resolution) => [...resolution.surfaces]);
}

/** Канонический адрес для алиаса; канонические адреса возвращаются как есть. */
export function canonicalHref(href: string): string {
  const raw = String(href || "").trim();
  const path = normalizeRoute(raw);
  const redirect = LEGACY_REDIRECTS[path];
  if (redirect) return redirect;
  const hashIndex = raw.indexOf("#");
  const withHash = hashIndex >= 0 ? `${path}${raw.slice(hashIndex)}` : path;
  for (const resolution of DUPLICATE_RESOLUTIONS) {
    if (resolution.surfaces.includes(withHash)) return resolution.canonical;
  }
  return raw || path;
}

/** Описание дубля, к которому относится адрес или блок. */
export function duplicateResolution(href: string): DuplicateResolution | null {
  const raw = String(href || "").trim();
  const path = normalizeRoute(raw);
  const hashIndex = raw.indexOf("#");
  const withHash = hashIndex >= 0 ? `${path}${raw.slice(hashIndex)}` : path;
  for (const resolution of DUPLICATE_RESOLUTIONS) {
    if (resolution.surfaces.includes(hashIndex >= 0 ? withHash : path)) return resolution;
  }
  return null;
}
