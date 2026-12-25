# MEDOS / MEDBIOHIM — план закрытия архитектурных, security, data и UX-проблем

**Дата среза:** 2026-12-25  
**Репозиторий:** `MISTACEN/medbiohim`, только `main`  
**Тип документа:** исполняемый план remediation и контроль статусов  
**Статус:** часть P0 уже внесена в код и Worker; database migration ещё не применена; остальные пункты — проект решений/очередь работ. Этот документ не утверждает, что перечисленные исправления уже выполнены.

## 0. Принцип безопасности изменений

1. Сначала закрывать утечки данных и целостность, затем расширять функции.
2. Не выполнять `db push`, `db reset`, `migration repair` и массовое исправление миграций, пока не сверены remote migration ledger, обе директории миграций и фактически применённые схемы.
3. Production DDL выполнять только аддитивными миграциями с dry-run/backup/rollback plan, проверкой на тестовом окружении и явным post-deploy SQL verification.
4. Не менять `medbiohim-api-shadow` вместо канонического `medbiohim-api`.
5. Считать `medbiohim.vercel.app` и `medbiohim.layero.app` равноправными обязательными production-хостами. Релиз полностью принят, только если оба прошли один и тот же smoke/E2E набор.
6. Не ломать текущие данные, маршруты, URL и учебный приоритет: Диагностикум → химия → тесты → дальнейшие учебные направления.

## 1. Единая система статусов

Каждое требование и каждый критерий получают отдельный статус:

- `identified` — найден риск/проблема;
- `proposed` — решение описано;
- `approved` — решение принято;
- `designed` — UX/API/DB contract спроектирован;
- `coded` — изменение находится в `main`;
- `deployed` — соответствующий сервис/фронтенд развёрнут;
- `db-applied` — migration реально применена в целевой Supabase;
- `tested` — тесты пройдены;
- `production-verified` — сценарий проверен на обоих production-хостах;
- `closed` — все acceptance criteria пройдены;
- `blocked` / `deprecated` — явно обозначено почему.

Наличие коммита не означает deployed; успешный deploy Worker не означает db-applied; зелёный unit test не означает production-verified.

## 2. P0 — безопасность и границы доступа

### SEC-001. Прямой вызов SECURITY DEFINER RPC сборки вариантов теста

**Наблюдение:** `public.medbiohim_build_test_variants(...)` — SECURITY DEFINER, принимает `p_actor_id`, выполняет внутреннюю проверку роли по переданному actor ID. Клиентские EXECUTE grants должны быть закрыты; API route должен вызывать его только после серверной проверки staff capability.

**Решение:**
- В API route сначала выполнять `gate(c, CONTENT_MODERATORS)`.
- Затем вызывать RPC только через `createServiceClient(c.env)`, никогда через пользовательский Supabase-клиент.
- При отсутствии service-role credentials fail closed с 503, без fallback на user client.
- Аддитивной migration отозвать EXECUTE у `PUBLIC`, `anon`, `authenticated`; выдать только `service_role`.
- Сохранить внутреннюю проверку роли как дополнительный defense-in-depth, но убрать доверие к клиентскому `p_actor_id` как к источнику авторизации в следующих версиях функции; actor ID должен задаваться сервером/проверяемым контекстом.

**Уже выполнено:** route fix в commit `2999df78a90254c99c1c0c7e258a048465781b3e`; additive migration добавлена в `database/migrations/20261225120000_secure_test_variant_builder_rpc.sql`; контрактные тесты приведены к регистронезависимой проверке SQL в `ff931ac00486e459a015dacae8c29848f16db92c`. Worker deploy после последнего коммита прошёл успешно; code checks: backend и workers-api успешно завершились в последнем проверенном run. **Статус БД: migration не применена.** Поэтому прямой PostgREST RPC вызов до применения миграции ещё может оставаться доступен.

**Проверка после migration:**
`has_function_privilege(anon, function, EXECUTE)=false`; `authenticated=false`; `service_role=true`. Затем позитивный тест через staff API и негативный прямой вызов от authenticated/anon.

### SEC-002. Сырые таблицы ответов тестов доступны клиентским ролям

**Наблюдение:** в текущем SQL scan выявлены прямые SELECT grants по `public.questions` и `public.exam_questions`, включая поля answer/options/explanation/answer_pattern/solution_steps. Историческая pending migration 20261216140200 закрывает только часть `questions`; `exam_questions` требует отдельной модели.

