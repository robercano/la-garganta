import { describe, it, expect } from "vitest";
import { loadPack } from "../src/engine/pack.js";
import { readPackDir } from "../src/cli/fsPack.js";
import { emptyState, planReactions, reactionSig, descriptionSig, reactionKey, type CompileState, type GenReaccion } from "../src/ai/compile-plan.js";
import { reactionsPrompt, appearingItems } from "../src/ai/compile-prompts.js";

const raw = () => structuredClone(readPackDir("packs/la-garganta")) as Record<string, any>;
const base = loadPack(raw());
const rooms = base.data.locations.map((l) => l.id);
const generated: GenReaccion[] = base.data.reacciones.filter((r) => r.origen === "generada").map(({ origen: _o, ...r }) => r);
const upToDate = (): CompileState => ({ ...emptyState(), reacciones: Object.fromEntries(rooms.map((s) => [s, reactionSig(base, s)])) });

describe("compilación incremental", () => {
  it("sin compilación previa, se genera todo y se retira lo que no tiene huella", () => {
    const plan = planReactions(base, emptyState(), generated, rooms);
    expect(plan.generar.map((g) => g.sala)).toEqual(rooms);
    expect(plan.conservar).toEqual([]); // sin huella no se sabe con qué se generaron: se rehacen todas
    expect(plan.descartadas).toHaveLength(generated.length);
  });

  it("si nada cambió, no se llama a la IA y se conserva todo", () => {
    const plan = planReactions(base, upToDate(), generated, rooms);
    expect(plan.generar).toEqual([]);
    expect(plan.conservar).toHaveLength(generated.length);
  });

  it("si cambia un objeto, se retiran sus reacciones y se pide solo lo que falta", () => {
    const d = raw();
    const veta = d.items.find((i: any) => i.id === "veta");
    veta.examinar = (veta.examinar ?? "") + " Hay una bota asomando.";
    const changed = loadPack(d);
    const plan = planReactions(changed, upToDate(), generated, rooms);
    const retiradas = plan.descartadas.map(reactionKey);
    expect(retiradas.length).toBeGreaterThan(0);
    expect(plan.descartadas.every((r) => r.obj === "veta" || r.con === "veta")).toBe(true);
    const salas = plan.generar.map((g) => g.sala);
    expect(salas).toEqual([...new Set(plan.descartadas.map((r) => r.sala!))]);
    const g = plan.generar[0]!;
    expect(g.cubiertas.length).toBeGreaterThan(0);
    expect(g.cubiertas.some((c) => retiradas.includes(c))).toBe(false);
    expect(reactionsPrompt(changed, g.sala, 10, g.cubiertas)).toContain("Escribe solo lo que falte");
  });

  it("un objeto nuevo en una sala la regenera sin retirar nada", () => {
    const d = raw();
    d.items.push({ id: "botijo", nombre: "botijo", desc_base: "Un botijo.", alias: ["botijo"], tipo: "escenario", fijo: true });
    d.locations.find((l: any) => l.id === "frente_trabajo").objetos.push("botijo");
    const plan = planReactions(loadPack(d), upToDate(), generated, rooms);
    expect(plan.descartadas).toEqual([]);
    expect(plan.generar.map((g) => g.sala)).toContain("frente_trabajo");
  });

  it("--sala solo toca esa sala y --forzar la rehace entera", () => {
    const plan = planReactions(base, upToDate(), generated, ["tunel_servicio"], true);
    expect(plan.generar).toEqual([{ sala: "tunel_servicio", cubiertas: expect.any(Array) }]);
    expect(plan.descartadas.every((r) => r.sala === "tunel_servicio")).toBe(true);
    expect(plan.conservar.some((r) => r.sala === "tunel_servicio")).toBe(false);
    expect(plan.conservar.length + plan.descartadas.length).toBe(generated.length);
  });

  it("la huella de una descripción cambia solo con los hechos de su sala", () => {
    const d = raw();
    d.locations.find((l: any) => l.id === "pozo_inundado").hechos.push("Huele a azufre.");
    const changed = loadPack(d);
    expect(descriptionSig(changed, "pozo_inundado", 0, 3)).not.toBe(descriptionSig(base, "pozo_inundado", 0, 3));
    expect(descriptionSig(changed, "galerias_viejas", 0, 3)).toBe(descriptionSig(base, "galerias_viejas", 0, 3));
  });

  it("lo que aparece más tarde en una sala (el cuerpo del cuélebre) entra en su prompt", () => {
    expect(appearingItems(base, "pozo_inundado")).toContain("cuerpo_cuelebre");
    expect(reactionsPrompt(base, "pozo_inundado")).toMatch(/cuerpo_cuelebre: .*\(aparece más tarde\)/);
    expect(appearingItems(base, "frente_trabajo")).not.toContain("cuerpo_cuelebre");
  });
});
