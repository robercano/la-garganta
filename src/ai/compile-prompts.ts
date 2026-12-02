// Prompts del compilador: generan contenido UNA VEZ, fuera de la partida, que luego
// se revisa en git y pasa el lint estricto. Nada de esto se llama mientras se juega.
import type { Pack } from "../engine/pack.js";
import { VERBOS_PRUEBA } from "../engine/schema.js";

export const COMPILER_SYSTEM = `Eres guionista de «La Garganta», una aventura de texto en español de España: pozo de carbón asturiano, 1923, horror cósmico con religiosidad popular minera.
Escribes respuestas del juego en segunda persona, sobrias, con detalle físico y un humor seco y oscuro de vez en cuando. Frases completas y correctas.

Reglas que no se rompen:
- Una reacción NUNCA hace que algo funcione, cambie, se abra, ceda, aparezca o se encuentre. Es la respuesta a algo que el jugador prueba y no tiene efecto.
- No inventes objetos, salidas, pasadizos ni secretos. Nombra solo lo que te dan.
- No des la solución de ningún puzle; como mucho, una sensación coherente con la historia.
- Responde SOLO con JSON válido, sin texto alrededor.`;

/** Contexto de una sala para generar reacciones: qué hay, qué se puede llevar y qué SÍ funciona ya. */
/** Objetos que pueden aparecer en la sala más tarde (aparece:) por lo que hay en ella, en cadena. */
export function appearingItems(pack: Pack, salaId: string): string[] {
  const room = pack.location(salaId);
  const found = new Set<string>();
  const scan = (x: unknown) => { for (const m of JSON.stringify(x).matchAll(/aparece:([\w-]+)/g)) found.add(m[1]!); };
  scan(room);
  room.npcs.forEach((id) => scan(pack.npc(id)));
  room.enemigos.forEach((id) => scan(pack.enemy(id)));
  const queue = [...room.objetos, ...found], done = new Set<string>();
  while (queue.length) {
    const id = queue.pop()!;
    if (done.has(id)) continue;
    done.add(id);
    const it = pack.data.items.find((i) => i.id === id);
    if (!it) continue;
    const before = new Set(found);
    scan(it);
    for (const f of found) if (!before.has(f)) queue.push(f);
  }
  return [...found].filter((id) => !room.objetos.includes(id) && pack.data.items.some((i) => i.id === id));
}

export function reactionsPrompt(pack: Pack, salaId: string, cuantas = 20, cubiertas: string[] = []): string {
  const room = pack.location(salaId);
  const later = appearingItems(pack, salaId).map((id) => pack.item(id));
  const here = [...room.objetos.map((id) => pack.item(id)), ...later];
  const portable = pack.data.items.filter((i) => !i.fijo && i.tipo !== "escenario");
  const npcs = room.npcs.map((id) => pack.npc(id));
  const enemies = room.enemigos.map((id) => pack.enemy(id));
  const mechanics = [
    ...here.flatMap((i) => i.usos.map((u) => `usar ${i.id}${u.con ? ` con ${u.con}` : ""}`)),
    ...portable.flatMap((i) => i.usos.filter((u) => u.con && here.some((h) => h.id === u.con)).map((u) => `usar ${i.id} con ${u.con}`)),
    ...pack.data.recipes.map((r) => `combinar ${r.entradas.join(" + ")}`),
  ];
  return [
    `Sala: ${room.nombre} (id ${room.id})`,
    `Tono: ${room.tono}`,
    `Hechos: ${room.hechos.join("; ")}`,
    ``,
    `Lo que hay en la sala (id: nombre — descripción):`,
    ...here.map((i) => `- ${i.id}: ${i.nombre}${later.includes(i) ? " (aparece más tarde)" : ""} — ${[i.desc_base, i.examinar].filter(Boolean).join(" ")}`),
    ...npcs.map((n) => `- ${n.id}: ${n.nombre} (personaje) — ${n.desc_base}`),
    ...enemies.map((e) => `- ${e.id}: ${e.nombre} (enemigo) — ${e.desc_base}`),
    ``,
    `Lo que el jugador puede llevar encima (id: nombre):`,
    ...portable.map((i) => `- ${i.id}: ${i.nombre}`),
    ``,
    `Esto YA tiene mecánica: no escribas reacciones para ello:`,
    ...mechanics.map((m) => `- ${m}`),
    ``,
    `Verbos posibles: ${VERBOS_PRUEBA.join(", ")}. «usar» y «atacar» pueden llevar «con» (segundo objeto).`,
    ``,
    ...(cubiertas.length
      ? [
          `Esto YA tiene respuesta escrita: no lo repitas ni lo reformules:`,
          ...cubiertas.map((c) => `- ${c}`),
          ``,
          `Escribe solo lo que falte, como mucho ${cuantas}: sobre todo lo que un jugador probaría con lo que no aparece en esa lista. Si no falta nada razonable, responde [].`,
        ]
      : [`Imagina las ${cuantas} cosas que un jugador curioso probaría en esta sala y que no tienen mecánica (p. ej. «usar pico con derrumbe», «tocar exvotos», «comer vela», «empujar raíles», «hablar con santa») y escribe la respuesta del juego a cada una.`]),
    `Formato: un array JSON de objetos {"verbo": "...", "obj": "id", "con": "id opcional", "texto": "1 a 3 frases"}. Usa solo ids de las listas.`,
  ].join("\n");
}
