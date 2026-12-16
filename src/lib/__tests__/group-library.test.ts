import { describe, expect, it } from "vitest";

import {
  applyAccessRules,
  canDeleteMaterial,
  canDownloadMaterial,
  canManageAccess,
  canManageMaterial,
  canUploadToGroup,
  canViewMaterial,
  materialAccessSummary,
  materialPermissionMatrix,
  planPersonalShare,
  planPublication,
  planPublicationToGroup,
  planPublicationToGroups,
  visibleGroupMaterials,
  type GroupLibraryMaterial,
  type Viewer,
} from "../groupLibrary";
import * as workerRules from "../../../workers/api/src/lib/group-library-rules";

/**
 * Пак 13, стр. 83–87: библиотека группы — загрузка, личное распространение,
 * публикация в одну и несколько групп, управление доступом.
 */

const G1 = "g1-chem";
const G2 = "g2-bio";
const G3 = "g3-med";

const student: Viewer = { userId: "u-student", platformRole: "student", memberships: [{ groupId: G1, role: "student", isActive: true }] };
const starosta: Viewer = { userId: "u-starosta", platformRole: "student", memberships: [{ groupId: G1, role: "starosta", isActive: true }] };
const outsider: Viewer = { userId: "u-outsider", platformRole: "student", memberships: [{ groupId: G2, role: "student", isActive: true }] };
const inactive: Viewer = { userId: "u-gone", platformRole: "student", memberships: [{ groupId: G1, role: "student", isActive: false }] };
const teacher: Viewer = { userId: "u-teacher", platformRole: "teacher", memberships: [] };
const admin: Viewer = { userId: "u-admin", platformRole: "admin", memberships: [] };
const moderator: Viewer = { userId: "u-mod", platformRole: "moderator", memberships: [] };
const anon: Viewer = { userId: "", platformRole: "student", memberships: [] };

function material(patch: Partial<GroupLibraryMaterial> = {}): GroupLibraryMaterial {
  return {
    id: "m1",
    title: "Конспект по ферментам",
    ownerId: "u-owner",
    fileId: "f1",
    groupIds: [G1],
    sharedWithUserIds: [],
    access: { listing: "group", download: "viewers", coManagerUserIds: [], blockedUserIds: [] },
    uploadedAt: "2026-12-17T10:00:00.000Z",
    ...patch,
  };
}

describe("стр. 83 — любой участник группы может загружать материалы", () => {
  it("рядовой студент загружает в свою группу, староста тоже", () => {
    expect(canUploadToGroup(student, G1)).toBe(true);
    expect(canUploadToGroup(starosta, G1)).toBe(true);
  });

  it("не участник, исключённый и аноним — отказ", () => {
    expect(canUploadToGroup(outsider, G1)).toBe(false);
    expect(canUploadToGroup(inactive, G1)).toBe(false);
    expect(canUploadToGroup(anon, G1)).toBe(false);
    expect(canUploadToGroup(student, "")).toBe(false);
  });

  it("преподаватель и администратор загружают в любую группу, модератор — нет", () => {
    expect(canUploadToGroup(teacher, G1)).toBe(true);
    expect(canUploadToGroup(admin, G3)).toBe(true);
    expect(canUploadToGroup(moderator, G1)).toBe(false);
  });
});

