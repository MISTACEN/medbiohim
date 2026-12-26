/**
 * Единый реестр путей same-origin API (TECH-AUDIT-PLAN-2026-10-27 §6, D4).
 *
 * Каждый строковый путь `/api/v1`-прокси живёт здесь и только здесь:
 * клиентские модули (`src/lib/api/*`, а также `settings-api.ts`,
 * `content-api.ts`, `features-api.ts`) вызывают билдеры, а не пишут пути.
 *
 * - статические пути — функции без аргументов: `endpoints.auth.login()`;
 * - динамические сегменты — билдеры с `encodeURIComponent`;
 * - query-строки приходят готовыми (`URLSearchParams.toString()`), билдер
 *   только добавляет `?`.
 *
 * Файл не имеет импортов и использует только стираемый синтаксис TS,
 * поэтому контрактный тест `test/endpoints-registry.test.mjs` может
 * импортировать его напрямую из `node --test`.
 */

/** База same-origin прокси (src/app/api/v1/[...path]/route.ts). */
export const API_URL: string = "/api/v1";

const enc = encodeURIComponent;
const withQuery = (path: string, query?: string): string => (query ? `${path}?${query}` : path);
import { featuresEndpoints } from "./endpoints/features.ts";
export const endpoints = {
  /** Аутентификация и сессия. */
  auth: {
    login: (): string => "/auth/login",
    register: (): string => "/auth/register",
    recover: (): string => "/auth/recover",
    me: (): string => "/auth/me",
    logout: (): string => "/auth/logout",
    refresh: (): string => "/auth/refresh",
    telegramWebApp: (): string => "/auth/telegram/webapp",
    // Website "Sign in with Telegram" (Login Widget): public config for the widget
    // and the login endpoint that accepts its signed callback payload.
    telegramWidgetConfig: (): string => "/auth/telegram/config",
    telegramWidgetLogin: (): string => "/auth/telegram/widget",
    // Cookie-транспорт (RFC docs/COOKIES-RFC-E1.md §3.2): это не пути прокси
    // /api/v1, а route handlers Next, ставящие/чистящие HttpOnly-куки.
    sessionCookie: (): string => "/api/auth/session",
    logoutCookie: (): string => "/api/auth/logout",
  },

  /** Предметы, группы, темы, учебный план. */
  subjects: {
    list: (query?: string): string => withQuery("/subjects", query),
    detail: (id: string): string => `/subjects/${enc(id)}`,
    planProgress: (id: string): string => `/subjects/${enc(id)}/plan-progress`,
    gradebook: (id: string): string => `/subjects/${enc(id)}/gradebook`,
    catalog: (): string => "/subjects-catalog",
    subjectPlan: (slug: string, query?: string): string => withQuery(`/subject-plans/${enc(slug)}`, query),
    /** У-387: несколько планов одним ответом — главная вместо N запросов. */
    subjectPlansBulk: (slugs: string[], query?: string): string =>
      withQuery("/subject-plans", [`slugs=${encodeURIComponent(slugs.join(","))}`, query].filter(Boolean).join("&")),
    pyramid: (topicId: string): string => `/topics/${enc(topicId)}/pyramid`,
    topicProgress: (topicId: string): string => `/topics/${enc(topicId)}/progress`,
    curriculum: (): string => "/curriculum",
    /** CURR-API-UI: позиции учебного плана (pack-213), фильтр ?course=&semester=. */
    curriculumPlan: (query?: string): string => withQuery("/curriculum-plan", query),
    groups: (query?: string): string => withQuery("/groups", query),
    groupDetail: (id: string): string => `/groups/${enc(id)}`,
    groupMembers: (id: string): string => `/groups/${enc(id)}/members`,
    groupMember: (id: string, userId: string): string => `/groups/${enc(id)}/members/${enc(userId)}`,
  },

  /** Тесты, попытки, подготовка, билеты, экзаменационные вопросы. */
  tests: {
    list: (query?: string): string => withQuery("/tests", query),
    detail: (id: string, query?: string): string => withQuery(`/tests/${enc(id)}`, query),
    chemistryMaster: (query?: string): string => withQuery("/tests/chemistry-master", query),
    curriculumMap: (query?: string): string => withQuery("/tests/curriculum-map", query),
    start: (id: string, query?: string): string => withQuery(`/tests/${enc(id)}/start`, query),
    bankProgress: (id: string, query?: string): string => withQuery(`/tests/${enc(id)}/bank-progress`, query),
    drill: (id: string): string => `/tests/${enc(id)}/drill`,
    /** Проверочный прогон по слабым вопросам: GET `?attempt=` и POST старта. */
    retest: (query?: string): string => withQuery("/tests/retest", query),
    preparationStart: (id: string): string => `/tests/${enc(id)}/preparation/start`,
    attemptStart: (id: string): string => `/tests/${enc(id)}/attempts`,
    attemptsAnswers: (attemptId: string): string => `/tests/attempts/${enc(attemptId)}/answers`,
    attemptsAnswerRegrade: (attemptId: string, questionId: string): string =>
      `/tests/attempts/${enc(attemptId)}/answers/${enc(questionId)}/regrade`,
    attemptsFinish: (attemptId: string): string => `/tests/attempts/${enc(attemptId)}/finish`,
    attemptCards: (attemptId: string): string => `/tests/attempts/${enc(attemptId)}/cards`,
    /** Разбор завершённой попытки: вопросы с эталоном, ответ студента и вердикт. */
    attemptReview: (attemptId: string): string => `/tests/attempts/${enc(attemptId)}/review`,
    /**
     * «Ловушки» по вопросу (У-781): частые неверные варианты, GET /questions/:id/traps.
     * В группе `tests`, а не `features`: экран разбора уже считает группу `tests`,
     * и новая группа в его замыкании превысила бы бюджет запросов страницы.
     */
    questionTraps: (questionId: string): string => `/questions/${enc(questionId)}/traps`,
    /** «Практика: для вас» — тесты по слабым темам. */
    recommended: (): string => "/tests/recommended",
    /** Случайная задача по химии для виджета на главной. */
    chemistryRandom: (query?: string): string => withQuery("/tests/chemistry-random", query),
    myAttempts: (query?: string): string => withQuery("/my/attempts", query),
    preparation: (sessionId: string): string => `/tests/preparation/${enc(sessionId)}`,
    preparationFinish: (sessionId: string): string => `/tests/preparation/${enc(sessionId)}/finish`,
    preparationAiReview: (sessionId: string): string => `/tests/preparation/${enc(sessionId)}/ai-review`,
    preparationRetryGrading: (sessionId: string): string => `/tests/preparation/${enc(sessionId)}/retry-grading`,
    ticketsGenerate: (): string => "/tickets/generate",
    ticketBanks: (): string => "/tickets/banks",
    preview: (id: string): string => `/tests/preview/${enc(id)}`,
    assignments: (): string => "/tests/assignments",
    examQuestions: (): string => "/exam-questions",
    examQuestionsSummary: (): string => "/exam-questions/summary",
    /** Фаза 2.7: полный банк вопросов с ответами для выгрузки в .docx. */
    examAnswersExport: (subject: string): string =>
      withQuery("/exam-questions/export", `subject=${encodeURIComponent(subject)}`),
  },

  /** Расписание, посещаемость, планировщик, iCal. */
  schedule: {
    list: (query?: string): string => withQuery("/schedule", query),
    meta: (query?: string): string => withQuery("/schedule/meta", query),
    feedLink: (): string => "/schedule/feed-link",
    ical: (query?: string): string => withQuery("/schedule/ical", query),
    icalEvent: (id: string): string => `/schedule/ical/${enc(id)}`,
    attendance: (entryId: string, query?: string): string => withQuery(`/attendance/${enc(entryId)}`, query),
    planner: (query?: string): string => withQuery("/planner", query),
  },

  /** Домашние задания и личные задания. */
  homeworks: {
    list: (query?: string): string => withQuery("/homeworks", query),
    homework: (id: string): string => `/homeworks/${enc(id)}`,
    smartParse: (): string => "/homeworks/smart-parse",
    progress: (id: string): string => `/homeworks/${enc(id)}/progress`,
    submit: (id: string): string => `/homeworks/${enc(id)}/submit`,
    submissions: (id: string): string => `/homeworks/${enc(id)}/submissions`,
    assignments: (query?: string): string => withQuery("/assignments", query),
    assignment: (id: string): string => `/assignments/${enc(id)}`,
  },

  /** Контент: материалы, лекции, вопросы, тренажёры, гистология, аттестации. */
  /** Паспорта ИИ-агентов (Том IV): только свои, RLS на сервере. */
  agents: {
    list: (): string => "/agents",
    presets: (): string => "/agents/presets",
    weekPlan: (): string => "/agents/week-plan",
    suggestion: (role: string): string => `/agents/suggestion?role=${encodeURIComponent(role)}`,
    item: (id: string): string => `/agents/${encodeURIComponent(id)}`,
  },

  content: {
    materials: (query?: string): string => withQuery("/materials", query),
    material: (id: string): string => `/materials/${enc(id)}`,
    materialFileUrl: (id: string): string => `/materials/${enc(id)}/file-url`,
    materialFile: (id: string): string => `/materials/${enc(id)}/file`,
    materialOpen: (id: string): string => `/materials/${enc(id)}/open`,
    lectures: (query?: string): string => withQuery("/lectures", query),
    lecture: (id: string): string => `/lectures/${enc(id)}`,
    /** Фаза 4: конспект с пропусками (кэш — GET, генерация — POST). */
    lectureCloze: (id: string): string => `/lectures/${enc(id)}/cloze`,
    lecturePodcast: (id: string): string => `/lectures/${enc(id)}/podcast`,
    lectureCheatsheet: (id: string): string => `/lectures/${enc(id)}/cheatsheet`,
    lectureSlides: (id: string): string => `/lectures/${enc(id)}/slides`,
    myLectures: (): string => "/my-lectures",
    myToolsExtractPdf: (): string => "/my-tools/extract-pdf",
    myToolsOcr: (): string => "/my-tools/ocr",
    myQuestions: (): string => "/my-questions",
    myQuestion: (id: string): string => `/my-questions/${enc(id)}`,
    myLecture: (id: string): string => `/my-lectures/${enc(id)}`,
    myLecturePublish: (id: string): string => `/my-lectures/${enc(id)}/publish`,
    myLectureDelete: (id: string): string => `/my-lectures/${enc(id)}`,
    // OS-CAT-06 (pack-255): версии и сообщения об ошибках пользовательского контента.
    myLectureVersions: (id: string): string => `/my-lectures/${enc(id)}/versions`,
    myLectureVersionRestore: (id: string): string => `/my-lectures/${enc(id)}/versions/restore`,
    myLectureReport: (id: string): string => `/my-lectures/${enc(id)}/reports`,
    myLectureReports: (): string => "/my-lectures/reports",
    myQuestionVersions: (id: string): string => `/my-questions/${enc(id)}/versions`,
    myQuestionVersionRestore: (id: string): string => `/my-questions/${enc(id)}/versions/restore`,
    myQuestionReport: (id: string): string => `/my-questions/${enc(id)}/reports`,
    myQuestionReports: (): string => "/my-questions/reports",
    subjectMaterials: (query?: string): string => withQuery("/subject-materials", query),
    contentSource: (id: string): string => `/content-sources/${enc(id)}`,
    contentCollections: (query?: string): string => withQuery("/content-collections", query),
    contentCollection: (key: string): string => `/content-collections/${enc(key)}`,
    // Индекс знаний (MIGRATE-3): API first, статика — fallback в client.ts.
    knowledgeManifest: (): string => "/knowledge/manifest",
    knowledgeShard: (subject: string, section: string): string =>
      `/knowledge/${enc(subject)}/${enc(section)}`,
    histologySourceFile: (): string => "/histology/source-file",
    histologySourceMaterials: (): string => "/histology/source-materials",
    trainings: (query?: string): string => withQuery("/trainings", query),
    training: (id: string): string => `/trainings/${enc(id)}`,
    trainingAnswer: (id: string): string => `/trainings/${enc(id)}/answer`,
    trainingComplete: (id: string): string => `/trainings/${enc(id)}/complete`,
    trainingCancel: (id: string): string => `/trainings/${enc(id)}/cancel`,
    questions: (query?: string): string => withQuery("/questions", query),
    question: (id: string): string => `/questions/${enc(id)}`,
    questionReport: (id: string): string => `/questions/${enc(id)}/report`,
    // У-773: предложить исправление вопроса (поле + значение + комментарий).
    questionSuggestFix: (id: string): string => `/questions/${enc(id)}/suggest-fix`,
    questionComments: (questionId: string): string => `/questions/${enc(questionId)}/comments`,
    questionComment: (commentId: string): string => `/questions/comments/${enc(commentId)}`,
    questionsSubjects: (): string => "/questions/subjects",
    questionTopics: (query?: string): string => withQuery("/questions/topics", query),
    miniQuiz: (): string => "/questions/mini-quiz",
    miniQuizCheck: (): string => "/questions/mini-quiz/check",
    // «Вопрос дня» (У-793): один вопрос банка на главной, детерминированно на дату.
    questionOfDay: (): string => "/questions/question-of-day",
    // Публичный changelog контента (У-792): что добавили в банк за недели.
    contentChangelog: (query?: string): string => withQuery("/content-changelog", query),
    questionPractice: (query?: string): string => withQuery("/questions/practice", query),
    // «Задача до объяснения» (Brilliant): вопросы-крючки темы, без эталона.
    questionHooks: (query?: string): string => withQuery("/questions/hooks", query),
    // Уровни уверенности по теме (Том II): узнавание / воспроизведение / применение.
    questionConfidence: (query?: string): string => withQuery("/questions/confidence", query),
    // Связи контента (Том II): тема → тесты/материалы, чтение в обе стороны.
    contentLinks: (query?: string): string => withQuery("/content-links", query),
    questionAnswer: (): string => "/questions/answer",
    meNextStep: (): string => "/me/next-step",
    trainersFeed: (query?: string): string => withQuery("/trainers/feed", query),
    trainerFeedCard: (id: string): string => `/trainers/feed/${enc(id)}`,
    // variant («clean»/«full») обязателен в URL и в ключе кэша: иначе после
    // показа подписанной версии чистый вариант брался из кэша и наоборот.
    trainerFeedImage: (id: string, variant?: string): string => variant ? `/trainers/feed/${enc(id)}/image?variant=${enc(variant)}` : `/trainers/feed/${enc(id)}/image`,
    /** Метка для журнала `mbh:api-log` (не путь запроса, но живёт в реестре). */
    trainerFeedImageLabel: (): string => "/trainers/feed/:id/image",
    /** Дополнительное изображение карточки (trainer_card_images). */
    trainerFeedImageItem: (id: string, imageId: string): string => `/trainers/feed/${enc(id)}/images/${enc(imageId)}`,
    trainerFeedImageItemLabel: (): string => "/trainers/feed/:id/images/:imageId",
    trainerFeedStats: (): string => "/trainers/feed/stats",
    trainerFeedAnswer: (): string => "/trainers/feed/answer",
    /** Свои препараты студента (личные, только владелец; не кэшируются). */
    trainersMyPreparations: (query?: string): string => withQuery("/trainers/feed/mine", query),
    trainersMyPreparation: (id: string): string => `/trainers/feed/mine/${enc(id)}`,
    /** Отправить свою карточку в общий атлас (модерация админом). */
    trainersMyPreparationSubmit: (id: string): string => `/trainers/feed/mine/${enc(id)}/submit`,
    attestations: (query?: string): string => withQuery("/attestations", query),
    attestation: (subjectSlug: string, slug: string): string => `/attestations/${enc(subjectSlug)}/${enc(slug)}`,
    lessonPlan: (query?: string): string => withQuery("/lesson-plan", query),
  },

  /** Сообщество. */
  community: {
    posts: (query?: string): string => withQuery("/community/posts", query),
    post: (postId: string): string => `/community/posts/${enc(postId)}`,
    postComments: (postId: string): string => `/community/posts/${enc(postId)}/comments`,
    postComment: (postId: string, commentId: string): string =>
      `/community/posts/${enc(postId)}/comments/${enc(commentId)}`,
    postReport: (postId: string): string => `/community/posts/${enc(postId)}/report`,
    adminReports: (): string => "/community/admin/reports",
    adminReport: (id: string): string => `/community/admin/reports/${enc(id)}`,
  },

  /** Мастерская: общий пул студенческих материалов и модерация. */
  workshop: {
    settings: (): string => "/workshop/settings",
    suggest: (): string => "/workshop/suggest",
    items: (query?: string): string => withQuery("/workshop/items", query),
    item: (id: string): string => `/workshop/items/${enc(id)}`,
    itemVisibility: (id: string): string => `/workshop/items/${enc(id)}/visibility`,
    itemVersions: (id: string): string => `/workshop/items/${enc(id)}/versions`,
    itemRestore: (id: string, versionNo: number | string): string =>
      `/workshop/items/${enc(id)}/versions/${enc(String(versionNo))}/restore`,
    itemReport: (id: string): string => `/workshop/items/${enc(id)}/report`,
    itemFile: (id: string, fileId: string): string =>
      `/workshop/items/${enc(id)}/files/${enc(fileId)}`,
    moderationQueue: (): string => "/workshop/moderation/queue",
    moderationItem: (id: string): string => `/workshop/moderation/items/${enc(id)}`,
    moderationReports: (): string => "/workshop/moderation/reports",
    moderationReport: (id: string): string => `/workshop/moderation/reports/${enc(id)}`,
  },

  /** Роли, запросы старост, быстрые фиксы и уведомления. */
  staff: {
    capabilities: (): string => "/staff/capabilities",
    groupManage: (id: string): string => `/staff/groups/${enc(id)}/manage`,
    group: (id: string): string => `/staff/groups/${enc(id)}`,
    groupMember: (groupId: string, userId: string): string =>
      `/staff/groups/${enc(groupId)}/members/${enc(userId)}`,
    groupHomework: (groupId: string, homeworkId: string): string =>
      `/staff/groups/${enc(groupId)}/homeworks/${enc(homeworkId)}`,
    joinRequests: (groupId: string): string => `/staff/groups/${enc(groupId)}/join-requests`,
    joinRequest: (groupId: string, requestId: string): string =>
      `/staff/groups/${enc(groupId)}/join-requests/${enc(requestId)}`,
    requests: (query?: string): string => withQuery("/staff/requests", query),
    request: (id: string): string => `/staff/requests/${enc(id)}`,
    fixesPreview: (): string => "/staff/fixes/preview",
    fixesApply: (): string => "/staff/fixes/apply",
    fixes: (): string => "/staff/fixes",
    fixRevert: (id: string): string => `/staff/fixes/${enc(id)}/revert`,
    topicsMerge: (): string => "/staff/topics/merge",
    notifications: (): string => "/notifications",
    notificationsUnread: (): string => "/notifications/unread",
    notificationsRead: (): string => "/notifications/read",
  },

  /** Файлы, аватары, blob-отдача. */
  files: {
    upload: (): string => "/files/upload",
    /** Фото карточек: shared/cards, видимое всем авторизованным (scope=card). */
    storageUpload: (): string => "/storage/upload",
    storageObject: (key: string): string => withQuery("/storage/object", "key=" + encodeURIComponent(String(key))),
    file: (id: string): string => `/files/${enc(id)}`,
    fileDownload: (id: string): string => `/files/${enc(id)}/download`,
    avatar: (): string => "/storage/avatar",
    avatarDetail: (userId: string): string => `/storage/avatar/${enc(userId)}`,
    /**
     * У-389: превью аватара 64×64 WebP отдаёт Next-маршрут (не воркер):
     * private, immutable, `v` меняется при загрузке/удалении аватара.
     */
    avatarThumb: (userId: string, version?: string): string =>
      `/api/avatar/${enc(userId)}${version ? `?v=${enc(version)}` : ""}`,
  },

  /** Проверка сданных работ (кабинет преподавателя и старосты). */
  grading: {
    grade: (id: string): string => `/submissions/${enc(id)}/grade`,
    returnForRevision: (id: string): string => `/submissions/${enc(id)}/return`,
  },

  /** Доступ к разделам (Access Control): реестр, выдача, журнал. */
  access: {
    myModules: (): string => "/access/my-modules",
    adminModules: (): string => "/access/admin/modules",
    adminModule: (key: string): string => `/access/admin/modules/${enc(key)}`,
    adminGrants: (query?: string): string => withQuery("/access/admin/grants", query),
    adminGrant: (id: string, scope: string): string => withQuery(`/access/admin/grants/${enc(id)}`, "scope=" + scope),
    adminAudit: (query?: string): string => withQuery("/access/admin/audit", query),
  },

  /** Кабинет преподавателя: область, работы, назначения. */
  teacher: {
    overview: (): string => "/teacher/overview",
    submissions: (query?: string): string => withQuery("/teacher/submissions", query),
    tests: (query?: string): string => withQuery("/teacher/tests", query),
    testsCreate: (): string => "/teacher/tests",
    test: (id: string): string => `/teacher/tests/${enc(id)}`,
    students: (query?: string): string => withQuery("/teacher/students", query),
    studentAttempts: (id: string): string => `/teacher/students/${enc(id)}/attempts`,
    studentTestAnswers: (id: string, testId: string): string => `/teacher/students/${enc(id)}/test/${enc(testId)}/answers`,
    testAssignments: (query?: string): string => withQuery("/teacher/test-assignments", query),
    testAssignment: (id: string): string => `/teacher/test-assignments/${enc(id)}`,
    reviewOpenAnswers: (): string => "/teacher/review/open-answers",
    testAssignmentAnalytics: (id: string): string => `/teacher/test-assignments/${enc(id)}/analytics`,
    testAssignmentExport: (id: string): string => `/teacher/test-assignments/${enc(id)}/export`,
    assignmentDetail: (id: string): string => `/teacher/assignments/${enc(id)}/detail`,
    assignments: (): string => "/teacher/assignments",
    assignment: (id: string): string => `/teacher/assignments/${enc(id)}`,
    candidates: (query?: string): string => withQuery("/teacher/candidates", query),
    subjects: (query?: string): string => withQuery("/teacher/subjects", query),
    testVisibility: (id: string): string => `/teacher/tests/${enc(id)}/visibility`,
    testOwner: (id: string): string => `/teacher/tests/${enc(id)}/owner`,
    mnemonics: (): string => "/teacher/mnemonics", mnemonicItem: (id: string): string => `/teacher/mnemonics/${enc(id)}`, mnemonicsPublished: (): string => "/teacher/mnemonics/published",
  },

  /** Админ-панель. */
  admin: {
    presence: (within: string | number): string => `/admin/presence?within=${enc(String(within))}`,
    overview: (): string => "/admin/overview",
    site: (): string => "/admin/site",
    // MIGRATE-5: служебные манифесты админки (em-captions, bonus-manifest) из site_content.
    contentManifest: (slug: string): string => `/admin/content/${enc(slug)}`,
    aiUsage: (query?: string): string => withQuery("/admin/ai-usage", query),
    /** OS-WORKFLOW-JOBS: фоновые задачи воркера — расписание и наблюдаемый статус (admin). */
    jobs: (): string => "/jobs",
    /** Ручной прогон разбора событий AI-контура — та же джоба, что ночной cron. */
    aiEventsRun: (): string => "/admin/ai-events/run",
    users: (query?: string): string => withQuery("/admin/users", query),
    userRoles: (): string => "/admin/users/roles",
    databaseConnections: (): string => "/admin/database/connections",
    databaseConnection: (id: string): string => `/admin/database/connections/${enc(id)}`,
    databaseConnectionTest: (id: string): string => `/admin/database/connections/${enc(id)}/test`,
    databaseTables: (dbId: string): string => `/admin/database/${enc(dbId)}/tables`,
    databaseSchema: (dbId: string, table: string): string => `/admin/database/${enc(dbId)}/schema/${enc(table)}`,
    databaseRows: (dbId: string, table: string, query?: string): string =>
      withQuery(`/admin/database/${enc(dbId)}/rows/${enc(table)}`, query),
    databaseSql: (dbId: string): string => `/admin/database/${enc(dbId)}/sql`,
    dbAudit: (query?: string): string => withQuery("/admin/db/audit", query),
    dbAuditVersion: (id: string): string => `/admin/db/audit/${enc(id)}`,
    dbAuditRollback: (id: string): string => `/admin/db/audit/${enc(id)}/rollback`,
    buildTestVariants: (): string => "/admin/tests/build-variants",
    testPrint: (id: string): string => `/admin/tests/${enc(id)}/print`,
    telegramChats: (): string => "/admin/telegram/chats",
    telegramChatBind: (chatId: string | number): string => `/admin/telegram/chats/${enc(String(chatId))}/bind`,
    telegramSetWebhook: (): string => "/admin/telegram/set-webhook",
    telegramAiStatus: (): string => "/admin/telegram/ai-status",
    telegramMessages: (query?: string): string => withQuery("/admin/telegram/messages", query),
    telegramMessagePublish: (id: string): string => `/admin/telegram/messages/${enc(id)}/publish`,
    telegramDrafts: (query?: string): string => withQuery("/admin/telegram/drafts", query),
    telegramDraftConfirm: (id: string): string => `/admin/telegram/drafts/${enc(id)}/confirm`,
    telegramDraftReject: (id: string): string => `/admin/telegram/drafts/${enc(id)}`,
    contentArchive: (): string => "/admin/content/archive",
    contentMove: (): string => "/admin/content/move",
    contentImport: (): string => "/admin/content/import",
    preparationGuides: (): string => "/admin/preparation-guides",
    preparationGuide: (key: string): string => `/admin/preparation-guides/${enc(key)}`,
    /** Карточки препаратов v2: архив, изображения, подписи. */
    trainerCards: (query?: string): string => withQuery("/admin/trainer-cards", query),
    /** Создание карточки препарата (POST на тот же путь, что и список). */
    trainerCardCreate: (): string => "/admin/trainer-cards",
    trainerCard: (id: string): string => `/admin/trainer-cards/${enc(id)}`,
    trainerCardImages: (id: string): string => `/admin/trainer-cards/${enc(id)}/images`,
    trainerCardImage: (id: string, imageId: string): string => `/admin/trainer-cards/${enc(id)}/images/${enc(imageId)}`,
    /** Очередь «Свои препараты → атлас»: заявки студентов и решение админа. */
    preparationSubmissions: (query?: string): string => withQuery("/admin/preparation-submissions", query),
    preparationSubmissionApprove: (id: string): string =>
      `/admin/preparation-submissions/${enc(id)}/approve`,
    preparationSubmissionReject: (id: string): string =>
      `/admin/preparation-submissions/${enc(id)}/reject`,
    contentPackageImport: (): string => "/admin/content/package/import",
    contentValidate: (): string => "/admin/content/validate",
    announcements: (): string => "/admin/announcements",
    announcement: (id: string): string => `/admin/announcements/${enc(id)}`,
    community: (): string => "/admin/community",
    communityDetail: (id: string): string => `/admin/community/${enc(id)}`,
    homeworks: (): string => "/admin/homeworks",
    homework: (id: string): string => `/admin/homeworks/${enc(id)}`,
    questions: (query?: string): string => withQuery("/admin/questions", query),
    question: (id: string): string => `/admin/questions/${enc(id)}`,
    // У-804: история версий вопроса (снимки content_versions + diff «версия → сейчас»).
    questionVersions: (id: string): string => `/admin/questions/${enc(id)}/versions`,
    questionBank: (id: string): string => `/admin/question-bank/${enc(id)}`,
    questionReport: (id: string): string => `/admin/question-reports/${enc(id)}`,
    problemCenter: (): string => "/admin/problem-center",
    problemCenterWork: (): string => "/admin/problem-center/work",
    problemCenterWorkDetail: (id: string): string => `/admin/problem-center/work/${enc(id)}`,
    lectures: (query?: string): string => withQuery("/admin/lectures", query),
    lecture: (id: string): string => `/admin/lectures/${enc(id)}`,
    lectureGenerate: (): string => "/admin/lectures/generate",
    lecturePublish: (id: string): string => `/admin/lectures/${enc(id)}/publish`,
    lectureReject: (id: string): string => `/admin/lectures/${enc(id)}/reject`,
    materials: (): string => "/admin/materials",
    material: (id: string): string => `/admin/materials/${enc(id)}`,
    schedule: (): string => "/admin/schedule",
    scheduleImport: (): string => "/admin/schedule/import",
    // Резолвер когорты (Блок 5): «МБХ 201» → стабильная группа по году поступления.
    scheduleResolveGroup: (label: string): string => withQuery("/cohort/resolve-group", "label=" + encodeURIComponent(label)),
    // Блок 1 бэклога: Workshop → банк вопросов (draft/convert/reject).
    workshopQuestionDraft: (id: string): string => `/admin/workshop-questions/${enc(id)}/draft`,
    workshopQuestionConvert: (id: string): string => `/admin/workshop-questions/${enc(id)}/convert`,
    workshopQuestionReject: (id: string): string => `/admin/workshop-questions/${enc(id)}/reject`,
    importCurriculum: (): string => "/admin/import/curriculum",
    filesAudit: (query?: string): string => withQuery("/admin/files/audit", query),
    filesCapabilities: (): string => "/admin/files/capabilities",
    attestations: (query?: string): string => withQuery("/admin/attestations", query),
    attestation: (subjectSlug: string, slug: string): string => `/admin/attestations/${enc(subjectSlug)}/${enc(slug)}`,
  },

  /** Системные/смешанные: здоровье, присутствие, дашборд, прогресс, academic, заметки. */
  /** Микропрепараты: методические карточки и словарь структур. */
  preparations: {
    guides: (): string => "/preparations/guides",
    guide: (key: string): string => `/preparations/guides/${enc(key)}`,
    structures: (): string => "/preparations/structures",
  },
  /** Bridge PdfMentor: состояние, SSO-код, учебный контекст. */
  mentor: {
    config: (): string => "/mentor/config",
    sso: (): string => "/mentor/sso",
    context: (): string => "/mentor/context",
    /** Document Bridge: вызывает только сервер PdfMentor (HMAC, без сессии). */
    documentAccess: (): string => "/mentor/documents/access",
    documentContent: (fileId: string, userId: string): string =>
      `/mentor/documents/${enc(fileId)}/content?user_id=${enc(userId)}`,
  },
  /** Диагностикум: разделы, старт задания, подсказки, ответ, статистика. */
  diagnosticum: {
    root: (): string => "/diagnosticum",
    start: (): string => "/diagnosticum/start",
    hint: (): string => "/diagnosticum/hint",
    answer: (): string => "/diagnosticum/answer",
    /** Текущее задание попытки без ключа ответа — восстановление серии. */
    attempt: (id: string): string => `/diagnosticum/attempt/${enc(id)}`,
    /** Серверная серия: старт, восстановление и завершение с разбором. */
    sessions: (): string => "/diagnosticum/sessions",
    session: (id: string): string => `/diagnosticum/sessions/${enc(id)}`,
    sessionFinish: (id: string): string => `/diagnosticum/sessions/${enc(id)}/finish`,
    stats: (): string => "/diagnosticum/stats",
    mistakes: (): string => "/diagnosticum/mistakes",
    /** Ф3-02: подписи снимка — точки с координатами (доли 0–1). */
    captionPoints: (cardKey: string): string => `/diagnosticum/captions/${enc(cardKey)}/points`,

  },
  misc: {
    health: (): string => "/health",
    presenceHeartbeat: (): string => "/presence/heartbeat",
    presenceCount: (): string => "/presence/count",
    dashboard: (): string => "/dashboard",
    /** Публичное чтение объявлений (индикатор в TopBar). */
    announcements: (): string => "/announcements",
    progress: (query?: string): string => withQuery("/progress", query),
    progressSummary: (): string => "/progress/summary",
    /** Мастерство после последнего полного теста: очередь отработки и план. */
    progressMastery: (query?: string): string => withQuery("/progress/mastery", query),
    /** Фаза 5: лента учебных событий студента. */
    activity: (query?: string): string => withQuery("/activity", query),
    activityOpen: (): string => "/activity/open",
    academicState: (): string => "/academic/state",
    academicSync: (): string => "/academic/sync",
    academicAiPlan: (): string => "/academic/ai-plan",
    /** У-223/У-379: BFF-сводка /study (один запрос вместо пяти ручек). */
    studyOverview: (query?: string): string => withQuery("/study/overview", query),
    /** Фаза 1: сохранённый план подготовки к событию (src/components/study/PrepPlan.tsx). */
    studyPrepPlan: (eventId?: string): string =>
      withQuery("/study-prep/plan", eventId ? `event=${enc(eventId)}` : undefined),
    studyPrepPlanItem: (id: string): string => `/study-prep/plan/${enc(id)}`,
    studyPrepCompress: (id: string): string => `/study-prep/plan/${enc(id)}/compress`,
    /** Фаза 2.6: ночной агент к экзамену. */
    studyPrepAgent: (): string => "/study-prep/agent",
    studyPrepLeague: (): string => "/study-prep/league",
    studyPrepStreak: (): string => "/study-prep/streak",
    studyPrepSummary: (): string => "/study-prep/summary",
    studyPrepGoal: (): string => "/study-prep/goal",
    studyPrepQuests: (): string => "/study-prep/quests",
    studyPrepChest: (): string => "/study-prep/quests/chest",
    studyPrepAchievements: (): string => "/study-prep/achievements",
    studyPrepAgentItem: (id: string): string => `/study-prep/agent/items/${enc(id)}`,
    studyPrepAgentReport: (): string => "/study-prep/agent/report",
    notes: (): string => "/notes",
    note: (id: string): string => `/notes/${enc(id)}`,
    favorites: (): string => "/favorites",
    favoritesToggle: (): string => "/favorites/toggle",
    integrationImports: (): string => "/integrations/imports",
    integrationImport: (id: string): string => `/integrations/imports/${enc(id)}`,
    externalPlatformClick: (): string => "/external-platforms/click",
    externalPlatformStats: (): string => "/external-platforms/stats",
  },

  /** Настройки аккаунта (клиент src/lib/settings-api.ts). */
  settings: {
    account: (): string => "/settings/account",
    profile: (): string => "/settings/profile",
    emailResend: (): string => "/settings/email/resend",
    password: (): string => "/settings/password",
    identitiesLink: (): string => "/settings/identities/link",
    identitiesUnlink: (): string => "/settings/identities/unlink",
    preferences: (): string => "/settings/preferences",
    telegramLinkStart: (): string => "/settings/telegram/link-start",
    telegramStatus: (): string => "/settings/telegram/status",
    telegramUnlink: (): string => "/settings/telegram/unlink",
    sessions: (): string => "/settings/sessions",
    sessionsRevokeOthers: (): string => "/settings/sessions/revoke-others",
  },

  features: featuresEndpoints,
  apps: { list: (): string => "/apps", detail: (id: string): string => `/apps/${enc(id)}`, run: (id: string): string => `/apps/${enc(id)}/run` },
  automations: { list: (): string => "/automations", detail: (id: string): string => `/automations/${enc(id)}`, preview: (id: string): string => `/automations/${enc(id)}/preview`, runs: (ruleId?: string): string => (ruleId ? `/automations/runs?rule_id=${enc(ruleId)}` : "/automations/runs"), ruleRuns: (id: string): string => `/automations/${enc(id)}/runs` },
  attestationProgress: { get: (subject: string, slug: string): string => `/attestation-progress?subject_slug=${enc(subject)}&slug=${enc(slug)}`, put: (): string => "/attestation-progress" },
  /**
   * Рабочие пространства (OS-PERSONAL-SPACE, pack-256): `/api/v1/workspaces`.
   * Контракт — docs/WORKSPACES-DESIGN-2026-12-21.md §3.
   */
  workspaces: {
    list: (): string => "/workspaces",
    detail: (id: string): string => `/workspaces/${enc(id)}`,
    items: (id: string): string => `/workspaces/${enc(id)}/items`,
    item: (id: string, itemId: string): string => `/workspaces/${enc(id)}/items/${enc(itemId)}`,
  },
  block8: {
    sos: (): string => "/sos",
    inviteInfo: (token: string): string => `/invites/${encodeURIComponent(token)}`,
    inviteJoin: (token: string): string => `/invites/${encodeURIComponent(token)}/join`,
    groupJoinRequests: (): string => "/groups/join-requests",
    groupJoinDecide: (id: string): string => `/groups/join-requests/${encodeURIComponent(id)}/decide`,
    groupInvites: (groupId: string): string => `/admin/groups/${encodeURIComponent(groupId)}/invites`,
    groupInviteRevoke: (inviteId: string): string => `/admin/groups/invites/${encodeURIComponent(inviteId)}`,
    adminSos: (): string => "/admin/sos",
    adminSosClose: (id: string): string => `/admin/sos/${encodeURIComponent(id)}/close`,
  },
  /**
   * Университетские интеграции — это Next.js-роуты `src/app/api/university/*`,
   * а не `/api/v1`-прокси; здесь только для единообразия (клиенты портала).
   */
  university: {
    status: (): string => "/api/university/status",
    schedule: (): string => "/api/university/schedule",
    oziz: (): string => "/api/university/oziz",
  },
} as const;

/**
 * Префиксы GET-путей, которые кэширует `apiCached` (общий контент, D5).
 * Живут в реестре, чтобы транспорт кэша не знал путей напрямую.
 */
export const cacheableGetPrefixes: readonly string[] = [
  "/subjects", "/subjects?",
  "/subjects/",
  "/subjects-catalog",
  "/curriculum-plan",
  "/curriculum-plan?",
  "/subject-plans/",
  "/subject-plans?",
  "/tests",
  "/tests?",
  "/materials",
  "/materials?",
  "/lectures",
  "/lectures?",
  "/tickets",
  "/tickets?",
  "/subject-materials",
  "/subject-materials?",
  "/trainers/feed", "/trainers/feed?",
  "/progress", // /progress, /progress/summary, /progress/mastery (+ query)
  "/content-changelog", // публичный changelog (getContentChangelog → apiCached)
];
