/**
 * Словарь латинских терминов для подсказок в тестах (У-786).
 *
 * Небольшой проверенный набор: анатомические и гистологические термины
 * в форме именительного падежа и самых частых косвенных форм (hepar / hepatis).
 * Подсказка показывается при наведении на слово в тексте вопроса или разбора:
 * «лат. hepar — печень».
 */
export type LatinEntry = {
  /** Словарная форма. */
  latin: string;
  /** Значение по-русски. */
  meaning: string;
  /** Формы, встречающиеся в текстах вопросов (строчными); по умолчанию — latin. */
  forms?: string[];
};

export const LATIN_GLOSSARY: LatinEntry[] = [
  { latin: "cor, cordis", meaning: "сердце", forms: ["cor", "cordis"] },
  { latin: "pulmo, pulmonis", meaning: "лёгкое", forms: ["pulmo", "pulmonis"] },
  { latin: "hepar, hepatis", meaning: "печень", forms: ["hepar", "hepatis"] },
  { latin: "ren, renis", meaning: "почка", forms: ["ren", "renis"] },
  { latin: "gaster, gastris", meaning: "желудок", forms: ["gaster", "gastris"] },
  { latin: "sanguis, sanguinis", meaning: "кровь", forms: ["sanguis", "sanguinis"] },
  { latin: "intestinum", meaning: "кишка" },
  { latin: "textus", meaning: "ткань" },
  { latin: "cellula", meaning: "клетка" },
  { latin: "nucleus", meaning: "ядро" },
  { latin: "neuron", meaning: "нейрон" },
  { latin: "synapsis", meaning: "синапс" },
  { latin: "musculus", meaning: "мышца" },
  { latin: "cranium", meaning: "череп" },
  { latin: "cerebrum", meaning: "головной мозг (полушария)" },
  { latin: "cerebellum", meaning: "мозжечок" },
  { latin: "arteria", meaning: "артерия" },
  { latin: "vena", meaning: "вена" },
  { latin: "nervus", meaning: "нерв" },
  { latin: "glandula", meaning: "железа" },
  { latin: "lympha", meaning: "лимфа" },
  { latin: "plasma", meaning: "плазма" },
  { latin: "membrana", meaning: "мембрана, оболочка" },
  { latin: "epithelium", meaning: "эпителий" },
  { latin: "endothelium", meaning: "эндотелий" },
  { latin: "vas, vasis", meaning: "сосуд", forms: ["vas", "vasis"] },
  { latin: "caput", meaning: "голова" },
  { latin: "thorax", meaning: "грудная клетка" },
  { latin: "abdomen", meaning: "живот" },
  { latin: "pelvis", meaning: "таз" },
  { latin: "lingua", meaning: "язык" },
  { latin: "oculus", meaning: "глаз" },
  { latin: "cutis", meaning: "кожа" },
  { latin: "costa", meaning: "ребро" },
  { latin: "vertebra", meaning: "позвонок" },
  { latin: "cartilago", meaning: "хрящ" },
  { latin: "ligamentum", meaning: "связка" },
  { latin: "tendo", meaning: "сухожилие" },
  { latin: "ovarium", meaning: "яичник" },
  { latin: "uterus", meaning: "матка" },
  { latin: "placenta", meaning: "плацента" },
  // «os» не берём: в латыни это и «кость», и «рот» — подсказка была бы гаданием.
  { latin: "os, ossis", meaning: "кость (род. п. — ossis)", forms: ["ossis"] },
];
