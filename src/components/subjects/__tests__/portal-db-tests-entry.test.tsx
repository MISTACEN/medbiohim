import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SubjectPortalPanels } from "../SubjectPortalPanels";
import { legacyTestFeedAvailable, publishedDbTestCount } from "@/lib/portalContent";

/**
 * Двойной вход в тесты: у предметов с банками в БД студент должен попадать в
 * сильный движок (`/subjects/<slug>/tests`), а не сразу в легаси-ленту всех
 * вопросов одной простыней. Блок-переход показываем только им; легаси-ленту —
 * только там, где её контента в БД нет.
 */
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

// Динамические дети портала: грузятся только при своей вкладке и тянут сеть —
// в тесте рендерим заглушки, проверяем только решения самого портального слоя.
vi.mock("@/components/portals/LegacyMCTests", () => ({ default: () => <div data-testid="legacy-mc-feed" /> }));
vi.mock("@/components/portals/MatchingTrainer", () => ({ default: () => null }));
vi.mock("@/components/portals/ArchiveLectures", () => ({ default: () => null }));
vi.mock("@/components/portals/HobaPortal", () => ({ default: () => null }));
vi.mock("@/components/portals/ChemSdf", () => ({ default: () => null }));
vi.mock("@/components/physiology/Colloquium", () => ({ default: () => null }));
vi.mock("@/components/physiology/PhysiologyPractice", () => ({ default: () => null }));
vi.mock("@/components/subjects/ChemistryArea", () => ({ ChemistryArea: () => null }));
vi.mock("@/components/university/ExternalPlatformLinks", () => ({ default: () => null }));

function pageFixture(over: Record<string, unknown> = {}) {
  return {
    tab: "portal",
    slug: "biology",
    subjectId: "sub-bio",
    chemistry: false,
    latin: false,
    english: false,
    portal: { tabLabel: "Портал" },
    externalPlatforms: [],
    tests: [],
    searchParams: new URLSearchParams(),
    ...over,
  } as never;
}

const BLOCK_HEADING = "Тесты по предмету — на отдельной вкладке";

describe("карточка предмета: один вход в тесты", () => {
  it("блок-переход показывается только при наличии тестов в БД", () => {
    // Биология — банки в БД: блок есть, ссылка ведёт в движок.
    const { unmount } = render(
      <SubjectPortalPanels
        page={pageFixture({ slug: "biology", portal: { tabLabel: "Портал", mcSubjectIds: ["biology"] }, tests: [{}, {}] })}
      />,
    );
    expect(screen.getByRole("heading", { name: BLOCK_HEADING })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Открыть тесты предмета" })).toHaveAttribute(
      "href",
      "/subjects/sub-bio/tests",
    );
    unmount();

    // Физика — банков в БД нет: блока нет, лента остаётся единственным входом.
    render(
      <SubjectPortalPanels
        page={pageFixture({ slug: "physics", subjectId: "sub-phys", portal: { tabLabel: "Портал", mcSubjectIds: ["physics"] } })}
      />,
    );
    expect(screen.queryByRole("heading", { name: BLOCK_HEADING })).not.toBeInTheDocument();
  });

  it("число тестов берётся из данных, когда они уже загружены", () => {
    render(
      <SubjectPortalPanels
        page={pageFixture({
          slug: "physiology",
          subjectId: "sub-physio",
          portal: { tabLabel: "Портал" },
          tests: new Array(72).fill(null),
        })}
      />,
    );
    expect(screen.getByRole("heading", { name: BLOCK_HEADING })).toBeInTheDocument();
    expect(screen.getByText(/72 теста по этому предмету/)).toBeInTheDocument();
  });

  it("легаси-лента остаётся у химии (физхимия) и уходит у биологии", async () => {
    const { unmount } = render(
      <SubjectPortalPanels
        page={pageFixture({ slug: "organic_chemistry", subjectId: "sub-chem", portal: { tabLabel: "Химия", sdf: true, mcSubjectIds: ["chemistry"] } })}
      />,
    );
    expect(await screen.findByTestId("legacy-mc-feed")).toBeInTheDocument();
    unmount();

    render(
      <SubjectPortalPanels
        page={pageFixture({ slug: "biology", portal: { tabLabel: "Портал", parasitology: true, mcSubjectIds: ["biology"] } })}
      />,
    );
    // Никаких мёртвых кнопок: у биологии банки целиком в БД, лента не монтируется.
    await waitFor(() => expect(screen.queryByTestId("legacy-mc-feed")).toBeNull());
  });

  it("чистые правила входа совпадают с рендером", () => {
    // Предметы с банками в БД.
    for (const slug of ["organic_chemistry", "chemistry_organic_physical", "physiology", "histology", "biology"]) {
      expect(publishedDbTestCount(slug)).not.toBeNull();
    }
    // Физика, математика, история — только легаси-лента.
    for (const slug of ["physics", "math", "history"]) {
      expect(publishedDbTestCount(slug)).toBeNull();
      expect(legacyTestFeedAvailable(slug)).toBe(true);
    }
    // Биология и гистология — лента не нужна, их контент в БД.
    expect(legacyTestFeedAvailable("biology")).toBe(false);
    expect(legacyTestFeedAvailable("histology")).toBe(false);
    expect(legacyTestFeedAvailable("organic_chemistry")).toBe(true);
  });
});
