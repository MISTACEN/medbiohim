/**
 * Поиск тестов-копий (вынесено из `01-catalog.ts`).
 *
 * Дубли: тест, который на ≥90% состоит из вопросов более крупного теста,
 * считается его копией и не показывается отдельной карточкой. Подразделы
 * (`phys_sub:`) — намеренные срезы полного теста, дублями не считаются.
 *
 * Отдельное правило для legacy-архива химии: `chem-archive:<X>` — старая
 * копия `portal_mc_test:chem-archive-<X>` (одинаковый `title`, тот же банк,
 * позже переимпортирован под новым `source_key`). Пересечение вопросов у части
 * пар ниже порога 90% (l4 84.4%, l10 87.5%), а при равном размере правило 90%
 * оставляло в каталоге старую карточку и прятало новую — поэтому близнец
 * определяется по `source_key`, а не по составу: старая скрывается всегда,
 * новая остаётся.
 */

/** Legacy-ключи тестов старого архива химии: `chem-archive:<X>`. */
const LEGACY_CHEM_ARCHIVE_PREFIX = "chem-archive:";
/** Новый ключ того же банка после переимпорта: `portal_mc_test:chem-archive-<X>`. */
const PORTAL_CHEM_ARCHIVE_PREFIX = "portal_mc_test:chem-archive-";

/**
 * Пары «legacy-копия → её близнец»: для каждого `chem-archive:<X>` в `items`
 * ищется `portal_mc_test:chem-archive-<X>` среди тех же `items`. Возвращает
 * Map legacyId → newId; тест без близнеца в Map не попадает и остаётся виден.
 */
function legacyChemArchiveTwins(items: any[]): Map<string, string> {
  const idBySourceKey = new Map<string, string>();
  for (const item of items) {
    const key = String(item?.source_key || "");
    if (key && !idBySourceKey.has(key)) idBySourceKey.set(key, String(item.id));
  }
  const twins = new Map<string, string>();
  for (const item of items) {
    const key = String(item?.source_key || "");
    if (!key.startsWith(LEGACY_CHEM_ARCHIVE_PREFIX)) continue;
    const suffix = key.slice(LEGACY_CHEM_ARCHIVE_PREFIX.length);
    if (!suffix) continue;
    const twinId = idBySourceKey.get(PORTAL_CHEM_ARCHIVE_PREFIX + suffix);
    if (twinId && twinId !== String(item.id)) twins.set(String(item.id), twinId);
  }
  return twins;
}

export function findDuplicateTests(
  items: any[],
  questionSets: Map<string, Set<string>>,
): Map<string, string> {
  const duplicateOf = new Map<string, string>();
  const kept: { id: string; set: Set<string> }[] = [];
  const sourceKeyById = new Map(items.map((item: any) => [String(item.id), String(item.source_key || "")]));
  // Legacy-копии chem-archive:<X> скрываются сразу, до правила 90%: они не
  // попадают в `kept` и не могут «спрятать» новую карточку как своё продолжение.
  const legacyTwins = legacyChemArchiveTwins(items);
  for (const [legacyId, twinId] of legacyTwins) duplicateOf.set(legacyId, twinId);
  const bySize = items
    .map((item: any) => String(item.id))
    .filter((id: string) => !legacyTwins.has(id))
    .filter((id: string) => !(sourceKeyById.get(id) || "").startsWith("phys_sub:"))
    .filter((id: string) => (questionSets.get(id)?.size || 0) > 0)
    .sort((a: string, b: string) => {
      const bySize = questionSets.get(b)!.size - questionSets.get(a)!.size;
      if (bySize !== 0) return bySize;
      // При равном составе оставляем канонический «Полный тест» с подразделами.
      const rank = (id: string) => ((sourceKeyById.get(id) || "").startsWith("phys_full:") ? 0 : 1);
      return rank(a) - rank(b);
    });
  for (const id of bySize) {
    const set = questionSets.get(id)!;
    // Копия — тот же набор под другим названием: ≥90% вопросов входят в
    // другой банк, и он больше лишь на 30%. Более крупные сборники (мега-микс,
    // «все закрытые тесты») и тематические срезы дублями НЕ считаются.
    const container = kept.find((k) => {
      if (k.set.size > set.size * 1.3) return false;
      let inter = 0;
      for (const q of set) if (k.set.has(q)) inter++;
      return inter / set.size >= 0.9;
    });
    if (container) duplicateOf.set(id, container.id);
    else kept.push({ id, set });
  }
  return duplicateOf;
}
