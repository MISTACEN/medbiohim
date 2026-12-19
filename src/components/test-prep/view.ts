/** Производные значения текущего вопроса: режим ввода, вердикт и счёт. */
import { displayOptionEntries } from "@/components/questions/optionOrder";
import { resolveQuestionType } from "@/lib/question-types";
import {
  correctKeys,
  etalonDisplay,
  isMultiChoiceQuestion,
  optionKey,
  selectedKeys,
  type QuestionOption,
} from "@/components/test-prep/answers";

export type Experience = "prepare" | "solve" | "exam" | "control";

export const EXPERIENCE_LABEL: Record<Experience, string> = {
  exam: "Экзамен",
  control: "Контрольный",
  solve: "Самопроверка",
  prepare: "Тренировка",
};

export type QuestionView = {
  options: QuestionOption[];
  displayEntries: ReturnType<typeof displayOptionEntries>;
  serverGrading: any;
  isChecking: boolean;
  isCloze: boolean;
  clozeBlanks: number;
  isMatch: boolean;
  matchRights: string[];
  isOpen: boolean;
  /**
   * Режим проверки открытого ответа: `short` — детерминированный автозачёт,
   * `extended` — самопроверка (эталон длинный, пересказ не сравнивается).
   * `null` — вопрос закрытый или сервер ещё не сказал форму эталона.
   */
  openKind: "short" | "extended" | null;
  /** Развёрнутый ответ сохранён и ждёт выбора студента: «совпало» / «не совпало». */
  selfCheck: boolean;
  /** Студент уже отметил результат самопроверки. */
  selfAssessed: "matched" | "not_matched" | null;
  correctKeysList: string[];
  correctOptionKeys: Set<string>;
  isMulti: boolean;
  /** Задание-ряд: ответ — порядок всех вариантов, а не набор верных. */
  isOrdering: boolean;
  selectedOptionKeys: string[];
  revealAnswers: boolean;
  partial: boolean;
  noKey: boolean;
  staleAnswer: boolean;
  correct: boolean;
  unresolved: boolean;
  hideNumbers: boolean;
  isLast: boolean;
  experienceLabel: string;
  reference: string;
};

/**
 * B-112: «Спросить ИИ» по формулировке — это подсказка, поэтому в экзамене
 * кнопки быть не должно. Режим «Контрольный» идёт через другой раннер и здесь
 * не затрагивается.
 */
export function canClarifyWithAi(experience: Experience, checked: boolean): boolean {
  return experience !== "exam" && !checked;
}

