/**
 * Публичная поверхность модуля «предметы».
 *
 * Снаружи (`src/app`, `src/components`) импортируется только этот баррель —
 * правило проверяет `test/module-boundaries.test.mjs`.
 */
export {
  SUBJECT_SUBMODULES,
  SUBMODULE_SLUGS,
  getSubmodule,
  requireSubmodule,
  submoduleForSubject,
  submoduleTab,
} from "./registry";
export type { SubjectSubmodule, SubjectSubmoduleTab } from "./registry";
export {
  SUBJECTS_MODULE_PARTS,
  getSubjectModulePart,
  subjectModuleCoverage,
} from "./skeleton";
export type { SubjectModulePart, SubjectModulePartId } from "./skeleton";
export {
  MANIFEST_GROUP_LABELS,
  MANIFEST_GROUP_ORDER,
  MANIFEST_GROUP_SUBTABS,
  SUBJECT_MANIFESTS,
  colloquiumSubjectsFromManifest,
  practiceMeaning,
  subjectHasColloquium,
  subjectManifest,
  subjectTabLabel,
  subjectTabs,
  tabsUnified,
} from "./manifest";
export type {
  ManifestGroup,
  PlanSource,
  PracticeFrame,
  PracticeKind,
  PracticeMeaning,
  SubjectExam,
  SubjectFeatures,
  SubjectManifest,
  SubjectTab,
} from "./manifest";
export {
  canonicalSlug,
  resolveActiveSubjectRow,
  splitSubjectRowsByCanonical,
} from "./resolve";
export type { SubjectRow } from "./resolve";
export {
  downloadButtonVisible,
  emptySubjectSnapshot,
  resetSnapshotOnSubjectChange,
  sectionHasContent,
  upsertSection,
} from "./state";
export type { ResourceErrors, SectionState, SectionStatus, SubjectSnapshot } from "./state";
export {
  SUBJECTS_MODEL_WAVE3,
  wave3NextStep,
  wave3StepsByRegistryId,
  wave3Summary,
} from "./wave3-plan";
export type { Wave3Step, Wave3StepStatus } from "./wave3-plan";
