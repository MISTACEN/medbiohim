import { Hono } from "hono";
import type { Env } from "../env";
import type { AuthVariables } from "../middleware/auth";
import providers from "./ai/providers";
import conversations from "./ai/conversations";
import chat from "./ai/chat";
import notes from "./ai/notes";
import transcribe from "./ai/transcribe";
import breakdown from "./ai/breakdown";
import explain from "./ai/explain";
import oralCheck from "./ai/oral-check";
import disputed from "./ai/disputed";

const ai = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
// Группы роутов держат свои обработчики и подключаются сюда; пути в них
// абсолютные, поэтому монтируются в корень.
ai.route("/", providers);
ai.route("/", conversations);
ai.route("/", chat);
ai.route("/", notes);
// Одна фраза звонка с телефона: запись → текст, без сохранения файла.
ai.route("/", transcribe);
// Полный разбор вопроса: кэш в site_content, один вызов модели на вопрос.
ai.route("/", breakdown);
// У-772: кэш «объясни вопрос» — один текст на всех, ключ по вопросу и промпту.
ai.route("/", explain);
// Устная проверка ответа по эталону: вердикт для звонка, без сохранения текста.
ai.route("/", oralCheck);
// Очередь ручной проверки спорных вопросов (У-503).
ai.route("/", disputed);

export { buildLectureContext, normalizeChatMode } from "./ai/helpers";
export type { ChatMode, LectureCitation } from "./ai/helpers";
export { buildStudyContext } from "./ai/study-context";

export default ai;
