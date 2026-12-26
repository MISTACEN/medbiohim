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
import { legacyTestFeedAvailable, publishedDbTestCount } from "@/lib/portalContent";

/** «1 тест · 2 теста · 5 тестов». */
function dbTestsWord(count: number) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  const forms =
    mod10 === 1 && mod100 !== 11
      ? "тест"
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? "теста"
        : "тестов";
  return `${count} ${forms}`;
}

export function SubjectPortalPanels({ page }: { page: SubjectController }) {
  const { tab, slug, subjectId, chemistry, latin, english, portal, externalPlatforms, tests } = page;

  // Сильный движок тестов (`/subjects/<slug>/tests`) — вход отдельным заметным
  // блоком. Показываем его только предметам с опубликованными тестами в БД
  // (список проверен по БД, см. SUBJECTS_WITH_DB_TESTS): иначе студент видит
  // ровно две разные ленты тестов по одному предмету.
  const dbTestsFromData = Array.isArray(tests) ? tests.length : 0;
  const dbTestsKnown = publishedDbTestCount(slug);
  const dbTestsCount = dbTestsFromData > 0 ? dbTestsFromData : dbTestsKnown;
  // Легаси-лента остаётся только там, где её банков в БД нет либо в JSON лежит
  // контент, которого в БД нет (см. LEGACY_TEST_FEEDS). У биологии и
  // гистологии банки целиком в БД — ленту на портале не дублируем.
  const showLegacyFeed = Boolean(portal?.mcSubjectIds?.length) && legacyTestFeedAvailable(slug);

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

      {tab === "portal" && !portal && externalPlatforms.length === 0 && (
        // B-169: раздел «Платформы» есть у всех, но внешние платформы подключены
        // не к каждому предмету — говорим это прямо, а не прячем вкладку.
        <section className="card space-y-3 p-5">
          <h2 className="text-lg font-bold">Внешних платформ по предмету нет</h2>
          <p className="text-sm text-[var(--muted)]">
            Здесь появляются подключённые внешние платформы и архивы кафедры. По этому предмету пока
            подключены только материалы сайта — они во вкладке «Материалы».
          </p>
          <Link
            href={`/subjects/${encodeURIComponent(subjectId)}?tab=materials`}
            className="btn-secondary inline-flex min-h-11 items-center text-sm"
          >
            Открыть материалы
          </Link>
        </section>
      )}
      {tab === "portal" && (portal || externalPlatforms.length > 0 || dbTestsCount != null) && (
        <div className="space-y-6">
          {dbTestsCount != null && (
            <section
              aria-label="Тесты по предмету"
              className="card space-y-3 border-[var(--primary)] bg-[var(--primary-soft)]/70 p-4 sm:p-5"
            >
              <h2 className="text-base font-bold text-[var(--text)]">Тесты по предмету — на отдельной вкладке</h2>
              <p className="text-sm text-[var(--muted)]">
                {dbTestsWord(dbTestsCount)} по этому предмету живут в движке тестов: один вопрос на
                экране, мгновенная проверка после ответа и разбор ошибок. Это сильнее легаси-ленты
                ниже, где все вопросы идут одной простыней.
              </p>
              <Link
                href={`/subjects/${encodeURIComponent(subjectId)}/tests`}
                className="btn-primary inline-flex min-h-11 items-center text-sm"
              >
                Открыть тесты предмета
              </Link>
            </section>
          )}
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
          {showLegacyFeed ? (
            <section className="space-y-3">
              <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-[var(--muted)]">Тестовые тренировки</h2>
              <LegacyMCTests subjectIds={portal?.mcSubjectIds} initialTestId={page.searchParams?.get("mc") || undefined} />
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
          {/* Ситуационные задачи биологии жили только в JSON-источнике —
              добавляем вход со страницы предмета (портал биологии). */}
          {slug === "biology" && (
            <section className="card space-y-2 p-4 sm:p-5">
              <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--muted)]">Ситуационные задачи</h2>
              <p className="text-sm text-[var(--muted)]">
                Задачи по биологии и паразитологии: анамнез, анализы, вопросы и эталонный
                разбор — для самопроверки без подсказок.
              </p>
              <Link href="/biology/cases" className="btn-secondary inline-flex min-h-11 items-center text-sm">
                Открыть задачи
              </Link>
            </section>
          )}
          <ExternalPlatformLinks subjectSlug={slug} />
        </div>
      )}

      {/* B-169: раздел есть у всех предметов, но занятия ведутся не по каждому —
          вместо исчезновения вкладки показываем, где они на самом деле. */}
      {tab === "lessons" &&
        (slug === "physiology" ? (
          <PhysiologyPractice backHref={`/subjects/${encodeURIComponent(subjectId)}?tab=plan`} backLabel="К учебному плану" />
        ) : (
          <section className="card space-y-3 p-5">
            <h2 className="text-lg font-bold">Занятий по этому предмету нет</h2>
            <p className="text-sm text-[var(--muted)]">
              Практические занятия с банками вопросов и подразделами ведутся по «Физиологии». По остальным
              предметам расписание и темы живут во вкладке «План».
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/subjects/${encodeURIComponent(subjectId)}?tab=plan`}
                className="btn-secondary inline-flex min-h-11 items-center text-sm"
              >
                Открыть план
              </Link>
              <Link href="/subjects/physiology?tab=lessons" className="btn-primary inline-flex min-h-11 items-center text-sm">
                Занятия физиологии
              </Link>
            </div>
          </section>
        ))}
    </>
  );
}
