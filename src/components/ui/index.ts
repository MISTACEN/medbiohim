/**
 * Общий слой интерфейса MEDBIOHIM (этап D).
 *
 * Точка входа для новых экранов: `import { Button, Badge, Modal, Tabs } from "@/components/ui"`.
 * Глубокие импорты (`@/components/ui/Skeleton`) остаются рабочими — их 40+ по
 * репозиторию, и переписывать их ради красоты импорта не нужно.
 *
 * Баррель — это ещё и контракт: `test/ui-barrel.test.mjs` требует, чтобы каждый
 * компонент каталога был отсюда виден. Иначе половина экранов незаметно
 * импортирует файлы, которых нет в реестре общего слоя.
 */
export { Badge, BADGE_TONES, badgeClasses, type BadgeTone } from "./Badge";
export { Button, ButtonLink, buttonClasses, type ButtonLinkProps, type ButtonProps, type ButtonSize, type ButtonStyleOptions, type ButtonVariant } from "./Button";
export { useConfirm, type ConfirmOptions, type ConfirmUndoOptions } from "./ConfirmDialog";
/**
 * У-201 / У-205: как принимать в работу.
 *
 * Необратимое — только после подтверждения:
 *   const { confirm, dialog } = useConfirm();
 *   if (await confirm({ title: "Удалить лекцию?", destructive: true })) await deleteLecture(id);
 *   // в разметке {dialog}
 *
 * Обратимое — сразу + окно отмены на 10 с:
 *   const { undo, dialog, toast } = useConfirm();
 *   await deleteLecture(id);
 *   undo({ message: "Лекция удалена", onUndo: () => restoreLecture(id) });
 *   // в разметке {dialog}{toast}
 *
 * Единая обратная связь «спиннер → успех/ошибка → что дальше»:
 *   const { status, run, reset } = useActionFeedback();
 *   <ActionFeedback status={status} message="Сохраняю…" nextLabel="Повторить" onNext={reset} />
 */
export { ActionFeedback, useActionFeedback, type ActionFeedbackProps, type ActionFeedbackStatus } from "./ActionFeedback";
/** У-200: сценарий действия целиком — подтверждение → спиннер → результат → отмена. */
export { useActionFlow, type ActionFlow, type ActionFlowResult, type ActionFlowSpec } from "./ActionFlow";
/** B-224 / У-203: подпись с иконкой «клик по фону окно не закрывает». */
export { BackdropLockNote } from "./BackdropLockNote";
export { DataTable, type DataTableColumn } from "./DataTable";
export { EmptyState } from "./EmptyState";
export { InlineQuiz, type InlineQuizQuestion } from "./InlineQuiz";
export { ErrorState } from "./ErrorState";
export { Field, FieldInput, FieldTextarea } from "./Field";
export { Modal, type ModalLevel, type ModalRole, type ModalSize } from "./Modal";
export { Tabs, type TabItem, type TabVariant } from "./Tabs";
export { SkeletonCard, SkeletonCards, SkeletonList, SkeletonTable, SkeletonText } from "./Skeleton";
export { LoadingBar } from "./LoadingBar";
export { GlobalLoadingBar } from "./GlobalLoadingBar";
export { RadialProgress } from "./RadialProgress";
export { ServiceNoticeBanner } from "./ServiceNoticeBanner";
export { Confetti } from "./Confetti";
export { PrintButton } from "./PrintButton";
