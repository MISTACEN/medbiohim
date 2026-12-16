#!/usr/bin/env node
/**
 * Пак 26: опись инвариантов UX (У-200, У-201, У-202, У-203, У-107).
 *
 * Скрипт ничего не меняет: читает исходники и печатает, где инвариант живёт
 * в коде, сколько у него потребителей и есть ли тест. Нужен, чтобы отчёт
 * «сделано» опирался на фактическое состояние репозитория, а не на память.
 *
 * Запуск: node tools/ops/ux-invariants-audit.mjs [--json]
 */
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const srcDir = path.join(root, "src");

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "node_modules" || entry === ".next") continue;
      walk(full, out);
    } else if (/\.(ts|tsx|mjs)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(srcDir);
const rel = (file) => path.relative(root, file).split(path.sep).join("/");
const read = (file) => readFileSync(file, "utf8");

function usageFiles(regex, { skip = [], onlySrc = true } = {}) {
  return files
    .filter((file) => onlySrc && !rel(file).includes("__tests__"))
    .filter((file) => !skip.some((part) => rel(file).includes(part)))
    .filter((file) => regex.test(read(file)))
    .map(rel)
    .sort();
}

function testFiles(regex) {
  return files
    .filter((file) => rel(file).includes("__tests__"))
    .filter((file) => regex.test(rel(file)))
    .map(rel)
    .sort();
}

function has(relPath, regex) {
  const full = path.join(root, relPath);
  if (!existsSync(full)) return false;
  return regex.test(read(full));
}

const report = {
  "У-200": {
    инвариант: "единая обратная связь: спиннер → успех/ошибка → что дальше; подтверждение до необратимого",
    примитивы: {
      ActionFeedback: existsSync(path.join(srcDir, "components/ui/ActionFeedback.tsx")),
      useActionFlow: existsSync(path.join(srcDir, "components/ui/ActionFlow.tsx")),
      экспорт_из_барреля: has("src/components/ui/index.ts", /useActionFlow/),
    },
    потребители_в_приложении: usageFiles(/useActionFlow|<\/?ActionFeedback\b/),
    тесты: testFiles(/action-flow|action-feedback/),
  },
  "У-201": {
    инвариант: "обратимое — сразу + undo-тост на 10 секунд; необратимое — только после подтверждения",
    примитивы: {
      ConfirmDialog_undo: has("src/components/ui/ConfirmDialog.tsx", /function UndoToast/),
      окно_по_умолчанию_10_секунд: has("src/components/ui/ConfirmDialog.tsx", /seconds \?\? 10/),
      правило_в_confirmPolicy: existsSync(path.join(srcDir, "lib/confirmPolicy.ts")),
      тост_над_нижним_меню: has("src/components/ui/ConfirmDialog.tsx", /bottom-\[calc\(84px/),
    },
    потребители_undo: usageFiles(/\bundo\(\{/),
    тесты: testFiles(/confirm-dialog-undo|confirm-undo-default|confirm-policy/),
  },
  "У-202": {
    инвариант: "чужое меняется только через диалог с именем объекта и с undo",
    примитивы: {
      foreignEdit: existsSync(path.join(srcDir, "lib/foreignEdit.ts")),
      перенос_срока_диалог: has("src/components/schedule/HomeworkPlanner.tsx", /Подтверждение переноса срока/),
      перенос_срока_undo: has("src/components/schedule/HomeworkPlanner.tsx", /Вернуть срок/),
    },
    тесты: testFiles(/foreign-edit|homework-reschedule-undo/),
  },
  "У-203": {
    инвариант: "B-224: подпись/иконка «фон не закрывает», начальный фокус, trap, возврат фокуса",
    примитивы: {
      BackdropLockNote: existsSync(path.join(srcDir, "components/ui/BackdropLockNote.tsx")),
      используется_в_TestQuestionModal: has(
        "src/components/admin/tests-hub/TestQuestionModal.tsx",
        /BackdropLockNote/,
      ),
      closeOnBackdrop_false: has(
        "src/components/admin/tests-hub/TestQuestionModal.tsx",
        /closeOnBackdrop=\{false\}/,
      ),
      focus_trap_и_возврат: has("src/components/ui/dialogA11y.ts", /dialogStack\.push\(dialog\)/),
    },
    тесты: testFiles(/test-question-modal-b224|modal-a11y/),
  },
  "У-107": {
    инвариант: "одна навигация: снизу 4 пункта, остальное — в «Ещё» с поиском",
    примитивы: {
      общий_список: existsSync(path.join(srcDir, "components/layout/nav-config.ts")),
      Sidebar_из_общего_списка: has("src/components/layout/Sidebar.tsx", /from "\.\/nav-config"/),
      MobileNav_из_общего_списка: has("src/components/layout/MobileNav.tsx", /from "\.\/nav-config"/),
      поиск_в_ещё_на_десктопе: has("src/components/layout/Sidebar.tsx", /filterByQuery/),
      поиск_в_ещё_на_телефоне: has("src/components/layout/MobileNav.tsx", /filterByQuery/),
    },
    тесты: testFiles(/mobilenav|nav-parity|nav-routes/),
  },
};

if (process.argv.includes("--json")) {
  process.stdout.write(JSON.stringify(report, null, 2) + "\n");
} else {
  for (const [id, data] of Object.entries(report)) {
    console.log(`\n${id}: ${data.инвариант}`);
    for (const [name, value] of Object.entries(data.примитивы)) {
      console.log(`  ${value ? "✔" : "✘"} ${name}`);
    }
    if (Array.isArray(data.потребители_в_приложении)) {
      console.log(
        `  потребители: ${data.потребители_в_приложении.length ? data.потребители_в_приложении.join(", ") : "нет (примитив есть, в экранах ещё не подключён)"}`,
      );
    }
    if (Array.isArray(data.потребители_undo)) {
      console.log(`  undo() в коде: ${data.потребители_undo.join(", ") || "нет"}`);
    }
    console.log(`  тесты: ${data.тесты.join(", ") || "нет"}`);
  }
}
