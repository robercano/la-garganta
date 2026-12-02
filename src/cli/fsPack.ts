// Carga un pack desde una carpeta (solo Node: CLI y tests). El Worker importará
// los JSON directamente en el bundle.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPack, type Pack } from "../engine/pack.js";

const FILES = ["quest", "items", "recipes", "locations", "npcs", "enemies"] as const;

export function readPackDir(dir: string): unknown {
  const read = (f: string) => JSON.parse(readFileSync(join(dir, `${f}.json`), "utf8"));
  const meta = read("pack");
  const out: Record<string, unknown> = { ...meta };
  for (const f of FILES) out[f] = read(f);
  if (existsSync(join(dir, "soluciones.json"))) out.soluciones = read("soluciones");
  // Contenido escrito a mano primero (manda), luego el generado por el compilador
  const reac: unknown[] = [];
  if (existsSync(join(dir, "reacciones.json"))) reac.push(...read("reacciones").map((r: object) => ({ ...r, origen: "escrita" })));
  if (existsSync(join(dir, "reacciones.generadas.json"))) reac.push(...read("reacciones.generadas").map((r: object) => ({ ...r, origen: "generada" })));
  if (reac.length) out.reacciones = reac;
  if (existsSync(join(dir, "descripciones.generadas.json"))) out.descripciones = read("descripciones.generadas");
  return out;
}

export function loadPackDir(dir: string): Pack {
  return loadPack(readPackDir(dir));
}
