"use client";

/**
 * Данные и действия страницы предмета.
 *
 * Перенесено из `src/app/subjects/[id]/page.tsx` без изменения поведения:
 * две волны загрузки (ядро → вспомогательные панели), инициализация вкладки из
 * `?tab=`/`#hash`, оптимистичный цикл статуса темы, открытие лекции и материала,
 * навигация разделов и подразделов.
 */
import { useEffect, useState, type ComponentType } from "react";
import { useSearchParams } from "next/navigation";
import { ClipboardList, FileQuestion, FlaskConical, FolderOpen, Globe, GraduationCap, ListChecks, TrendingUp } from "lucide-react";
import {
  getLecture,
  getMaterial,
  markMaterialOpened,
  setTopicProgress,
  type ApiTest,
  type Lecture,
  type SubjectPlan,
} from "@/lib/api";
import type { SubjectMaterial } from "@/lib/content-api";
import { resolveSubjectSlug } from "@/lib/subjectSlug";
import { platformsForSubject } from "@/data/external-platforms";
import { LIBRARY_FILES } from "@/lib/library";
import { ATTESTATION_SUBNAV, GROUP_DEFAULT, GROUP_OF, MATERIAL_SUBNAV, NAV_LABELS, PRACTICE_SUBNAV, TEST_SUBNAV, isTabId, navIdsFor, normalizeTab, openFailureMessage, type GroupId, type TabId } from "@/components/subjects/tabs-config";
import { loadSubjectAux, loadSubjectCore, SubjectNotFoundError, type Module, type Subject, type SubjectCoreLoad } from "@/components/subjects/subject-loaders";
import { submoduleForSubject, subjectManifest, subjectTabLabel } from "@/modules/subjects";
import { useSubjectCardSnapshot, useSubjectRouteId } from "@/components/subjects/useSubjectCardSnapshot";
import { legacyPortalConfig } from "@/lib/portalContent";
import { useApiRequest } from "@/hooks/useApiRequest";
import { useAuth } from "@/components/auth/AuthProvider";
import { describeApiError } from "@/lib/errors";
import { sessionsFromApiPlanWeeks } from "@/lib/subject-plan-next";
import { kindForTab, parseKind } from "@/components/subjects/attestations-hub/config";

export type { Module, Subject } from "@/components/subjects/subject-loaders";
/** Личный статус темы: клик по чипу переводит его по циклу. */
const TOPIC_STATUS_CYCLE: Record<string, string> = {
  pending: "in_progress", in_progress: "passed", passed: "failed", failed: "retake_needed", retake_needed: "pending",
};

