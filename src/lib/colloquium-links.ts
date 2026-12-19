/**
 * Пак 9, задача 62: связь вопроса коллоквиума с методичкой и лекциями.
 *
 * В данных вопроса уже есть две опоры: `source` (файл разбора и раздел) и
 * `lectures` (id лекций). До этого модуля и то и другое в интерфейсе было
 * только текстом или не показывалось вовсе. Здесь — чистый разбор ссылок:
 *   - методичка раздела — файл из `public/library` (та же карта, что в
 *     `src/lib/library.ts`, продублирована намеренно: lib не должен тянуть
 *     поисковый индекс ради семи ссылок);
 *   - лекции — стабильные id, страница `/lectures/<id>`;
 *   - источник разбора — «файл · раздел» из `docs/physiology-explanations`.
 *
 * Названия лекций взяты из их front matter (`id`, `title`), поэтому подпись
 * ссылки можно показывать без запроса к API.
 */

import { mediaUrl } from "./media-url";

export type ManualLink = { title: string; href: string };

export type LectureLink = { id: string; title: string; href: string };

export type SourceRef = { file: string; section: string; label: string };

export type QuestionLinkInput = {
  source?: string | null;
  lectures?: readonly string[] | null;
};

/** Методичка раздела коллоквиума: ключ — id раздела в реестре. */
export const COLLOQUIUM_MANUALS: Record<string, ManualLink> = {
  vozbudimye: {
    title: "Вводное занятие. Физиология возбудимых систем",
    href: mediaUrl("/library/physiology/vozbudimye-sistemy.docx"),
  },
  cns: {
    title: "Физиология ЦНС",
    href: mediaUrl("/library/physiology/cns.doc"),
  },
  krov: {
    title: "Физиология крови и эндокринной системы",
    href: mediaUrl("/library/physiology/krov-endokrin.doc"),
  },
  dyhanie: {
    title: "Физиология дыхания и выделения",
    href: mediaUrl("/library/physiology/dyhanie-vydelenie.doc"),
  },
  pishchevarenie: {
    title: "Физиология пищеварения и обмена веществ",
    href: mediaUrl("/library/physiology/pishchevarenie-obmen.docx"),
  },
  serdce: {
    title: "Физиология системы кровообращения",
    href: mediaUrl("/library/physiology/serdce-sosudistaya.doc"),
  },
  sensornye: {
    title: "Сенсорные системы и ВНД",
    href: mediaUrl("/library/physiology/sensornye-vnd.doc"),
  },
};

/** Каталог лекций курса физиологии: id → название из front matter лекции. */
export const PHYSIOLOGY_LECTURE_TITLES: Record<string, string> = {
  "lec-44db6ebee0344e24":
    "Предмет и методы исследования в физиологии. Основные понятия физиологической функции и её регуляции",
  "lec-7f9d0be106de460f":
    "Физиология клетки. Биоэлектрические явления в живых тканях. Механизмы формирования потенциала покоя и потенциала действия",
  "lec-8c7c3b4980a04971":
    "Методы исследования характеристик возбудимых тканей. Законы раздражения возбудимых структур",
  "lec-f032784e3caf4e67":
    "Физиология мышечного сокращения. Функционирование нервно-мышечного синапса",
  "lec-7689425cf2c14023":
    "Физиология нервной клетки. Интегративная функция нейрона. Проведение возбуждения по нервным волокнам",
  "lec-75da7a3c6a354eed":
    "Рефлекс как элементарный акт нервной регуляции. Механизмы координации рефлекторной деятельности и торможения в ЦНС",
  "lec-fc517dbd545b422c":
    "Частная физиология ЦНС. Особенности организации соматической нервной системы",
  "lec-7a1a41c1be12466b": "Физиология вегетативной нервной системы (ВНС)",
  "lec-600c4ab31d684ddf": "Физико-химические свойства крови, состав и функции крови",
  "lec-6fb509db7efb4fbd": "Физиология форменных элементов крови",
  "lec-6940f5d6a7884a58": "Группы крови. Резус-фактор. Физиология гемостаза",
  "lec-c549c1fe308d4bbb": "Гуморальная регуляция физиологических функций. Физиология эндокринной системы",
  "lec-physio-resp-01":
    "Внешнее дыхание. Биомеханизм вдоха и выдоха. Транспорт газов кровью",
  "lec-physio-resp-02":
    "Механизмы ритмогенеза в дыхательном центре. Регуляция дыхания",
  "lec-physio-resp-03": "Физиология выделительной системы",
  "lec-physio-digest-01":
    "Понятие о пищеварительном конвейере. Начальные этапы пищеварения. Пищеварение в ротовой полости",
  "lec-physio-digest-02":
    "Пищеварение в желудке и двенадцатиперстной кишке. Роль поджелудочной железы и печени",
  "lec-physio-digest-03":
    "Пищеварение в тонком и толстом кишечнике. Всасывание в кишечнике",
  "lec-physio-digest-04":
    "Обмен веществ и энергии. Методы исследования основного и рабочего обмена. Физиология рационального питания",
  "lec-physio-digest-05": "Физиология терморегуляции",
  "lec-physio-cardio-01":
    "Функциональные свойства сердечной мышцы. Природа автоматии сердца. Анализ сердечного цикла",
  "lec-physio-cardio-02": "Регуляция деятельности сердца",
  "lec-physio-cardio-03":
    "Физиология кровеносных сосудов. Физиологические методы исследования гемодинамики",
  "lec-physio-cardio-04":
    "Клинико-физиологические методы исследования сердечно-сосудистой системы",
  "lec-physio-cardio-05":
    "Физиология и регуляция регионарного кровотока. Коллоквиум по разделу",
  "lec-physio-sense-01":
    "Физиология соматосенсорной, вкусовой и обонятельной систем человека",
  "lec-physio-sense-02":
    "Физиология зрительной, слуховой и вестибулярной сенсорных систем человека",
  "lec-physio-sense-03":
    "Врожденные и приобретенные формы поведения. Физиология условных рефлексов",
  "lec-physio-sense-04":
    "Психофизиологические особенности личности и поведения человека",
};

