/**
 * Публичный по замыслу маршрут (каталонный справочник): авторизации нет,
 * защита — rate limit по IP на прокси-вызов PubChem (внешний трафик).
 */
import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { clientIp } from "./auth/shared";
import { rateLimit } from "../lib/redis";
import { cached } from "../lib/cache";
import { getRedis } from "../lib/redis";
import { fetchWithTimeout } from "../lib/fetch-with-timeout";
import { parseSmiles, parseFormula } from "../lib/chem-formula";

const chemistry = new Hono<{ Bindings: Env }>();

/** Public-ish resolve via PubChem (no auth required for catalog lookup) */
chemistry.get("/resolve", async (c) => {
  const rid = requestId();
  const ip = clientIp(c);
  const rl = await rateLimit(c.env, `chem:resolve:${ip}`, 30, 60);
  if (!rl.allowed) {
    const { body, status } = fail("RATE_LIMITED", "Слишком много запросов, попробуйте позже", 429, rid);
    return c.json(body, status as 429);
  }
  const query = (c.req.query("query") || "").trim();
  if (!query) {
    const { body, status } = fail("VALIDATION", "Нужен query", 400, rid);
    return c.json(body, status as 400);
  }

  // Одинаковый query -> одинаковый ответ (ADR-0002): экономим внешний вызов
  // PubChem. null кэшируется как «не найдено». Нет Redis - идём напрямую.
  const waitUntil = (() => {
    try { return (task: Promise<unknown>) => c.executionCtx.waitUntil(task); } catch { return undefined; }
  })();
  try {
    const molecule = await cached("chem:resolve", { query: query.toLowerCase() }, async () => {
      const searchUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/${encodeURIComponent(query)}/property/MolecularFormula,MolecularWeight,ConnectivitySMILES,IsomericSMILES,IUPACName,Title/JSON`;
      const res = await fetchWithTimeout(searchUrl, {
        signal: AbortSignal.timeout(10000),
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        PropertyTable?: { Properties?: Record<string, unknown>[] };
      };
      const prop = json.PropertyTable?.Properties?.[0];
      if (!prop) return null;
      const cid = prop.CID;
      return {
        cid,
        name: prop.Title || prop.IUPACName || query,
        formula: prop.MolecularFormula,
        molecularWeight: prop.MolecularWeight == null ? undefined : Number(prop.MolecularWeight),
        canonicalSmiles: prop.ConnectivitySMILES || prop.CanonicalSMILES,
        isomericSmiles: prop.IsomericSMILES || prop.CanonicalSMILES,
        image2dUrl: cid ? `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/PNG` : undefined,
        image3dUrl: cid ? `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/record/SDF?record_type=3d` : undefined,
        provenance: {
          source: "pubchem",
          sourceId: cid == null ? undefined : String(cid),
          sourceUrl: cid ? `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}` : undefined,
          retrievedAt: new Date().toISOString(),
          representation: "2d",
          label: "PubChem",
        },
      };
    }, { store: getRedis(c.env), waitUntil });
    if (!molecule) {
      const { body, status } = fail("NOT_FOUND", "Вещество не найдено", 404, rid);
      return c.json(body, status as 404);
    }
    return c.json(ok({ molecule }, rid));
  } catch {
    const { body, status } = fail("UPSTREAM", "PubChem недоступен", 502, rid);
    return c.json(body, status as 502);
  }
});

/**
 * Конструктор формул: по структурной записи (SMILES) или брутто-формуле вернуть
 * формулу, массу и — если PubChem отвечает — название, синонимы и ссылку.
 *
 * Формула и масса считаются локально (`lib/chem-formula`), поэтому ответ есть
 * даже когда внешний сервис недоступен или вещество в нём не найдено.
 */
chemistry.get("/structure", async (c) => {
  const rid = requestId();
  const ip = clientIp(c);
  const rl = await rateLimit(c.env, `chem:structure:${ip}`, 60, 60);
  if (!rl.allowed) {
    const { body, status } = fail("RATE_LIMITED", "Слишком много запросов, попробуйте позже", 429, rid);
    return c.json(body, status as 429);
  }

  const smiles = (c.req.query("smiles") || "").trim();
  const formulaQuery = (c.req.query("formula") || "").trim();
  if (!smiles && !formulaQuery) {
    const { body, status } = fail("VALIDATION", "Нужен smiles или formula", 400, rid);
    return c.json(body, status as 400);
  }
  if (smiles.length > 400 || formulaQuery.length > 200) {
    const { body, status } = fail("VALIDATION", "Слишком длинная запись", 400, rid);
    return c.json(body, status as 400);
  }

  const local = smiles ? parseSmiles(smiles) : parseFormula(formulaQuery);
  if (!local.formula) {
    const { body, status } = fail("VALIDATION", "Не удалось разобрать запись", 422, rid);
    return c.json(body, status as 422);
  }

  let pubchem: Record<string, unknown> | null = null;
  if (smiles) {
    const waitUntil = (() => {
      try { return (task: Promise<unknown>) => c.executionCtx.waitUntil(task); } catch { return undefined; }
    })();
    try {
      pubchem = await cached("chem:structure", { smiles: smiles.toLowerCase() }, async () => {
        const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/smiles/${encodeURIComponent(smiles)}/property/IUPACName,MolecularFormula,MolecularWeight,Title,IsomericSMILES/JSON`;
        const res = await fetchWithTimeout(url, {
          signal: AbortSignal.timeout(10000),
          headers: { Accept: "application/json" },
        });
        if (!res.ok) return null;
        const json = (await res.json()) as { PropertyTable?: { Properties?: Record<string, unknown>[] } };
        const prop = json.PropertyTable?.Properties?.[0];
        if (!prop) return null;
        const cid = prop.CID;
        let synonyms: string[] = [];
        if (cid != null) {
          try {
            const synRes = await fetchWithTimeout(
              `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/synonyms/JSON`,
              { signal: AbortSignal.timeout(8000), headers: { Accept: "application/json" } },
            );
            if (synRes.ok) {
              const synJson = (await synRes.json()) as {
                InformationList?: { Information?: Array<{ Synonym?: string[] }> };
              };
              synonyms = (synJson.InformationList?.Information?.[0]?.Synonym || []).slice(0, 8);
            }
          } catch {
            synonyms = [];
          }
        }
        return {
          cid,
          name: prop.Title || prop.IUPACName || null,
          iupacName: prop.IUPACName || null,
          formula: prop.MolecularFormula || null,
          molecularWeight: prop.MolecularWeight == null ? null : Number(prop.MolecularWeight),
          isomericSmiles: prop.IsomericSMILES || null,
          synonyms,
          url: cid ? `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}` : null,
        };
      }, { store: getRedis(c.env), waitUntil });
    } catch {
      pubchem = null;
    }
  }

  return c.json(
    ok(
      {
        input: smiles || formulaQuery,
        kind: smiles ? "smiles" : "formula",
        formula: local.formula,
        mass: local.mass,
        atoms: local.atoms,
        pubchem,
      },
      rid,
    ),
  );
});