export function questionView(args: {
  q: any;
  questions: unknown[];
  idx: number;
  answers: Record<string, string>;
  grading: Record<string, any>;
  checked: Record<string, boolean>;
  checking: Record<string, boolean>;
  experience: Experience;
}): QuestionView {
  const { q, questions, idx, answers, grading, checked, checking, experience } = args;
  // Соответствие: варианты — левые части, ответ — правые в том же порядке.
  // Тип разбирает реестр `@/lib/question-types` (У-520): «match» и «matching» —
  // один и тот же тип, локальная копия списка больше не нужна.
  const isMatch = resolveQuestionType(q.type)?.id === "matching";
  // У соответствий из методички в `options` лежит ОБЕ колонки: правые помечены
  // `side:"right"`. Для строк вопроса и списка выбора они не годятся, поэтому
  // делим здесь, один раз, и дальше работаем как раньше.
  const allOptions: QuestionOption[] = Array.isArray(q.options) ? q.options : [];
  // Сервер в сценарии прохождения отдаёт варианты без пометки `side` (её
  // срезает нормализация), поэтому колонки разделяем вторым способом: левыми
  // считаем те варианты, чьих подписей нет среди правых значений
  // `match_right`. Проверено на «Оргхимия 3.8»: в попытке приходило 7 строк
  // вместо двух (11.12).
  const rightLabels = new Set(
    (Array.isArray((q as any).match_right) ? ((q as any).match_right as unknown[]) : [])
      .map((part) => String(part ?? "").trim())
      .filter(Boolean),
  );
  const options: QuestionOption[] = isMatch
    ? (() => {
        const bySide = allOptions.filter((option: any) => String(option?.side ?? "") !== "right");
        const hasRightsBySide = allOptions.some((option: any) => String(option?.side ?? "") === "right");
        if (hasRightsBySide || rightLabels.size < 2) return bySide;
        const lefts = allOptions.filter((option: any) => !rightLabels.has(String((option as any)?.label ?? "").trim()));
        return lefts.length >= 2 && lefts.length < allOptions.length ? lefts : bySide;
      })()
    : allOptions;
  // Показ вариантов перемешан (детерминированно для вопроса); ключи — из
  // исходного порядка, поэтому сохранённые ответы и грейдинг не меняются.
  const displayEntries = displayOptionEntries(q, options, optionKey);
  const serverGrading = grading[q.id];
  // Ответ отправлен, но сервер ещё не сравнил его с эталоном: показываем
  // нейтральное «Проверяем…» вместо мгновенного «неверно».
  const isChecking = !!checking[q.id];
  // Пропуски: ответ «a|b|c» → по инпуту на каждый пропуск.
  const isCloze = resolveQuestionType(q.type)?.id === "cloze";
  const clozeBlanks = isCloze
    ? String(q.answer || serverGrading?.answer_display || "").split("|").map((part) => part.trim()).filter(Boolean).length || 1
    : 0;
  // Сервер присылает правые части заранее (match_rights): без них до проверки
  // нечего выбирать в списках. Старый путь — разбор эталона — оставлен как fallback.
  const serverRights: string[] = Array.isArray((q as any).match_right)
    ? ((q as any).match_right as unknown[]).map((part) => String(part ?? ""))
    : Array.isArray((q as any).match_rights)
      ? ((q as any).match_rights as unknown[]).map((part) => String(part ?? ""))
      : [];
  const bookRights = isMatch
    ? allOptions
        .filter((option: any) => String(option?.side ?? "") === "right")
        .map((option: any) => String(option?.label ?? "").trim())
        .filter(Boolean)
    : [];
  const matchRights = isMatch
    ? (bookRights.length
        ? [...new Set(bookRights)]
        : serverRights.length
          ? [...new Set(serverRights.map((part: string) => part.trim()).filter(Boolean))]
          : [...new Set(
              String(q.answer || serverGrading?.answer_display || "")
                .split("|")
                .map((part) => part.trim())
                .filter(Boolean),
            )])
    : [];
  // is_closed приходит с сервера; старые ответы API без него разбираем по типу.
  // Если закрытый вопрос остался без вариантов, даём текстовое поле, чтобы
  // вопрос вообще можно было ответить (и отправить на ручную проверку).
  // Открытые типы (open / theory / problem / practical / case …) перечисляет
  // реестр `@/lib/question-types` (У-520) — тот же набор, что у сервера.
  const isOpen = (q.is_closed == null
    ? resolveQuestionType(q.type)?.kind === "open" || options.length === 0
    : !q.is_closed || options.length === 0) && !isCloze && !isMatch;
  const correctKeysList = correctKeys(q, serverGrading);
  const correctOptionKeys = new Set(correctKeysList);
  // Ряд — тоже «набираемый» ответ (клики добавляют варианты), но вердикт у
  // него не «частично верно»: засчитывается только весь порядок целиком.
  const isOrdering = q.requires_order === true;
  const isMulti = !isOpen && (isMultiChoiceQuestion(q, serverGrading) || isOrdering);
  const selectedOptionKeys = selectedKeys(q, answers[q.id]);
  // Эталоны и цвета показываем только там, где это обещано режимом:
  // «Подготовка» — сразу, «Решение»/«Экзамен» — только после завершения.
  const revealAnswers = experience === "prepare";
  const scoreRaw = Number(serverGrading?.score);
  const partial =
    !isOrdering &&
    ((Number.isFinite(scoreRaw) && scoreRaw > 0 && scoreRaw < 1) ||
      (revealAnswers &&
        isMulti &&
        selectedOptionKeys.length > 0 &&
        selectedOptionKeys.length < correctKeysList.length &&
        selectedOptionKeys.every((key) => correctOptionKeys.has(key))));
  // В банке бывает не задан ни один верный вариант (импортированный вопрос без
  // эталона): такой вопрос нельзя показывать как ошибку студента.
  // Но если сервер уже вынес вердикт, ключ был — он просто не отдаётся в
  // публичном ответе. Иначе после перезагрузки проверенный неверный ответ
  // выглядел как «эталон не заполнен, ошибкой не считается».
  const hasServerVerdict = serverGrading != null && serverGrading.is_correct != null;
  const noKey = q.is_closed !== false && correctKeysList.length === 0 && !hasServerVerdict;
  // Ответ из старой версии вопроса: его вариант больше не существует в банке
  // (мы чинили склеенные варианты), поэтому показывать вердикт нельзя.
  const staleAnswer = Boolean(checked[q.id]) && q.is_closed !== false && selectedOptionKeys.length === 0;
  const reference = etalonDisplay(q, serverGrading);
  // Форму эталона сообщает сервер (`answer_kind`), чтобы клиент не заводил
  // второй классификатор текста. До ответа она нужна для подписи кнопки,
  // после — для панели самопроверки; в вердикте сервера поле тоже есть.
  const openKind: QuestionView["openKind"] = !isOpen
    ? null
    : q.answer_kind === "extended" || q.answer_kind === "short"
      ? q.answer_kind
      : serverGrading?.answer_kind === "extended" || serverGrading?.answer_kind === "short"
        ? serverGrading.answer_kind
        : null;
  // Ждём выбора студента, а не вердикт машины: это не «проверка не удалась».
  const selfCheck =
    isOpen &&
    openKind === "extended" &&
    Boolean(checked[q.id]) &&
    serverGrading?.grading_source === "self_check" &&
    serverGrading?.is_correct == null;
  const selfAssessed: QuestionView["selfAssessed"] =
    isOpen && serverGrading?.grading_source === "self_check" && typeof serverGrading?.is_correct === "boolean"
      ? serverGrading.is_correct
        ? "matched"
        : "not_matched"
      : null;
  const correct = serverGrading?.is_correct === true && !partial && !noKey;
  // Ожидание самопроверки — не «автоматическая проверка невозможна»: решение
  // ещё за студентом, поэтому вопрос не считается неразрешённым сбоем.
  const unresolved = !selfCheck && (noKey || (serverGrading && serverGrading.is_correct == null));
  // Экзамен: ни вердиктов, ни номеров вопросов — всё только после сдачи.
  const hideNumbers = experience === "exam";

  return {
    options,
    displayEntries,
    serverGrading,
    isChecking,
    isCloze,
    clozeBlanks,
    isMatch,
    matchRights,
    isOpen,
    openKind,
    selfCheck,
    selfAssessed,
    correctKeysList,
    correctOptionKeys,
    isMulti,
    isOrdering,
    selectedOptionKeys,
    revealAnswers,
    partial,
    noKey,
    staleAnswer,
    correct,
    unresolved,
    hideNumbers,
    isLast: idx === questions.length - 1,
    experienceLabel: EXPERIENCE_LABEL[experience],
    reference,
  };
}

