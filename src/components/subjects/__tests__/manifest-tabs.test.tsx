import { describe, expect, it } from "vitest";
import {
  MANIFEST_GROUP_LABELS,
  MANIFEST_GROUP_ORDER,
  colloquiumSubjectsFromManifest,
  subjectManifest,
  type ManifestGroup,
} from "@/lib/subjects-manifest";
import {
  NAV_LABELS,
  NAV_ORDER,
  practiceNavLabel,
  type GroupId,
} from "@/components/subjects/tabs-config";
import { COLLOQUIUM_SUBJECTS } from "@/components/physiology/colloquium/registry";

/**
 * У-287 (риск 2 из Архитектурной прожарки): subject-manifest не должен стать
 * второй правдой. Вкладки генерируются из манифеста, и этот тест держит их
 * в согласии с ЖИВЫМ tabs-config — расхождение падает как ошибка теста, а не
 * как тихий дупликат.
 */
describe("manifest ↔ panels: единый словарь вкладок (У-273 / У-287)", () => {
  it("порядок разделов совпадает с живым tabs-config (NAV_ORDER)", () => {
    expect([...MANIFEST_GROUP_ORDER]).toEqual([...NAV_ORDER]);
  });

  it("подписи разделов совпадают с живым tabs-config (NAV_LABELS)", () => {
    for (const id of MANIFEST_GROUP_ORDER) {
      expect(MANIFEST_GROUP_LABELS[id as ManifestGroup]).toBe(NAV_LABELS[id as GroupId]);
    }
  });

  it("подпись «Практики» совпадает с practiceNavLabel (B-168)", () => {
    // У гистологии «Практикум», у остальных «База вопросов».
    expect(subjectManifest("histology").practice.label).toBe(practiceNavLabel("histology"));
    expect(subjectManifest("physiology").practice.label).toBe(practiceNavLabel("physiology"));
    expect(subjectManifest("chemistry_organic_physical").practice.label).toBe(
      practiceNavLabel("chemistry_organic_physical"),
    );
  });

  it("COLLOQUIUM_SUBJECTS, сгенерированный из манифеста = живому (У-284)", () => {
    expect(colloquiumSubjectsFromManifest()).toEqual([...COLLOQUIUM_SUBJECTS]);
  });
});