/** Адрес страницы лекции по её id. */
export function lectureHref(id: string): string {
  return "/lectures/" + encodeURIComponent(id.trim());
}

/** Название лекции из каталога; для незнакомого id — честная подпись по id. */
export function lectureTitle(id: string): string {
  const key = String(id ?? "").trim();
  const known = PHYSIOLOGY_LECTURE_TITLES[key];
  return known || (key ? "Лекция " + key : "");
}

/** Методичка раздела; для неизвестного раздела — null, а не чужая ссылка. */
export function manualForSection(sectionId: string | null | undefined): ManualLink | null {
  const key = String(sectionId ?? "").trim().toLowerCase();
  if (!key) return null;
  return Object.prototype.hasOwnProperty.call(COLLOQUIUM_MANUALS, key) ? COLLOQUIUM_MANUALS[key] : null;
}

/**
 * Короткая подпись ссылки на лекцию: длинные академические названия режутся
 * по границе слова, чтобы список из 3–5 ссылок не превращался в полотно.
 */
export function shortLectureTitle(title: string, max = 64): string {
  const clean = String(title ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  const head = space > max * 0.6 ? cut.slice(0, space) : cut;
  return head.replace(/[.,;:–—-]+$/u, "").trim() + "…";
}

/**
 * Разбор строки источника. `data.ts` склеивает файл и раздел через « · »,
 * а раздел сам может содержать « · » («Занятие 1 · Контрольный вопрос 7»),
 * поэтому делим только по первому разделителю.
 */
export function parseSourceRef(source: string | null | undefined): SourceRef | null {
  const raw = String(source ?? "").replace(/\s+/g, " ").trim();
  if (!raw) return null;
  const parts = raw.split(" · ");
  const file = (parts.shift() ?? "").trim();
  if (!file) return null;
  const section = parts.join(" · ").trim();
  return { file, section, label: section ? file + " · " + section : file };
}

/** Ссылки на лекции вопроса: без дублей, в порядке данных. */
export function lectureLinks(ids: readonly string[] | null | undefined): LectureLink[] {
  const seen = new Set<string>();
  const out: LectureLink[] = [];
  for (const raw of ids ?? []) {
    const id = String(raw ?? "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, title: lectureTitle(id), href: lectureHref(id) });
  }
  return out;
}

export type QuestionLinks = {
  manual: ManualLink | null;
  source: SourceRef | null;
  lectures: LectureLink[];
};

/** Все материалы вопроса: методичка раздела, источник разбора и лекции. */
export function questionLinks(
  question: QuestionLinkInput | null | undefined,
  sectionId?: string | null,
): QuestionLinks {
  return {
    manual: manualForSection(sectionId),
    source: parseSourceRef(question?.source ?? null),
    lectures: lectureLinks(question?.lectures ?? []),
  };
}
