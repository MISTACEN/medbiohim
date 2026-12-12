"use client";

/** Кнопки-инструменты карточки задания: калькулятор и справочник (Ф9-16, Ф9-17).
 *  Вынесены вместе, чтобы банк вопросов не рос выше своего лимита строк. */
import QuestionCalculator from "@/components/questions/QuestionCalculator";
import QuestionReference from "@/components/questions/QuestionReference";

export default function QuestionTools({ text }: { text: string }) {
  return (
    <>
      <QuestionCalculator text={text} />
      <QuestionReference text={text} />
    </>
  );
}
