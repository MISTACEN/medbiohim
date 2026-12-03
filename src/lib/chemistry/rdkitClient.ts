/**
 * Optional client-only RDKit WASM bridge.
 * Loads the RDKit WASM build from CDN at runtime — no build-time dependency
 * and no bundler wasm configuration needed. If loading fails, returns null
 * and the UI falls back to PubChem images.
 *
 * NOTE: a previous version used `import(/* webpackIgnore: true *\/ "@rdkit/rdkit")`,
 * which could never work in the browser (bare specifier at runtime, package
 * not installed). CDN loading matches how 3Dmol.js is already loaded here.
 */

export type RdkitMol = {
  is_valid: () => boolean;
  get_svg: (w?: number, h?: number) => string;
  get_svg_with_highlights?: (details: string) => string;
  get_smiles: () => string;
  get_molblock: () => string;
  get_json?: () => string;
  get_substruct_matches?: (query: RdkitMol) => string;
  delete: () => void;
};

export type RdkitModule = {
  get_mol: (input: string) => RdkitMol | null;
  get_qmol?: (input: string) => RdkitMol | null;
};

declare global {
  interface Window {
    initRDKitModule?: (config?: {
      locateFile?: (file: string, prefix: string) => string;
    }) => Promise<RdkitModule>;
  }
}

const RDKIT_VERSION = "2026.3.6";
/**
 * Два зеркала одного и того же дистрибутива: unpkg в РФ периодически не
 * отвечает, а без RDKit пустеют 2D, VSEPR и подсветка сопряжения. Первое
 * рабочее зеркало запоминаем, чтобы не пробовать сломанное на каждом вызове.
 */
const RDKIT_CDNS = [
  `https://unpkg.com/@rdkit/rdkit@${RDKIT_VERSION}/dist`,
  `https://cdn.jsdelivr.net/npm/@rdkit/rdkit@${RDKIT_VERSION}/dist`,
];
let rdkitBase: string | null = null;

let rdkitPromise: Promise<RdkitModule | null> | null = null;

export function loadRdkit(): Promise<RdkitModule | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (rdkitPromise) return rdkitPromise;

  rdkitPromise = (async () => {
    const candidates = rdkitBase ? [rdkitBase, ...RDKIT_CDNS] : RDKIT_CDNS;
    for (const base of candidates) {
      try {
        if (typeof window.initRDKitModule !== "function") {
          await injectScript(`${base}/RDKit_minimal.js`);
        }
        const init = window.initRDKitModule;
        if (typeof init !== "function") continue;
        const RDKit = await init({ locateFile: (file) => `${base}/${file}` });
        if (!RDKit?.get_mol) continue;
        rdkitBase = base;
        return RDKit;
      } catch {
        // зеркало не ответило — пробуем следующее
      }
    }
    return null;
  })();

  return rdkitPromise;
}

function injectScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === "1") {
        resolve();
      } else {
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error(`Failed to load ${src}`)), { once: true });
      }
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.addEventListener(
      "load",
      () => {
        script.dataset.loaded = "1";
        resolve();
      },
      { once: true },
    );
    script.addEventListener("error", () => reject(new Error(`Failed to load ${src}`)), { once: true });
    document.head.appendChild(script);
  });
}

/** SMILES → SVG markup via RDKit, or null if unavailable. */
export async function smilesToSvg(
  smiles: string,
  width = 400,
  height = 300,
  highlightAtoms: number[] = [],
): Promise<string | null> {
  const RDKit = await loadRdkit();
  if (!RDKit) return null;
  const mol = RDKit.get_mol(smiles);
  if (!mol || !mol.is_valid()) {
    mol?.delete();
    return null;
  }
  try {
    const svg = highlightAtoms.length && mol.get_svg_with_highlights
      ? mol.get_svg_with_highlights(JSON.stringify({
          atoms: highlightAtoms,
          highlightColour: [0.98, 0.75, 0.14, 0.55],
        }))
      : mol.get_svg(width, height);
    return svg || null;
  } finally {
    mol.delete();
  }
}

export type RdkitRenderOptions = {
  width?: number;
  height?: number;
  /** Атомы для подсветки: индексы из `get_json()`. */
  highlightAtoms?: number[];
  /** Связи для подсветки: индексы из `get_json()`. */
  highlightBonds?: number[];
  /** RGBA, компоненты 0..1. */
  highlightColour?: [number, number, number, number];
  /** Подписи поверх атомов: номер атома → текст. */
  atomLabels?: Record<number, string>;
};

/**
 * SMILES → SVG и JSON за один разбор.
 *
 * Ключи подсветки — `atoms`/`bonds`/`highlightColour`: именно их читает сборка
 * @rdkit/rdkit 2026.3.6, которую грузит `loadRdkit`. Более новые
 * `highlightAtomColors`/`highlightAtomMultipleColors` из свежего MinimalLib эта
 * сборка молча игнорирует (проверено на RDKit_minimal.wasm 2026.03.6), а цвет
 * за раз она принимает только один. Поэтому две группы атомов (π-система и
 * донор неподелённой пары) рисуются двумя картинками, а не одной.
 */
export async function renderMolecule(
  smiles: string,
  options: RdkitRenderOptions = {},
): Promise<{ svg: string; json: string } | null> {
  const RDKit = await loadRdkit();
  if (!RDKit) return null;
  const mol = RDKit.get_mol(smiles);
  if (!mol || !mol.is_valid()) {
    mol?.delete();
    return null;
  }
  const width = options.width ?? 420;
  const height = options.height ?? 300;
  try {
    const hasDetails =
      Boolean(options.highlightAtoms?.length) ||
      Boolean(options.highlightBonds?.length) ||
      Boolean(options.atomLabels && Object.keys(options.atomLabels).length);

    const details: Record<string, unknown> = { width, height };
    if (options.highlightAtoms?.length) details.atoms = options.highlightAtoms;
    if (options.highlightBonds?.length) details.bonds = options.highlightBonds;
    if (options.highlightColour) details.highlightColour = options.highlightColour;
    if (options.atomLabels && Object.keys(options.atomLabels).length) details.atomLabels = options.atomLabels;

    const svg =
      hasDetails && mol.get_svg_with_highlights
        ? mol.get_svg_with_highlights(JSON.stringify(details))
        : mol.get_svg(width, height);
    const json = mol.get_json?.() ?? "";
    if (!svg || !json) return null;
    return { svg, json };
  } finally {
    mol.delete();
  }
}

/** SMILES → атомы/связи (UST JSON) + индексы ароматических атомов. */
export async function moleculeStructure(smiles: string): Promise<string | null> {
  const RDKit = await loadRdkit();
  if (!RDKit) return null;
  const mol = RDKit.get_mol(smiles);
  if (!mol || !mol.is_valid()) {
    mol?.delete();
    return null;
  }
  try {
    const json = mol.get_json?.();
    if (!json) return null;
    // JSON RDKit отдаёт кекулевскую форму, поэтому ароматичность спрашиваем
    // отдельным SMARTS-запросом [a]: у пиррола/фурана иначе получилась бы
    // ложная пирамидальная геометрия.
    const query = RDKit.get_qmol?.("[a]");
    const raw = query && mol.get_substruct_matches ? mol.get_substruct_matches(query) : "[]";
    query?.delete();
    const aromatic = raw.trim().startsWith("[")
      ? (JSON.parse(raw) as Array<{ atoms?: number[] }>).map((match) => match.atoms?.[0]).filter((i): i is number => typeof i === "number")
      : [];
    return JSON.stringify({ json, aromatic });
  } finally {
    mol.delete();
  }
}
