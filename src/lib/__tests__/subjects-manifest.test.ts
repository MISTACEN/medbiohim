import { describe, expect, it } from "vitest";
import {
  colloquiumSubjectsFromManifest,
  emptySubjectSnapshot,
  MANIFEST_GROUP_ORDER,
  resetSnapshotOnSubjectChange,
  resolveActiveSubjectRow,
  sectionHasContent,
  splitSubjectRowsByCanonical,
  subjectHasColloquium,
  subjectManifest,
  upsertSection,
  type SectionState,
  type SubjectRow,
} from "@/lib/subjects-manifest";

const SUBJECTS = ["physiology", "histology", "chemistry_organic_physical", "inorganic_chemistry", "biology"];

describe("manifest: unified tab dictionary (У-273)", () => {
  it("восемь разделов в одном порядке у всех предметов", () => {
    expect(MANIFEST_GROUP_ORDER).toEqual([
      "plan",
      "lessons",
      "tests",
      "materials",
      "practice",
      "portal",
      "attestations",
      "progress",
    ]);
  });

  it("каждый манифест несёт все восемь разделов (B-169)", () => {
    for (const slug of SUBJECTS) {
      expect(subjectManifest(slug).groups).toEqual([...MANIFEST_GROUP_ORDER]);
    }
  });

  it("неизвестный слаг даёт безопасный минимум с восемью разделами", () => {
    expect(subjectManifest("nonexistent").groups).toEqual([...MANIFEST_GROUP_ORDER]);
  });
});

describe("manifest: practice kind and frame (У-274 / У-277)", () => {
  it("«Практика» — один экран: общая рамка у всех, тип по предмету", () => {
    const phys = subjectManifest("physiology");
    const hist = subjectManifest("histology");
    const chem = subjectManifest("chemistry_organic_physical");
    // Общая рамка одинакова (заголовок + старт), наполнение — по kind.
    expect(phys.practice.frame.header).toBe("Практика");
    expect(hist.practice.frame.header).toBe("Практика");
    expect(chem.practice.frame.start).toBe(true);
    // B-168: у гистологии «Практикум», у остальных «База вопросов».
    expect(hist.practice.label).toBe("Практикум");
    expect(phys.practice.label).toBe("База вопросов");
    expect(chem.practice.label).toBe("База вопросов");
    expect(hist.practice.kind).toBe("trainer");
    expect(phys.practice.kind).toBe("question_bank");
    expect(chem.practice.kind).toBe("chemistry");
  });
});

describe("manifest: resolve by is_active and module count (У-270)", () => {
  it("выбирает активную строку, а не первую из дублей", () => {
    const rows: SubjectRow[] = [
      { slug: "chemistry_organic_physical", is_active: false, module_count: 9 },
      { slug: "chemistry_organic_physical", is_active: true, module_count: 4 },
      { slug: "chemistry_organic_physical", is_active: true, module_count: 7 },
    ];
    const picked = resolveActiveSubjectRow(rows);
    expect(picked).not.toBeNull();
    expect(picked!.is_active).toBe(true);
    expect(picked!.module_count).toBe(7); // больше модулей, чем у второй активной
  });

  it("если активных нет — берёт первую из дублей", () => {
    const rows: SubjectRow[] = [
      { slug: "histology", is_active: false, module_count: 2 },
      { slug: "histology", is_active: false, module_count: 5 },
    ];
    const picked = resolveActiveSubjectRow(rows);
    expect(picked!.module_count).toBe(5);
  });

  it("разведение трёх строк chemistry_organic_physical → одна строка", () => {
    const rows: SubjectRow[] = [
      { slug: "chemistry_organic_physical", is_active: true, module_count: 4 },
      { slug: "chemistry_organic_physical", is_active: true, module_count: 9 },
      { slug: "chemistry_organic_physical", is_active: false, module_count: 1 },
      { slug: "physiology", is_active: true, module_count: 3 },
    ];
    const resolved = splitSubjectRowsByCanonical(rows);
    expect(resolved).toHaveLength(2);
    const chem = resolved.find((r) => r.slug === "chemistry_organic_physical");
    expect(chem!.module_count).toBe(9); // активная с больше модулями
  });
});

describe("manifest: canonical slug (У-270)", () => {
  it("chemistry_organic_physical → organic_chemistry", () => {
    expect(subjectManifest("chemistry_organic_physical").canonicalSlug).toBe("organic_chemistry");
  });
  it("источник по исходному слагу даёт тот же манифест", () => {
    expect(subjectManifest("organic_chemistry").slug).toBe("chemistry_organic_physical");
  });
});

describe("manifest: COLLOQUIUM_SUBJECTS generated (У-284)", () => {
  it("индекс из манифестов = ['physiology']", () => {
    expect(colloquiumSubjectsFromManifest()).toEqual(["physiology"]);
  });
  it("признак коллоквиума по слагу", () => {
    expect(subjectHasColloquium("physiology")).toBe(true);
    expect(subjectHasColloquium("histology")).toBe(false);
    expect(subjectHasColloquium("chemistry_organic_physical")).toBe(false);
  });
});

describe("manifest: features (У-283)", () => {
  it("lessons только у физиологии, colloquium только у физиологии", () => {
    expect(subjectManifest("physiology").features).toEqual({ lessons: true, colloquium: true });
    expect(subjectManifest("histology").features).toEqual({ lessons: false, colloquium: false });
    expect(subjectManifest("chemistry_organic_physical").features).toEqual({
      lessons: false,
      colloquium: false,
    });
  });
});

describe("manifest: SubjectSnapshot (У-280 / У-281)", () => {
  it("породный снапшот при смене subjectId", () => {
    const snap = emptySubjectSnapshot("sub-1", "physiology");
    expect(snap.subjectId).toBe("sub-1");
    expect(snap.sections).toEqual({});
    expect(snap.resourceErrors).toEqual({});
  });

  it("upsertSection ставит секции в снапшот (resourceErrors — часть снапшота)", () => {
    let snap = emptySubjectSnapshot("sub-1", "physiology");
    const section: SectionState = { id: "plan", status: "ok", count: 3 };
    snap = upsertSection(snap, "plan", section);
    expect(snap.sections.plan).toEqual({ id: "plan", status: "ok", count: 3 });
  });

  it("reset при смене subjectId: секции «loading», ошибки чисты (У-281)", () => {
    let snap = emptySubjectSnapshot("sub-1", "physiology");
    snap = upsertSection(snap, "plan", { id: "plan", status: "ok", count: 3 });
    snap = upsertSection(snap, "tests", { id: "tests", status: "error", error: "ошибка", count: 0 });
    const reset = resetSnapshotOnSubjectChange(snap, "sub-2", "histology");
    expect(reset.subjectId).toBe("sub-2");
    expect(reset.slug).toBe("histology");
    expect(reset.resourceErrors).toEqual({});
    expect(reset.sections.plan.status).toBe("loading");
    expect(reset.sections.tests.status).toBe("loading");
    expect(reset.sections.tests.error).toBeUndefined();
  });
});

describe("manifest: empty section and download button (У-279)", () => {
  it("пустой раздел (0 записей) — не активная кнопка", () => {
    expect(sectionHasContent({ id: "x", status: "ok", count: 0 })).toBe(false);
    expect(sectionHasContent({ id: "x", status: "empty" })).toBe(false);
  });
  it("раздел с контентом — активна", () => {
    expect(sectionHasContent({ id: "x", status: "ok", count: 5 })).toBe(true);
  });
});
