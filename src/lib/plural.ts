/**
 * Склонение существительных при числительных (P-36).
 *
 * «1 занятий» и «1 опытов» были зашиты строками в четырёх местах. Правило
 * русское: 1 → «занятие», 2–4 → «занятия», 5–20 и 0 → «занятий»; 21 → снова
 * «занятие», 11–14 — исключение с «занятий».
 */
export function pluralRu(count: number, forms: readonly [string, string, string]): string {
  const value = Math.abs(Math.trunc(Number(count) || 0));
  const tail10 = value % 10;
  const tail100 = value % 100;
  if (tail10 === 1 && tail100 !== 11) return forms[0];
  if (tail10 >= 2 && tail10 <= 4 && (tail100 < 12 || tail100 > 14)) return forms[1];
  return forms[2];
}

/** «1 занятие», «3 занятия», «12 занятий». */
export function sessionsWord(count: number): string {
  return pluralRu(count, ["занятие", "занятия", "занятий"]);
}

/** «1 опыт», «3 опыта», «12 опытов». */
export function labsWord(count: number): string {
  return pluralRu(count, ["опыт", "опыта", "опытов"]);
}
