/** Список лекций: тип строки и общие хелперы. */

export type LectureRow = {
  id: string;
  title: string;
  subject?: string;
  subject_slug?: string;
  topic?: string;
  summary?: string;
  /** Тело приходит только из GET /lectures/:id (У-377). */
  body_markdown?: string | null;
  /** Поля компактного списка: превью, длина и счётчик задач (У-377). */
  excerpt?: string;
  body_chars?: number;
  task_total?: number;
  has_body?: boolean;
};

export type LectureListRow = { lesson: LectureRow; total: number; solved: number };