describe("стр. 84 — личное распространение материалов", () => {
  it("автор делится с одногруппником: получатель добавляется", () => {
    const plan = planPersonalShare({
      viewer: student,
      material: material({ ownerId: "u-student" }),
      recipientIds: ["u-friend"],
      recipientGroupIds: { "u-friend": [G1] },
    });
    expect(plan).toEqual({ ok: true, addUserIds: ["u-friend"], alreadySharedUserIds: [] });
  });

  it("получатель не из группы материала — отказ, и никто не добавляется", () => {
    const plan = planPersonalShare({
      viewer: starosta,
      material: material(),
      recipientIds: ["u-friend", "u-outsider"],
      recipientGroupIds: { "u-friend": [G1], "u-outsider": [G2] },
    });
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.rejections).toHaveLength(1);
      expect(plan.rejections[0]).toMatchObject({ userId: "u-outsider", code: "RECIPIENT_NOT_IN_GROUP" });
    }
  });

  it("себе, заблокированному и повторно — свои ответы", () => {
    const shared = material({ sharedWithUserIds: ["u-old"], access: { listing: "group", download: "viewers", coManagerUserIds: [], blockedUserIds: ["u-bad"] } });
    const self = planPersonalShare({ viewer: starosta, material: material(), recipientIds: ["u-starosta"], recipientGroupIds: {} });
    expect(self.ok).toBe(false);
    if (!self.ok) expect(self.rejections[0].code).toBe("SELF_SHARE");

    const blocked = planPersonalShare({ viewer: starosta, material: shared, recipientIds: ["u-bad"], recipientGroupIds: { "u-bad": [G1] } });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.rejections[0].code).toBe("RECIPIENT_BLOCKED");

    const repeat = planPersonalShare({ viewer: starosta, material: shared, recipientIds: ["u-old"], recipientGroupIds: { "u-old": [G1] } });
    expect(repeat).toEqual({ ok: true, addUserIds: [], alreadySharedUserIds: ["u-old"] });
  });

  it("рядовой участник распространять не может, а преподаватель может поделиться черновиком без групп", () => {
    const denied = planPersonalShare({
      viewer: student,
      material: material(),
      recipientIds: ["u-friend"],
      recipientGroupIds: { "u-friend": [G1] },
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.rejections[0].code).toBe("NOT_A_MANAGER");

    const draftShare = planPersonalShare({
      viewer: teacher,
      material: material({ ownerId: "u-teacher", groupIds: [], sharedWithUserIds: [] }),
      recipientIds: ["u-anyone"],
      recipientGroupIds: {},
    });
    expect(draftShare).toEqual({ ok: true, addUserIds: ["u-anyone"], alreadySharedUserIds: [] });
  });

  it("пустой список получателей — NO_RECIPIENTS", () => {
    const plan = planPersonalShare({ viewer: starosta, material: material(), recipientIds: ["  ", ""] });
    expect(plan.ok).toBe(false);
    if (!plan.ok) expect(plan.rejections.some((r) => r.code === "NO_RECIPIENTS")).toBe(true);
  });
});

describe("стр. 85 — публикация в выбранную группу", () => {
  it("участник публикует свой материал в свою группу", () => {
    const plan = planPublicationToGroup(student, material({ ownerId: "u-student", groupIds: [] }), G1);
    expect(plan).toEqual({ ok: true, publishGroupIds: [G1], alreadyPublishedGroupIds: [] });
  });

  it("в чужую группу — NOT_ALLOWED, повторная публикация — already", () => {
    const foreign = planPublicationToGroup(student, material({ ownerId: "u-student", groupIds: [] }), G2);
    expect(foreign.ok).toBe(false);
    if (!foreign.ok) expect(foreign.rejections[0].code).toBe("NOT_ALLOWED");

    const again = planPublicationToGroup(student, material({ ownerId: "u-student", groupIds: [G1] }), G1);
    expect(again).toEqual({ ok: true, publishGroupIds: [], alreadyPublishedGroupIds: [G1] });
  });

  it("чужой материал публиковать нельзя, пустая цель — EMPTY_TARGETS", () => {
    const notOwner = planPublicationToGroup(student, material(), G1);
    expect(notOwner.ok).toBe(false);
    if (!notOwner.ok) expect(notOwner.rejections.map((r) => r.code)).toContain("NOT_A_MANAGER");

    const empty = planPublicationToGroup(student, material({ ownerId: "u-student", groupIds: [] }), "  ");
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.rejections.map((r) => r.code)).toEqual(["EMPTY_TARGETS"]);
  });
});

describe("стр. 86 — публикация сразу в несколько групп", () => {
  const twoGroups: Viewer = {
    userId: "u-multi",
    platformRole: "student",
    memberships: [
      { groupId: G1, role: "starosta", isActive: true },
      { groupId: G2, role: "student", isActive: true },
    ],
  };

  it("староста двух групп публикует одним действием в обе, порядок и дубликаты схлопываются", () => {
    const plan = planPublicationToGroups(twoGroups, material({ ownerId: "u-multi", groupIds: [] }), [G2, G1, G2]);
    expect(plan).toEqual({ ok: true, publishGroupIds: [G2, G1], alreadyPublishedGroupIds: [] });
  });

  it("одна чужая группа в списке отменяет всю партию — атомарно", () => {
    const plan = planPublicationToGroups(twoGroups, material({ ownerId: "u-multi", groupIds: [] }), [G1, G3]);
    expect(plan.ok).toBe(false);
    if (!plan.ok) {
      expect(plan.rejections).toHaveLength(1);
      expect(plan.rejections[0]).toMatchObject({ groupId: G3, code: "NOT_ALLOWED" });
    }
  });

  it("уже опубликованные группы не дублируются, а попадают в alreadyPublished", () => {
    const plan = planPublicationToGroups(twoGroups, material({ ownerId: "u-multi", groupIds: [G1] }), [G1, G2]);
    expect(plan).toEqual({ ok: true, publishGroupIds: [G2], alreadyPublishedGroupIds: [G1] });
  });

  it("преподаватель публикует сразу в три любые группы; больше 20 групп — TOO_MANY_GROUPS", () => {
    const ok = planPublication(teacher, material({ ownerId: "u-teacher", groupIds: [] }), [G1, G2, G3]);
    expect(ok).toEqual({ ok: true, publishGroupIds: [G1, G2, G3], alreadyPublishedGroupIds: [] });

    const many = Array.from({ length: 21 }, (_, i) => `g${i}`);
    const tooMany = planPublication(teacher, null, many);
    expect(tooMany.ok).toBe(false);
    if (!tooMany.ok) expect(tooMany.rejections.map((r) => r.code)).toContain("TOO_MANY_GROUPS");
  });
});

