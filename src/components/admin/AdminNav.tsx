"use client";

/**
 * Единая навигация админ-панели. Один список — для бокового меню,
 * мобильных вкладок и плиток на дашборде /admin.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { AdminSearch } from "@/components/admin/AdminSearch";
import { canSeeAdminItem } from "@/lib/admin/access";
import {
  Activity,
  Folder,
  MapPin,
  ListOrdered,
  Upload,
  BadgeCheck,
  BookOpen,
  Bot,
  CalendarDays,
  ClipboardList,
  Database,
  FileSpreadsheet,
  FileUp,
  Flag,
  Image as ImageIcon,
  GraduationCap,
  History,
  LayoutDashboard,
  Library,
  Layers,
  ListChecks,
  Megaphone,
  Settings2,
  Ticket,
  UploadCloud,
  Users,
  Lock,
} from "lucide-react";

type NavItem = {
  href: string;
  label: string;
  short?: string;
  icon: typeof LayoutDashboard;
  desc: string;
  /** Раздел доступен только роли admin — как и в воркере (STRICT_ADMINS). */
  strictAdmin?: boolean;
};
type NavSection = { title: string; items: NavItem[] };

export const ADMIN_SECTIONS: NavSection[] = [
  {
    title: "Обзор",
    items: [
      { href: "/admin", label: "Дашборд", icon: LayoutDashboard, desc: "Сводка и быстрый переход в любой раздел." },
    ],
  },
  {
    title: "Учебный процесс",
    items: [
      { href: "/admin/schedule", label: "Расписание", icon: CalendarDays, desc: "Сетка занятий по группам и семестрам." },
      { href: "/admin/academic", label: "Предметы и группы", icon: GraduationCap, desc: "Дисциплины, курсы, семестры и учебные группы." },
      { href: "/admin/groups", label: "Управление группой", icon: Users, short: "Группы", desc: "Состав, добавление по email, староста, название, год поступления, поток и семестр." },
      { href: "/admin/teachers", label: "Преподаватели", icon: GraduationCap, short: "Преподаватели", strictAdmin: true, desc: "Область преподавателя: назначенные группы и студенты." },
      { href: "/admin/tests", label: "Тесты", icon: FileSpreadsheet, short: "Тесты", desc: "Тесты, варианты и привязка к темам." },
      { href: "/admin/test-questions", label: "Вопросы тестов", icon: ListChecks, short: "Вопросы тестов", desc: "Редактирование и архивирование вопросов." },
      { href: "/tests", label: "Банк вопросов", icon: Library, short: "Банк", desc: "Публичный банк вопросов с ответами." },
      { href: "/admin/questions", label: "Экзаменационные билеты", icon: Ticket, short: "Билеты", desc: "Билеты и экзаменационные вопросы." },
      { href: "/admin/answers", label: "Типы ответа", icon: ListChecks, short: "Типы ответа", desc: "Короткий (строка цифр) и развёрнутый (эталон по шагам) ответы в банке вопросов." },
      { href: "/admin/mnemonics", label: "Мнемоники ИИ", icon: ListChecks, short: "Мнемоники", desc: "Одобрение или отклонение мнемоник, предложенных ИИ, до публикации в контент." },
      { href: "/admin/lectures", label: "AI-лекции", icon: BookOpen, short: "Лекции", desc: "Редактор лекций, формулы, медиа и публикация." },
      { href: "/admin/attestations", label: "Аттестации", icon: ClipboardList, desc: "Аттестации и коллоквиумы." },
    ],
  },
  {
    title: "Студенты и контент",
    items: [
      { href: "/admin/users", label: "Пользователи и роли", icon: Users, short: "Пользователи", strictAdmin: true, desc: "Роли, группа, курс и семестр для каждого студента." },
      { href: "/admin/preparation-guides", label: "Методички препаратов", icon: Library, short: "Методички", strictAdmin: true, desc: "Признаки, структуры и шаги поиска для атласа и диагностикума." },
      { href: "/admin/trainer-cards", label: "Карточки препаратов", icon: ImageIcon, short: "Карточки", strictAdmin: true, desc: "Изображения препарата, подписи к структурам и архив вместо удаления." },
      { href: "/admin/srs-images", label: "Карточки SRS без фото", icon: ImageIcon, short: "SRS фото", strictAdmin: true, desc: "Привязка изображений препаратов к карточкам повторения без фото." },
      { href: "/admin/import/bonus", label: "Импорт бонус-набора", icon: Upload, short: "Импорт", strictAdmin: true, desc: "Манифест набора: что уже в банке, а что ещё нет." },
      { href: "/admin/moderation", label: "Модерация", icon: Activity, short: "Модерация", strictAdmin: true, desc: "Заявки в атлас, очередь Мастерской и запросы старост: общий вход." },
      { href: "/admin/diagnosticum/sets", label: "Наборы диагностикума", icon: ListOrdered, short: "Наборы", strictAdmin: true, desc: "Состав «Первой диагностики»: порядок, номера и ключи методичек." },
      { href: "/admin/preparation-submissions", label: "Заявки в атлас", icon: BadgeCheck, short: "Заявки", strictAdmin: true, desc: "Снимки студентов: опубликовать в общем атласе или вернуть с пояснением." },
      { href: "/admin/hotspots", label: "Подписи на снимке", icon: MapPin, short: "Подписи на снимке", strictAdmin: true, desc: "Координаты подписей на снимках: клик по месту, перетаскивание, сохранение." },
      { href: "/admin/em-captions", label: "Подписи электронограмм", icon: ImageIcon, short: "Подписи ЭМ", strictAdmin: true, desc: "Пакетная сверка подписей из архива методичек и запись в карточки." },
      { href: "/admin/system", label: "Здоровье системы", icon: Activity, short: "Здоровье", strictAdmin: true, desc: "API, диагностикум, карточки, история, статистика и манифесты — одним экраном." },
      { href: "/admin/access", label: "Доступы к разделам", icon: Lock, short: "Доступы", strictAdmin: true, desc: "Разделы open/restricted, разрешения пользователям и группам, журнал доступа." },
      { href: "/admin/announcements", label: "Объявления и сайт", icon: Megaphone, short: "Объявления", desc: "Новости и тексты главной страницы." },
      { href: "/admin/workshop", label: "Мастерская", icon: Layers, desc: "Очередь публикаций, жалобы и режим публикации." },
      { href: "/admin/files", label: "Файлы", icon: Folder, short: "Файлы", strictAdmin: true, desc: "Все загруженные файлы: владелец, тип, размер и удаление." },
      { href: "/admin/tools", label: "ДЗ, файлы, диагностика", icon: Settings2, short: "ДЗ / файлы", desc: "Проверка ДЗ, материалы, сообщество, Storage, health." },
    ],
  },
  {
    title: "Импорт",
    items: [
      { href: "/admin/test-import", label: "DOCX → Тест", icon: FileUp, short: "DOCX тест", strictAdmin: true, desc: "Быстрая загрузка теста из Word с предпросмотром." },
      { href: "/admin/content-import", label: "Импорт тестов", icon: FileSpreadsheet, short: "Excel тесты", strictAdmin: true, desc: "Excel → тесты, вопросы и порядок." },
      { href: "/admin/content-package", label: "Импорт контента", icon: UploadCloud, short: "Контент", strictAdmin: true, desc: "Пакет документов, материалов и препаратов." },
      { href: "/admin/telegram", label: "Telegram → ДЗ", icon: Bot, short: "Telegram", strictAdmin: true, desc: "Привязка чатов групп и проверка webhook." },
    ],
  },
  {
    title: "Система",
    items: [
      { href: "/admin/audit", label: "Аудит и откат", icon: History, short: "Аудит", strictAdmin: true, desc: "Кто и что менял в контенте, diff и откат к версии." },
      { href: "/admin/database", label: "База данных / SQL", icon: Database, short: "База / SQL", strictAdmin: true, desc: "Подключения, схема, строки и SQL-редактор." },
      { href: "/admin/api-logs", label: "Журнал API", icon: Activity, short: "Журнал API", desc: "Endpoint, источник, статус и задержки." },
      { href: "/admin/ai", label: "ИИ-провайдеры", icon: Bot, short: "ИИ-провайдеры", desc: "Какие ИИ включены: ключ, доступность, причина отказа и как включить провайдера." },
      { href: "/admin/ai-usage", label: "ИИ-расход", icon: Bot, short: "ИИ-расход", desc: "Вызовы ИИ: функции, провайдеры, задержки, квоты." },
      { href: "/admin/problems", label: "Проблемы и жалобы", icon: Flag, short: "Жалобы", desc: "Обращения студентов и очередь работ." },
    ],
  },
];

