// Pack empaquetado en el bundle (en el navegador no hay sistema de ficheros).
import meta from "../packs/la-garganta/pack.json";
import quest from "../packs/la-garganta/quest.json";
import items from "../packs/la-garganta/items.json";
import recipes from "../packs/la-garganta/recipes.json";
import locations from "../packs/la-garganta/locations.json";
import npcs from "../packs/la-garganta/npcs.json";
import enemies from "../packs/la-garganta/enemies.json";
import reaccionesEscritas from "../packs/la-garganta/reacciones.json";
import reaccionesGeneradas from "../packs/la-garganta/reacciones.generadas.json";
import descripciones from "../packs/la-garganta/descripciones.generadas.json";
import { loadPack } from "../src/engine/pack.js";

// Igual que fsPack: lo escrito a mano (reacciones.json) va antes que lo generado
const reacciones = [
  ...reaccionesEscritas.map((r) => ({ ...r, origen: "escrita" as const })),
  ...reaccionesGeneradas.map((r) => ({ ...r, origen: "generada" as const })),
];

export const pack = loadPack({ ...meta, quest, items, recipes, locations, npcs, enemies, reacciones, descripciones });