export function useSubjectPage({ params }: { params: Promise<{ id: string }> }) {
  const searchParams = useSearchParams();
  const tabFromQuery = searchParams.get("tab") || "";
  const { user, loading: authLoading, sessionMarker = false } = useAuth();
  const [subject, setSubject] = useState<Subject | null>(null);
  // Ф1-17: предмета нет в каталоге (404) — страница показывает not-found.
  const [subjectMissing, setSubjectMissing] = useState(false);
  const [modules, setModules] = useState<Module[]>([]);
  const [topicItems, setTopicItems] = useState<any[]>([]);
  const [plan, setPlan] = useState<SubjectPlan | null>(null);
  const [gradebook, setGradebook] = useState<any[]>([]);
  const [tests, setTests] = useState<ApiTest[]>([]);
  const [materials, setMaterials] = useState<SubjectMaterial[]>([]);
  const [materialsRich, setMaterialsRich] = useState<any[]>([]);
  const [lectures, setLectures] = useState<any[]>([]);
  const [progress, setProgress] = useState<any>(null);
  // Прогресс по темам плана: «сдано / не сдано / отработка» на вкладке «План».
  const [planProgress, setPlanProgress] = useState<any | null>(null);
  const [topicBusy, setTopicBusy] = useState<string | null>(null);
  const { snapshot, resourceErrors, resetFor: resetSnapshotFor, applyCore: applyCoreSnapshot, applyAux: applyAuxSnapshot, setResourceError, clearResourceError } = useSubjectCardSnapshot();
  const routeId = useSubjectRouteId(params);
  const [subjectId, setSubjectId] = useState("");
  const [tab, setTab] = useState<TabId>("plan");
  // Тип работы в разделе «Аттестации» (?kind=) — рядом с tab, без ожидания replaceState.
  const [attestationKind, setAttestationKind] = useState<string>(() => searchParams.get("kind") || "");
  // Материалы: модальное чтение без перехода со страницы предмета.
  const [activeMaterial, setActiveMaterial] = useState<any | null>(null);
  // Лекция читается прямо в предмете: переход на /lectures/:id уводил со страницы.
  const [activeLecture, setActiveLecture] = useState<Lecture | null>(null);
  const [lectureLoading, setLectureLoading] = useState(false);
  const [lectureError, setLectureError] = useState("");
  // Материал: список приходит превью, полный текст и оригинал — детальным
  // запросом, поэтому у читалки есть своё состояние загрузки (B-151).
  const [materialLoading, setMaterialLoading] = useState(false);
  const [materialError, setMaterialError] = useState("");

  // B-107: раздел живёт в URL. Источник — ?tab= (приоритет), затем #hash:
  // старые ссылки вида ?tab=exam#exam и закладки на якорь продолжают работать.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const readTabFromUrl = (): { tab: TabId; kind: string; alias: ReturnType<typeof kindForTab> } | null => {
      const params = new URLSearchParams(window.location.search);
      const raw = params.get("tab") || window.location.hash.replace(/^#/, "");
      const normalized = normalizeTab(raw);
      if (!normalized || !isTabId(normalized)) return null;
      // Старая вкладка (?tab=exam/#colloquium) задаёт тип работы; новый адрес
      // несёт его в ?kind=.
      const alias = kindForTab(raw);
      return { tab: normalized, kind: alias || parseKind(params.get("kind")) || "", alias };
    };
    // fallbackToPlan — только для «назад/вперёд»: адрес без ?tab означает
    // раздел по умолчанию. Обычный hashchange может быть якорем внутри
    // раздела и не должен сбрасывать вкладку на «План».
    const applyFromUrl = (fallbackToPlan: boolean) => {
      const next = readTabFromUrl();
      if (!next) {
        if (fallbackToPlan) setTab("plan");
        return;
      }
      setTab(next.tab);
      setAttestationKind(next.kind);
      // Алиас старой вкладки переписываем в канонический адрес раздела:
      // ?tab=exam → ?tab=attestations&kind=exam. replaceState, чтобы «назад»
      // не возвращал тот же экран вторым шагом.
      if (next.alias) {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", "attestations");
        url.searchParams.set("kind", next.alias);
        url.hash = "";
        window.history.replaceState({ tab: "attestations", kind: next.alias }, "", url.toString());
      }
    };
    applyFromUrl(false);
    // «Назад/вперёд» приходит как popstate (после pushState из selectTab),
    // старые ссылки с якорем — как hashchange. Оба обработчика только
    // переключают вкладку: данные уже загружены, повторных запросов нет.
    const onPopState = () => applyFromUrl(true);
    const onHashChange = () => applyFromUrl(false);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [tabFromQuery]);

  // D9: ручной useEffect с cancelled-флагом заменён на useApiRequest.
  // Этап 1 — ядро страницы: каталог, предмет, план и тесты (AbortSignal
  // отменяет запросы при unmount и смене предмета/группы).
  const { data: coreLoad, loading: coreLoading, error: coreError } = useApiRequest<SubjectCoreLoad>(
    (signal) =>
      loadSubjectCore({ params, authLoading, sessionMarker, groupId: user?.groupId ?? undefined, signal }).catch((e) => {
        // Ф1-17: 404 предмета запоминаем отдельно от общей ошибки загрузки.
        if (e instanceof SubjectNotFoundError) setSubjectMissing(true);
        throw e;
      }),
    [params, authLoading, sessionMarker],
  );

  // У-281: смена предмета в маршруте — данные, ошибки и читалки прошлого не остаются.
  useEffect(() => {
    if (!routeId) return;
    // Маршрут может быть id или slug предмета — оба признака значат «уже загружен».
    // coreLoad.subjectId — реальный id предмета, поэтому slug-маршрут
    // (в т.ч. алиас /subjects/chemistry) сверяем канонически, иначе эффект
    // сброса принял бы уже загруженный предмет за «другой» и очистил его.
    const slugMatches = coreLoad?.ready === true && !!coreLoad.slug && resolveSubjectSlug(coreLoad.slug) === resolveSubjectSlug(routeId);
    if (coreLoad?.ready && (coreLoad.subjectId === routeId || coreLoad.slug === routeId || slugMatches)) return;
    setSubjectId(routeId);
    setSubjectMissing(false);
    setSubject(null);
    setModules([]);
    setTopicItems([]);
    setPlan(null);
    setTests([]);
    setGradebook([]);
    setMaterials([]);
    setMaterialsRich([]);
    setLectures([]);
    setProgress(null);
    setPlanProgress(null);
    setTopicBusy(null);
    setActiveLecture(null);
    setActiveMaterial(null);
    setLectureError("");
    setMaterialError("");
    resetSnapshotFor(routeId, "");
  }, [routeId, coreLoad, resetSnapshotFor]);

  // Этап 1: применяем готовое ядро к состояниям страницы и к снапшоту (У-280).
  useEffect(() => {
    if (!coreLoad?.ready) return;
    setSubjectId(coreLoad.subjectId);
    setSubject(coreLoad.subject);
    setModules(coreLoad.modules);
    // Темы с уровнями пирамиды знаний и прогрессом (ЭТАП 6).
    setTopicItems(coreLoad.topicItems || []);
    setPlan(coreLoad.plan);
    setTests(coreLoad.tests);
    applyCoreSnapshot(coreLoad);
  }, [coreLoad, applyCoreSnapshot]);

  const auxSubjectId = coreLoad?.ready ? coreLoad.subjectId : "";
  const auxSlug = coreLoad?.ready ? coreLoad.slug : "";
  const auxSubject = coreLoad?.ready ? coreLoad.subject : null;
  // Этап 2 — медленные вспомогательные панели (зачётка, материалы,
  // прогресс) и каталог тестов: не блокируют ядро страницы, отменяются тем же
  // хуком.
  const { data: auxLoad } = useApiRequest(
    (signal) => loadSubjectAux({ subjectId: auxSubjectId, slug: auxSlug, groupId: user?.groupId ?? undefined, subject: auxSubject, signal }),
    [auxSubjectId, auxSlug, user?.groupId, auxSubject],
  );

  // Этап 2: применяем вспомогательные данные к состояниям страницы.
  useEffect(() => {
    if (!auxLoad) return;
    const [gb, mm, pg, mr, ll, pp, tt] = auxLoad;
    if (gb.ok) setGradebook(gb.data.items || []);
    if (mm.ok) setMaterials(mm.data.items || []);
    if (pg.ok) setProgress(pg.data);
    if (mr.ok) setMaterialsRich(mr.data.items || []);
    if (ll.ok) setLectures(ll.data.items || []);
    if (pp.ok) setPlanProgress(pp.data || null);
    // Каталог тестов приходит в этой же волне (может отсутствовать в старых
    // моках/снимках): пустой список не должен стирать уже показанные тесты.
    if (tt) setTests(tt.ok ? tt.data.items || [] : []);
    applyAuxSnapshot(auxLoad);
  }, [auxLoad, applyAuxSnapshot]);

  const error = coreError;
  // P-01: `ready` не выставляется на ошибке, и проверка `loading` в странице
  // съедала ветку ошибки — 404 показывал вечный скелетон.
  const loading = !error && (coreLoading || !coreLoad?.ready);

  // B-159: адрес с якорем (#tests, ?tab=exam#exam) должен доводить до секции
  // раздела, а закреплённая шапка — не накрывать её. Отступ задан scroll-mt на
  // самой секции; здесь только прокрутка. Ждём, пока панель отрисуется.
  useEffect(() => {
    if (typeof window === "undefined" || loading) return;
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash || hash !== tab) return;
    const el = document.getElementById(tab);
    if (!el) return;
    if (typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "start" });
  }, [tab, loading]);

  function selectTab(id: TabId) {
    // Алиасы (trainer → trainers) применяем и здесь: чип плана или лекции
    // не должен открыть пустую панель практики со старым id.
    const next = normalizeTab(id);
    setTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      // B-107: на раздел можно дать ссылку, а «назад» возвращает предыдущий
      // раздел. Поэтому pushState, а не replaceState; повторный клик по уже
      // открытому разделу историю не засоряет.
      if (url.searchParams.get("tab") !== next || url.hash !== `#${next}`) {
        url.searchParams.set("tab", next);
        url.hash = next;
        window.history.pushState({ tab: next }, "", url.toString());
      }
    }
  }

  /**
   * Клик по верхнему разделу: всегда открывается первый подраздел группы.
   * Исключений по предметам нет — «Материалы» у всех начинаются с «Лекций»,
   * «Практика» с «Тренажёров», «Экзамен» с билетов.
   */
  function openGroup(id: GroupId) {
    selectTab(GROUP_DEFAULT[id]);
  }

  const topicProgressById = new Map<string, any>(
    ((planProgress?.items || []) as any[]).map((item) => [String(item.topic_id), item]),
  );
  const planSummary = planProgress?.summary as { total: number; passed: number; in_progress: number; failed_or_retake: number; unopened_materials?: number } | undefined;

  // Занятия плана API в едином виде для ленты «План»: ближайшее занятие сверху,
  // прошедшие — свёрнуты. Счётчики тестов и экзаменационных вопросов темы
  // подтягиваются из topic_progress (server проставляет их по привязке тем).
  const planSessions = sessionsFromApiPlanWeeks(plan?.weeks).map((session) => {
    const topic = session.topicId ? topicProgressById.get(session.topicId) : null;
    if (!topic) return session;
    return {
      ...session,
      testsCount: Number(topic.tests_count ?? 0) || null,
      examQuestionsCount: Number(topic.exam_questions_count ?? 0) || null,
    };
  });

  async function cycleTopicStatus(topicId: string, current: string) {
    const next = TOPIC_STATUS_CYCLE[current] || "in_progress";
    setTopicBusy(topicId);
    // Оптимистично: чип меняется сразу, откат — если сервер отказал.
    const previous = topicProgressById.get(topicId);
    topicProgressById.set(topicId, { ...(previous || { topic_id: topicId }), status: next });
    setPlanProgress((currentData: any) =>
      currentData
        ? {
            ...currentData,
            items: (currentData.items || []).map((item: any) =>
              item.topic_id === topicId ? { ...item, status: next } : item,
            ),
          }
        : currentData,
    );
    const res = await setTopicProgress(topicId, { status: next });
    if (!res.ok) {
      setPlanProgress((currentData: any) =>
        currentData
          ? {
              ...currentData,
              items: (currentData.items || []).map((item: any) =>
                item.topic_id === topicId ? { ...item, status: previous?.status || "pending" } : item,
              ),
            }
          : currentData,
      );
      setResourceError("topicProgress", describeApiError(res.error));
    } else {
      clearResourceError("topicProgress");
    }
    setTopicBusy(null);
  }

  async function openTopicMaterial(topicId: string, material: any) {
    if (material.external_url) window.open(String(material.external_url), "_blank", "noreferrer");
    else selectTab("materials");
    // Оптимистично: чип сразу становится «открыт», сервер хранит отметку
    // только для этого пользователя.
    setPlanProgress((currentData: any) =>
      currentData
        ? {
            ...currentData,
            items: (currentData.items || []).map((item: any) =>
              item.topic_id === topicId
                ? {
                    ...item,
                    materials: (item.materials || []).map((m: any) => (m.id === material.id ? { ...m, opened: true } : m)),
                    unopened_materials_count: Math.max(0, Number(item.unopened_materials_count || 0) - 1),
                  }
                : item,
            ),
          }
        : currentData,
    );
    await markMaterialOpened(String(material.id));
  }

  const course = subject?.course_number ?? 2;
  const sem = subject?.semester ?? 3;
  // The route id is usually a UUID. Resolve the canonical slug from the
  // subject's own slug/name first so banks and linked views don't get filtered
  // by that UUID.
  const slug = resolveSubjectSlug(subject?.slug || "", subject?.name) || resolveSubjectSlug(subjectId, subject?.name);
  // У-282: источник истины для признаков предмета — манифест (У-275/У-282),
  // а не slug-развилки. Неизвестный slug → безопасный минимум манифеста.
  const manifest = subjectManifest(slug);
  // Гистология — предмет-тренажёр (trainer); химия — отдельный kind в манифесте
  // и подмодуль в реестре (registry.json покрывает неорганическую химию, чей
  // `kind` в манифесте — question_bank).
  const subjectSubmodule = submoduleForSubject(slug);
  const histology = manifest.practice.kind === "trainer";
  const chemistry = manifest.practice.kind === "chemistry" || subjectSubmodule?.slug === "chemistry";
  const latin = /lat|латин/i.test(`${slug || ""} ${subject?.name || ""}`) && !chemistry;
  const english =
    /engl|иностран/i.test(`${slug || ""} ${subject?.name || ""}`) && !chemistry && !latin;
  const portal = legacyPortalConfig(slug);
  // NeoFamily и Школа Сеченова — не отдельная страница хаба, а часть предмета:
  // показываем только категории, размеченные под этот slug.
  const externalPlatforms = platformsForSubject(slug);
  const subjName = (subject?.name || "").toLowerCase().trim();
  // Пособия кафедры физиологии лежат файлами в public/library, а не в таблице
  // materials, поэтому берутся из общего индекса — того же, что у поиска.
  const subjectLibrary = LIBRARY_FILES.filter((file) => file.subject_slug === slug);
  // Лекции привязаны через subject_slug ("histology"), а не к русскому названию.
  const subjectLectures = lectures.filter((l) => {
    const slugKey = String(slug || "").toLowerCase().trim();
    const lectureSlug = String(l?.subject_slug || "").toLowerCase().trim();
    if (slugKey && lectureSlug) return lectureSlug === slugKey;
    const ls = String(l?.subject || "").toLowerCase().trim();
    if (!ls || !subjName) return false;
    return ls === subjName || ls.includes(subjName) || subjName.includes(ls);
  });
  // Недели плана хранят lecture_id, поэтому список лекций строится в порядке
  // плана: актуальные лекции оказываются первыми, а внеплановые — после них.
  const planLectureWeeks = new Map<string, number>();
  (plan?.weeks || []).forEach((w: any, i: number) => {
    const id = w?.lecture_id ? String(w.lecture_id) : "";
    if (id && !planLectureWeeks.has(id)) planLectureWeeks.set(id, Number(w.week) || i + 1);
  });
  const orderedLectures = [...subjectLectures].sort((a: any, b: any) => {
    const aw = planLectureWeeks.get(String(a.id));
    const bw = planLectureWeeks.get(String(b.id));
    if (aw != null && bw == null) return -1;
    if (aw == null && bw != null) return 1;
    if (aw != null && bw != null && aw !== bw) return aw - bw;
    return String(a.title || "").localeCompare(String(b.title || ""), "ru");
  });

  /**
   * Открытие лекции. У-377: в списке лекций тела больше нет, поэтому основной
   * путь — детальный GET /lectures/:id (его отказы человекочитаемы, B-139:
   * 403 → «Лекция недоступна для вашей учётной записи», 404 → «снята с
   * публикации»).
   *
   * Совместимость: если строка каталога всё-таки принесла текст (старый кэш
   * браузера/Redis до деплоя или ответ стороннего клиента), лекция открывается
   * сразу из неё, а детальный запрос лишь обновляет версию. Так остаётся
   * сценарий «открывается, даже если detail ответил 403».
   */
  function openLectureById(id: string) {
    const key = String(id || "");
    if (!key) return;
    setTab("lectures");
    setLectureError("");
    const fromCatalog = lectures.find((lecture: any) => String(lecture?.id || "") === key);
    if (fromCatalog && String(fromCatalog.body_markdown || "").trim()) {
      setActiveLecture(fromCatalog as Lecture);
      setLectureLoading(false);
      void getLecture(key)
        .then((result) => {
          const fresh = result.ok ? result.data?.lecture || result.data : null;
          if (fresh && String(fresh.id || key) === key) setActiveLecture(fresh as Lecture);
        })
        .catch(() => undefined);
      return;
    }
    setLectureLoading(true);
    void getLecture(key)
      .then((result) => {
        // API отдаёт лекцию и вложенно (data.lecture), и плоско.
        const payload = result.ok ? result.data?.lecture || result.data : null;
        if (result.ok && payload) setActiveLecture(payload);
        else setLectureError(openFailureMessage(result, "lecture"));
      })
      .catch(() => setLectureError("Не удалось открыть лекцию. Проверьте связь и попробуйте снова."))
      .finally(() => setLectureLoading(false));
  }

  /**
   * Открытие материала: модалка появляется сразу с тем, что уже есть в списке,
   * а полный текст/оригинал подтягивает детальный запрос. Пока он идёт, читалка
   * показывает «Открываю материал…» — раньше на этом месте был лекционный
   * лоадер и фрагмент OCR вместо документа (B-151, B-209).
   */
  function openMaterialById(id: string, seed?: any) {
    const key = String(id || seed?.id || "");
    if (!key) return;
    setMaterialError("");
    if (seed) setActiveMaterial(seed);
    setMaterialLoading(true);
    void getMaterial(key)
      .then((result) => {
        const item = result.ok ? result.data?.item || result.data : null;
        if (item) setActiveMaterial((current: any) => ({ ...(current || {}), ...item }));
        else setMaterialError(openFailureMessage(result, "material"));
      })
      .catch(() => setMaterialError("Не удалось открыть материал. Проверьте связь и попробуйте снова."))
      .finally(() => setMaterialLoading(false));
  }

  const NAV_ICONS: Record<GroupId, ComponentType<{ className?: string }>> = {
    plan: GraduationCap,
    lessons: ListChecks,
    tests: FileQuestion,
    materials: FolderOpen,
    practice: FlaskConical,
    portal: Globe,
    attestations: ClipboardList,
    progress: TrendingUp,
  };
  // У-279: пустые разделы не кликабельны. Берём снапшот секций (У-280) — он
  // знает, что загружено и пусто; пока загрузка не завершена — ничего не
  // блокируем (иначе вкладки мигали бы disabled до прихода данных).
  const ready = Boolean(coreLoad?.ready);
  const emptySections = new Set<GroupId>();
  if (ready) {
    const sec = snapshot.sections;
    if (sec.plan?.status === "empty") emptySections.add("plan");
    if (sec.tests?.status === "empty") emptySections.add("tests");
    if (sec.progress?.status === "empty") emptySections.add("progress");
    const materialsSecs = [sec.lectures, sec.materials, sec.materialsRich].filter(Boolean);
    if (materialsSecs.length === 3 && materialsSecs.every((s) => s?.status === "empty")) {
      emptySections.add("materials");
    }
    // Занятия ведутся только у предметов с feature lessons (физиология) —
    // признак из манифеста (У-282), а не slug-сравнение.
    if (!manifest.features.lessons) emptySections.add("lessons");
    if (!portal && externalPlatforms.length === 0) emptySections.add("portal");
  }
  // B-169: набор разделов одинаков у всех предметов; пустой раздел просто
  // не кликабелен (У-279).
  const nav = navIdsFor().map((id) => ({
    id,
    // B-168: подпись «Практики» называет её содержимое у этого предмета —
    // из манифеста (У-282), а не из slug-развилки.
    label: id === "portal" ? portal?.tabLabel || NAV_LABELS.portal : id === "practice" ? subjectTabLabel(slug, "practice") : NAV_LABELS[id],
    Icon: NAV_ICONS[id],
    disabled: emptySections.has(id),
  }));
  const group = GROUP_OF[tab];
  const subnav: { id: TabId; label: string }[] =
    group === "tests"
      ? TEST_SUBNAV
      : group === "materials"
        // B-169: раньше у физиологии «Лекции» прятались, у остальных были —
        // один и тот же раздел должен стоять на одном месте у всех.
        ? MATERIAL_SUBNAV
        : group === "practice"
          ? [
              ...PRACTICE_SUBNAV,
              // Химия — один вход на все её разделы: ядро, элементы, реакции,
              // растворы, практика, лаборатория, растворимость.
              ...(chemistry ? [{ id: "chem" as TabId, label: "Химия" }] : []),
              ...(latin ? [{ id: "latin" as TabId, label: "Рецепты" }] : []),
              ...(english ? [{ id: "english" as TabId, label: "Топики" }] : []),
            ]
          : group === "attestations"
            // Типы работ переключаются внутри раздела (ось kind), второй
            // строки подразделов у «Аттестаций» больше нет.
            ? ATTESTATION_SUBNAV
            : [];

  return {
    // состояние
    tab,
    attestationKind,
    setTab: selectTab,
    selectTab,
    openGroup,
    group,
    nav,
    subnav,
    loading,
    error,
    subjectMissing,
    searchParams,
    user,
    // данные
    subject,
    subjectId,
    slug,
    course,
    sem,
    modules,
    topicItems,
    plan,
    gradebook,
    tests,
    materials,
    materialsRich,
    lectures,
    progress,
    planProgress,
    topicProgressById,
    planSummary,
    planSessions,
    topicBusy,
    snapshot,
    resourceErrors,
    subjectLibrary,
    subjectLectures,
    orderedLectures,
    planLectureWeeks,
    activeLecture,
    setActiveLecture,
    lectureLoading,
    lectureError,
    activeMaterial,
    setActiveMaterial,
    materialLoading,
    materialError,
    // признаки предмета
    histology,
    chemistry,
    latin,
    english,
    portal,
    externalPlatforms,
    subjectSubmodule,
    // действия
    cycleTopicStatus,
    openTopicMaterial,
    openLectureById,
    openMaterialById,
  };
}

export type SubjectController = ReturnType<typeof useSubjectPage>;
