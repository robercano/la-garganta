// npm run compilar -- [--solo reacciones|descripciones] [--sala id] [--forzar] [--modelo X] [--pack dir]
// Genera con la IA, UNA VEZ, el contenido que en partida sale sin llamadas:
//   - reacciones.generadas.json: respuestas a cosas que se prueban sin mecánica
//   - descripciones.generadas.json: varias descripciones por sala y tramo de corrupción
// Todo pasa el lint estricto: lo que no lo pasa se descarta y se informa. Revisa el diff
// en git antes de darlo por bueno. Necesita ANTHROPIC_API_KEY.
// Es incremental (ver compile-plan.ts): solo pide a la IA lo nuevo o lo que cambió.
// --forzar regenera desde cero (todo, o la sala de --sala). --plan dice qué pediría, sin llamar a la IA.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { loadPackDir, readPackDir } from "./fsPack.js";
import { loadPack, type Pack } from "../engine/pack.js";
import { lintPack } from "../engine/lint.js";
import { ReaccionSchema, VERBOS_PRUEBA } from "../engine/schema.js";
import { ClaudeClient } from "../ai/claude.js";
import { COMPILER_SYSTEM, reactionsPrompt } from "../ai/compile-prompts.js";
import { NARRATOR_SYSTEM, roomPrompt, ENFOQUES } from "../ai/prompts.js";
import { TRAMOS, emptyState, planReactions, reactionSig, descriptionSig, reactionKey, type CompileState, type GenReaccion } from "../ai/compile-plan.js";

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const dir = opt("pack") ?? "packs/la-garganta";
const solo = opt("solo");
const onlyRoom = opt("sala");
const model = opt("modelo") ?? "claude-sonnet-5-5"; // compilar es poco frecuente: mejor calidad
const VARIANTES = Number(opt("variantes") ?? 3);
const forzar = args.includes("--forzar");
// Sonnet 5.5 piensa antes de escribir y no se puede apagar: lo que piensa cuenta en max_tokens.
// Sin este margen, la respuesta se corta antes del texto (stop_reason: max_tokens, respuesta vacía).
const THINKING_ROOM = 8000;
const soloPlan = args.includes("--plan");

if (!process.env.ANTHROPIC_API_KEY && !soloPlan) { console.error("Falta ANTHROPIC_API_KEY en el entorno."); process.exit(1); }
const client = new ClaudeClient({ apiKey: process.env.ANTHROPIC_API_KEY ?? "", model, timeoutMs: 60_000 });
const pack = loadPackDir(dir);
const rooms = pack.data.locations.filter((l) => !onlyRoom || l.id === onlyRoom);
const readJson = (f: string, empty: unknown = []) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), "utf8")) : empty);
const STATE_FILE = "compilacion.json";
const state: CompileState = readJson(STATE_FILE, emptyState()) as CompileState;
if (soloPlan) {
  const plan = planReactions(pack, state, readJson("reacciones.generadas.json") as GenReaccion[], rooms.map((r) => r.id), forzar);
  console.log(`Reacciones: ${plan.conservar.length} se conservan, ${plan.descartadas.length} se retiran.`);
  for (const g of plan.generar) console.log(`  pedir a la IA: ${g.sala} (ya cubiertas: ${g.cubiertas.length})`);
  const descs = readJson("descripciones.generadas.json") as { sala: string; tramo: number }[];
  for (const room of rooms) for (const tramo of TRAMOS) {
    const has = descs.some((d) => d.sala === room.id && d.tramo === tramo);
    if (forzar || !has || state.descripciones[`${room.id}:${tramo}`] !== descriptionSig(pack, room.id, tramo, VARIANTES)) console.log(`  describir: ${room.id}, tramo ${tramo}`);
  }
  process.exit(0);
}
/** Una llamada con un reintento. Si falla dos veces, devuelve null y se sigue con lo siguiente. */
async function ask(what: string, input: Parameters<typeof client.call>[0]): Promise<string | null> {
  for (let i = 1; i <= 2; i++) {
    try { return await client.call(input); }
    catch (e) { console.log(`\n  ${what}: ${e instanceof Error ? e.message : e}${i === 1 ? " (reintento)" : " (se omite; se reintentará en la próxima compilación)"}`); }
  }
  return null;
}
const saveState = () => writeFileSync(join(dir, STATE_FILE), JSON.stringify(state, null, 2) + "\n");

/** Lint de un fragmento: monta el pack con el contenido nuevo y devuelve los avisos que le afectan. */
function lintWith(extra: { reacciones?: unknown[]; descripciones?: unknown[] }, filtro: (w: string) => boolean): string[] {
  const raw = readPackDir(dir) as Record<string, unknown>;
  const p: Pack = loadPack({ ...raw, reacciones: extra.reacciones ?? [], descripciones: extra.descripciones ?? [] });
  return lintPack(p).filter((w) => filtro(w.donde)).map((w) => `[${w.regla}] ${w.donde}: ${w.mensaje}`);
}

