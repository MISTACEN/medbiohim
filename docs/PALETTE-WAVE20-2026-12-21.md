# PALETTE-WAVE20: R1–R3 (247 замен) + suggest() в codemod-palette (pack-221, волна 22)

Дата: 21.12.2026. Репозиторий: `medbiohim-main`, `main` (на старте pack-221 `661ce039`; к финишу координатор закоммитил ещё несколько паков — `fa283183`; чужие правки в рабочем дереве не трогал).

Основание: `docs/PALETTE-MANUAL-REVIEW-2026-12-21.md`, §волна 20 (R1–R7): безопасно 246/247 вхождений в зоне `src/components/{admin,teacher,physiology,portals}/**`; R4–R7 не применялись (ждут дизайн-решения).

## Что изменено

- `scripts/codemod-palette.mjs`:
  - `suggest()` (строки 114–144): добавлены ветки R2 (`bg-{indigo,blue,sky}-{500,600,700}` → `bg-[var(--primary-solid)]`, hover → `bg-[var(--primary-solid-hover)]`, до общей статусной ветки), R3 (`bg-{red,rose}-{500,600,700}` → `bg-[var(--danger-solid)]`, hover → `--danger-solid-hover`), R1 (`text-{indigo,blue,sky}-*` → `text-[var(--primary)]`; `bg-*` ≤300 → `bg-[var(--primary-soft)]`); статус `proposed` вместо `manual-review`.
  - `--apply` (строки 285–312): реальное применение только `proposed`-хитов, строки с `${`/`interpolate` (`dynamic`) пропускаются; новый флаг `--only <prefix,...>` ограничивает область (шаблон `--dry` по умолчанию сохранён).
- 4 каталога (`src/components/{admin,teacher,physiology,portals}/**`): применены R1–R3 — **234 замены в 52 файлах**; 13 динамических вхождений пропущены (не тронуты).
- `text-white` → `text-[var(--on-primary)]` точечно в тех же `className`, где появился `bg-[var(--primary-solid)]`/`bg-[var(--danger-solid)]`: **33 замены в 20 файлах** (включая `file:text-white` → `file:text-[var(--on-primary)]` в `admin/TrainerCardEditor.tsx:345` и `text-white` в `EmCaptionsBulk.tsx:213`).
- Не тронуты: opacity (`/NN`), градиенты (`from-/via-/to-`), `ring-*`, `bg-slate-900`/`hover:bg-slate-700`, статусные тона, рамки (`border-indigo-*`), `accent-*` — R4–R7 не делались; `text-white` вне этих `className` не трогался.

## Было → стало (codemod `--dry --json`)

| Показатель | До | После | Δ |
|---|---:|---:|---:|
| manual-review в зоне (admin+teacher+physiology+portals) | 369 | **122** | −247 |
| proposed в зоне | 0 | 13 (все dynamic, пропущены) | +13 |
| файлов с class-хитами в зоне | 60 | 43 | −17 |
| manual-review по всему `src/**` | 1652 | 759 | −893 |
| proposed по всему `src/**` | 1700 | 2359 | +659 (893 перешло из manual − 234 применено) |
| классов палитры всего `src/**` | 3352 | 3118 | −234 |
| уникальных имён | 266 | 260 | −6 |
| hex / rgb-hsl | 276 / 40 | 276 / 40 | 0 |

По каталогам (manual-review / proposed после):

| Каталог | manual до | manual после | proposed после | файлов с manual до |
|---|---:|---:|---:|---:|
| `src/components/admin/**` | 171 | 59 | 11 | 41 |
| `src/components/teacher/**` | 42 | 11 | 0 | 7 |
| `src/components/physiology/**` | 87 | 26 | 2 | 6 |
| `src/components/portals/**` | 69 | 26 | 0 | 6 |

Правила R1–R3 (применено / пропущено dynamic):

| Правило | Применено | Dynamic (пропущено) | Всего |
|---|---:|---:|---:|
| R1 | 183 | 8 | 191 |
| R2 | 50 | 5 | 55 |
| R3 | 1 | 0 | 1 |
| **Итого** | **234** | **13** | **247** |

Проверки:

```
$ node --test test/design-contract.test.mjs
ℹ tests 4 / pass 4 / fail 0
$ npx tsc --noEmit -p tsconfig.json   # exit 0, ошибок нет
$ npx vitest run src/components/admin src/components/teacher src/components/physiology src/components/portals
Test Files  49 passed (49)
     Tests  236 passed (236)
```

