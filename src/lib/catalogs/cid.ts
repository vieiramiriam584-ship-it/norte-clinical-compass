/** Catálogos CID são opcionais, versionados na raiz /catalogos.
 * Os arquivos grandes só entram nos chunks quando adicionados ao GitHub.
 * Não cria códigos ou diagnósticos fictícios quando ainda não existem.
 */
export type CidSystem = "CID-10" | "CID-11";
export type CidEntry = { system: CidSystem; code: string; name: string };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): string => typeof v === "string" || typeof v === "number" ? String(v).trim() : "";
const first = (obj: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const val = text(obj[key]);
    if (val) return val;
  }
  return "";
};

/** Extrai pares código/descrição de arrays, objetos com "records", árvores e mapas simples. */
export function parseCidCatalog(data: unknown, system: CidSystem): CidEntry[] {
  const out: CidEntry[] = [];
  const seen = new Set<string>();
  let visited = 0;
  const visit = (node: unknown, depth: number) => {
    if (depth > 12 || visited++ > 500_000) return;
    if (Array.isArray(node)) { node.forEach((item) => visit(item, depth + 1)); return; }
    if (!isObject(node)) return;
    const code = first(node, ["codigo", "código", "code", "cid", "cod", "id", "Code"]);
    const name = first(node, ["descricao", "descrição", "description", "name", "nome", "title", "titulo", "título", "label", "display", "longTitle", "Description"]);
    const validCode = (v: string) => system === "CID-10"
      ? /^[A-Z][0-9]{2}(?:\.[0-9A-Z]{1,4})?$/i.test(v)
      : /^(?=.*[0-9])[A-Z0-9][A-Z0-9.\-]{1,16}$/i.test(v);
    if (code && name && validCode(code)) {
      const key = system + ":" + code.toUpperCase();
      if (!seen.has(key)) { seen.add(key); out.push({ system, code, name }); }
    }
    const containers = ["items", "records", "data", "results", "chapters", "children", "categories", "subcategories", "groups", "entries", "diagnoses", "diagnosticos", "codes"];
    let nested = false;
    for (const key of containers) if (Array.isArray(node[key]) || isObject(node[key])) {
      nested = true;
      visit(node[key], depth + 1);
    }
    if (!nested && !(code && name)) {
      for (const [k, v] of Object.entries(node)) {
        if (typeof v === "string" && validCode(k)) {
          const key = system + ":" + k.toUpperCase();
          if (!seen.has(key)) { seen.add(key); out.push({ system, code: k, name: v.trim() }); }
        } else if (Array.isArray(v) || isObject(v)) visit(v, depth + 1);
      }
    }
  };
  visit(data, 0);
  return out;
}

export function findCidEntries(entries: CidEntry[], query: string, system: CidSystem, limit = 20): CidEntry[] {
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const codeQuery = query.trim().toUpperCase().replace(",", ".").replace(/^([A-Z]\d{2})\.?([0-9O])$/,"$1.$2").replace(/(?<=\d\.)O$/, "0");
  if (system === "CID-10" && /^[A-Z]\d{1,2}(?:\.\d*)?$/.test(codeQuery)) {
    return entries.filter(e => e.system === system && e.code.startsWith(codeQuery))
      .sort((a,b) => a.code.localeCompare(b.code)).slice(0,limit);
  }
  const tokens = norm(query.trim()).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  return entries.filter((e) => e.system === system && tokens.every((t) => norm(e.code + " " + e.name).includes(t))).slice(0, limit);
}

/** Imports são opcionais e resolvidos pelo bundler; a ausência dos arquivos não quebra o app. */
const catalogModules = import.meta.glob("../../../catalogos/cid*.json");
export async function loadCidCatalogs(): Promise<CidEntry[]> {
  const out: CidEntry[] = [];
  for (const [path, load] of Object.entries(catalogModules)) {
    const system: CidSystem | null = /cid10/i.test(path) ? "CID-10" : /cid11/i.test(path) ? "CID-11" : null;
    if (!system) continue;
    const module = await load() as { default?: unknown };
    out.push(...parseCidCatalog(module.default ?? module, system));
  }
  return out;
}

