"use client";

import Link from "next/link";

/** Главная: состояние приходит из хука, разметка — из шапки и виджетов. */
import { SkeletonCards } from "@/components/ui/Skeleton";
import { ServiceNoticeBanner } from "@/components/ui/ServiceNoticeBanner";
import { HomeDashboard } from "@/components/home/HomeDashboard";
import { HomeStateBanner } from "@/components/home/HomeStateBanner";
import { HomeHero } from "@/components/home/HomeHero";
import { HomeSignedOut } from "@/components/home/HomeSignedOut";
import NextStepCard from "@/components/home/NextStepCard";
import { homeWidgets } from "@/components/home/HomeWidgets";
import { useHomeDashboard } from "@/components/home/useHomeDashboard";
import { ContinueCard } from "@/components/tests/hub/ContinueCard";
import { defaultHomeLayout } from "@/lib/home-layout";

export default function DashboardPage() {
  const page = useHomeDashboard();

  if (page.authLoading || page.loading) {
    return (
      <div className="space-y-6">
        {/* QA-09: у главной первый кадр (SSR/ожидание сессии) отдавал только
            скелетоны — ни одного h1 ни для скринридера, ни для краулера, который
            не дождётся гидрации. sr-only заголовок живёт только в этом
            состоянии: после гидрации его сменяет h1 из HomeSignedOut
            («Медбиохим») или HomeHero («Привет, …»), второй h1 не появляется. */}
        <h1 className="sr-only">Главная — Медбиохим</h1>
        <SkeletonCards count={3} />
      </div>
    );
  }

  if (!page.user) {
    return <HomeSignedOut />;
  }

  const { error, data } = page;
  // Три состояния главной (Том V) считаем по уже загруженным данным, без запросов.
  const testsCount = data?.tests?.length ?? 0;
  const homeworkCount = data?.homeworks?.length ?? 0;
  const scheduleCount = data?.schedule?.length ?? 0;
  const subjectsCount = page.subjects?.length ?? 0;
  const firstVisit = testsCount === 0 && homeworkCount === 0 && subjectsCount === 0;
  const emptyWeek = !firstVisit && scheduleCount === 0;

  return (
    <div className="space-y-6">
      {error && (
        <ServiceNoticeBanner
          title={data ? "Часть данных главной временно недоступна" : "Главная временно без данных"}
          message={
            (data?.degraded_sources?.length
              ? `${error} Недоступно: ${data.degraded_sources.join(", ")}.`
              : error) + " Никакие тестовые или устаревшие данные не подставляются."
          }
        />
      )}

      <HomeStateBanner firstVisit={firstVisit} emptyWeek={emptyWeek} />

      <HomeHero page={page} />

      {/* У-763: незавершённая попытка — первой строкой после шапки, как в хабе
          тестов. Гость сюда не доходит (выше HomeSignedOut); без попытки
          карточка ничего не рендерит и места не занимает. */}
      <ContinueCard />

      <NextStepCard />

      {/* Пак 11 (стр. 73): главная и «Учёба» — один учебный контур, отсюда вход в хаб. */}
      <p className="text-center text-xs">
        <Link href="/study#today" className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-[var(--primary)]">
          План на сегодня и отработки — в «Учёбе»
        </Link>
      </p>

      {/* Режим «сегодня» (Том V, OS-01): главная показывает всё, этот экран — только
          сегодняшние дела. Ссылка рядом со шагом, потому что ведёт туда же по смыслу. */}
      <p className="text-center text-xs">
        <Link href="/today" className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-[var(--primary)]">
          Режим «сегодня» — только сегодняшние дела
        </Link>
      </p>

      <HomeDashboard
        layout={page.homePrefs.layout}
        note={page.homePrefs.note}
        sync={page.homeSync}
        widgets={homeWidgets(page)}
        onChange={(layout) => page.applyHome({ ...page.homePrefs, layout })}
        onReset={() => page.applyHome({ layout: defaultHomeLayout(), note: "" })}
      />
    </div>
  );
}
