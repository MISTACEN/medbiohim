import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const srcDir = fileURLToPath(new URL("./src", import.meta.url));

// Два проекта:
// - unit — чистые утилиты (errors/guards/now-parts/navigation) в окружении node;
// - dom  — клиентский API-клиент (кэш использует window/sessionStorage) и хуки
//          в jsdom с setup-файлом jest-dom.
//
// include намеренно ограничен каталогом src: mjs-файлы из каталога test
// принадлежат node --test и не должны попадать в vitest.
export default defineConfig({
  resolve: { alias: { "@": srcDir } },
  test: {
    setupFiles: ["./vitest.setup.ts"],
    projects: [
      {
        test: {
          name: "unit",
          environment: "node",
          include: [
            "src/lib/__tests__/**/*.test.ts",
            "src/lib/documents/__tests__/**/*.test.ts",
            "src/lib/chemistry/__tests__/**/*.test.ts",
            // MIGRATE-11: route handler /api/media (Next) — allowlist из content_collections.
            "src/app/api/**/__tests__/**/*.test.ts",
            // У-749: нормализованный ключ текста вопроса (паритет с SQL).
            "src/shared/questions/__tests__/**/*.test.ts",
            // OS-APP-CONSTRUCTOR-1: реестр блоков мини-инструментов.
            "src/shared/apps/__tests__/**/*.test.ts",
          ],
          exclude: ["src/lib/__tests__/api.test.ts", "src/lib/__tests__/api-retest.test.ts", "src/lib/__tests__/session.test.ts"],
        },
      },
      {
        plugins: [react()],
        test: {
          name: "dom",
          environment: "jsdom",
          include: [
            "src/lib/__tests__/api.test.ts",
            "src/lib/__tests__/api-retest.test.ts",
            "src/lib/__tests__/session.test.ts",
            // B-250: refresh/single-flight/?next= — jsdom нужен для BroadcastChannel,
            // localStorage и sessionStorage.
            "src/lib/auth/__tests__/**/*.test.ts",
            "src/lib/knowledge/__tests__/**/*.test.ts",
            "src/hooks/__tests__/**/*.test.tsx",
            "src/components/**/__tests__/**/*.test.tsx",
            "src/modules/**/__tests__/**/*.test.tsx",
            // PREP-ERROR-LINE (pack-301): страницы /tests/preparation/[id] — экран отказа
            // (одна строка ошибки вместо двух). Узкий glob: admin-страницы не входят.
            "src/app/tests/**/__tests__/**/*.test.tsx",
            // TS-тесты воркера: логика маршрутов проверяется настоящим кодом,
            // `node --test` такие файлы не берёт (цепочка импортов без расширений).
            "workers/api/vitest/**/*.spec.ts",
          ],
        },
      },
    ],
  },
});