describe("стр. 87 — управление доступом и правами", () => {
  it("матрица прав: владелец — всё, рядовой участник — только просмотр и скачивание", () => {
    const m = material();
    expect(materialPermissionMatrix(student, m)).toEqual({
      view: true,
      download: true,
      edit: false,
      delete: false,
      share: false,
      publish: false,
      manage_access: false,
    });
    const all = materialPermissionMatrix({ userId: "u-owner", platformRole: "student", memberships: [] }, m);
    expect(Object.values(all).every(Boolean)).toBe(true);
  });

  it("скачивание «только управляющим» отключает download у участника, но не у старосты", () => {
    const m = material({ access: { listing: "group", download: "managers", coManagerUserIds: [], blockedUserIds: [] } });
    expect(canViewMaterial(student, m)).toBe(true);
    expect(canDownloadMaterial(student, m)).toBe(false);
    expect(canDownloadMaterial(starosta, m)).toBe(true);
  });

  it("запрет сильнее любого разрешения: заблокированный не видит материал даже как участник группы", () => {
    const m = material({ access: { listing: "group", download: "viewers", coManagerUserIds: [], blockedUserIds: ["u-student"] } });
    expect(canViewMaterial(student, m)).toBe(false);
    expect(canDownloadMaterial(student, m)).toBe(false);
    expect(visibleGroupMaterials(student, [m])).toEqual([]);
    expect(visibleGroupMaterials(outsider, [m])).toEqual([]);
    expect(visibleGroupMaterials(student, [material()])).toHaveLength(1);
  });

  it("«только получатели»: материал не виден группе, но виден личному получателю и управляющим", () => {
    const m = material({
      access: { listing: "recipients", download: "viewers", coManagerUserIds: [], blockedUserIds: [] },
      sharedWithUserIds: ["u-friend"],
    });
    expect(canViewMaterial(student, m)).toBe(false);
    expect(canViewMaterial(starosta, m)).toBe(true);
    const friend: Viewer = { userId: "u-friend", platformRole: "student", memberships: [{ groupId: G1, role: "student", isActive: true }] };
    expect(canViewMaterial(friend, m)).toBe(true);
    expect(canDownloadMaterial(friend, m)).toBe(true);
  });

  it("староста управляет материалом группы, но не удаляет его; удаляют автор, преподаватель, админ", () => {
    const m = material();
    expect(canManageMaterial(starosta, m)).toBe(true);
    expect(canManageAccess(starosta, m)).toBe(true);
    expect(canDeleteMaterial(starosta, m)).toBe(false);
    expect(canDeleteMaterial(teacher, m)).toBe(true);
    expect(canDeleteMaterial(admin, m)).toBe(true);
    expect(canDeleteMaterial(student, m)).toBe(false);
  });

  it("соуправляющий редактирует и распространяет, но правила доступа не меняет и не удаляет", () => {
    const m = material({ access: { listing: "group", download: "viewers", coManagerUserIds: ["u-student"], blockedUserIds: [] } });
    expect(canManageMaterial(student, m)).toBe(true);
    expect(canManageAccess(student, m)).toBe(false);
    expect(canDeleteMaterial(student, m)).toBe(false);
    expect(canViewMaterial(student, m)).toBe(true);
  });

  it("applyAccessRules проверяет инварианты: автор не блокируется, запрет убирает соуправляющего", () => {
    const ownerViewer: Viewer = { userId: "u-owner", platformRole: "student", memberships: [] };
    const m = material({ access: { listing: "group", download: "viewers", coManagerUserIds: ["u-student"], blockedUserIds: [] } });

    const badOwner = applyAccessRules(ownerViewer, m, { blockedUserIds: ["u-owner"] });
    expect(badOwner).toMatchObject({ ok: false, code: "OWNER_BLOCKED" });

    const cleaned = applyAccessRules(ownerViewer, m, { blockedUserIds: ["u-student"], coManagerUserIds: ["u-student"] });
    expect(cleaned.ok).toBe(true);
    if (cleaned.ok) {
      expect(cleaned.changed).toBe(true);
      expect(cleaned.access.blockedUserIds).toEqual(["u-student"]);
      expect(cleaned.access.coManagerUserIds).toEqual([]);
    }

    const same = applyAccessRules(ownerViewer, m, { download: "viewers" });
    expect(same).toMatchObject({ ok: true, changed: false });

    const noRecipients = applyAccessRules(ownerViewer, m, { listing: "recipients" });
    expect(noRecipients).toMatchObject({ ok: false, code: "RECIPIENTS_REQUIRED" });

    const badPolicy = applyAccessRules(ownerViewer, m, { download: "all" as unknown as "viewers" });
    expect(badPolicy).toMatchObject({ ok: false, code: "INVALID_DOWNLOAD_POLICY" });

    const stranger = applyAccessRules(outsider, m, { download: "managers" });
    expect(stranger).toMatchObject({ ok: false, code: "NOT_A_MANAGER" });
  });

  it("сводка прав для карточки: что доступно и что запрещено", () => {
    const summary = materialAccessSummary(student, material());
    expect(summary.allowed).toEqual(["view", "download"]);
    expect(summary.denied).toContain("manage_access");
    expect(summary.note).toBe("Доступно: просмотр, скачивание");
    expect(materialAccessSummary(outsider, material()).note).toBe("Материал недоступен");
  });
});

