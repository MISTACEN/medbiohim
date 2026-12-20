/**
 * Типы индекса знаний (см. docs/KNOWLEDGE-INDEX.md).
 *
 * Индекс — статические JSON-файлы в `public/content/knowledge/`:
 * манифест со списком шардов и сами шарды, которые грузятся по требованию.
 * Клиент ничего не пишет и не меняет: только читает и ищет.
 */

/** Откуда взят фрагмент: лекция, эталон коллоквиума, методичка. */
export type KnowledgeSource = {
  kind: string;
  title: string;
  file: string;
  anchor?: string;
  url: string;
  /** Название раздела, если индекс его положил: нужно чипу источника. */
  section?: string;
};

/** Один фрагмент индекса — единица поиска и цитирования. */
export type KnowledgeChunk = {
  id: string;
  subject: string;
  section: string;
  source: KnowledgeSource;
  text: string;
};

/** Ссылка на шард из манифеста. */
export type KnowledgeShardRef = {
  id: string;
  title: string;
  /** Путь файла шарда в каталоге индекса знаний, например `physiology/cns.json`. */
  file: string;
  bytes?: number;
  chunks?: number;
};

export type KnowledgeSubjectIndex = {
  chunks?: number;
  shards: KnowledgeShardRef[];
};

export type KnowledgeManifest = {
  version: number;
  subjects: Record<string, KnowledgeSubjectIndex>;
};

export type KnowledgeShard = {
  chunks: KnowledgeChunk[];
};

/** Результат поиска: ровно то, что нужно промпту и чипам. */
export type KnowledgeResult = {
  id: string;
  text: string;
  source: KnowledgeSource;
  score: number;
};

/** Чип источника под ответом. */
export type KnowledgeCitation = {
  id: string;
  /** «Лекция», «Коллоквиум», «Методичка». */
  label: string;
  title: string;
  url: string;
  kind: string;
  /** Раздел предмета (шард), если известен. */
  section?: string;
};

export type SearchKnowledgeOptions = {
  /** Предмет; пустая строка — искать по всем предметам индекса. */
  subject: string;
  /** Если раздел открыт — ищем только в его шарде. */
  sectionId?: string;
  /** Алиас `sectionId`: в UI раздел приходит как `?section=cns`. */
  section?: string;
  query: string;
  limit?: number;
  /**
   * Относительный порог: результат отбрасывается, если его score меньше
   * `minScoreRatio` от лучшего score. По умолчанию 0.35.
   */
  minScoreRatio?: number;
};
