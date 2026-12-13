import { describe, expect, it } from "vitest";
import { readPackDir } from "../src/cli/fsPack.js";
import { loadPack } from "../src/engine/pack.js";
import { lintPack } from "../src/engine/lint.js";

const raw = () => readPackDir("packs/la-garganta") as any;
const rules = (r: any) => lintPack(loadPack(r)).map((w) => w.regla);

describe("lint de diseño", () => {
  it("el pack real no tiene avisos", () => expect(rules(raw())).toEqual([]));

  it("sonido u olor sin etiqueta", () => {
    const r = raw();
    r.locations[0].hechos.push("a lo lejos se oye un martillo");
    expect(rules(r)).toContain("sentido-sin-etiqueta");
  });
  it("pieza injertable a la vista", () => {
    const r = raw();
    r.locations.find((l: any) => l.id === "galerias_viejas").objetos.push("ojo_topo");
    expect(rules(r)).toContain("injerto-a-la-vista");
  });
  it("dar un objeto sin decirlo", () => {
    const r = raw();
    r.items.find((i: any) => i.id === "cadaver_topo").usos[0].efectos = ["dar:ojo_topo"];
    expect(rules(r)).toContain("dar-en-silencio");
  });
  it("alias que faltan según la descripción", () => {
    const r = raw();
    const c = r.items.find((i: any) => i.id === "carburo");
    c.alias = ["carburo", "bote"];
    expect(rules(r)).toContain("alias-incompleto");
  });
  it("fijo sin motivo", () => {
    const r = raw();
    delete r.items.find((i: any) => i.id === "lampara_xuan").al_coger;
    expect(rules(r)).toContain("fijo-sin-razon");
  });
  it("poder que nadie comprueba", () => {
    const r = raw();
    r.items.find((i: any) => i.id === "lengua_guestia").poderes = ["entender", "volar"];
    expect(rules(r)).toContain("poder-sin-uso");
  });
  it("injerto sin núcleo neutro", () => {
    const r = raw();
    const o = r.items.find((i: any) => i.id === "ojo_topo");
    delete o.injerto_nucleo;
    o.texto_injerto = "Te injertas el ojo.";
    expect(rules(r)).toContain("injerto-sin-nucleo");
  });
  it("lo que aparece no se nombra en el texto", () => {
    const r = raw();
    r.items.find((i: any) => i.id === "piel_entidad").nombre = "la piel de Aquello";
    expect(rules(r)).toContain("aparece-sin-nombre");
  });
  it("NPC que suelta un dato sin condición", () => {
    const r = raw();
    r.npcs[0].sabe[0].si = [];
    expect(rules(r)).toContain("npc-sin-reticencia");
  });
  it("objeto inicial que la intro no cuenta y receta que no nombra lo que usa", () => {
    const r = raw();
    r.quest.intro = "Se va la luz.";
    r.recipes[1].texto = "Echas un chorro de agua y la llama prende.";
    const rs = rules(r);
    expect(rs).toContain("inicio-sin-contar");
    expect(rs).toContain("receta-sin-nombrar");
  });
  it("sala sin frases de tránsito", () => {
    const r = raw();
    r.locations[0].transito = ["solo una"];
    expect(rules(r)).toContain("sala-sin-transito");
  });
  it("estado de un objeto que no reacciona a un ingrediente de su receta", () => {
    const r = raw();
    r.items.find((i: any) => i.id === "lampara_vacia").usos = r.items.find((i: any) => i.id === "lampara_vacia").usos.filter((u: any) => u.con !== "cantimplora");
    expect(rules(r)).toContain("estado-sin-pista");
  });
  it("contenido compilado que promete efectos o nombra lo que no está", () => {
    const r = raw();
    r.reacciones = [...(r.reacciones ?? []), { verbo: "empujar", obj: "derrumbe_tunel", sala: "tunel_servicio", texto: "El derrumbe cede y se abre un hueco.", origen: "generada" }];
    r.descripciones = [{ sala: "tunel_servicio", tramo: 0, textos: ["Raíles oxidados y la imagen de Santa Bárbara al fondo."] }];
    const rs = rules(r);
    expect(rs).toContain("contenido-promete");
    expect(rs).toContain("contenido-nombra-ausente");
  });
  it("«no cede» no es una promesa", () => {
    const r = raw();
    r.reacciones = [{ verbo: "empujar", obj: "derrumbe_tunel", sala: "tunel_servicio", texto: "Empujas y el derrumbe no cede.", origen: "generada" }];
    expect(rules(r)).toEqual([]);
  });
  it("lint_ignorar acepta un caso a sabiendas", () => {
    const r = raw();
    const l = r.locations[0];
    l.hechos.push("a lo lejos se oye un martillo");
    l.lint_ignorar = ["sentido-sin-etiqueta"];
    expect(rules(r)).toEqual([]);
  });
  it("peligro sin indicio a la vista", () => {
    const r = raw();
    const rocas = r.items.find((i: any) => i.id === "rocas_sueltas");
    rocas.listar = false;
    rocas.alias = ["rocas", "lajas"]; // «bajada» sí sale en los hechos del túnel
    expect(rules(r)).toContain("peligro-sin-indicio");
  });
  it("un descuido que mata con la vida llena", () => {
    const r = raw();
    r.locations.find((l: any) => l.id === "tunel_servicio").peligros[0].efectos_descuido = ["vida-12"];
    expect(rules(r)).toContain("peligro-mortal");
  });
  it("tesoro sin indicio", () => {
    const r = raw();
    delete r.items.find((i: any) => i.id === "exvotos").examinar;
    expect(rules(r)).toContain("tesoro-sin-indicio");
  });
  it("luz que se agota sin refugio que la reponga", () => {
    const r = raw();
    r.quest.refugio.reponer = [];
    expect(rules(r)).toContain("luz-sin-reserva");
  });
  it("un NPC que puede irse no queda escrito en la sala", () => {
    const r = raw();
    r.locations.find((l: any) => l.id === "hornacina").hechos.push("el capataz Baldomero reza de rodillas");
    expect(rules(r)).toContain("npc-escrito-en-sala");
  });
});
