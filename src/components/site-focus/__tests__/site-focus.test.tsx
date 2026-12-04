import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import Colloquium from "@/components/physiology/Colloquium";
import TestRunner from "@/components/physiology/TestRunner";
import {
  SiteFocusProvider,
  parseSiteFocus,
  readSiteFocusQuestions,
  siteFocusHref,
  storeSiteFocusQuestions,
  toOralQuestions,
  useSiteFocus,
  useSiteFocusContext,
  useSiteFocusQuestions,
  type SiteFocus,
  type SiteFocusQuestion,
} from "../SiteFocus";
import { OralFocusNotice } from "../OralFocusNotice";
import { VoiceAnswerButton, voiceAnswerLabel } from "../VoiceAnswerButton";

const QUESTIONS: SiteFocusQuestion[] = [
  { id: "1", text: "Что такое реверберация возбуждения?", answer: "Циркуляция сигнала по кольцу нейронов." },
  { id: "2", text: "Что такое торможение?", answer: "Ослабление или прекращение возбуждения." },
];

function Probe() {
  const focus = useSiteFocus();
  const { questions, status } = useSiteFocusQuestions();
  return (
    <p>
      {focus ? `${focus.subjectSlug}/${focus.sectionId ?? "-"}/${focus.questionId ?? "-"}` : "no-focus"}|
      {status}|{questions?.length ?? 0}
    </p>
  );
}

function NextQuestion() {
  const { setFocus } = useSiteFocusContext();
  return (
    <button
      type="button"
      onClick={() => setFocus({ subjectSlug: "physiology", kind: "test", questionId: "2", questionIndex: 1, total: 2 })}
    >
      next
    </button>
  );
}

function openUrl(search: string) {
  window.history.replaceState(null, "", `/tools${search}`);
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  window.sessionStorage.clear();
});

describe("SiteFocus: место в URL", () => {
  it("разбирает и собирает ссылку с разделом и вопросом", () => {
    const focus = parseSiteFocus("?subject=physiology&kind=colloquium&section=cns&q=12&i=11&total=21");

    expect(focus).toEqual({
      subjectSlug: "physiology",
      kind: "colloquium",
      sectionId: "cns",
      questionId: "12",
      questionIndex: 11,
      total: 21,
    });

    const href = siteFocusHref(focus!);
    expect(href).toContain("/tools?");
    expect(href).toContain("tab=tutor");
    expect(href).toContain("section=cns");
    expect(href).toContain("q=12");
    expect(href).toContain("oral=1");
  });

  it("переводит вопросы в форму движка экзаменатора", () => {
    expect(toOralQuestions(QUESTIONS)).toEqual([
      { id: "1", text: "Что такое реверберация возбуждения?", reference: "Циркуляция сигнала по кольцу нейронов." },
      { id: "2", text: "Что такое торможение?", reference: "Ослабление или прекращение возбуждения." },
    ]);
    expect(toOralQuestions(null)).toEqual([]);
  });

  it("без предмета и режима места нет", () => {
    expect(parseSiteFocus("?section=cns&q=1")).toBeNull();
    expect(parseSiteFocus("?subject=physiology&kind=unknown")).toBeNull();
  });
});