export function isAdminRoute(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(href + "/");
}

export function AdminNav() {
  const pathname = usePathname();
  const { user } = useAuth();
  // Прячем то, что сервер всё равно отклонит: студент не должен видеть CMS-разделы.
  // useMemo — чтобы поиск и «недавние» не перезапускались на каждый рендер.
  const sections = useMemo(
    () =>
      ADMIN_SECTIONS.map((section) => ({
        ...section,
        items: section.items.filter((item) => canSeeAdminItem(item, user?.roles)),
      })).filter((section) => section.items.length > 0),
    [user?.roles]
  );
  const flat = sections.flatMap((section) => section.items);
  if (!flat.length) return null;

  return (
    <>
      <aside className="card hidden h-fit space-y-1 p-2 lg:sticky lg:top-4 lg:block" aria-label="Разделы админ-панели">
        <AdminSearch sections={sections} />
        {sections.map((section) => (
          <div key={section.title} className="pb-1">
            <div className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">{section.title}</div>
            {section.items.map(({ href, label, icon: Icon, desc }) => {
              const active = isAdminRoute(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  title={desc}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition ${active ? "bg-indigo-50 text-indigo-700" : "text-[var(--muted)] hover:bg-[var(--surface-muted)]"}`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </aside>

      {/* B-187: на телефоне была одна лента 4 310 px — группы в ней не читались.
          Теперь разделы идут друг под другом, а пункты переносятся по строкам. */}
      <nav className="space-y-2 lg:hidden" aria-label="Разделы админ-панели">
        <AdminSearch sections={sections} />
        {sections.map((section) => (
          <div key={section.title}>
            <div className="px-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">{section.title}</div>
            <div className="flex flex-wrap gap-1.5">
              {section.items.map(({ href, label, short, icon: Icon }) => {
                const active = isAdminRoute(pathname, href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold ${active ? "border-[var(--primary)] bg-indigo-600 text-white" : "border-[var(--border)] bg-white text-[var(--text)]"}`}
                  >
                    <Icon className="h-4 w-4" />
                    {short || label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </>
  );
}
