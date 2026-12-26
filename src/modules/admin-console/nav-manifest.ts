/**
 * У-459 / B-175 — манифест навигации админ-консоли.
 *
 * Один список разделов, пунктов, подписей и признака «только админ» — цель
 * волны 4 (`src/modules/admin-console/wave4.ts`): меню админки собирается из
 * манифеста, а не из литералов в `AdminNav.tsx`. Пока `AdminNav.tsx` ещё
 * держит свой список, тест `b175-moderation-mount.test.tsx` сверяет манифест
 * с живым `ADMIN_SECTIONS` — расхождение невозможно, как у manifest ↔ tabs
 * предметов (У-287).
 *
 * Иконки сюда не входят: это деталь отрисовки, а не контракт маршрута и прав.
 * Чистые данные, без импортов UI и сети.
 */

export interface AdminNavManifestItem {
  /** Маршрут; обязан иметь `src/app/<href>/page.tsx`. */
  href: string;
  label: string;
  /** Короткая подпись для мобильных вкладок и плиток. */
  short?: string;
  /** Раздел доступен только роли admin — как и в воркере (STRICT_ADMINS). */
  strictAdmin: boolean;
  /** Одна строка для поиска Ctrl+K и подсказки. */
  desc: string;
}

export interface AdminNavManifestSection {
  title: string;
  items: readonly AdminNavManifestItem[];
}

