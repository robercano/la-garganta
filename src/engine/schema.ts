// Esquemas Zod del pack de aventura. El pack es la única fuente de verdad:
// si algo no está aquí, no existe en el juego.
import { z } from "zod";
import { isCondition, isEffect } from "./conditions.js";

const Id = z.string().regex(/^[a-z0-9_]+$/, "ids en minúsculas, números y _");
const Cond = z.string().refine(isCondition, { error: (iss) => `condición no válida: ${String(iss.input)}` });
const Effect = z.string().refine(isEffect, { error: (iss) => `efecto no válido: ${String(iss.input)}` });
const Conds = z.array(Cond).default([]);
const Effects = z.array(Effect).default([]);

export const EQUIP_SLOTS = ["mano", "cuerpo", "cabeza"] as const;
export const GRAFT_SLOTS = ["ojo", "brazo", "piel", "pulmon", "lengua"] as const;
export const DIRECTIONS = ["norte", "sur", "este", "oeste", "subir", "bajar", "entrar", "salir"] as const;

const Uso = z.object({
  con: Id.optional(), // "usar X con Y"; sin "con" es "usar X" a secas
  si: Conds,
  efectos: Effects,
  texto: z.string(),
  consume: z.boolean().default(false),
  una_vez: z.boolean().default(false),
});

export const ItemSchema = z.object({
  id: Id,
  nombre: z.string(),
  alias: z.array(z.string()).min(1),
  tipo: z.enum(["herramienta", "arma", "consumible", "injerto", "pista", "material", "reliquia", "escenario"]),
  slot: z.enum([...EQUIP_SLOTS, ...GRAFT_SLOTS]).optional(),
  stats: z.object({ ataque: z.number().int().default(0), defensa: z.number().int().default(0) }).optional(),
  poderes: z.array(Id).default([]), // se activan al llevarlo encima, equiparlo o injertarlo (ver poder_si)
  poder_si: z.enum(["inventario", "equipado"]).default("inventario"),
  corrupcion: z.number().int().min(0).max(100).optional(), // solo injertos
  texto_injerto: z.string().optional(), // solo injertos
  injerta_al_coger: z.boolean().default(false), // solo injertos: al cogerlo se injerta solo, sin instrumento
  // Solo injertos: lo que pasa físicamente, en tono neutro. El motor lo envuelve con la voz de la
  // fase de corrupción (quest.voz_injerto). texto_injerto_fase sustituye el conjunto en una fase concreta.
  injerto_nucleo: z.string().optional(),
  texto_injerto_fase: z.record(z.string().regex(/^\d+$/), z.string()).default({}),
  // Descripción según la fase de corrupción (claves = fases de quest.voz_injerto); sustituye a desc_base
  desc_fase: z.record(z.string().regex(/^\d+$/), z.string()).default({}),
  // «registrar X»: lo que encuentra quien busca a fondo (tesoros). Una sola vez.
  al_registrar: z.object({ si: Conds, texto: z.string(), efectos: Effects }).optional(),
  efectos_consumir: Effects, // consumibles
  usos: z.array(Uso).default([]),
  desc_base: z.string(),
  examinar: z.string().optional(), // detalle al examinar
  al_examinar: Effects, // p. ej. marcar una pista como vista
  fijo: z.boolean().default(false), // no se puede coger
  al_coger: z.string().optional(), // respuesta propia si se intenta coger algo fijo
  listar: z.boolean().optional(), // el decorado (tipo escenario) no sale en «Ves: ...» salvo que se marque
  palpable: z.boolean().default(false), // se encuentra aunque la sala esté a oscuras
  oir: z.string().optional(), // lo que se oye de él al «escuchar» (si está en la sala)
  oler: z.string().optional(),
  visible_si: Conds,
  tags: z.array(z.string()).default([]),
  lint_ignorar: z.array(z.string()).default([]), // reglas del lint aceptadas a sabiendas para este objeto
});

export const RecipeSchema = z.object({
  id: Id,
  entradas: z.array(Id).min(2).max(3),
  salida: Id,
  conserva: z.array(Id).default([]), // entradas que no se gastan
  texto: z.string(),
});

const Salida = z.object({
  a: Id.optional(), // sala destino; si falta, la salida solo aplica efectos (p. ej. escapar)
  si: Conds,
  bloqueo: z.string().default("No puedes ir por ahí."),
  visible_si: Conds, // salidas ocultas
  efectos: Effects,
  texto: z.string().optional(),
});

