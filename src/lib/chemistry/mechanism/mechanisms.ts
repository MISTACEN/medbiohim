import type { Mechanism } from "./types";
import { sn1, sn2 } from "./substitution";
import { ade, anCarbonyl } from "./addition";
import { seAr } from "./aromatic";
import { e1, e2 } from "./elimination";

/**
 * Каталог механизмов курса: точка сборки для UI и тестов.
 *
 * Сами схемы лежат по типам реакций (substitution / addition / aromatic /
 * elimination), потому что один файл перерос лимит в 600 строк. Порядок
 * каталога важен: первый механизм — механизм по умолчанию в сравнении.
 */
export const mechanismCatalog: Mechanism[] = [sn2, sn1, ade, anCarbonyl, seAr, e2, e1];

export const mechanismById = (id: string): Mechanism | undefined =>
  mechanismCatalog.find((m) => m.id === id);
