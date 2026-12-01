import type { Mechanism } from "./types";
import { mechanismCatalog } from "./mechanisms";

/** Совместимость: раньше здесь лежали две демо-схемы. */
export const sn2Mechanism: Mechanism = mechanismCatalog[0];
export const carbonylAdditionMechanism: Mechanism = mechanismCatalog[3];
export const mechanismDemos: Mechanism[] = mechanismCatalog;