/**
 * 3D-конформер (SDF) по CID — через наш домен.
 *
 * Браузер не может взять SDF прямо у PubChem: страница живёт под CSP, а внешний
 * сервис не всегда отдаёт CORS-заголовки, поэтому вкладка «3D» оставалась с
 * ошибкой загрузки. Прокси решает и CSP, и CORS, и кэш: файл конформера для CID
 * не меняется.
 */
chemistry.get("/sdf", async (c) => {
  const rid = requestId();
  const ip = clientIp(c);
  const rl = await rateLimit(c.env, `chem:sdf:${ip}`, 60, 60);
  if (!rl.allowed) {
    const { body, status } = fail("RATE_LIMITED", "Слишком много запросов, попробуйте позже", 429, rid);
    return c.json(body, status as 429);
  }

  const cid = Number((c.req.query("cid") || "").trim());
  if (!Number.isInteger(cid) || cid <= 0 || cid > 200_000_000) {
    const { body, status } = fail("VALIDATION", "Нужен числовой cid", 400, rid);
    return c.json(body, status as 400);
  }

  const waitUntil = (() => {
    try { return (task: Promise<unknown>) => c.executionCtx.waitUntil(task); } catch { return undefined; }
  })();

  let sdf: string | null = null;
  try {
    sdf = await cached("chem:sdf", { cid }, async () => {
      const url = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${cid}/record/SDF?record_type=3d`;
      const res = await fetchWithTimeout(url, {
        signal: AbortSignal.timeout(12000),
        headers: { Accept: "chemical/x-mdl-sdfile" },
      });
      if (!res.ok) return null;
      const text = await res.text();
      return text && text.length > 20 ? text : null;
    }, { store: getRedis(c.env), waitUntil });
  } catch {
    sdf = null;
  }

  if (!sdf) {
    const { body, status } = fail("NOT_FOUND", "У этого вещества нет 3D-конформера", 404, rid);
    return c.json(body, status as 404);
  }

  return c.text(sdf, 200, {
    "content-type": "chemical/x-mdl-sdfile; charset=utf-8",
    "cache-control": "public, max-age=86400",
    "x-request-id": rid,
  });
});

export default chemistry;

