/** Справочник терминов (Ф9-17). Отдельный модуль: панель задания грузит его
 *  лениво, только когда студент открыл «Справочник». */
import { api } from "@/lib/api/client";
import { endpoints } from "../endpoints";

export type ReferenceEntry = {
  id: string;
  term: string;
  definition: string;
  section?: string | null;
  source_title?: string | null;
  source_file?: string | null;
};

export function listReferences(subjectId?: string) {
  return api<{ items: ReferenceEntry[]; count: number }>(
    endpoints.features.references(subjectId ? `subject_id=${encodeURIComponent(subjectId)}` : undefined),
  );
}
