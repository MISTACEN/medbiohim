/**
 * Отрисовка структурной формулы.
 *
 * Библиотека smiles-drawer подключается как обычный скрипт из /vendor, а не
 * через пакетный импорт: в бандле Next она отдаётся namespace-объектом, у
 * которого нет метода draw, и структура молча не рисуется. UMD-сборка кладёт
 * в window готовый конструктор SmiDrawer — так отрисовка работает одинаково
 * в dev и в проде.
 */
type SmiDrawerInstance = {
  draw: (
    smiles: string,
    target: Element,
    theme?: string,
    success?: unknown,
    fail?: ((error: unknown) => void) | null,
  ) => void;
};

type SmiDrawerNamespace = {
  SmiDrawer: new (options?: unknown) => SmiDrawerInstance;
};

let loading: Promise<SmiDrawerNamespace> | null = null;

export function loadSmiDrawer(): Promise<SmiDrawerNamespace> {
  const existing = (window as unknown as { SmilesDrawer?: SmiDrawerNamespace }).SmilesDrawer;
  if (existing) return Promise.resolve(existing);
  if (loading) return loading;
  loading = new Promise<SmiDrawerNamespace>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "/vendor/smiles-drawer.min.js";
    script.async = true;
    script.onload = () => {
      const ns = (window as unknown as { SmilesDrawer?: SmiDrawerNamespace }).SmilesDrawer;
      if (ns) resolve(ns);
      else reject(new Error("smiles-drawer не загрузился"));
    };
    script.onerror = () => reject(new Error("smiles-drawer не загрузился"));
    document.head.appendChild(script);
  });
  return loading;
}

/** Рисует молекулу в контейнер, возвращая созданный SVG (или null при ошибке). */
export async function drawMolecule(
  container: HTMLElement,
  smiles: string,
  size: { width: number; height: number },
  onError: (message: string) => void,
): Promise<SVGSVGElement | null> {
  container.innerHTML = "";
  const value = smiles.trim();
  if (!value) {
    onError("Сначала задайте структуру.");
    return null;
  }
  let ns: SmiDrawerNamespace;
  try {
    ns = await loadSmiDrawer();
  } catch {
    onError("Не удалось загрузить модуль рисования.");
    return null;
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", String(size.width));
  svg.setAttribute("height", String(size.height));
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Структурная формула");
  container.appendChild(svg);
  try {
    const drawer = new ns.SmiDrawer({ width: size.width, height: size.height, padding: 12 });
    drawer.draw(value, svg, "light", null, () =>
      onError("Схема не читается как молекула: проверьте связи."),
    );
  } catch {
    onError("Не удалось нарисовать структуру: проверьте запись.");
    return null;
  }
  return svg;
}