const AccionSala = z.object({
  verbo: z.enum(["rezar", "escuchar", "oler", "esperar"]),
  si: Conds,
  efectos: Effects,
  texto: z.string(),
  una_vez: z.boolean().default(false),
  texto_repetido: z.string().optional(),
});

const Sentido = z.enum(["oir", "oler"]);

// Un peligro anunciado (guía §7b): una salida que castiga al que pasa sin cuidado.
// Lo delata un objeto de la sala (el indicio); acercarse a él o pasar con cuidado lo revela.
// Saberlo queda en el flag «peligro_<id>», que también sirve para los «cambios» de la sala.
const Peligro = z.object({
  id: Id,
  salida: z.enum(DIRECTIONS),
  objeto: Id, // el indicio: se puede examinar, «acercarse a» o «cruzar»
  si: Conds, // cuándo está activo
  recurrente: z.boolean().default(false), // exige cuidado cada vez, no solo la primera
  cautela: z.string(), // al acercarse o pasar con cuidado sin conocerlo: lo revela
  efectos_cautela: Effects,
  cruce: z.string().optional(), // recurrentes: al pasar con cuidado cuando ya lo conoces
  descuido: z.string(), // al pasar sin cuidado sin conocerlo
  efectos_descuido: Effects,
  descuido_conocido: z.string().optional(), // recurrentes: al pasar sin cuidado conociéndolo
  efectos_descuido_conocido: Effects,
});

const Disparador = z.object({
  id: Id,
  si: Conds,
  efectos: Effects,
  texto: z.string(),
  sentido: Sentido.optional(), // si es algo que se oye o se huele, queda para «escuchar»/«oler»
});

