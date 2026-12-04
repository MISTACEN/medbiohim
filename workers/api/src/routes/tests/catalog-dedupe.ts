/**
 * Поиск тестов-копий (вынесено из `01-catalog.ts`).
 *
 * Дубли: тест, который на ≥90% состоит из вопросов более крупного теста,
 * считается его копией и не показывается отдельной карточкой. Подразделы
 * (`phys_sub:`) — намеренные срезы полного теста, дублями не считаются.
 */
export function findDuplicateTests(
  items: any[],
  questionSets: Map<string, Set<string>>,
): Map<string, string> {
  const duplicateOf = new Map<string, string>();
  const kept: { id: string; set: Set<string> }[] = [];
  const sourceKeyById = new Map(items.map((item: any) => [String(item.id), String(item.source_key || "")]));
  const bySize = items
    .map((item: any) => String(item.id))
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