**Решение:**
- Сырые таблицы банков доступны только сервисному слою и явно разрешённым staff workflows.
- Клиенту отдавать безопасную projection/view без эталона ответа, hidden explanation и grading metadata.
- Answer reveal разрешать только через отдельный endpoint, который знает режим (practice/exam), статус попытки, разрешённость подсказки и владельца.
- В экзаменационной симуляции ответ и объяснение не выдавать до разрешённого момента.
- Для каждой таблицы зафиксировать allowlist columns и отдельные grants; не полагаться на скрытие поля во frontend.
- Добавить отрицательные SQL/API тесты anon/authenticated, включая PostgREST select скрытых полей.

**Acceptance:** прямой REST/SQL select не раскрывает ключ; обычный student workflow продолжает работать; staff editor продолжает работать только через staff-gated endpoint.

### SEC-003. Таблицы cases / case_questions / diagnosticum feedback backup без RLS

**Наблюдение:** скан public schema показал RLS выключен у `public.cases` (1 строка), `public.case_questions` (3 строки), `public.diagnosticum_feedback_backup_20261205` (138 строк); pg_policies для них пуст.

**Решение:**
- Backup table: полностью закрыть anon/authenticated; не создавать пользовательские policies для backup; чтение/восстановление только сервисной роли/оператору по отдельному аудируемому процессу.
- `cases` и `case_questions`: включить RLS, закрыть прямые table grants, предоставить доступ через контролируемый API/RPC. Если RPC SECURITY DEFINER — проверить auth.uid(), publication status, ownership/group scope, ограничение количества ID, search_path и EXECUTE grants.
- Не раскрывать draft/teacher-only cases и связи к непубличным вопросам.
- Проверить `medbiohim_cases_for_questions(uuid[])`: текущий grant и авторизацию; если используется только сервером — service_role only; иначе строго сверять auth.uid()/membership.
- Сохранить backup до миграции и убедиться, что его содержимое не удаляется.

**Acceptance:** anon/authenticated не читают таблицы напрямую; законный пользователь видит только опубликованный и разрешённый набор; staff может выполнять предусмотренные операции; backup не публичен.

### SEC-004. SECURITY DEFINER functions с чрезмерными grants

**Наблюдение:** текущий scan насчитал 20 SECURITY DEFINER functions с anon EXECUTE и 47 с authenticated EXECUTE. В выборке были user-параметрические RPC (например `me_streak(uuid)`, `me_today(uuid)`, `medbiohim_confidence_levels(uuid,uuid)`, `medbiohim_subject_outline(uuid,uuid)`). Часть функций может быть легитимной, поэтому blanket revoke опасен.

**Решение:**
- Построить function inventory: owner, SECURITY DEFINER, search_path, parameters, intended caller, grants, data scope, API caller, risk.
- Для user-specific RPC: либо сравнивать user_id с `auth.uid()` внутри функции, либо полностью сделать service_role-only и проверять пользователя в Worker.
- Для trigger/helper functions снять прямой EXECUTE у клиентских ролей.
- Для internal RLS predicate functions оставить только минимально необходимый доступ, тщательно проверить рекурсию и семантику RLS.
- `anon` выключать по умолчанию, исключения документировать по именам функций и назначению.
- Не менять права пачкой до call-site audit и набора regression tests.

### SEC-005. SECURITY DEFINER views

**Наблюдение:** обнаружены `test_curriculum_map` и `trainer_feed_cards_public`. Наличие таких views само по себе не доказывает утечку.

**Решение:**
- Проверить их SQL definitions, базовые таблицы, публикационный фильтр и отсутствие ответов/PII/непубличных материалов.
- Рассмотреть `security_invoker=true`, если это сохраняет задуманный доступ и совместимо с RLS.
- Если view специально является контролируемой public projection — оставить SECURITY DEFINER как документированное исключение с ограниченным составом колонок, WHERE фильтром и тестами.
- Создать allowlist SECURITY DEFINER views/functions с владельцем и обоснованием.

### SEC-006. Mutable search_path у SECURITY DEFINER / trigger functions

**Наблюдение:** пять функций были отмечены сканером как имеющие mutable search_path: `app.current_user_id`, `app.is_service_user`, `public.caption_points_touch`, `public.medbiohim_question_text_key`, `public.tests_fill_variant_number`.

