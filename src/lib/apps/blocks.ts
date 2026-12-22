/**
 * OS-APP-CONSTRUCTOR-1 — клиентский реэкспорт реестра блоков.
 *
 * Тонкий реэкспорт `src/shared/apps/blocks.ts` (единственный источник правды):
 * клиент и воркер проверяют схемы одним модулем, валидация не расходится.
 * Модуль не знает про React/DOM — его можно импортировать откуда угодно.
 */
export {
  APP_KINDS,
  BLOCK_SPECS,
  BLOCK_TYPES,
  BLOCK_TYPE_TITLES,
  DATA_SOURCES,
  FORBIDDEN_KEYS,
  FORBIDDEN_VALUE_PARTS,
  FORBIDDEN_VALUE_PREFIXES,
  SCHEMA_LIMITS,
  dataSourcesFor,
  isAppKind,
  isBlockType,
  isDataSource,
  isDangerousString,
  osAppDefinitionSchema,
  validateAppDefinition,
  validateAppSchema,
  type AppKind,
  type BlockSpec,
  type BlockType,
  type DataSource,
  type ParamKind,
  type ParamSpec,
  type ValidationResult,
} from "@/shared/apps/blocks";