## Приложение: было → стало по файлам зоны

| Файл | manual до | manual после | применено R1–R3 | dynamic пропущено |
|---|---:|---:|---:|---:|
| `src/components/admin/AdminBreadcrumbs.tsx` | 1 | 0 | 1 | 0 |
| `src/components/admin/AdminDatabaseConsole.tsx` | 19 | 5 | 14 | 0 |
| `src/components/admin/AdminMissingTools.tsx` | 2 | 0 | 1 | 1 |
| `src/components/admin/AdminNav.tsx` | 4 | 1 | 0 | 3 |
| `src/components/admin/AdminSearch.tsx` | 2 | 2 | 0 | 0 |
| `src/components/admin/AnswerTypeEditor.tsx` | 1 | 0 | 1 | 0 |
| `src/components/admin/DiagnosticumSetsAdmin.tsx` | 1 | 0 | 1 | 0 |
| `src/components/admin/EmCaptionsBulk.tsx` | 4 | 2 | 2 | 0 |
| `src/components/admin/GroupInvites.tsx` | 3 | 0 | 3 | 0 |
| `src/components/admin/MaterialsPanel.tsx` | 1 | 0 | 1 | 0 |
| `src/components/admin/ModerationHub.tsx` | 10 | 3 | 7 | 0 |
| `src/components/admin/PreparationGuideEditor.tsx` | 5 | 1 | 4 | 0 |
| `src/components/admin/PreparationSubmissions.tsx` | 6 | 2 | 4 | 0 |
| `src/components/admin/SrsImagesPanel.tsx` | 5 | 2 | 3 | 0 |
| `src/components/admin/TrainerCardEditor.tsx` | 18 | 9 | 9 | 0 |
| `src/components/admin/VariantBuiltList.tsx` | 1 | 1 | 0 | 0 |
| `src/components/admin/attestations/AttestationEditorPanel.tsx` | 9 | 2 | 7 | 0 |
| `src/components/admin/attestations/AttestationListPanel.tsx` | 2 | 0 | 2 | 0 |
| `src/components/admin/attestations/StageItemEditor.tsx` | 2 | 1 | 1 | 0 |
| `src/components/admin/attestations/model.ts` | 2 | 2 | 0 | 0 |
| `src/components/admin/attestations/page.tsx` | 6 | 1 | 5 | 0 |
| `src/components/admin/panels/AccessPanel.tsx` | 4 | 1 | 3 | 0 |
| `src/components/admin/panels/AnnouncementsList.tsx` | 3 | 0 | 3 | 0 |
| `src/components/admin/panels/AuditPanel.tsx` | 1 | 1 | 0 | 0 |
| `src/components/admin/panels/ContentPackagePanel.tsx` | 4 | 0 | 4 | 0 |
| `src/components/admin/panels/GroupsMembersSection.tsx` | 5 | 1 | 2 | 2 |
| `src/components/admin/panels/ModerationNotifications.tsx` | 3 | 2 | 1 | 0 |
| `src/components/admin/panels/ModerationPanel.tsx` | 2 | 0 | 2 | 0 |
| `src/components/admin/panels/ToolsPanel.tsx` | 2 | 1 | 0 | 1 |
| `src/components/admin/panels/ToolsStorageTab.tsx` | 1 | 0 | 1 | 0 |
| `src/components/admin/panels/WorkshopPanel.tsx` | 1 | 0 | 1 | 0 |
| `src/components/admin/panels/WorkshopQueue.tsx` | 6 | 1 | 3 | 2 |
| `src/components/admin/panels/model.ts` | 3 | 1 | 2 | 0 |
| `src/components/admin/tests-hub/AcademicGroupPanel.tsx` | 2 | 0 | 0 | 2 |
| `src/components/admin/tests-hub/AdminTestBuilder.tsx` | 5 | 3 | 2 | 0 |
| `src/components/admin/tests-hub/AdminTestsTable.tsx` | 2 | 0 | 2 | 0 |
| `src/components/admin/tests-hub/GroupMembersList.tsx` | 2 | 0 | 2 | 0 |
| `src/components/admin/tests-hub/TestImportReview.tsx` | 7 | 4 | 3 | 0 |
| `src/components/admin/tests-hub/TestImportUpload.tsx` | 10 | 8 | 2 | 0 |
| `src/components/admin/tests-hub/TestQuestionsTable.tsx` | 2 | 0 | 2 | 0 |
| `src/components/admin/tests-hub/model.ts` | 2 | 2 | 0 | 0 |
| `src/components/physiology/DigestViewer.tsx` | 1 | 0 | 1 | 0 |
| `src/components/physiology/PhysiologyPractice.tsx` | 64 | 23 | 41 | 0 |
| `src/components/physiology/PracticalCard.tsx` | 1 | 0 | 1 | 0 |
| `src/components/physiology/StudyItem.tsx` | 4 | 1 | 3 | 0 |
| `src/components/physiology/TestRunner.tsx` | 16 | 2 | 12 | 2 |
| `src/components/physiology/practice-lecture.tsx` | 1 | 0 | 1 | 0 |
| `src/components/portals/ArchiveLectures.tsx` | 6 | 1 | 5 | 0 |
| `src/components/portals/ChemSdf.tsx` | 10 | 4 | 6 | 0 |
| `src/components/portals/HobaPortal.tsx` | 8 | 1 | 7 | 0 |
| `src/components/portals/LatinRecipes.tsx` | 8 | 1 | 7 | 0 |
| `src/components/portals/LegacyMCTests.tsx` | 17 | 12 | 5 | 0 |
| `src/components/portals/MatchingTrainer.tsx` | 20 | 7 | 13 | 0 |
| `src/components/teacher/CreateTest.tsx` | 3 | 1 | 2 | 0 |
| `src/components/teacher/MyLectures.tsx` | 8 | 3 | 5 | 0 |
| `src/components/teacher/MyQuestionBank.tsx` | 9 | 3 | 6 | 0 |
| `src/components/teacher/OpenAnswersReview.tsx` | 5 | 1 | 4 | 0 |
| `src/components/teacher/TestAssignments.tsx` | 12 | 1 | 11 | 0 |
| `src/components/teacher/preview/PreviewFinished.tsx` | 3 | 1 | 2 | 0 |
| `src/components/teacher/preview/PreviewQuestionCard.tsx` | 2 | 1 | 1 | 0 |

