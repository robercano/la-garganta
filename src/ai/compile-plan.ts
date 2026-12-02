// Compilación incremental: decide qué hay que pedir a la IA y qué se conserva.
// Se guarda en compilacion.json una huella (hash) de lo que se le pasó a la IA por sala:
//   - el prompt de la sala (hechos, objetos presentes, mecánicas…)
//   - la descripción de cada objeto o personaje que puede salir en sus reacciones
//   - el prompt de cada descripción de sala por tramo
// Si nada cambia, no se llama a la IA. Si cambia un objeto, se descartan sus reacciones
// (pueden contradecir la descripción nueva) y se piden solo las que falten.
import { createHash } from "node:crypto";
import type { Pack } from "../engine/pack.js";
import { COMPILER_SYSTEM, reactionsPrompt } from "./compile-prompts.js";
import { NARRATOR_SYSTEM, roomPrompt } from "./prompts.js";

export interface CompileState {
  version: 1;
  /** Por sala: huella del prompt y de cada objeto que entra en sus reacciones. */
  reacciones: Record<string, { prompt: string; objetos: Record<string, string> }>;
  /** Por «sala:tramo»: huella de los prompts de descripción. */
  descripciones: Record<string, string>;
}

export interface GenReaccion { sala?: string; verbo: string; obj: string; con?: string; texto: string; si?: string[] }

export const emptyState = (): CompileState => ({ version: 1, reacciones: {}, descripciones: {} });
export const TRAMOS = [0, 25, 50, 75] as const;

const hash = (...parts: unknown[]) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 12);
export const reactionKey = (r: { verbo: string; obj: string; con?: string }) => `${r.verbo} ${r.obj}${r.con ? ` con ${r.con}` : ""}`;

/** Huella de cada cosa que puede ser obj/con de una reacción en esta sala. */
function objectSigs(pack: Pack, salaId: string): Record<string, string> {
  const room = pack.location(salaId);
  const out: Record<string, string> = {};
  // Todos los objetos: una reacción puede nombrar algo que aparece más tarde o que se trae de otra sala.
  for (const i of pack.data.items) out[i.id] = hash(i.nombre, i.desc_base, i.examinar);
  for (const id of room.npcs) { const n = pack.npc(id); out[id] = hash(n.nombre, n.desc_base); }
  for (const id of room.enemigos) { const e = pack.enemy(id); out[id] = hash(e.nombre, e.desc_base); }
  const g = pack.data.quest.grupo;
  if (g) out[g.id] = hash(g);
  return out;
}

export function reactionSig(pack: Pack, salaId: string) {
  return { prompt: hash(COMPILER_SYSTEM, reactionsPrompt(pack, salaId)), objetos: objectSigs(pack, salaId) };
}

export function descriptionSig(pack: Pack, salaId: string, tramo: (typeof TRAMOS)[number], variantes: number): string {
  const room = pack.location(salaId);
  const prompts = Array.from({ length: variantes }, (_, v) =>
    roomPrompt({ id: room.id, nombre: room.nombre, tono: room.tono, hechos: room.hechos, tramo, variante: v * 7 + tramo, transito: [] }));
  return hash(NARRATOR_SYSTEM, prompts);
}

export interface ReactionPlan {
  /** Reacciones generadas que siguen valiendo. */
  conservar: GenReaccion[];
  /** Salas a las que hay que pedir reacciones, con lo que ya está cubierto en cada una. */
  generar: { sala: string; cubiertas: string[] }[];
  /** Reacciones descartadas porque su objeto cambió o su sala ya no existe. */
  descartadas: GenReaccion[];
}

/**
 * salas: las que se quieren compilar (todas, o la de --sala). Las demás no se tocan.
 * forzar: regenera desde cero las salas pedidas.
 */
export function planReactions(pack: Pack, prev: CompileState, existentes: GenReaccion[], salas: string[], forzar = false): ReactionPlan {
  const exists = new Set(pack.data.locations.map((l) => l.id));
  const conservar: GenReaccion[] = [], descartadas: GenReaccion[] = [], generar: ReactionPlan["generar"] = [];
  const sigs = new Map(salas.map((s) => [s, reactionSig(pack, s)]));
  for (const r of existentes) {
    if (!r.sala || !exists.has(r.sala)) { descartadas.push(r); continue; }
    const now = sigs.get(r.sala);
    if (!now) { conservar.push(r); continue; } // sala no pedida: intacta
    const before = prev.reacciones[r.sala]?.objetos;
    // Sin huella previa (primera compilación de la sala) no se sabe con qué se generó: se rehace.
    const stale = forzar || !before || [r.obj, r.con].some((id) => id && before[id] !== now.objetos[id]);
    (stale ? descartadas : conservar).push(r);
  }
  const escritas = pack.data.reacciones.filter((r) => r.origen === "escrita");
  for (const [sala, now] of sigs) {
    const lost = descartadas.some((r) => r.sala === sala);
    if (!forzar && !lost && prev.reacciones[sala]?.prompt === now.prompt) continue;
    const cubiertas = [...conservar, ...escritas].filter((r) => !r.sala || r.sala === sala).map(reactionKey);
    generar.push({ sala, cubiertas: [...new Set(cubiertas)] });
  }
  return { conservar, generar, descartadas };
}