// Un hecho puede llevar una etiqueta de sentido al principio: "[oir] al fondo se oye gotear".
const HECHO_TAG = /^\[(oir|oír|oler)\]\s*/i;
const Hecho = z.string().regex(/^(?!\[)\S|^\[(oir|oír|oler)\]\s*\S/i, "hecho vacío o etiqueta no válida (usa [oir] u [oler] seguido del texto)");

export const LocationSchema = z.object({
  id: Id,
  nombre: z.string(),
  tono: z.string(),
  hechos: z.array(Hecho).min(1),
  desc_base: z.string(),
  oscura: z.boolean().default(false),
  salidas: z.partialRecord(z.enum(DIRECTIONS), Salida).default({}),
  objetos: z.array(Id).default([]),
  npcs: z.array(Id).default([]),
  enemigos: z.array(Id).default([]),
  acciones: z.array(AccionSala).default([]),
  // Frases de tránsito al llegar: se muestran mientras la IA escribe la descripción, si tarda.
  // Escritas a mano: sin objetos ni salidas, solo sensaciones del camino.
  transito: z.array(z.string()).default([]),
  // Percepciones que dependen del estado (p. ej. con la lengua injertada se entiende a las paredes)
  percepciones: z.array(z.object({ sentido: Sentido, si: z.array(Cond).min(1), texto: z.string() })).default([]),
  al_entrar: z.array(Disparador).default([]), // se disparan una sola vez
  peligros: z.array(Peligro).default([]),
  cambios: z.record(Id, z.string()).default({}), // flag -> frase que se añade a la descripción
  tags: z.array(z.string()).default([]),
  lint_ignorar: z.array(z.string()).default([]),
  // Posición en el mapa: nivel (1 = el más alto) y casilla en la planta de ese nivel
  // (x crece hacia el este, y hacia el sur). La validación exige que cuadre con las salidas.
  mapa: z.object({ nivel: z.number().int().min(1), x: z.number().int().min(0), y: z.number().int().min(0), etiqueta: z.string().max(10) }).optional(),
}).transform((l) => {
  // Los hechos llegan limpios al narrador; los etiquetados quedan además como percepciones.
  const percepcion: Record<"oir" | "oler", string[]> = { oir: [], oler: [] };
  const hechos = l.hechos.map((h) => {
    const m = h.match(HECHO_TAG);
    if (!m) return h;
    const texto = h.slice(m[0].length);
    percepcion[m[1]!.toLowerCase().startsWith("ol") ? "oler" : "oir"].push(texto);
    return texto;
  });
  return { ...l, hechos, percepcion };
});

export const NpcSchema = z.object({
  id: Id,
  nombre: z.string(),
  alias: z.array(z.string()).min(1),
  arquetipo: z.string(),
  backstory: z.string(),
  tono: z.string(),
  idioma: z.string().default("español de la cuenca minera, con giros en asturiano"),
  limites: z.array(z.string()).default([]),
  confianza_inicial: z.number().int().default(0),
  sabe: z.array(z.object({ dato: z.string(), si: Conds })).default([]),
  acciones: z.array(z.object({ id: z.string().regex(/^dar:[a-z0-9_]+$/), si: Conds, texto: z.string().optional() })).default([]),
  se_niega_si: Conds,
  texto_negativa: z.string().default("No quiere hablar contigo."),
  lint_ignorar: z.array(z.string()).default([]),
  saludo_fijo: z.string(), // texto sin IA (IA falsa y fallback)
  oir: z.string().optional(),
  oler: z.string().optional(),
  respuestas_fijas: z.array(z.string()).min(1), // IA falsa y fallback
  // Rutina: lo que hace por su cuenta con el paso de los turnos, aunque no estés (guía §7b).
  // Cada paso ocurre una vez. «se_va» lo quita de su sala; su ausencia la cuentan los «cambios».
  rutina: z.array(z.object({ si: z.array(Cond).min(1), efectos: Effects, texto: z.string().optional(), se_va: z.boolean().default(false) })).default([]),
  desc_base: z.string(),
});

export const EnemySchema = z.object({
  id: Id,
  nombre: z.string(),
  alias: z.array(z.string()).min(1),
  vida: z.number().int().positive(),
  ataque: z.number().int().min(0),
  defensa: z.number().int().min(0),
  desc_base: z.string(),
  botin: z.array(Id).default([]), // aparece en la sala al morir
  al_morir: Effects,
  golpes: z.object({ jugador: z.array(z.string()).min(1), enemigo: z.array(z.string()).min(1), fallo: z.array(z.string()).min(1) }),
  inicio: z.string(),
  muerte: z.string(),
  // Combate con señales (guía §7b): antes de cada ataque el enemigo hace una señal fija y el jugador
  // responde. La semilla elige el patrón, no el daño. Sin patrones, el combate es el de siempre.
  patrones: z
    .array(z.object({ id: Id, senal: z.string(), responde: z.enum(["atacar", "esquivar", "cubrirse"]), acierto: z.string(), fallo: z.string(), dano: z.number().int().min(1) }))
    .default([]),
  oir: z.string().optional(),
  oler: z.string().optional(),
});

const Banda = z.object({ max: z.number().int(), estado: Id, texto: z.string(), sigue: z.boolean(), hostil: z.boolean().default(false) });

export const QuestSchema = z.object({
  titulo: z.string(),
  intro: z.string(),
  inicio: z.object({
    sala: Id,
    inventario: z.array(Id).default([]),
    equipo: z.partialRecord(z.enum(EQUIP_SLOTS), Id).default({}),
    vida: z.number().int().positive(),
    ataque: z.number().int().min(0),
    defensa: z.number().int().min(0),
    corrupcion: z.number().int().min(0).max(100).default(0),
  }),
  umbrales: z.array(z.object({ valor: z.number().int(), texto: z.string() })),
  injertar: z.object({ requiere: Conds, texto_sin_instrumento: z.string() }),
  grupo: z
    .object({
      id: Id,
      nombre: z.string(),
      alias: z.array(z.string()).min(1),
      sala: Id, // donde se produce el reencuentro
      bandas: z.array(Banda).min(1), // ordenadas por max; se elige la primera con corrupcion <= max
      recomprobar_al_injertar: z.boolean().default(true),
      ataque_hostil: z.number().int().min(0),
      texto_ataque_hostil: z.string(),
      atacar: z.object({ efectos: Effects, texto: z.string(), estado: Id }),
      desc: z.record(Id, z.string()), // estado -> descripción al examinar
    })
    .optional(),
  niveles: z.array(z.object({ nivel: z.number().int().min(1), nombre: z.string() })).default([]),
  // Voz con la que se narra un injerto según la corrupción ANTES de hacerlo: de la repulsión a la calma.
  voz_injerto: z.array(z.object({ desde: z.number().int().min(0).max(100), antes: z.string(), despues: z.string() })).default([]),
  // Percepciones globales que dependen del estado (p. ej. voces en las paredes con corrupción alta)
  ambiente: z.array(z.object({ sentido: Sentido, si: z.array(Cond).min(1), texto: z.string() })).default([]),
  // La luz como reloj (guía §7b): el objeto encendido dura unos turnos y vuelve a su estado apagado.
  luz: z
    .object({
      objeto: Id,
      apagada: Id,
      turnos: z.number().int().positive(),
      avisos: z.array(z.object({ quedan: z.number().int().positive(), texto: z.string() })).default([]),
      texto_apagada: z.string(),
    })
    .optional(),
  // Morir no acaba la partida: devuelve al refugio (guía §7b).
  refugio: z
    .object({
      sala: Id,
      texto: z.string(), // al despertar en el refugio
      corrupcion: z.number().int().min(0).default(5), // nunca cruza un umbral
      cadaver: Id, // objeto que queda donde caíste, con lo que se pierde
      pierde: z.array(z.enum(["herramienta", "arma", "consumible", "injerto", "pista", "material", "reliquia", "escenario"])).default(["consumible", "material"]),
      reponer: z.array(Id).default([]), // aparece en el refugio si no está en ningún sitio (p. ej. carburo)
      comer: z.object({ si: z.array(Cond).min(1), vida_max: z.number().int().positive(), tope: z.number().int().positive(), corrupcion: z.number().int().min(0), texto: z.string(), negativa: z.string() }).optional(),
    })
    .optional(),
  finales: z.array(z.object({ id: Id, tipo: z.enum(["victoria", "derrota", "neutral"]), si: z.array(Cond).min(1), texto: z.string() })).min(1),
});

// Reacciones: lo que responde el juego cuando el jugador prueba algo que no tiene
// mecánica. Solo texto: nunca cambian el estado. Las escritas a mano (reacciones.json)
// mandan sobre las generadas por el compilador (reacciones.generadas.json).
export const VERBOS_PRUEBA = ["usar", "atacar", "romper", "empujar", "tocar", "comer", "oler", "escuchar", "hablar", "cortar", "coger"] as const;
export const ReaccionSchema = z.object({
  verbo: z.enum(VERBOS_PRUEBA),
  obj: Id, // objeto, NPC o enemigo
  con: Id.optional(), // segundo objeto («usar pico con derrumbe»); sin él vale para cualquiera
  sala: Id.optional(),
  si: Conds,
  texto: z.string().min(1).max(400),
  origen: z.enum(["escrita", "generada"]).default("escrita"),
});

// Descripciones de sala compiladas: varias por sala y tramo de corrupción; la partida
// elige una con la semilla y no llama a la IA.
export const DescripcionSchema = z.object({
  sala: Id,
  tramo: z.union([z.literal(0), z.literal(25), z.literal(50), z.literal(75)]),
  textos: z.array(z.string().min(1).max(900)).min(1),
});

// Partidas de ejemplo que llegan a cada final. Un test genérico las juega en cada cambio.
// Comandos normales del jugador, más «@luchar X» (atacar hasta que acabe el combate) y «# comentario».
export const SolucionSchema = z.object({ final: Id, semilla: z.number().int(), comandos: z.array(z.string()).min(1) });

export const PackSchema = z.object({
  id: Id,
  version: z.string(),
  soluciones: z.array(SolucionSchema).default([]),
  reacciones: z.array(ReaccionSchema).default([]),
  descripciones: z.array(DescripcionSchema).default([]),
  quest: QuestSchema,
  items: z.array(ItemSchema),
  recipes: z.array(RecipeSchema),
  locations: z.array(LocationSchema),
  npcs: z.array(NpcSchema),
  enemies: z.array(EnemySchema),
});

export const SENSES = ["oir", "oler"] as const;
export type Sense = (typeof SENSES)[number];
export type PackInput = z.input<typeof PackSchema>;
export type PackData = z.output<typeof PackSchema>;
export type Item = z.output<typeof ItemSchema>;
export type Recipe = z.output<typeof RecipeSchema>;
export type Location = z.output<typeof LocationSchema>;
export type Npc = z.output<typeof NpcSchema>;
export type Enemy = z.output<typeof EnemySchema>;
export type Quest = z.output<typeof QuestSchema>;
export type Direction = (typeof DIRECTIONS)[number];
export type GraftSlot = (typeof GRAFT_SLOTS)[number];
export type EquipSlot = (typeof EQUIP_SLOTS)[number];
