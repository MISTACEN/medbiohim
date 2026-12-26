import { FlatCompat } from "@eslint/eslintrc";
import jsxA11y from "eslint-plugin-jsx-a11y";
import path from "node:path";
import { fileURLToPath } from "node:url";

const compat = new FlatCompat({ baseDirectory: path.dirname(fileURLToPath(import.meta.url)) });

/* ── У-172: запрет новой хардкод-палитры ──────────────────────────────────
   Два правила на строковые литералы `src/**` (className, style, данные):
     1) medbiohim/no-raw-palette-class — сырые классы Tailwind (`bg-blue-500`,
        `text-slate-700`, `border-indigo-200`…);
     2) medbiohim/no-color-literal     — цветовые литералы (`#fff`, `rgb(...)`, `hsl(...)`).
   Уровень — "warn": в src уже тысячи таких вхождений (они в базе храповика),
   поэтому новые сразу видны в редакторе и в логе `npm run lint`, а старый код
   ошибок не даёт (CI: «Lint (0 errors required)»).
   Жёсткий гейт «счёт не растёт» — фитнес-тест
   test/design-contract.test.mjs → «хардкод-палитра во всём src не растёт (У-172)»
   (baseline 4076 классов / 276 hex / 40 rgb|hsl на 20.12.2026).
   Шаблоны RAW_PALETTE_CLASS и COLOR_LITERAL должны совпадать с теми, что в тесте. */
const RAW_PALETTE_CLASS =
  /(?<![\w-])(?:hover:|focus:|active:|focus-visible:|group-hover:|dark:)?(?:bg|text|border(?:-[trblxy])?|from|via|to|ring(?:-offset)?|fill|stroke|decoration|outline|divide|placeholder|accent|caret)-(?:slate|indigo|blue|emerald|amber|rose|red|green|gray|grey|zinc|violet|purple|teal|orange|pink|sky|cyan|lime|yellow|fuchsia|neutral|stone)-(?:50|[1-9]00)(?:\/[0-9]+)?(?![\w-])/g;
