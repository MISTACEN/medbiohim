import type { Metadata } from "next";

import { RetestScreen } from "@/components/test-prep/RetestScreen";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Проверочный прогон",
  description: "Повтор только по слабым вопросам завершённой попытки: было и стало.",
  path: "/tests",
});

/**
 * Серверная оболочка: id попытки приходит из адреса, разбор «было/стало» и
 * запуск повтора — в клиентском `RetestScreen` (owner-only данные, без SSR).
 */
export default async function RetestPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = await params;
  return <RetestScreen attemptId={attemptId} />;
}
