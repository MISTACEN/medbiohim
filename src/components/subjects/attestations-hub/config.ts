/**
 * Аттестации: две оси навигации без React.
 *
 * kind — что сдаёшь (коллоквиум, контрольная, зачёт, экзамен, билеты),
 * section — раздел курса внутри коллоквиума. Обе оси живут в URL:
 * `?tab=attestations&kind=colloquium&section=cns`. Здесь только чистые
 * функции, поэтому их поведение проверяется тестом без браузера.
 */

export const ATTESTATION_KINDS = ["colloquium", "control", "credit", "exam", "tickets"] as const;
export type AttestationKind = (typeof ATTESTATION_KINDS)[number];

/** Подписи плашек. Порядок осей совпадает с ATTESTATION_KINDS. */
export const KIND_LABELS: Record<AttestationKind, string> = {
  colloquium: "Коллоквиумы",
  control: "Контрольные",
  credit: "Зачёт",
  exam: "Экзамен",
  tickets: "Билеты",
};

/** Русское склонение по числу: 1 раздел, 2 раздела, 5 разделов. */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n)) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

/** Подпись счётчика под плашкой: «7 разделов», «41 вопрос». */
const KIND_COUNTERS: Record<AttestationKind, (count: number) => string> = {
  colloquium: (n) => `${n} ${plural(n, "раздел", "раздела", "разделов")}`,
  control: (n) => `${n} ${plural(n, "работа", "работы", "работ")}`,
  credit: (n) => `${n} ${plural(n, "зачёт", "зачёта", "зачётов")}`,
  exam: (n) => `${n} ${plural(n, "вопрос", "вопроса", "вопросов")}`,
  tickets: (n) => `${n} ${plural(n, "банк", "банка", "банков")}`,
};

/**
 * Старые вкладки, которые стали алиасами раздела «Аттестации». Адрес
 * `?tab=exam` открывает тот же раздел с `kind=exam`; ссылки из планов
 * кафедр и sitemap не должны попадать в пустую панель.
 */
export const TAB_KIND_ALIASES: Record<string, AttestationKind> = {
  colloquium: "colloquium",
  exam: "exam",
  tickets: "tickets",
};

/**
 * Какие типы работ показывать. Коллоквиум живёт не в API-счётчиках, а в
 * реестре разделов предмета (`colloquium/registry.ts`): нет разделов — нет
 * плашки, и это решается данными, а не списком предметов в коде. Остальные
 * типы появляются по счётчику, но прячет только ПОДТВЕРЖДЁННЫЙ ноль (У-810):
 * `undefined` — «ещё не известно или источник не ответил», такой тип не прячем,
 * иначе сбой API выглядел бы как «раздела нет».
 */
export function availableKinds(
  colloquiumSections: number,
  counts: Partial<Record<AttestationKind, number>> | null | undefined,
): AttestationKind[] {
  return ATTESTATION_KINDS.filter((kind) => {
    if (kind === "colloquium") return colloquiumSections > 0;
    const value = counts ? counts[kind] : undefined;
    if (value === undefined) return true;
    return value > 0;
  });
}

export function isAttestationKind(value: unknown): value is AttestationKind {
  return typeof value === "string" && (ATTESTATION_KINDS as readonly string[]).includes(value);
}

/** `kind` из query: неизвестное значение — null, а не «первый попавшийся». */
export function parseKind(value: string | null | undefined): AttestationKind | null {
  return isAttestationKind(value) ? value : null;
}

/** Тип работы, который означает старый адрес вкладки (`?tab=exam`). */
export function kindForTab(tab: string | null | undefined): AttestationKind | null {
  if (!tab) return null;
  return TAB_KIND_ALIASES[tab] ?? null;
}

/**
 * Какой kind показать: запрошенный, если он доступен, иначе первый доступный.
 * `null` — у предмета вообще нет аттестаций.
 */
export function pickKind(
  requested: AttestationKind | null | undefined,
  available: readonly AttestationKind[],
): AttestationKind | null {
  if (!available.length) return null;
  if (requested && available.includes(requested)) return requested;
  return available[0];
}

/** Раздел коллоквиума: запрошенный, если существует, иначе первый. */
export function pickSection(
  requested: string | null | undefined,
  sections: readonly { id: string }[],
): string | null {
  if (!sections.length) return null;
  if (requested && sections.some((section) => section.id === requested)) return requested;
  return sections[0].id;
}

/** Строка query для адреса раздела: `tab=attestations&kind=…&section=…`. */
export function attestationsQuery(kind?: AttestationKind | null, section?: string | null): string {
  const params = new URLSearchParams();
  params.set("tab", "attestations");
  if (kind) params.set("kind", kind);
  if (section) params.set("section", section);
  return params.toString();
}

/** Подпись счётчика; `null` — счётчика нет (ещё не посчитали). */
export function kindCounter(kind: AttestationKind, count: number | null | undefined): string | null {
  if (count == null || !Number.isFinite(count) || count <= 0) return null;
  return KIND_COUNTERS[kind](Math.trunc(count));
}
