"use client";

/**
 * Таблица разбора соответствий: слева — что сопоставляли, справа — что выбрано
 * и что было правильно. Показывается только в подготовке, когда ответ уже
 * проверен: в контроле и экзамене разбор не раскрывается.
 */
import { Check, X } from "lucide-react";
import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { buildMatchPairs } from "@/components/test-prep/match-breakdown";

export function MatchBreakdown({
  reference,
  given,
  leftLabels,
}: {
  reference: string;
  given: string;
  leftLabels: string[];
}) {
  const pairs = buildMatchPairs(reference, given, leftLabels);
  if (!pairs) return null;

  return (
    <div data-testid="match-breakdown" className="mt-2 overflow-hidden rounded-lg border border-current/20">
      <table className="w-full text-left text-xs sm:text-sm">
        <thead className="bg-black/5">
          <tr>
            <th className="px-2 py-1 font-semibold">Сопоставление</th>
            <th className="px-2 py-1 font-semibold">Ваш ответ</th>
            <th className="px-2 py-1 font-semibold">Эталон</th>
          </tr>
        </thead>
        <tbody>
          {pairs.map((pair, index) => (
            <tr key={`${pair.left}-${index}`} className="border-t border-current/10 align-top">
              <td className="px-2 py-1">
                <ChemRichText text={pair.left} className="inline" />
              </td>
              <td className="px-2 py-1">
                <span className="inline-flex items-start gap-1">
                  {pair.ok ? (
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-label="верно" />
                  ) : (
                    <X className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-label="неверно" />
                  )}
                  <ChemRichText text={pair.given || "—"} className="inline" />
                </span>
              </td>
              <td className="px-2 py-1">
                <ChemRichText text={pair.ok ? pair.expected : pair.expected} className="inline" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