describe("SiteFocusProvider: звонок читает место", () => {
  it("поднимает фокус из URL и вопросы коллоквиума из реестра", async () => {
    openUrl("?tab=tutor&oral=1&subject=physiology&kind=colloquium&section=cns&q=3&i=2&total=21");

    render(
      <SiteFocusProvider>
        <Probe />
      </SiteFocusProvider>,
    );

    expect(await screen.findByText(/physiology\/cns\/3\|ready\|[1-9]\d*/)).toBeInTheDocument();
  });

  it("берёт список вопросов теста из хранилища страницы", async () => {
    const focus: SiteFocus = { subjectSlug: "physiology", kind: "test", questionId: "2", questionIndex: 1, total: 2 };
    storeSiteFocusQuestions(focus, QUESTIONS);
    openUrl("?tab=tutor&oral=1&subject=physiology&kind=test&q=2&i=1&total=2");

    render(
      <SiteFocusProvider>
        <Probe />
      </SiteFocusProvider>,
    );

    expect(await screen.findByText("physiology/-/2|ready|2")).toBeInTheDocument();
  });

  it("переход к следующему вопросу не теряет банк", async () => {
    const focus: SiteFocus = { subjectSlug: "physiology", kind: "test", questionId: "1", questionIndex: 0, total: 2 };
    storeSiteFocusQuestions(focus, QUESTIONS);
    openUrl("?tab=tutor&oral=1&subject=physiology&kind=test&q=1&i=0&total=2");

    render(
      <SiteFocusProvider>
        <Probe />
        <NextQuestion />
      </SiteFocusProvider>,
    );

    expect(await screen.findByText("physiology/-/1|ready|2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "next" }));
    expect(await screen.findByText("physiology/-/2|ready|2")).toBeInTheDocument();
  });

  it("без загруженного банка честно сообщает, что вопроса нет", async () => {
    openUrl("?tab=tutor&oral=1&subject=physiology&kind=test&q=7&i=6&total=20");

    render(
      <SiteFocusProvider>
        <Probe />
        <OralFocusNotice />
      </SiteFocusProvider>,
    );

    expect(await screen.findByText("physiology/-/7|missing|0")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Откройте раздел, чтобы отвечать голосом.");
  });

  it("без фокуса провайдер молчит: звонок не знает места", async () => {
    render(
      <SiteFocusProvider>
        <Probe />
        <OralFocusNotice />
      </SiteFocusProvider>,
    );

    expect(await screen.findByText("no-focus|idle|0")).toBeInTheDocument();
    expect(screen.queryByText(/Откройте раздел/)).not.toBeInTheDocument();
  });
});

describe("VoiceAnswerButton: кнопка с номером вопроса", () => {
  it("без фокуса не показывается", () => {
    render(<VoiceAnswerButton focus={null} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("видимый текст с номером, полное aria-label и 44 px", () => {
    const focus: SiteFocus = {
      subjectSlug: "physiology",
      sectionId: "cns",
      kind: "colloquium",
      questionId: "12",
      questionIndex: 2,
      total: 21,
    };

    render(<VoiceAnswerButton focus={focus} questions={QUESTIONS} />);

    const link = screen.getByRole("link", { name: "Отвечать голосом: коллоквиум, вопрос 3 из 21" });
    expect(link).toHaveTextContent("Отвечать голосом · вопрос 3");
    expect(link).toHaveClass("min-h-11");
    expect(link.getAttribute("href")).toContain("section=cns");
    expect(link.getAttribute("href")).toContain("q=12");
    expect(voiceAnswerLabel(focus)).toBe("Отвечать голосом: коллоквиум, вопрос 3 из 21");
  });

  it("кладёт список вопросов в хранилище для звонка", () => {
    const focus: SiteFocus = { subjectSlug: "physiology", kind: "test", questionId: "2", questionIndex: 1, total: 2 };
    storeSiteFocusQuestions(focus, QUESTIONS);

    expect(readSiteFocusQuestions(focus)).toEqual(QUESTIONS);
  });
});

describe("Страницы выставляют фокус", () => {
  it("коллоквиум: номер кнопки следует за текущим вопросом", () => {
    render(<Colloquium />);

    expect(screen.getByRole("link", { name: /Отвечать голосом: коллоквиум, вопрос 1 из \d+/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Открыть вопрос 5:/ }));

    expect(screen.getByRole("link", { name: /Отвечать голосом: коллоквиум, вопрос 5 из \d+/ })).toBeInTheDocument();
  });

  it("раннер банка физиологии не отдаёт голосовой ответ: эталон скрыт", () => {
    const group = {
      title: "Смешанный банк",
      questions: [
        { number: 1, text: "Первый вопрос", options: ["Первый", "Второй"], answer: "2" },
        { number: 2, text: "Второй вопрос", options: ["Третий", "Четвёртый"], answer: "1" },
      ],
    };

    render(<TestRunner group={group} onExit={() => {}} />);

    // B-…: кнопка переехала в AttemptRunner, где эталон скрыт до проверки.
    // Здесь её быть не должно — иначе в sessionStorage утекают ответы всего банка.
    expect(screen.getByRole("button", { name: /Проверить/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Отвечать голосом/ })).not.toBeInTheDocument();
  });
});
