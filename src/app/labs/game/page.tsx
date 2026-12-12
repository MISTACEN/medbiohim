import Link from "next/link";
import { Gamepad2 } from "lucide-react";

/**
 * Виртуальная лаборатория-игра (титрование).
 *
 * Сама игра — самостоятельное приложение в `games/lab-sim` (его копия лежит
 * в `public/lab-game`): работает без сайта, упаковывается в отдельное
 * приложение для Steam/десктопа и не зависит от React. Здесь она встроена
 * как модуль практикума; `?session=<uuid>` передаёт сессию лабораторной,
 * чтобы результат ушёл в журнал (иначе игра сохраняет прогресс на устройстве).
 */
export default async function LabGamePage({
  searchParams,
}: {
  searchParams: Promise<{ session?: string }>;
}) {
  const { session } = await searchParams;
  const safeSession = session && /^[0-9a-f-]{36}$/i.test(session) ? session : "";
  const src = safeSession
    ? `/lab-game/index.html?session=${encodeURIComponent(safeSession)}`
    : "/lab-game/index.html";

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-600">
            <Gamepad2 className="h-4 w-4" /> Практикум · игра
          </div>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight">Титрование</h1>
        </div>
        <div className="flex gap-2">
          <Link href="/labs" className="rounded-xl border bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:border-indigo-300">
            К лабораторным
          </Link>
          <Link href="/subjects" className="hidden rounded-xl border bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:border-indigo-300 sm:inline-flex">
            К предметам
          </Link>
        </div>
      </header>
      <iframe
        src={src}
        title="Виртуальная лаборатория: титрование"
        className="block h-[calc(100dvh-168px)] min-h-[520px] w-full rounded-2xl border border-[var(--border)] bg-[#0b1220]"
        allow="fullscreen"
      />
    </div>
  );
}
