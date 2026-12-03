import cnsJson from "@/data/physiology-colloquium-cns.json";
import dyhanieJson from "@/data/physiology-colloquium-dyhanie.json";
import krovJson from "@/data/physiology-colloquium-krov-endokrin.json";
import pishchevarenieJson from "@/data/physiology-colloquium-pishchevarenie.json";
import serdceJson from "@/data/physiology-colloquium-serdce.json";
import sensornyeJson from "@/data/physiology-colloquium-sensornye.json";
import { normalizeColloquium, type NormalizedColloquium } from "./data";

/**
 * Данные разделов коллоквиума физиологии. Каждый файл собран собственным
 * скриптом из методичек (`tools/physiology/build_colloquium_*.mjs`) и имеет ту
 * же схему, что канонический `physiology-colloquium.json`; разбор — общий.
 *
 * Новый раздел = JSON + скрипт сборки + запись в `SECTIONS` реестра.
 */
const raw = {
  cns: cnsJson,
  krov: krovJson,
  dyhanie: dyhanieJson,
  pishchevarenie: pishchevarenieJson,
  serdce: serdceJson,
  sensornye: sensornyeJson,
} as const satisfies Record<string, Record<string, unknown>>;

export type SectionId = keyof typeof raw;

export const SECTION_DATA: Record<SectionId, NormalizedColloquium> = Object.fromEntries(
  Object.entries(raw).map(([id, roster]) => [id, normalizeColloquium(roster)]),
) as Record<SectionId, NormalizedColloquium>;
