/**
 * Экспорт разбора попытки в PDF (У-794): для преподавателя и для себя.
 *
 * PDF собирается системной печатью (как лекции), поэтому кириллица и форму́лы
 * не ломаются. В файл идёт ВСЯ попытка (не текущий фильтр экрана): шапка с
 * результатом и датой, дальше по каждому вопросу — формулировка, варианты с
 * пометкой выбранного и верного, ответ студента, верный ответ, объяснение и
 * уровень уверенности. Пропущенные вопросы видны явно.
 */
import { escapeHtml } from "@/lib/html-escape";

export type AttemptOptionLike = { key?: string; label: string; correct?: boolean };
export type AttemptQuestionLike = {
  id: string;
  type?: string;
  text: string;
  options?: AttemptOptionLike[];
  answer?: string | null;
  answer_display?: string | null;
  explanation?: string | null;
  user_answer?: string | null;
  is_correct?: boolean | null;
  answered?: boolean;
  match_right?: string[] | null;
  confidence_label?: string;
};
export type AttemptReviewLike = {
  attempt: {
    id?: string;
    percent?: number | null;
    score?: number | null;
    max_score?: number | null;
    finished_at?: string | null;
  };
  questions: AttemptQuestionLike[];
  total?: number;
  wrong?: number;
};

function verdictLabel(question: AttemptQuestionLike): string {
  if (question.is_correct === true) return "верно";
  if (question.is_correct === false) return "ошибка";
  return "не оценено";
}

function dateLabel(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function questionHtml(question: AttemptQuestionLike, index: number): string {
  const parts: string[] = [];
  parts.push(
    '<section class="q">' +
      '<h2>' + (index + 1) + '. ' + escapeHtml(question.text || "") +
      ' <span class="verdict ' + (question.is_correct === false ? "bad" : question.is_correct ? "good" : "neutral") + '">' +
      verdictLabel(question) + "</span></h2>",
  );
  const options = Array.isArray(question.options) ? question.options : [];
  if (options.length) {
    const chosen = String(question.user_answer ?? "").trim();
    parts.push("<ul class=\"opts\">");
    for (const option of options) {
      const key = String(option.key ?? "");
      const label = String(option.label ?? "");
      // Выбранный вариант узнаём по подписи или ключу: в user_answer бывает и то и другое.
      const picked = chosen !== "" && (chosen === key || chosen === label || chosen.replace(/\.$/, "") === label.replace(/\.$/, ""));
      const cls = [option.correct ? "correct" : "", picked ? "picked" : ""].filter(Boolean).join(" ");
      const marks = [option.correct ? "верный" : "", picked ? "выбран" : ""].filter(Boolean).join(", ");
      parts.push(
        '<li class="' + cls + '">' + escapeHtml(label) +
          (marks ? ' <em>(' + marks + ")</em>" : "") +
          "</li>",
      );
    }
    parts.push("</ul>");
  }
  if (question.match_right?.length) {
    parts.push('<p class="meta">Правая колонка: ' + escapeHtml(question.match_right.join(" · ")) + "</p>");
  }
  parts.push(
    question.user_answer
      ? '<p><strong>Ответ студента:</strong> ' + escapeHtml(String(question.user_answer)) + "</p>"
      : '<p class="meta">Ответа нет — вопрос пропущен.</p>',
  );
  const correct = question.answer_display || question.answer || "";
  if (correct) {
    parts.push('<p><strong>Верный ответ:</strong> ' + escapeHtml(String(correct)) + "</p>");
  }
  if (question.explanation) {
    parts.push('<p class="explain"><strong>Разбор:</strong> ' + escapeHtml(String(question.explanation)) + "</p>");
  }
  if (question.confidence_label) {
    parts.push('<p class="meta">Уверенность: ' + escapeHtml(question.confidence_label) + "</p>");
  }
  parts.push("</section>");
  return parts.join("");
}

/** Самодостаточный HTML для печати/сохранения в PDF. */
export function buildAttemptHtml(payload: AttemptReviewLike): string {
  const attempt = payload.attempt || {};
  const questions = Array.isArray(payload.questions) ? payload.questions : [];
  const total = payload.total ?? questions.length;
  const wrong = payload.wrong ?? questions.filter((question) => question.is_correct === false).length;
  const score = attempt.score ?? 0;
  const maxScore = attempt.max_score ?? total;
  const percent = attempt.percent ?? 0;
  const finished = dateLabel(attempt.finished_at);
  return (
    '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8">' +
    "<title>Разбор попытки</title>" +
    "<style>" +
    "body{font-family:'Times New Roman',serif;font-size:12pt;line-height:1.45;color:#111;margin:24pt}" +
    "h1{font-size:19pt;margin:0 0 4pt}h2{font-size:12.5pt;margin:0 0 6pt}" +
    ".summary{color:#333;font-size:11pt;margin-bottom:14pt}" +
    ".q{border-top:1px solid #bbb;padding:10pt 0;page-break-inside:avoid}" +
    ".opts{margin:0 0 6pt;padding-left:18pt}.opts li{margin:1pt 0}" +
    ".opts li.correct{font-weight:bold}.opts li.picked{text-decoration:underline}" +
    ".verdict{font-size:10pt;font-weight:normal;margin-left:6pt}" +
    ".verdict.good{color:#1a7f37}.verdict.bad{color:#b42318}.verdict.neutral{color:#666}" +
    ".meta{color:#555;font-size:10.5pt}.explain{color:#222}" +
    "p{margin:4pt 0}" +
    "</style></head><body>" +
    "<h1>Разбор попытки</h1>" +
    '<div class="summary">' + percent + "% · верно " + escapeHtml(String(score)) + " из " + escapeHtml(String(maxScore)) +
    " · ошибок " + escapeHtml(String(wrong)) + " из " + escapeHtml(String(total)) +
    (finished ? " · " + escapeHtml(finished) : "") + "</div>" +
    questions.map(questionHtml).join("") +
    "</body></html>"
  );
}

/** Печать разбора через скрытый iframe: «Сохранить как PDF» в диалоге печати. */
export function printAttemptPdf(payload: AttemptReviewLike): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const html = buildAttemptHtml(payload);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  document.body.appendChild(frame);
  const doc = frame.contentWindow?.document;
  if (!doc) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } finally {
      setTimeout(() => frame.remove(), 1500);
    }
  }, 400);
}
