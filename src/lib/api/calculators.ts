/** Клиент калькуляторов (Ф9-16): список и расчёт. Отдельный модуль, чтобы не
 *  раздувать `misc` и не сдвигать бюджеты запросов страниц. */
import { api } from "@/lib/api/client";
import { endpoints } from "../endpoints";

export type CalculatorFieldView = { key: string; label: string; type?: string; min?: number; max?: number; step?: number };
export type CalculatorView = { id: string; name?: string; category?: string; description?: string; fields?: CalculatorFieldView[] };

export function listCalculators() {
  return api<{ items: CalculatorView[] }>(endpoints.features.calculators());
}

export function computeCalculator(id: string, input: Record<string, string>) {
  return api<Record<string, unknown>>(endpoints.features.calculatorCompute(id), { method: "POST", body: JSON.stringify(input) });
}
