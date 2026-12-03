import testJson from "@/data/physiology-colloquium-tests.json";

/** Банк тестов методички: разделы → вопросы, как в прежнем Colloquium.tsx. */

export type BankQuestion = {
  id: number;
  module: string;
  question: string;
  answer: string;
  why: string;
  number?: number;
  options?: { number: number; text: string }[];
  correct?: number[];
  whyLabel?: string;
  type?: string;
};

type Section = {
  id: string;
  title: string;
  questions: Array<{
    number: number;
    question: string;
    options: { number: number; text: string }[];
    correct: number[];
    type?: string;
  }>;
};

const sections = testJson as unknown as Section[];

export type TestModule = { id: string; title: string; range: string };

export const testModules: TestModule[] = sections.map((section) => ({
  id: section.id,
  title: section.title,
  range: "1–" + section.questions.length,
}));

const sourceBank: BankQuestion[] = sections.flatMap((section, sectionIndex) => {
  const offset = sections.slice(0, sectionIndex).reduce((sum, item) => sum + item.questions.length, 0);
  return section.questions.map((question) => {
    const isSequence = question.type === "sequence";
    const answer = question.correct
      .map((number) => {
        const option = question.options.find((item) => item.number === number);
        if (!option) return number + ")";
        return isSequence ? option.text : number + ") " + option.text;
      })
      .join(isSequence ? " → " : "; ");
    return {
      id: 1 + offset + question.number - 1,
      module: section.id,
      number: question.number,
      question: question.question,
      options: question.options,
      correct: question.correct,
      type: question.type,
      answer,
      why: isSequence
        ? "Задание на восстановление последовательности: важен порядок активации компонентов. Эталон приведён в ключе ответов методички."
        : "В методичке приведён эталон правильного варианта; отдельное пояснение к этому тесту в источнике не дано.",
      whyLabel: "Примечание к источнику",
    };
  });
});

export const testBank: BankQuestion[] = sourceBank;

/** Совпадает ли выбор студента с ключом (для последовательности — точный порядок). */
export function isBankAnswerCorrect(question: BankQuestion, chosen: number[]): boolean {
  const correct = question.correct ?? [];
  if (question.type === "sequence") {
    return chosen.length === correct.length && chosen.every((value, index) => value === correct[index]);
  }
  const picked = [...chosen].sort((a, b) => a - b);
  const key = [...correct].sort((a, b) => a - b);
  return picked.length === key.length && picked.every((value, index) => value === key[index]);
}
