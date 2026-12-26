"use client";

/**
 * Инструменты — единый хаб: Атлас, Калькуляторы и ИИ-тьютор в одном месте
 * вместо трёх отдельных страниц в меню. Старые маршруты (/atlas, /calculators,
 * /tutor) редиректят сюда с сохранением параметров (?card=, ?q=, ?tab=).
 */
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Bot, Calculator, Languages, Layers, Lightbulb } from "lucide-react";
import clsx from "clsx";

import { SiteFocusProvider } from "@/components/site-focus/SiteFocus";
import { OralFocusNotice } from "@/components/site-focus/OralFocusNotice";

// Вкладки инструментов тяжёлые по-своему: калькуляторы тянут справочники формул,
// ИИ-тьютор — движок голосового звонка и экран устного экзамена. Держим их вне
// первого бандла: грузим только выбранную вкладку.
const tabLoading = () => (
  <div className="space-y-3 py-6" aria-label="Загрузка инструмента">
    <div className="h-9 w-48 animate-pulse rounded-xl bg-slate-200" />
    <div className="card h-40 animate-pulse" />
  </div>
);
const CalculatorsView = dynamic(() => import("@/components/tools/CalculatorsView").then((m) => m.CalculatorsView), { ssr: false, loading: tabLoading });
const TutorWorkspace = dynamic(() => import("@/components/tutor/TutorWorkspace").then((m) => m.TutorWorkspace), { ssr: false, loading: tabLoading });
const OcclusionStudio = dynamic(() => import("@/components/tools/OcclusionStudio").then((m) => m.OcclusionStudio), { ssr: false, loading: tabLoading });
const PublishedMnemonics = dynamic(() => import("@/components/tools/PublishedMnemonics").then((m) => m.PublishedMnemonics), { ssr: false, loading: tabLoading });

type Tab = "calculators" | "tutor" | "languages" | "occlusion" | "mnemonics";

/**
 * Старые адреса инструментов больше не открываются здесь: атлас — часть
 * гистологии, периодическая таблица и растворимость — часть химии.
 */
const LEGACY_TABS: Record<string, string> = {
  atlas: "/subjects/histology?tab=trainer",
  periodic: "/subjects/chemistry_organic_physical?tab=chem&section=elements",
  solubility: "/subjects/chemistry_organic_physical?tab=chem&section=solubility",
};

const TABS: Array<{ id: Tab; label: string; icon: typeof Bot; hint: string }> = [
  { id: "calculators", label: "Калькуляторы", icon: Calculator, hint: "клиника, лаборатория, дозы" },
  { id: "tutor", label: "ИИ-тьютор", icon: Bot, hint: "чат с контекстом предметов" },
  { id: "languages", label: "Языки", icon: Languages, hint: "латынь: рецепты и термины, английский: топики" },
  { id: "occlusion", label: "Схемы и маски", icon: Layers, hint: "закрой подписи на схеме и проверь себя" },
  { id: "mnemonics", label: "Мнемоники", icon: Lightbulb, hint: "проверенные способы запомнить" },
];

function isValidTab(value: string | null): value is Tab {
  return value === "calculators" || value === "tutor" || value === "languages" || value === "occlusion" || value === "mnemonics";
}

function ToolsPageInner() {
  const search = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => {
    const fromUrl = search.get("tab");
    return isValidTab(fromUrl) ? fromUrl : "calculators";
  });

  useEffect(() => {
    const fromUrl = search.get("tab");
    if (isValidTab(fromUrl) && fromUrl !== tab) setTab(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // Старые ссылки (?tab=atlas, ?tab=periodic, ?tab=solubility) уводят в предмет,
  // которому инструмент принадлежит.
  useEffect(() => {
    const target = LEGACY_TABS[search.get("tab") || ""];
    if (target) window.location.replace(target);
  }, [search]);

  function switchTab(next: Tab) {
    setTab(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.toString());
    } catch { /* не критично */ }
  }

  return (
    <SiteFocusProvider>
      <div className="space-y-5">
        <h1 className="sr-only">Инструменты — Медбиохим</h1>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Инструменты">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => switchTab(item.id)}
              className={clsx(
                "inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition",
                tab === item.id
                  ? "border-transparent bg-[var(--primary)] text-white"
                  : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]",
              )}
              title={item.hint}
            >
              <item.icon aria-hidden="true" className="h-4 w-4" /> {item.label}
            </button>
          ))}
        </div>

        {tab === "calculators" ? <CalculatorsView /> : null}
        {tab === "occlusion" ? <OcclusionStudio /> : null}
        {tab === "mnemonics" ? <PublishedMnemonics /> : null}
        {tab === "languages" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Link
              href="/latin"
              className="card flex items-start gap-3 p-4 hover:border-[var(--primary)]"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">Латынь</span>
                <span className="mt-0.5 block text-sm text-[var(--muted)]">
                  100 рецептов по Чернявскому, лексические минимумы, афоризмы, фарма-терминология,
                  диагнозы.
                </span>
              </span>
            </Link>
            <Link
              href="/english"
              className="card flex items-start gap-3 p-4 hover:border-[var(--primary)]"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">Английский</span>
                <span className="mt-0.5 block text-sm text-[var(--muted)]">
                  Топики с лексикой: письмо студента-медика, будущая профессия, ДВГМУ, врач-биохимик.
                </span>
              </span>
            </Link>
          </div>
        ) : null}
        {tab === "tutor" ? (
          <>
            {/* Фокус приходит из ссылки «Отвечать голосом»: звонок читает его
                через useSiteFocus(), а без вопросов честно говорит, что делать. */}
            <OralFocusNotice />
            <TutorWorkspace initialPrompt={search.get("ask") ?? undefined} />
          </>
        ) : null}
      </div>
    </SiteFocusProvider>
  );
}

export default function ToolsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[var(--muted)]">Загружаем инструменты…</div>}>
      <ToolsPageInner />
    </Suspense>
  );
}