**Решение:** pin `search_path = ''` (или строго фиксированный доверенный список) и квалифицировать все таблицы/функции схемой. Для trigger-only функций убрать прямой клиентский EXECUTE. Применять по одной функции с проверкой зависимостей.

### SEC-007. Лишние permissive RLS policies и InitPlan warnings

**Наблюдение:** скан показывает множество пересекающихся permissive policies и 40 RLS InitPlan advisories. Permissive policies объединяются через OR; упрощение может непреднамеренно расширить права.

**Решение:**
- Сначала построить матрицу effective access (anon / student own / group member / assigned teacher / moderator / admin / service_role) для каждой таблицы.
- Сопоставить каждую policy с требованием и фактическим caller.
- Объединять только семантически идентичные policies; не менять OR в AND/обратно без теста.
- Для повторяемых вызовов `auth.uid()` использовать `(select auth.uid())`, где это сохраняет семантику и действительно устраняет повторное вычисление.
- Добавить SQL tests на позитивные и отрицательные сценарии, включая cross-group и multi-role.

### SEC-008. Leaked Password Protection

**Наблюдение:** Auth security scan показывает отключённую проверку утёкших паролей.

**Решение:** включить password breach protection в Supabase Auth Dashboard для основного проекта после проверки пользовательского потока reset/change password и мониторинга false positive. Это настройка Dashboard, не миграция. Зафиксировать дату и тест. Не отключать требования пароля/confirmation ради обхода.

### SEC-009. Fail-open в module access

**Наблюдение:** `MODULE_GATE_STRICT` реализован как флаг, но строгий режим не включён; при недоступности registry/service client возможен fallback allow. Это оставлено для совместимости, но не подходит как постоянный режим.

**Решение:**
1. Проверить наличие service-role secret в Worker (само значение не выводить в логи).
2. Проверить seed `app_modules` и групповые/user overrides.
3. Исправить ошибки/неполные записи registry; записать default deny/allow для каждого модуля явно.
4. Прогнать доступ на обоих хостах под student, teacher, moderator, admin и anon.
5. Включить `MODULE_GATE_STRICT=1` сначала в контролируемом окружении, затем в production.
6. Мониторить denied/registry unavailable; fallback только безопасный deny для закрытых модулей.

## 3. P1 — целостность данных и платформенная надёжность

### DATA-001. Migration drift

**Наблюдение:** remote migration ledger отличается от репозитория и от старых реестров; есть две миграционные директории `database/migrations` и `supabase/migrations`. Текущая проверка показала remote ledger около 288 записей, а старые документы отражают иные числа/дату.

**Решение:**
- Снять актуальный read-only export remote migration history.
- Проиндексировать обе директории: version, filename, content SHA-256, affected objects, dependency, intended project, commit.
- Сопоставить версии: exact match / remote only / repo only / same version different content / duplicate.
- Проверить schema catalog по ключевым таблицам, policies, triggers, RPCs и constraints.
- Установить единый канонический каталог будущих миграций только после доказательства, не удаляя historical files.
- Добавить CI guard: duplicate versions, missing remote ledger reference, hash mismatch, ambiguous filename; запрет опасного db push по умолчанию.

**Нельзя:** db reset, mass migration repair, подмена старых миграций новыми, удаление файлов, которые могли применяться в production.

### DATA-002. Storage provider metadata

**Наблюдение:** storage router может выбирать B2 либо Upstash fallback, а `files.ts` имеет риск записывать фиксированный provider `b2`, хотя фактический backend может быть Upstash. Constraint сейчас знает не все варианты backend. Срез таблицы показал `unknown` как минимум у одной записи; массовую порчу данных не утверждать без полного сравнения объектов и blob existence.

**Решение:**
- Возвращать из storage adapter неизменяемый `provider` реально выбранного backend вместе с key/object id.
- Расширить enum/check constraint аддитивно после inventory (например, `upstash_blob`).
- Хранить `provider`, `object_key`, `content_hash`, `size`, `mime`, `storage_version` на каждый файл.
- Download/delete всегда маршрутизировать по provider из metadata, а не угадывать по текущим env vars.
- Для legacy `unknown` — диагностировать наличие объекта в каждом backend, не переписывать метку эвристически.
- Ввести idempotency key на upload и cleanup orphan object после неудачной DB записи.

