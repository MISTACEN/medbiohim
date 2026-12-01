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

/**
 * SMILES без разметки: модель часто пишет списком «Phenol (правильный ответ):
 * c1ccc(cc1)O». Такую строку нельзя показать студенту как текст — из неё нужно
 * нарисовать структуру. Возвращает текст без найденных SMILES и токены с
 * подписью из начала строки.
 */
const SMILES_TOKEN = /^[A-Za-z0-9@+\-\[\]()=#$:/\\.%]{4,200}$/;
const LINE_WITH_SMILES = /^([^:\n]{2,120}):\s*([A-Za-z0-9@+\-\[\]()=#$:/\\.%]{4,200})\s*$/;

/** Похоже ли на SMILES: есть атомы и хотя бы один признак структуры. */
export function looksLikeStructure(value: string): boolean {
  const s = value.trim();
  if (!SMILES_TOKEN.test(s)) return false;
  if (!/[A-Za-z]/.test(s)) return false;
  // «Benzonitrile» — слово, а не SMILES: нужен знак связи, скобка или ring closure.
  return /[=#()\[\]]/.test(s) || /[A-Za-z]\d/.test(s);
}

export function findBareSmiles(input: string): { text: string; tokens: AiStructureToken[] } {
  const lines = String(input || "").split("\n");
  const tokens: AiStructureToken[] = [];
  const kept: string[] = [];
  for (const line of lines) {
    const match = LINE_WITH_SMILES.exec(line.trim());
    if (match && looksLikeStructure(match[2])) {
      const label = match[1]
        .replace(/\((?:правильный|верный|ваш)\s+[^)]*\)/gi, "")
        .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "")
        .replace(/[—–-]\s*$/, "")
        .trim();
      tokens.push({ smiles: match[2].trim(), label: label || undefined });
      kept.push(label ? `${label}:` : "");
      continue;
    }
    kept.push(line);
  }
  if (!tokens.length) return { text: input, tokens: [] };
  const text = kept.join("\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { text, tokens: tokens.slice(0, 6) };
}
