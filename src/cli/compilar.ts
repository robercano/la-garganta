// npm run compilar -- [--solo reacciones|descripciones] [--sala id] [--modelo X] [--pack dir]
// Genera con la IA, UNA VEZ, el contenido que en partida sale sin llamadas:
//   - reacciones.generadas.json: respuestas a cosas que se prueban sin mecánica
//   - descripciones.generadas.json: varias descripciones por sala y tramo de corrupción
// Todo pasa el lint estricto: lo que no lo pasa se descarta y se informa. Revisa el diff
// en git antes de darlo por bueno. Necesita ANTHROPIC_API_KEY.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { loadPackDir, readPackDir } from "./fsPack.js";
import { loadPack, type Pack } from "../engine/pack.js";
import { lintPack } from "../engine/lint.js";
import { ReaccionSchema, VERBOS_PRUEBA } from "../engine/schema.js";
import { ClaudeClient } from "../ai/claude.js";
import { COMPILER_SYSTEM, reactionsPrompt } from "../ai/compile-prompts.js";
import { NARRATOR_SYSTEM, roomPrompt, ENFOQUES } from "../ai/prompts.js";

const args = process.argv.slice(2);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const dir = opt("pack") ?? "packs/la-garganta";
const solo = opt("solo");
const onlyRoom = opt("sala");
const model = opt("modelo") ?? "claude-sonnet-5-5"; // compilar es poco frecuente: mejor calidad
const VARIANTES = Number(opt("variantes") ?? 3);
const TRAMOS = [0, 25, 50, 75] as const;

if (!process.env.ANTHROPIC_API_KEY) { console.error("Falta ANTHROPIC_API_KEY en el entorno."); process.exit(1); }
const client = new ClaudeClient({ apiKey: process.env.ANTHROPIC_API_KEY, model, timeoutMs: 60_000 });
const pack = loadPackDir(dir);
const rooms = pack.data.locations.filter((l) => !onlyRoom || l.id === onlyRoom);
const readJson = (f: string) => (existsSync(join(dir, f)) ? JSON.parse(readFileSync(join(dir, f), "utf8")) : []);

/** Lint de un fragmento: monta el pack con el contenido nuevo y devuelve los avisos que le afectan. */
function lintWith(extra: { reacciones?: unknown[]; descripciones?: unknown[] }, filtro: (w: string) => boolean): string[] {
  const raw = readPackDir(dir) as Record<string, unknown>;
  const p: Pack = loadPack({ ...raw, reacciones: extra.reacciones ?? [], descripciones: extra.descripciones ?? [] });
  return lintPack(p).filter((w) => filtro(w.donde)).map((w) => `[${w.regla}] ${w.donde}: ${w.mensaje}`);
}

if (solo !== "descripciones") {
  const keep = (readJson("reacciones.generadas.json") as { sala?: string }[]).filter((r) => onlyRoom && r.sala !== onlyRoom);
  const out: unknown[] = [...keep];
  for (const room of rooms) {
    process.stdout.write(`Reacciones de ${room.id}… `);
    const raw = await client.call({ tipo: "evento", systemFijo: COMPILER_SYSTEM, messages: [{ role: "user", content: reactionsPrompt(pack, room.id) }], maxTokens: 4000 });
    let list: unknown[] = [];
    try { list = JSON.parse(raw.slice(raw.indexOf("["), raw.lastIndexOf("]") + 1)); } catch { console.log("JSON inválido, se omite"); continue; }
    let ok = 0, bad = 0;
    for (const item of list) {
      const r = ReaccionSchema.safeParse({ ...(item as object), sala: room.id });
      if (!r.success || !VERBOS_PRUEBA.includes(r.data.verbo)) { bad++; continue; }
      const { origen: _o, si, ...rest } = r.data;
      const candidate = si.length ? { ...rest, si } : rest;
      try {
        const problems = lintWith({ reacciones: [{ ...candidate, origen: "generada" }] }, (w) => w.startsWith("reacción"));
        if (problems.length) { bad++; console.log(`\n  descartada: ${problems[0]}`); continue; }
      } catch { bad++; continue; } // referencias rotas
      out.push(candidate);
      ok++;
    }
    console.log(`${ok} válidas, ${bad} descartadas`);
  }
  writeFileSync(join(dir, "reacciones.generadas.json"), JSON.stringify(out, null, 2) + "\n");
}

if (solo !== "reacciones") {
  const keep = (readJson("descripciones.generadas.json") as { sala: string }[]).filter((d) => onlyRoom && d.sala !== onlyRoom);
  const out: unknown[] = [...keep];
  for (const room of rooms) for (const tramo of TRAMOS) {
    const textos: string[] = [];
    for (let v = 0; v < VARIANTES; v++) {
      const text = (await client.call({ tipo: "sala", systemFijo: NARRATOR_SYSTEM, messages: [{ role: "user", content: roomPrompt({ id: room.id, nombre: room.nombre, tono: room.tono, hechos: room.hechos, tramo, variante: v * 7 + tramo, transito: [] }) }], maxTokens: 400, temperature: 1 })).trim();
      const problems = lintWith({ descripciones: [{ sala: room.id, tramo, textos: [text] }] }, (w) => w.startsWith("descripción"));
      if (problems.length) { console.log(`  descartada ${room.id}/${tramo}: ${problems[0]}`); continue; }
      textos.push(text);
    }
    if (textos.length) out.push({ sala: room.id, tramo, textos });
    console.log(`Descripciones de ${room.id}, tramo ${tramo}: ${textos.length}/${VARIANTES} (enfoques: ${ENFOQUES.length})`);
  }
  writeFileSync(join(dir, "descripciones.generadas.json"), JSON.stringify(out, null, 2) + "\n");
}

const s = client.log.summary();
console.log(`\nLlamadas: ${s.llamadas}, tokens entrada ${s.tokens.entrada}, salida ${s.tokens.salida}. Coste: ${s.coste_usd === null ? "sin precio configurado" : `$${s.coste_usd.toFixed(4)}`}`);
console.log("Revisa el diff (git diff packs/) antes de hacer commit.");
