/** Разбор структурных токенов в ответах ИИ.
 *
 * Модель просят отмечать вещества строкой `[smiles:CC(=O)O]`. Из неё рисуется
 * структурная формула рядом с разбором — иначе «3-хлор-2-гидроксибутандиовая
 * кислота» остаётся текстом, по которому не сообразить, где хиральные центры.
 */

export type AiStructureToken = {
  /** SMILES как его написала модель. */
  smiles: string;
  /** Подпись, если модель дала `[smiles:...|Название]`. */
  label?: string;
};

const TOKEN = /\[\s*smiles\s*:\s*([^\]|]+?)\s*(?:\|\s*([^\]]+?)\s*)?\]/gi;

/** Вытаскивает токены и возвращает текст без них. */
export function extractSmilesTokens(input: string): { text: string; tokens: AiStructureToken[] } {
  const tokens: AiStructureToken[] = [];
  const seen = new Set<string>();
  const text = String(input || "").replace(TOKEN, (_m, rawSmiles: string, rawLabel?: string) => {
    const smiles = String(rawSmiles).trim();
    if (!smiles) return "";
    if (!seen.has(smiles)) {
      seen.add(smiles);
      tokens.push({ smiles, label: rawLabel ? String(rawLabel).trim() : undefined });
    }
    return "";
  });
  // токены стояли отдельной строкой — убираем пустые строки, которые остались
  return { text: text.replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n").trim(), tokens: tokens.slice(0, 6) };
}

/** Грубая проверка «похоже на SMILES»: латиница, цифры, скобки, знаки связей. */
export function looksLikeSmiles(value: string): boolean {
  const s = value.trim();
  if (s.length < 2 || s.length > 200) return false;
  if (!/^[A-Za-z0-9@+\-\[\]()=#$:/\\.%]+$/.test(s)) return false;
  return /[A-Za-z]/.test(s);
}
