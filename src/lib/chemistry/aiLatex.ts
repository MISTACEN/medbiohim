/**
 * LaTeX из ответов модели → читаемый текст.
 *
 * Модель любит писать `\[ \text{Ar–C≡N} \rightleftharpoons \text{Ar}+=C=N- \]`,
 * а ответ рендерится обычным markdown без KaTeX: студент видит служебные
 * команды вместо схемы. Здесь остатки TeX переводятся в Unicode и markdown.
 */

const COMMANDS: Array<[RegExp, string]> = [
  [/\\rightleftharpoons|\\leftrightharpoons|\\rightleftarrows/g, " ⇌ "],
  [/\\longrightarrow|\\rightarrow|\\to\b/g, " → "],
  [/\\longleftarrow|\\leftarrow|\\gets\b/g, " ← "],
  [/\\leftrightarrow|\\longleftrightarrow/g, " ↔ "],
  [/\\rightleftharpoons/g, " ⇌ "],
  [/\\pm\b/g, "±"],
  [/\\mp\b/g, "∓"],
  [/\\cdot/g, "·"],
  [/\\times/g, "×"],
  [/\\degree|\\circ/g, "°"],
  [/\\Delta/g, "Δ"],
  [/\\alpha/g, "α"],
  [/\\beta/g, "β"],
  [/\\gamma/g, "γ"],
  [/\\pi\b/g, "π"],
  [/\\sigma\b/g, "σ"],
  [/\\approx/g, "≈"],
  [/\\neq|\\ne\b/g, "≠"],
  [/\\leq|\\le\b/g, "≤"],
  [/\\geq|\\ge\b/g, "≥"],
  [/\\sum/g, "Σ"],
  [/\\infty/g, "∞"],
];

/** Разворачивает обёртки \text{…}, \mathrm{…}, \ce{…} — внутри обычный текст. */
function unwrapBraced(text: string, command: string): string {
  const re = new RegExp(`\\\\${command}\\s*\\{`, "g");
  let result = "";
  let index = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    result += text.slice(index, match.index);
    let depth = 1;
    let cursor = match.index + match[0].length;
    while (cursor < text.length && depth > 0) {
      const ch = text[cursor];
      if (ch === "{") depth += 1;
      else if (ch === "}") depth -= 1;
      cursor += 1;
    }
    result += text.slice(match.index + match[0].length, depth === 0 ? cursor - 1 : cursor);
    index = cursor;
    re.lastIndex = cursor;
  }
  return result + text.slice(index);
}

export function latexToText(raw: string): string {
  let text = String(raw ?? "");
  if (!text) return text;

  // \[ … \], \( … \), $$…$$, $…$ — снимаем обёртки, но содержимое оставляем.
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => `\n${inner.trim()}\n`);
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner: string) => inner.trim());
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, (_m, inner: string) => `\n${inner.trim()}\n`);
  text = text.replace(/(?<!\\)\$([^\n$]+?)\$/g, (_m, inner: string) => inner.trim());

  for (const command of ["text", "mathrm", "textrm", "mathbf", "mathit", "ce", "operatorname"]) {
    text = unwrapBraced(text, command);
  }
  text = text.replace(/\\[dt]frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1/$2");
  text = text.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "($1)/($2)");
  text = text.replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)");
  for (const [re, replacement] of COMMANDS) text = text.replace(re, replacement);
  // Служебные пробелы и переносы TeX.
  text = text.replace(/\\[,;:! ]/g, " ").replace(/\\\\/g, "\n");
  text = text.replace(/([A-Za-z)\]])([+-])(?![A-Za-z0-9])/g, (whole, before: string, sign: string) =>
    sign === "+" ? `${before}⁺` : `${before}⁻`,
  );
  // Остаточные команды вида \unknown — убираем вместе с обратным слешем.
  text = text.replace(/\\[A-Za-z]+/g, "");
  return text.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