### DATA-003. Неатомарное сохранение card packs

**Наблюдение:** сохранение родительского пакета, элементов и версии выполняется отдельными операциями; возможны частично сохранённые пакеты.

**Решение:**
- Создать транзакционный RPC/server transaction: validate → insert pack → insert items → set version → return canonical record.
- Добавить идемпотентность по `request_id`/idempotency key и unique constraint на request scope.
- Ограничить count/size, проверять owner/source and schema version.
- Rate limit generation per user + IP + provider budget; store draft state; human review before publish.
- На любой ошибке transaction rollback и интерфейс сообщает «не сохранено», не оставляет orphan records.
- Тест: отказ на каждом шаге, повтор запроса, дублирующий submit, неполный пакет.

### DATA-004. Несогласованная модель учебного прогресса

**Наблюдение:** progress/SRS/topic progress используют несколько неполностью связанных источников; один AI plan сам по себе не доказывает освоение темы.

**Решение:**
- Разделить immutable event log (attempt, answer, explanation, drawing, recall, transfer, review, manual correction) и пересчитываемые projections.
- У каждого события: user_id, objective_id, source/material version, task_type, correctness/criterion, timestamp, confidence/evidence, idempotency key.
- Разделить academic score, mastery state, SRS due state и completion state.
- Mastery только по нескольким свидетельствам, включая самостоятельное воспроизведение и перенос; просмотры/время не считать доказательством.
- Правильная ручная коррекция создаёт новое событие и аудит, не перезаписывает историю.
- Пересборка projection должна быть идемпотентной и воспроизводимой.

### DATA-005. Data lifecycle / backup / recovery

**Решение:**
- Политика хранения по типу данных: профиль, попытки, документы, пользовательские вложения, AI prompts, logs, backup.
- Экспорт: account archive with files, metadata, notes, progress and relationships; machine-readable formats.
- Удаление: staged delete + grace window + permanent deletion in Supabase, B2/Upstash, Redis, indexes and AI caches; retain audit evidence only where lawful/necessary.
- Backup: encryption, retention tiers, key ownership, restore point, access log.
- Регулярные restore drills; измерять RPO/RTO, не только успех backup job.
- Ошибка удаления должна быть видна пользователю; не говорить «всё удалено», пока подтверждены все хранилища.

### DATA-006. Offline / sync / conflict resolution

**Решение:**
- Local encrypted draft and durable operation queue; never store service credentials client-side.
- Каждая операция получает idempotency key, actor, object version, schema version, timestamp and sync status.
- Conflict policy per domain:
  - quiz attempts / audit events — append-only, never overwrite;
  - notes — keep both versions or controlled merge;
  - object metadata — optimistic concurrency with explicit conflict UI;
  - preferences — latest explicit user command wins, with history;
  - study plan — compare revisions and show changed tasks.
- Show offline/stale/syncing/partial states; provide retry and conflict resolution.
- Preserve page, scroll, selected text, test state and drafts after reload/reconnect.

### DATA-007. Shared / group / teacher permissions

**Решение:**
- Server-side permission matrix by role + resource + scope (self, assigned groups, group member, multiple groups, organization).
- Teacher permissions come only from admin-assigned `teacher_assignments` and active group membership; teacher cannot self-assign.
- Students never wait for teacher action for personal study; teacher portal remains optional.
- Material publication requires explicit target audience and preview; no wildcard group publish.
- Group library uploads carry author/provenance and version history; member can upload only into groups where current membership permits.
- Negative tests: access to other groups, removed member, inactive assignment, teacher trying to escalate, multi-role collision.

## 4. P1 — API reliability, AI and observability

### REL-001. Request tracing and observability

**Решение:** propagate `requestId` / trace ID Next proxy → Worker → Supabase/Upstash. Structured logs include route, status, duration, retry, provider, cost band, error code. Do not log secrets, auth tokens, raw answer keys or unnecessary document content. Add dashboards for error rate, p95/p99, storage failure, sync backlog, AI provider failure/cost, catalog query health.

### REL-002. Safe retries, idempotency and partial results

**Решение:** retries only on safe/idempotent operations; writes use idempotency keys; external side effects use outbox + dedup; partial completion returns completed/failed/skipped operations, never false all-green status. Cancellation stops further writes and preserves already confirmed results.

