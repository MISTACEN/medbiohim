"use client";

/** Вкладки «Платформы», «Рецепты», «Структуры», «Коллоквиум», «Занятия». */
import { LatinArea } from "@/components/subjects/LatinArea";
import { EnglishArea } from "@/components/subjects/EnglishArea";
import { COLLOQUIUM_SUBJECTS } from "@/components/physiology/colloquium/registry";
import ExternalPlatformLinks from "@/components/university/ExternalPlatformLinks";
import Link from "next/link";
import dynamic from "next/dynamic";

// Платформы, химия, коллоквиум и тренажёры — отдельные тяжёлые экраны;
// грузятся только при открытии своей вкладки.
const tabLoading = () => <div className="card h-40 animate-pulse" aria-label="Загрузка вкладки" />;
const Colloquium = dynamic(() => import("@/components/physiology/Colloquium"), { ssr: false, loading: tabLoading });
const ChemistryArea = dynamic(() => import("@/components/subjects/ChemistryArea").then((m) => m.ChemistryArea), { ssr: false, loading: tabLoading });
const HobaPortal = dynamic(() => import("@/components/portals/HobaPortal"), { ssr: false, loading: tabLoading });
const ChemSdf = dynamic(() => import("@/components/portals/ChemSdf"), { ssr: false, loading: tabLoading });
const MatchingTrainer = dynamic(() => import("@/components/portals/MatchingTrainer"), { ssr: false, loading: tabLoading });
const ArchiveLectures = dynamic(() => import("@/components/portals/ArchiveLectures"), { ssr: false, loading: tabLoading });
const LegacyMCTests = dynamic(() => import("@/components/portals/LegacyMCTests"), { ssr: false, loading: tabLoading });
const PhysiologyPractice = dynamic(() => import("@/components/physiology/PhysiologyPractice"), { ssr: false, loading: tabLoading });
import type { SubjectController } from "@/components/subjects/useSubjectPage";

export function SubjectPortalPanels({ page }: { page: SubjectController }) {
  const { tab, slug, subjectId, chemistry, latin, english, portal, externalPlatforms } = page;

  return (
    <>
      {tab === "colloquium" && COLLOQUIUM_SUBJECTS.includes(slug) && <Colloquium embedded subject={slug} />}

      {/* Химия живёт целиком внутри предмета: ядро, элементы, реакции,
          растворы, практика, лаборатория и растворимость — без переходов наружу. */}
      {tab === "chem" && chemistry && <ChemistryArea />}

      {tab === "latin" && latin && (
        <section className="card p-4 sm:p-5">
          <LatinArea />
        </section>
      )}

      {tab === "english" && english && <EnglishArea />}

      {tab === "portal" && (portal || externalPlatforms.length > 0) && (
        <div className="space-y-6">
          {portal?.hoba && <HobaPortal />}
          {portal?.sdf && <ChemSdf />}
          {portal?.parasitology && <MatchingTrainer />}
          {(portal?.lectures || portal?.lecturesOrganic) && (
            <ArchiveLectures
              sets={[
                ...(portal?.lectures ? [portal.lectures] : []),
                ...(portal?.lecturesOrganic ? ["chem-organic" as const] : []),
              ]}
            />
          )}
          {portal?.mcSubjectIds?.length ? (
            <section className="space-y-3">
              <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-slate-400">Тестовые тренировки</h2>
              <LegacyMCTests subjectIds={portal.mcSubjectIds} initialTestId={page.searchParams?.get("mc") || undefined} />
            </section>
          ) : null}
          {/* Ф3-09: 38 дайджестов физиологии были достижимы только сами из себя —
              добавляем вход с страницы предмета. */}
          {slug === "physiology" && (
            <section className="card space-y-2 p-4 sm:p-5">
              <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--muted)]">Дайджесты по темам</h2>
              <p className="text-sm text-[var(--muted)]">
                38 разборов тем физиологии: краткое содержание, формулы и ответы на типовые вопросы.
              </p>
              <Link href="/physiology/digests" className="btn-secondary inline-flex min-h-11 items-center text-sm">
                Открыть дайджесты
              </Link>
            </section>
          )}
          <ExternalPlatformLinks subjectSlug={slug} />
        </div>
      )}

      {tab === "lessons" && slug === "physiology" && (
        <PhysiologyPractice backHref={`/subjects/${encodeURIComponent(subjectId)}?tab=plan`} backLabel="К учебному плану" />
      )}
    </>
  );
}
