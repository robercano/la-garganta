// Qué dibuja el arte de sala a partir del estado. Solo lee el estado: nunca lo
// escribe (docs/guia-de-arte.md). El dibujo está en salas.js.
import type { GameState } from "../../src/engine/state.js";
import { carried, powers } from "../../src/engine/state.js";
import type { Pack } from "../../src/engine/pack.js";

export interface VistaArte {
  sala: string;
  /** Umbral de corrupción alcanzado: 0, 25, 50, 75 o 100. */
  nivel: 0 | 25 | 50 | 75 | 100;
  /** Se ve algo (la sala no es oscura, o hay luz). */
  luz: boolean;
  /** Llevas la lámpara encendida (se dibuja en tu mano). */
  lampara: boolean;
  /** Ves a oscuras solo con el ojo injertado: la escena va en tonos fríos. */
  ojoOscuras: boolean;
  /** Ves lo oculto (la grieta entre la capilla y las galerías). */
  ojo: boolean;
  /** Objetos que siguen en la sala. */
  objetos: string[];
  /** Cuélebre: 0 bajo el agua, 1 en combate, 2 muerto. */
  cue: 0 | 1 | 2;
  hueco: boolean;
  capataz: boolean;
  /** Estado de la cuadrilla en La Garganta, si ya la has visto. */
  grupo: string;
}

export function vistaArte(s: GameState, pack: Pack): VistaArte {
  const c = s.corrupcion;
  const nivel = c >= 100 ? 100 : c >= 75 ? 75 : c >= 50 ? 50 : c >= 25 ? 25 : 0;
  const p = powers(s, pack);
  const oscura = !!pack.location(s.sala).oscura;
  const lampara = carried(s).includes("lampara_encendida");
  const luz = !oscura || p.has("luz");
  const cuelebre = s.enemigos["cuelebre"];
  return {
    sala: s.sala,
    nivel,
    luz,
    lampara,
    ojoOscuras: oscura && luz && !lampara,
    ojo: p.has("ver_oculto"),
    objetos: [...(s.salas[s.sala]?.objetos ?? [])].sort(),
    cue: cuelebre && !cuelebre.vivo ? 2 : s.combate?.enemigo === "cuelebre" ? 1 : 0,
    hueco: !!s.flags["hueco_abierto"],
    capataz: s.npcs["capataz"]?.vivo ?? false,
    grupo: s.grupo?.estado ?? "",
  };
}