### AI-001. Rule engine plan is not LLM-generated plan

**Наблюдение:** current `academic/plan` response can identify `generated_by:"rule_engine"` and `persisted:false`.

**Решение:** UI copy must label it «План по правилам» / «Рекомендованный план», not «AI-generated»; display whether persisted. A model-generated augmentation has separate provenance and model/provider label, cost, version and review state.

### AI-002. Prompt injection and permissions

**Решение:**
- PDF/OCR/web/comments/attachments are untrusted data, never agent instructions.
- Retrieval must respect object and group permissions at query time and result time.
- Tool allowlist and per-action scopes: read/search/draft/edit/publish/share/delete/external-send.
- Server revalidates every action; prompt text cannot widen permissions.
- Write/publish/delete/external send and bulk operations require explicit preview/confirmation; all actions audited.
- Regression tests include hidden PDF instruction, quoted prompt injection, poisoned web snippet, revoked permission, cross-group result leakage.

### AI-003. Evidence quality

**Решение:** introduce Evidence Ledger with claim-level source, exact excerpt/anchor, document version/hash, date, scope, support/refute relation, confidence band A–E, and conflicts. Keep source fact, inference, model-generated example and unknown separately labelled. Source quality is not truth; duplicated content does not count as independent evidence.

### AI-004. Conflict Resolver / MDEC

**Решение:** MDEC separates Preference, Cognition, Evidence, Reality & Constraints. Resolve hard safety/permission/mode/source constraints first, then explicit intent, active study priority and recommendation ranking. Overrides have scope and expiration; no temporary request silently becomes global preference. Modes (exam, practice, discovery, study, research) switch only explicitly.

### AI-005. AI Router economics

**Решение:** local library search first, cheap/fast model for simple explanation, stronger model for difficult reasoning, external research only when necessary, independent recheck for critical claims. Route by budget, latency, privacy, quota, availability and task complexity. Cache by source version/context and expire freshness-sensitive results.

## 5. P1 — PDFMentor

- Preserve original immutable PDF and version all extracted OCR/text representations.
- Every paragraph/selection maps to document_id, version/hash, page index and printed label, coordinates, block_id, anchor, extraction method and OCR confidence.
- Knowledge Lens returns to exact page/scroll/selection; a low-confidence anchor is labelled low confidence, not presented as exact.
- Reprocessing must preserve user annotations and historical anchors; maintain old-to-new anchor map.
- Handle columns, tables, formulas, captions, footnotes, rotation, scanned quality, duplicates and multi-page images.
- PDFMentor remains standalone by default; MEDOS Identity, memory and cross-device sync only after explicit linking/scopes.
- Do not create a second OCR or anchor pipeline; use shared infrastructure adapters.

## 6. P1 — Teacher workflow

- Admin-assigned groups/subjects are the only authority; teacher cannot assign themselves.
- Access to student names/results requires assignment scope and audit.
- Test/material publish requires explicit audience and preview, version and withdrawal.
- Scientific editor permissions limited to assigned groups/resources; no exposure of student extras or private personal workspace by default.
- All teacher routes use server-side capability guards and DB constraints, not only hidden frontend nav.

## 7. P1 — UX / design / accessibility

**Visual direction:** Clinical clarity — calm academic workspace, strong reading hierarchy, neutral surfaces, indigo action accents, clear semantic statuses, minimal decoration. Previous glass/iOS style is not mandatory.

**Design System vNext:**
- semantic color tokens; Inter typography; spacing, radii, elevation, focus, density, breakpoints, safe areas and reduced-motion;
- reusable Button, Input, Select, Status Badge, Card, Navigation Item, Tabs, Table, Dialog, Drawer, Bottom Sheet, Source/Evidence label, AI action preview and operation status;
- all states include default, hover, pressed, selected, focused, disabled, loading, error, empty and offline;
- responsive desktop/tablet/mobile plus context-adaptive block composition; critical controls cannot be hidden by personalization;
- target WCAG 2.2 AA: contrast, keyboard-only, focus, reflow/zoom, screen reader, touch target, captions/transcripts and reduced motion. Do not claim compliance before automated + manual validation.

