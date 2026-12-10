/**
 * Лёгкая публичная поверхность «формул» предмета «Химия».
 *
 * Нужна тем страницам и блокам (тесты, лекции, билеты, банк вопросов, порталы),
 * которым требуется только разметка формул и отрисовка фигуры, а не редактор
 * структур и не химические тренажёры. Раньше все они импортировали общий баррель
 * `../chemistry`, из-за чего в общий JS-чанк попадал `StructureCanvas` (и ставился
 * на каждую страницу, включая страницы без химии). Здесь экспортируется только
 * подграф `ChemRichText` → `ChemicalFigure` → `StructureView`/`ProjectionView`.
 *
 * Реэкспорт — относительными путями: внутри `src/modules` алиасные ссылки на
 * собственный модуль запрещены (см. test/module-boundaries.test.mjs).
 */
export { ChemRichText } from "../chemistry/ChemRichText";
export { ChemicalFigure } from "../chemistry/ChemicalFigure";
export type { ChemicalFigureSpec } from "@/lib/chemistry/types";