const COLOR_LITERAL = /(?<![\w-])(?:#[0-9a-fA-F]{3,8}(?![\w-])|(?:rgba?|hsla?)\s*\()/g;

/** Обходит строковые литералы, шаблонные строки и JSX-текст, отдаёт (текст, смещение). */
function literalScanner(context, pattern, messageId) {
  const sourceCode = context.sourceCode ?? context.getSourceCode();
  function scan(node, text, base) {
    for (const match of String(text).matchAll(pattern)) {
      const start = sourceCode.getLocFromIndex(base + match.index);
      const end = sourceCode.getLocFromIndex(base + match.index + match[0].length);
      context.report({ node, loc: { start, end }, messageId, data: { text: match[0].replace(/\s*\($/, "(...)") } });
    }
  }
  return {
    Literal(node) {
      if (typeof node.value !== "string") return;
      scan(node, sourceCode.getText(node), node.range[0]);
    },
    TemplateElement(node) {
      scan(node, sourceCode.getText(node), node.range[0]);
    },
    JSXText(node) {
      scan(node, sourceCode.getText(node), node.range[0]);
    },
  };
}

/* ── У-139: axe/jsx-a11y ──────────────────────────────────────────────
   jsx-a11y рекомендуемые правила — "warn": новых дефектов доступности видно
   в редакторе и в логе `npm run lint`, старый код ошибок не даёт (CI требует 0 errors).
   Файлы: лишь src/** (tsx-примеры mdx и админские скрипты не проверяем). */
// У-139: срез совещания — два шумных правила для существующего кода
// (control-has-associated-label — 463 вхождения, label-has-for — 314)
// выключены целиком, чтобы warn-набор не превращался в счёт 800+:
// оставшиеся 32 правила дают ~60 предупреждений и не мешают `npm run lint`.
const jsxA11yNoise = new Set([
  "jsx-a11y/control-has-associated-label",
  "jsx-a11y/label-has-for",
]);
const jsxA11yRecommended = Object.fromEntries(
  Object.keys(jsxA11y.configs.recommended.rules)
    .filter((rule) => !jsxA11yNoise.has(rule))
    .map((rule) => [rule, "warn"]),
);

const paletteGuard = {
  rules: {
    "no-raw-palette-class": {
      meta: {
        type: "suggestion",
        docs: { description: "Запрет сырых классов палитры Tailwind (У-172)" },
        schema: [],
        messages: {
          banned:
            "Сырой класс палитры «{{text}}»: возьмите токен темы (text-[var(--text)], bg-[var(--card)], var(--primary-soft), --status-*-bg). У-172: счёт хардкод-палитры в src не растёт (храповик — test/design-contract.test.mjs).",
        },
      },
      create(context) {
        return literalScanner(context, RAW_PALETTE_CLASS, "banned");
      },
    },
    "no-color-literal": {
      meta: {
        type: "suggestion",
        docs: { description: "Запрет цветовых литералов #hex / rgb() / hsl() (У-172)" },
        schema: [],
        messages: {
          banned:
            "Цветовой литерал «{{text}}»: цвет должен приходить из токена темы (var(--text), var(--muted), var(--primary), --status-*-fg/bg). У-172: счёт хардкод-палитры в src не растёт (храповик — test/design-contract.test.mjs).",
        },
      },
      create(context) {
        return literalScanner(context, COLOR_LITERAL, "banned");
      },
    },
  },
};

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // The existing application uses gradual typing; TypeScript's strict
      // compiler remains the enforced type-safety gate.
      "@typescript-eslint/no-explicit-any": "off",
      // underscore-префикс = намеренно неиспользуемое (распаковка полей, резервные параметры)
      "@typescript-eslint/no-unused-vars": ["warn", { "varsIgnorePattern": "^_", "argsIgnorePattern": "^_" }],
    },
  },
  {
    // У-139: jsx-a11y, warn-уровень (см. комментарий выше).
    files: ["src/**/*.{ts,tsx}"],
    plugins: { "jsx-a11y": jsxA11y },
    rules: jsxA11yRecommended,
  },
  {
    // У-172: запрет новой хардкод-палитры (см. комментарий к RAW_PALETTE_CLASS).
    files: ["src/**/*.{ts,tsx}"],
    plugins: { medbiohim: paletteGuard },
    rules: {
      "medbiohim/no-raw-palette-class": "warn",
      "medbiohim/no-color-literal": "warn",
    },
  },
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "**/node_modules/**",
      // Сторонний минифицированный код, отданный браузеру как есть.
      "public/vendor/**",
      // Scratch владельца: черновики и утилиты вне сборки.
      "tmp/**",
      "backend/**",
      "integrations/**",
      "out/**",
      "dist/**",
      "coverage/**",
      "next-env.d.ts",
      // Wrangler build output is generated, not source (workers/api/.wrangler).
      "**/.wrangler/**",
      // Тот же генерат, что и .wrangler: `.wrangler-bundle/` (wrangler dry-run,
      // в .gitignore:57) — иначе eslint падал «Maximum call stack size exceeded»
      // на минифицированном бандле и `npm run lint` показывал 1 error.
      "**/.wrangler-bundle/**",
      // Extension build config is CommonJS and has its own toolchain.
      "browser-extension/**",
      // Игра-лаборатория — отдельное приложение со своим рантаймом: main.js
      // Electron — CommonJS по требованию платформы, а public/lab-game — его
      // же копия для сайта (статика, не часть Next-сборки).
      "games/lab-sim/desktop/**",
      "public/lab-game/**",
      // Historical source snippets kept as reference material for retired CI workflows.
      "scripts/p0/**",
      // Local scratch directories: downloads, dumps and screenshots, not source.
      // Маска общая: агенты создают .tmp2/, .tmp3/ и т. п., и CJS-скрипты оттуда
      // валили линт сотней no-require-imports, хотя в репозиторий не входят.
      ".tmp*/**",
      ".tmp/**",
      ".tmp-arch/**",
      ".tmp-figs/**",
      ".tmp-fixtures/**",
    ],
  },
];

export default eslintConfig;