**Screen flows to redesign:**
- First entry → Today → continue current lesson.
- Daily study → class schedule → topic → material → recall → practice → progress.
- Diagnosticum → catalogue → specimen → image/hotspots → answer → check → mechanism → similar cases → weak-spot repetition.
- PDF/lecture → select text → Knowledge Lens → source/evidence → note → task.
- Exam simulation → protected no-hints flow → final result and review.
- Discovery mode → finite choice-based learning stream, with explicit return to preparation.
- AI task → goal → plan → sources → permission preview → confirm → execution → verify → undo/cancel.
- Group library → upload → provenance → moderation/availability → reuse.
- Settings & identity → sessions, devices, scopes, consent, export/delete.

**Every screen state matrix:** first-use, loading, populated, empty, partial, offline, stale, permission denied, conflict, unsaved, syncing, provider unavailable, quota exhausted, low OCR confidence, processing, cancelled, success.

## 8. QA and release contract

Run on both production hosts:
- login/register/logout/reset/email confirmation/OAuth/session refresh;
- public pages and module navigation;
- subject/test catalogue, list, attempt, answer flow and progress persistence;
- diagnosticum images/hotspots, save, mistakes, stats;
- chemistry formulas, reaction images and lab exercises;
- upload/download/preview and storage provider fallback;
- teacher/student/admin permissions, cross-group deny;
- PWA, service worker, offline, restore, sync conflict;
- iPhone Safari safe-area, virtual keyboard, orientation, zoom and scroll;
- keyboard and screen-reader accessibility;
- AI prompt injection, source citations, provider fallback, cost limit, cancel and partial failure.

A smoke test must be split into public availability, authenticated API catalogue, and user workflow; the report must show exact failing route/status/requestId. Do not treat general health 200 as proof the catalogue works.

## 9. Priority and sequence

### P0 — before feature expansion
1. Apply and verify SEC-001 migration only after checking deployment prerequisites and migration parity.
2. Close cases/case_questions/backup raw table exposure.
3. Close answer key exposure for both questions and exam_questions.
4. Inventory/fix all SECURITY DEFINER RPC grants.
5. Review the two SECURITY DEFINER views and mutable search_path.
6. Build migration ledger reconciler; no mass repair.
7. Enable MODULE_GATE_STRICT only after registry/service readiness and both-host regression.

### P1 — protect data and reliability
8. Storage provider metadata and file lifecycle.
9. Atomic card pack persistence and rate limits.
10. Consistent learning event/projection model.
11. Offline/sync and conflict handling.
12. Role and group permission contract.
13. Export/delete/backup/restore.
14. Request tracing, idempotency and error SLOs.

### P2 — product and intelligence
15. MDEC, Evidence Ledger, source conflicts and AI Router.
16. Knowledge Lens/PDFMentor anchor pipeline and reader redesign.
17. Teacher workflows, AI agents and personal app builder.

### Design workstream (parallel, without disturbing P0)
18. Design System vNext, component library and screens in Figma.
19. Information architecture and all user journeys.
20. Responsive/context-adaptive prototypes and accessibility QA.
21. Product implementation in existing learning priority order.

## 10. Current execution status at first plan write

| Work | Status |
|---|---|
| Server-only MA10 RPC caller | coded in main; Worker deploy succeeded |
| SQL revoke/grant migration | added to main; **not applied to Supabase** |
| MA10 contract assertions | added; latest CI run pending at time of writing |
| General worker typecheck/unit tests | passed in latest observed run before last assertion update; rerun required |
| Authenticated catalog smoke `tests=503` | reproducible in baseline run before these commits and in later runs; separate existing issue, not attributed to MA10 route change |
| Supabase RLS grants / policies | identified via read-only scan; no live DDL changed |
| Migration parity | unresolved; no db push/reset/repair performed |
| Figma foundations | partially created: 4 collections, 62 variables, 7 text styles, elevation style, 18-variant Button component |
| Figma full screens and remaining components | not complete; Starter-plan MCP call limit reached during this session |
| Both-host production verification | not complete; latest reports have not yet passed authenticated catalog flow |

## 11. Definition of done

A problem is closed only when:
1. remediation exists in code/schema/design as appropriate;
2. unit + contract + negative authorization tests pass;
3. schema migration is confirmed applied where needed;
4. deploy succeeded on intended canonical services;
5. E2E and smoke pass on both required hosts;
6. rollback/recovery path exists for risky data changes;
7. Notion and repository status match the observed facts.