## text-white → on-primary (33, 20 файлов)

- `src/components/admin/AdminDatabaseConsole.tsx`: L543
- `src/components/admin/AdminMissingTools.tsx`: L42
- `src/components/admin/AnswerTypeEditor.tsx`: L185
- `src/components/admin/DiagnosticumSetsAdmin.tsx`: L105
- `src/components/admin/EmCaptionsBulk.tsx`: L213
- `src/components/admin/MaterialsPanel.tsx`: L166
- `src/components/admin/ModerationHub.tsx`: L108
- `src/components/admin/PreparationGuideEditor.tsx`: L319
- `src/components/admin/PreparationSubmissions.tsx`: L206
- `src/components/admin/TrainerCardEditor.tsx`: L306, L345, L369, L470
- `src/components/admin/attestations/AttestationEditorPanel.tsx`: L33
- `src/components/admin/attestations/page.tsx`: L24
- `src/components/admin/tests-hub/GroupMembersList.tsx`: L60
- `src/components/physiology/PhysiologyPractice.tsx`: L404, L424, L578, L614, L818, L832, L866, L880
- `src/components/physiology/StudyItem.tsx`: L85
- `src/components/physiology/TestRunner.tsx`: L178, L417, L423
- `src/components/portals/LegacyMCTests.tsx`: L355
- `src/components/portals/MatchingTrainer.tsx`: L151
- `src/components/teacher/TestAssignments.tsx`: L469, L511
- `src/components/teacher/preview/PreviewQuestionCard.tsx`: L26

## Осталось / вне задачи

- 122 manual-review в зоне: R4–R7 (статусные тона, рамки `border-indigo/sky`, `bg-slate-900`, `accent-indigo-600`, `bg-red-600` уже сделан по R3 → остальные) + opacity/градиенты/ring — по дизайн-решению.
- 13 динамических вхождений R1–R3 в 8 файлах (`AdminNav.tsx`, `AdminMissingTools.tsx`, `panels/GroupsMembersSection.tsx`, `panels/ToolsPanel.tsx`, `panels/WorkshopQueue.tsx`, `tests-hub/AcademicGroupPanel.tsx`, `physiology/TestRunner.tsx`) — по правилу `if (hit.dynamic) continue`, вручную.
- `text-white` в pre-existing `bg-[var(--primary-solid)]` (`admin/CaptionPointsEditor.tsx:329,330,353`, `admin/TrainerImageHotspotsEditor.tsx:302`) не входил в R1–R3 этого пака — не трогал.