/** Счёт по текущей сессии: верно / частично / ошибки + средний балл. */
export function scoreSummary(
  questions: { id: string }[],
  grading: Record<string, any>,
  checked: Record<string, boolean>,
) {
  const scoreOf = (item: { id: string }) => {
    const g = grading[item.id];
    if (!g) return null;
    // `score: null` — вердикта ещё нет (ожидание самопроверки). Number(null)
    // даёт 0, и раньше такой ответ молча считался ошибкой в сводке.
    if (g.score == null) return g.is_correct === true ? 1 : g.is_correct === false ? 0 : null;
    const s = Number(g.score);
    if (Number.isFinite(s)) return Math.min(1, Math.max(0, s));
    return g.is_correct === true ? 1 : g.is_correct === false ? 0 : null;
  };
  const countedScores = questions.map(scoreOf).filter((v): v is number => v != null);
  const correctCount = countedScores.filter((v) => v === 1).length;
  const partialCount = countedScores.filter((v) => v > 0 && v < 1).length;
  const wrongCount = countedScores.filter((v) => v === 0).length;
  const averagePercent = countedScores.length
    ? Math.round((countedScores.reduce((sum, v) => sum + v, 0) / countedScores.length) * 100)
    : 0;
  return {
    answeredCount: Object.keys(checked).length,
    correctCount,
    partialCount,
    wrongCount,
    averagePercent,
    counted: countedScores.length,
  };
}
