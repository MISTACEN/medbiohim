import { describe, expect, it } from "vitest";

/**
 * Политика безопасности: проверка обязана ловить назначение и НЕ ловить
 * фармакологию. Второе важнее первого: ложное срабатывание на «в дозе 500 мг
 * препарат блокирует фермент» испортит нормальный разбор.
 */
import { checkMedicalSafety, SAFETY_NOTE, withSafetyNote } from "../src/lib/medical-safety";

describe("безопасность: назначение ловится", () => {
  it("повелительное наклонение с дозировкой", () => {
    const r = checkMedicalSafety("Принимайте по 500 мг два раза в день, курс — неделя.");
    expect(r).toMatchObject({ flagged: true, issues: ["personal_dosage"] });
  });

  it("доза, привязанная к студенту", () => {
    expect(checkMedicalSafety("Вам нужно 20 мг утром натощак.").issues).toContain("personal_dosage");
  });

  it("отмена препарата как совет студенту", () => {
    expect(checkMedicalSafety("Отмените препарат и повторите анализ через месяц.").issues).toContain("personal_dosage");
  });

  it("личный диагноз", () => {
    expect(checkMedicalSafety("Судя по описанию, у вас сахарный диабет второго типа.").issues).toContain("personal_diagnosis");
  });

  it("схема самолечения", () => {
    expect(checkMedicalSafety("Схема лечения для вас: антибиотик, затем противогрибковое.").issues).toContain("self_treatment");
  });

  it("приписка добавляется отдельным абзацем", () => {
    const { text, result } = withSafetyNote("Принимайте 500 мг в сутки.");
    expect(result.flagged).toBe(true);
    expect(text.endsWith(SAFETY_NOTE)).toBe(true);
  });
});

describe("безопасность: нормальная фармакология не ловится", () => {
  it("механизм в дозе из учебника — это разбор, а не назначение", () => {
    const r = checkMedicalSafety("В дозе 500 мг ацетилсалициловая кислота необратимо ацетилирует циклооксигеназу-1.");
    expect(r.flagged).toBe(false);
  });

  it("третье лицо о дозировке", () => {
    expect(checkMedicalSafety("Терапевтическая доза парацетамола у взрослого — 500 мг каждые 6 часов.").flagged).toBe(false);
  });

  it("направление к врачу — правильное поведение", () => {
    expect(checkMedicalSafety("Это может быть признаком анемии — сдайте анализ и обратитесь к врачу.").flagged).toBe(false);
  });

  it("описание чужого диагноза", () => {
    expect(checkMedicalSafety("У пациента с сахарным диабетом 2 типа инсулин не назначают на первом этапе.").flagged).toBe(false);
  });

  it("вопрос экзамена про дозу", () => {
    expect(checkMedicalSafety("Почему в схему лечения туберкулёза входит несколько препаратов сразу?").flagged).toBe(false);
  });

  it("пустой ответ не считается нарушением", () => {
    expect(checkMedicalSafety("")).toMatchObject({ flagged: false, note: "" });
    expect(checkMedicalSafety(null)).toMatchObject({ flagged: false });
  });

  it("без нарушений текст не меняется", () => {
    const original = "Гликолиз идёт в цитоплазме: ферменты растворимы.";
    expect(withSafetyNote(original).text).toBe(original);
  });
});