if (solo !== "descripciones") {
  const plan = planReactions(pack, state, readJson("reacciones.generadas.json") as GenReaccion[], rooms.map((r) => r.id), forzar);
  for (const r of plan.descartadas) console.log(`  retirada (su objeto o su sala cambió): ${r.sala ?? "?"} · ${reactionKey(r)}`);
  const out: GenReaccion[] = [...plan.conservar];
  const writeReactions = () => { writeFileSync(join(dir, "reacciones.generadas.json"), JSON.stringify(out, null, 2) + "\n"); saveState(); };
  if (!plan.generar.length) console.log("Reacciones: nada nuevo que generar.");
  for (const { sala, cubiertas } of plan.generar) {
    process.stdout.write(`Reacciones de ${sala}${cubiertas.length ? ` (ya cubiertas: ${cubiertas.length})` : ""}… `);
    const prompt = reactionsPrompt(pack, sala, cubiertas.length ? 10 : 20, cubiertas);
    const raw = await ask(`reacciones de ${sala}`, { tipo: "evento", systemFijo: COMPILER_SYSTEM, messages: [{ role: "user", content: prompt }], maxTokens: THINKING_ROOM + 4000 });
    if (raw === null) continue;
    let list: unknown[] = [];
    try { list = JSON.parse(raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1)); } catch { console.log("JSON inválido, se omite (se reintentará la próxima vez)"); continue; }
    const seen = new Set(out.filter((r) => r.sala === sala).map(reactionKey).concat(cubiertas));
    let ok = 0, bad = 0;
    for (const item of list) {
      const r = ReaccionSchema.safeParse({ ...(item as object), sala });
      if (!r.success || !VERBOS_PRUEBA.includes(r.data.verbo) || seen.has(reactionKey(r.data))) { bad++; continue; }
      const { origen: _o, si, ...rest } = r.data;
      const candidate: GenReaccion = si.length ? { ...rest, si } : rest;
      try {
        const problems = lintWith({ reacciones: [{ ...candidate, origen: "generada" }] }, (w) => w.startsWith("reacción"));
        if (problems.length) { bad++; console.log(`\n  descartada: ${problems[0]}`); continue; }
      } catch { bad++; continue; } // referencias rotas
      seen.add(reactionKey(candidate));
      out.push(candidate);
      ok++;
    }
    state.reacciones[sala] = reactionSig(pack, sala);
    console.log(`${ok} nuevas, ${bad} descartadas`);
    writeReactions(); // se guarda sala a sala: si algo falla después, lo hecho no se pierde
  }
  for (const id of Object.keys(state.reacciones)) if (!pack.data.locations.some((l) => l.id === id)) delete state.reacciones[id];
  writeReactions();
}

if (solo !== "reacciones") {
  const exists = (sala: string) => pack.data.locations.some((l) => l.id === sala);
  const out = (readJson("descripciones.generadas.json") as { sala: string; tramo: number }[]).filter((d) => exists(d.sala));
  let nothing = true;
  const order = (id: string) => pack.data.locations.findIndex((l) => l.id === id);
  const writeDescriptions = () => {
    out.sort((a, b) => order(a.sala) - order(b.sala) || a.tramo - b.tramo);
    writeFileSync(join(dir, "descripciones.generadas.json"), JSON.stringify(out, null, 2) + "\n");
    saveState();
  };
  for (const room of rooms) for (const tramo of TRAMOS) {
    const key = `${room.id}:${tramo}`, sig = descriptionSig(pack, room.id, tramo, VARIANTES);
    const current = out.findIndex((d) => d.sala === room.id && d.tramo === tramo);
    if (!forzar && current >= 0 && state.descripciones[key] === sig) continue; // sin cambios
    nothing = false;
    const textos: string[] = [];
    for (let v = 0; v < VARIANTES; v++) {
      const answer = await ask(`descripción ${room.id}/${tramo}`, { tipo: "sala", systemFijo: NARRATOR_SYSTEM, messages: [{ role: "user", content: roomPrompt({ id: room.id, nombre: room.nombre, tono: room.tono, hechos: room.hechos, tramo, variante: v * 7 + tramo, transito: [] }) }], maxTokens: THINKING_ROOM + 600, temperature: 1 });
      if (answer === null) continue;
      const text = answer.trim();
      const problems = lintWith({ descripciones: [{ sala: room.id, tramo, textos: [text] }] }, (w) => w.startsWith("descripción"));
      if (problems.length) { console.log(`  descartada ${room.id}/${tramo}: ${problems[0]}`); continue; }
      textos.push(text);
    }
    if (!textos.length) { console.log(`Descripciones de ${room.id}, tramo ${tramo}: ninguna válida, se deja la anterior`); continue; }
    if (current >= 0) out.splice(current, 1);
    out.push({ sala: room.id, tramo, textos } as { sala: string; tramo: number });
    state.descripciones[key] = sig;
    writeDescriptions();
    console.log(`Descripciones de ${room.id}, tramo ${tramo}: ${textos.length}/${VARIANTES} (enfoques: ${ENFOQUES.length})`);
  }
  if (nothing) console.log("Descripciones: nada nuevo que generar.");
  for (const k of Object.keys(state.descripciones)) if (!exists(k.split(":")[0]!)) delete state.descripciones[k];
  writeDescriptions();
}

const s = client.log.summary();
console.log(`\nLlamadas: ${s.llamadas}, tokens entrada ${s.tokens.entrada}, salida ${s.tokens.salida}. Coste: ${s.coste_usd === null ? "sin precio configurado" : `$${s.coste_usd.toFixed(4)}`}`);
console.log("Revisa el diff (git diff packs/) antes de hacer commit.");