describe("паритет клиентских и серверных правил (src/lib ↔ workers/api)", () => {
  const viewers: Viewer[] = [student, starosta, outsider, inactive, teacher, admin, moderator, anon];
  const materials: GroupLibraryMaterial[] = [
    material(),
    material({ groupIds: [], sharedWithUserIds: ["u-student"] }),
    material({ access: { listing: "recipients", download: "managers", coManagerUserIds: ["u-student"], blockedUserIds: ["u-outsider"] }, sharedWithUserIds: ["u-friend"] }),
    material({ ownerId: "u-student", groupIds: [G1, G2] }),
  ];

  it("матрица прав совпадает по всем парам зритель × материал", () => {
    for (const viewer of viewers) {
      for (const m of materials) {
        expect(workerRules.materialPermissionMatrix(viewer, m)).toEqual(materialPermissionMatrix(viewer, m));
      }
    }
  });

  it("публикация, распространение и правка доступа дают тот же ответ", () => {
    for (const viewer of viewers) {
      for (const m of materials) {
        expect(workerRules.planPublicationToGroups(viewer, m, [G1, G2, G3])).toEqual(planPublicationToGroups(viewer, m, [G1, G2, G3]));
        expect(workerRules.planPersonalShare({ viewer, material: m, recipientIds: ["u-friend", "u-outsider"], recipientGroupIds: { "u-friend": [G1], "u-outsider": [G2] } }))
          .toEqual(planPersonalShare({ viewer, material: m, recipientIds: ["u-friend", "u-outsider"], recipientGroupIds: { "u-friend": [G1], "u-outsider": [G2] } }));
        expect(workerRules.applyAccessRules(viewer, m, { download: "managers", blockedUserIds: ["u-x"] }))
          .toEqual(applyAccessRules(viewer, m, { download: "managers", blockedUserIds: ["u-x"] }));
      }
    }
  });

  it("адаптер строк group_memberships собирает того же зрителя", () => {
    const fromRows = workerRules.viewerFromRows({
      userId: "u-multi",
      platformRole: "student",
      rows: [
        { group_id: G1, role_in_group: "starosta", is_active: true, groups: { is_active: true } },
        { group_id: G2, role_in_group: "student", is_active: true, groups: [{ is_active: true }] },
        { group_id: G3, role_in_group: "student", is_active: false },
        { group_id: "g-archived", role_in_group: "student", is_active: true, groups: { is_active: false } },
      ],
    });
    expect(fromRows.memberships).toEqual([
      { groupId: G1, role: "starosta", isActive: true },
      { groupId: G2, role: "student", isActive: true },
    ]);
    expect(workerRules.canUploadToGroup(fromRows, G2)).toBe(true);
    expect(workerRules.canUploadToGroup(fromRows, G3)).toBe(false);
    expect(workerRules.canUploadToGroup(fromRows, "g-archived")).toBe(false);
    expect(workerRules.recipientGroupsFromRows([
      { user_id: "u-friend", group_id: G1, is_active: true },
      { user_id: "u-friend", group_id: G3, is_active: false },
    ])).toEqual({ "u-friend": [G1] });
  });
});