export const ADMIN_NAV_MANIFEST: readonly AdminNavManifestSection[] = [
  {
    title: "Обзор",
    items: [
      { href: "/admin", label: "Дашборд", strictAdmin: false, desc: "Сводка и быстрый переход в любой раздел." },
    ],
  },
  {
    title: "Учебный процесс",
    items: [
      { href: "/admin/schedule", label: "Расписание", strictAdmin: false, desc: "Сетка занятий по группам и семестрам." },
      { href: "/admin/academic", label: "Предметы и группы", strictAdmin: false, desc: "Дисциплины, курсы, семестры и учебные группы." },
      { href: "/admin/groups", label: "Управление группой", short: "Группы", strictAdmin: false, desc: "Состав, добавление по email, староста, название, год поступления, поток и семестр." },
      { href: "/admin/teachers", label: "Преподаватели", short: "Преподаватели", strictAdmin: true, desc: "Область преподавателя: назначенные группы и студенты." },
      { href: "/admin/tests", label: "Тесты", short: "Тесты", strictAdmin: false, desc: "Тесты, варианты и привязка к темам." },
      { href: "/admin/test-questions", label: "Вопросы тестов", short: "Вопросы тестов", strictAdmin: false, desc: "Редактирование и архивирование вопросов." },
      { href: "/tests", label: "Банк вопросов", short: "Банк", strictAdmin: false, desc: "Публичный банк вопросов с ответами." },
      { href: "/admin/questions", label: "Экзаменационные билеты", short: "Билеты", strictAdmin: false, desc: "Билеты и экзаменационные вопросы." },
      { href: "/admin/answers", label: "Типы ответа", short: "Типы ответа", strictAdmin: false, desc: "Короткий (строка цифр) и развёрнутый (эталон по шагам) ответы в банке вопросов." },
      { href: "/admin/mnemonics", label: "Мнемоники ИИ", short: "Мнемоники", strictAdmin: false, desc: "Одобрение или отклонение мнемоник, предложенных ИИ, до публикации в контент." },
      { href: "/admin/lectures", label: "AI-лекции", short: "Лекции", strictAdmin: false, desc: "Редактор лекций, формулы, медиа и публикация." },
      { href: "/admin/attestations", label: "Аттестации", strictAdmin: false, desc: "Аттестации и коллоквиумы." },
    ],
  },
  {
    title: "Студенты и контент",
    items: [
      { href: "/admin/users", label: "Пользователи и роли", short: "Пользователи", strictAdmin: true, desc: "Роли, группа, курс и семестр для каждого студента." },
      { href: "/admin/preparation-guides", label: "Методички препаратов", short: "Методички", strictAdmin: true, desc: "Признаки, структуры и шаги поиска для атласа и диагностикума." },
      { href: "/admin/trainer-cards", label: "Карточки препаратов", short: "Карточки", strictAdmin: true, desc: "Изображения препарата, подписи к структурам и архив вместо удаления." },
      { href: "/admin/srs-images", label: "Карточки SRS без фото", short: "SRS фото", strictAdmin: true, desc: "Привязка изображений препаратов к карточкам повторения без фото." },
      { href: "/admin/import/bonus", label: "Импорт бонус-набора", short: "Импорт", strictAdmin: true, desc: "Манифест набора: что уже в банке, а что ещё нет." },
      { href: "/admin/moderation", label: "Модерация", short: "Модерация", strictAdmin: true, desc: "Заявки в атлас, очередь Мастерской и запросы старост: общий вход." },
      { href: "/admin/diagnosticum/sets", label: "Наборы диагностикума", short: "Наборы", strictAdmin: true, desc: "Состав «Первой диагностики»: порядок, номера и ключи методичек." },
      { href: "/admin/preparation-submissions", label: "Заявки в атлас", short: "Заявки", strictAdmin: true, desc: "Снимки студентов: опубликовать в общем атласе или вернуть с пояснением." },
      { href: "/admin/hotspots", label: "Подписи на снимке", short: "Подписи на снимке", strictAdmin: true, desc: "Координаты подписей на снимках: клик по месту, перетаскивание, сохранение." },
      { href: "/admin/em-captions", label: "Подписи электронограмм", short: "Подписи ЭМ", strictAdmin: true, desc: "Пакетная сверка подписей из архива методичек и запись в карточки." },
      { href: "/admin/system", label: "Здоровье системы", short: "Здоровье", strictAdmin: true, desc: "API, диагностикум, карточки, история, статистика и манифесты — одним экраном." },
      { href: "/admin/access", label: "Доступы к разделам", short: "Доступы", strictAdmin: true, desc: "Разделы open/restricted, разрешения пользователям и группам, журнал доступа." },
      { href: "/admin/announcements", label: "Объявления и сайт", short: "Объявления", strictAdmin: false, desc: "Новости и тексты главной страницы." },
      { href: "/admin/workshop", label: "Мастерская", strictAdmin: false, desc: "Очередь публикаций, жалобы и режим публикации." },
      { href: "/admin/files", label: "Файлы", short: "Файлы", strictAdmin: true, desc: "Все загруженные файлы: владелец, тип, размер и удаление." },
      { href: "/admin/tools", label: "ДЗ, файлы, диагностика", short: "ДЗ / файлы", strictAdmin: false, desc: "Проверка ДЗ, материалы, сообщество, Storage, health." },
    ],
  },
  {
    title: "Импорт",
    items: [
      { href: "/admin/test-import", label: "DOCX → Тест", short: "DOCX тест", strictAdmin: true, desc: "Быстрая загрузка теста из Word с предпросмотром." },
      { href: "/admin/content-import", label: "Импорт тестов", short: "Excel тесты", strictAdmin: true, desc: "Excel → тесты, вопросы и порядок." },
      { href: "/admin/content-package", label: "Импорт контента", short: "Контент", strictAdmin: true, desc: "Пакет документов, материалов и препаратов." },
      { href: "/admin/telegram", label: "Telegram → ДЗ", short: "Telegram", strictAdmin: true, desc: "Привязка чатов групп и проверка webhook." },
    ],
  },
  {
    title: "Система",
    items: [
      { href: "/admin/audit", label: "Аудит и откат", short: "Аудит", strictAdmin: true, desc: "Кто и что менял в контенте, diff и откат к версии." },
      { href: "/admin/database", label: "База данных / SQL", short: "База / SQL", strictAdmin: true, desc: "Подключения, схема, строки и SQL-редактор." },
      { href: "/admin/api-logs", label: "Журнал API", short: "Журнал API", strictAdmin: false, desc: "Endpoint, источник, статус и задержки." },
      { href: "/admin/ai", label: "ИИ-провайдеры", short: "ИИ-провайдеры", strictAdmin: false, desc: "Какие ИИ включены: ключ, доступность, причина отказа и как включить провайдера." },
      { href: "/admin/ai-usage", label: "ИИ-расход", short: "ИИ-расход", strictAdmin: false, desc: "Вызовы ИИ: функции, провайдеры, задержки, квоты." },
      { href: "/admin/problems", label: "Проблемы и жалобы", short: "Жалобы", strictAdmin: false, desc: "Обращения студентов и очередь работ." },
    ],
  },
];

/** Все href манифеста в порядке разделов. */
export function adminNavHrefs(): string[] {
  return ADMIN_NAV_MANIFEST.flatMap((section) => section.items.map((item) => item.href));
}

/** Повторы href: один маршрут — один пункт меню (B-175). */
export function duplicateAdminNavHrefs(): string[] {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const href of adminNavHrefs()) {
    if (seen.has(href)) duplicates.push(href);
    else seen.add(href);
  }
  return duplicates;
}

/** Пункт манифеста по href; неизвестный маршрут → undefined. */
export function adminNavItem(href: string): AdminNavManifestItem | undefined {
  for (const section of ADMIN_NAV_MANIFEST) {
    const found = section.items.find((item) => item.href === href);
    if (found) return found;
  }
  return undefined;
}
