import { describe, it, expect } from "vitest";
import { loadPack } from "../src/engine/pack.js";
import { readPackDir } from "../src/cli/fsPack.js";
import { initialState } from "../src/engine/state.js";
import { vistaArte } from "../web/arte/vista.js";

const pack = loadPack(readPackDir("packs/la-garganta"));

describe("arte de sala: lo que se dibuja sale del estado", () => {
  it("al empezar, el frente está a oscuras: no se dibuja nada", () => {
    const v = vistaArte(initialState(pack, 1), pack);
    expect(v.sala).toBe("frente_trabajo");
    expect(v.luz).toBe(false);
    expect(v.lampara).toBe(false);
    expect(v.objetos).toContain("pico");
  });

  it("con la lámpara encendida se ve y se dibuja el candil; lo que coges desaparece", () => {
    const s = initialState(pack, 1);
    s.inventario.push("lampara_encendida", "pico");
    s.salas["frente_trabajo"]!.objetos = s.salas["frente_trabajo"]!.objetos.filter((o) => o !== "pico");
    const v = vistaArte(s, pack);
    expect(v.luz && v.lampara).toBe(true);
    expect(v.ojoOscuras).toBe(false);
    expect(v.objetos).not.toContain("pico");
  });

  it("el umbral de corrupción y el cuélebre muerto llegan al dibujo", () => {
    const s = initialState(pack, 1);
    s.sala = "pozo_inundado";
    s.corrupcion = 60;
    s.enemigos["cuelebre"] = { vida: 0, vivo: false };
    const v = vistaArte(s, pack);
    expect(v.nivel).toBe(50);
    expect(v.cue).toBe(2);
  });
});
