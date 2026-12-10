import type { VistaArte } from "./vista.js";
export interface Arte {
  set(v: VistaArte): void;
  visible(on: boolean): void;
}
export function crearArte(canvas: HTMLCanvasElement): Arte;
