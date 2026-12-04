/** Точка входа: фокус сайта для звонка и кнопка «Отвечать голосом». */
export {
  SiteFocusProvider,
  parseSiteFocus,
  siteFocusHref,
  siteFocusKey,
  storeSiteFocusQuestions,
  readSiteFocusQuestions,
  loadColloquiumQuestions,
  normalizeSiteFocusQuestions,
  toOralQuestions,
  useSiteFocus,
  useSiteFocusContext,
  useSiteFocusQuestions,
} from "./SiteFocus";
export type {
  SiteFocus,
  SiteFocusKind,
  SiteFocusQuestion,
  SiteFocusStatus,
  SiteFocusState,
} from "./SiteFocus";
export { VoiceAnswerButton, voiceAnswerLabel } from "./VoiceAnswerButton";
export { OralFocusNotice } from "./OralFocusNotice";
