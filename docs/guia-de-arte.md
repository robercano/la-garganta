# Guía de estilo de arte

Cómo se dibujan y animan las salas. La referencia viva es la galería de las seis salas: [`docs/arte/salas.html`](arte/salas.html) (ábrela en el navegador; la primera prueba, solo de la capilla, está en [`docs/arte/hornacina.html`](arte/hornacina.html)). Si algo de esta guía choca con esa prueba, manda la guía y se corrige la prueba.

Decidido el 10 dic 2026, tras probar la capilla de Santa Bárbara: arte **dibujado por código**, sin imágenes ni IA de imágenes.

## 1. Principios

1. **El arte se hace una vez, fuera de la partida.** Nada de generar imágenes en cada sesión: 0 € por partida y unos pocos KB por sala.
2. **El arte lee el estado, nunca lo escribe.** Solo recibe la sala, la corrupción y los flags que necesite para dibujar.
3. **El pack es la fuente de verdad, también para la imagen.** Lo que se dibuja con protagonismo existe en el pack (hecho de sala, `escenario` u objeto). Si el dibujo muestra algo nuevo, se añade su ficha al pack: el jugador intentará mirar lo que ve. Es la misma regla de «cada sustantivo es una promesa» de la guía de diseño.
4. **A oscuras la sala apenas se adivina.** Sin luz, se dibuja solo la forma de la roca y lo fijo, casi negro (índices 1 y 2), con una bruma lenta encima y el rótulo «Está oscuro. No ves nada.» abajo. Nada que se pueda coger, ningún personaje ni nada oculto: eso llega con la luz. Un recuadro negro y quieto parece un error.
5. **La imagen no delata secretos.** Lo que tiene `visible_si` (la grieta que solo ve el ojo, un hueco tras un derrumbe) solo se dibuja cuando se cumple su condición. Tampoco se dibujan pistas que el texto aún no ha dado.
6. **La caída se cuenta con la imagen, no con números.** La corrupción cambia paleta y detalles; nunca aparece una cifra en la escena.
7. **Simple antes que bonito.** Si un efecto necesita más de unas decenas de líneas, sobra.

## 2. Formato técnico

- **Lienzo:** 320×200 píxeles, un `<canvas>` escalado con `image-rendering: pixelated`. Píxel cuadrado; ancho máximo en pantalla 640 px (×2 exacto).
- **Color:** 16 colores indexados. Se dibuja en un búfer de índices (`Uint8Array`) y se pasa a RGBA con la paleta en cada fotograma; así el ciclo de paleta sale gratis.
- **Sin imágenes ni librerías:** formas, mapas de píxeles en texto (`'.##.'`) y ruido. Cada sala pesa unos 20 KB.
- **Capas:** una escena estática que se construye al entrar o al cambiar de umbral, y encima los sprites de cada fotograma.
- **Fotogramas:** unos 30 por segundo como máximo. Con `prefers-reduced-motion` se pinta un solo fotograma fijo.
- **Accesibilidad:** el canvas lleva un `aria-label` que describe la escena con las palabras del pack.

## 3. Paleta

Paleta propia de 16 colores con espíritu EGA, no la EGA literal (sería demasiado chillona). Cada índice tiene un papel fijo en todas las salas, para que el estilo sea coherente y la corrupción funcione igual en todas:

| Índice | Papel | Base |
|---|---|---|
| 0 | negro, oscuridad total | `#000000` |
| 1–5 | roca, de la sombra a la luz (1 casi negro, 5 roca iluminada y madera) | `#110a06` `#23160c` `#3b2614` `#5c3c1e` `#86592b` |
| 6–7 | cera, tela, hueso: claro medio y brillo | `#c7a46a` `#eedcae` |
| 8 | rojo sagrado: mantos, sangre | `#7a1d16` |
| 9 | oro, latón, adornos | `#b98a2e` |
| 10–12 | llama, en ciclo | `#d8541e` `#f2a33c` `#ffe7a0` |
| 13 | frío oscuro: agua, vaho, cristal | `#16242c` |
| 14 | **el color de lo de abajo**: reflejos de agua, la gota, lo que brilla sin luz | `#5f8c99` |
| 15 | piel | `#c48b63` |

El índice 14 es el hilo visual de la entidad: todo lo que viene de abajo (agua, inscripciones que brillan, ojos ajenos) usa ese color.

## 4. Luz

- La única luz es de llama (velas, candil, lámpara de carburo). Se calcula una vez por sala sumando las fuentes y se convierte en roca con **tramado Bayer 4×4** sobre los índices 1–5. Lejos de la luz, la roca cae a 0.
- **Viñeta irregular:** fuera de una elipse con borde ruidoso todo es negro. Es la boca de la galería y da la claustrofobia.
- La textura de la roca sale de ruido suave a bloques, no de puntos sueltos: grano grueso, no nieve.
- Los objetos claros (cera, tela) también se oscurecen según la luz que les llega.

## 5. Animación

Mínima y siempre por una de estas dos vías:

1. **Ciclo de paleta:** las llamas rotan los índices 10–12 a intervalos irregulares (cada vela empieza en una fase distinta); la luz parpadea modulando los índices 3–7; el latido (desde 50) tiñe 6, 8 y 14.
2. **Sprites pequeños, como mucho 3 o 4 por sala:** una gota, polvo en la luz, un personaje que se mueve un píxel (el capataz cabecea al rezar), vaho. Nada de animación de personajes completa.

## 6. Composición

- Un sujeto central iluminado (la Santa, la laguna, la sima) y todo lo demás hundiéndose en la oscuridad.
- Las salidas se ven donde el pack las pone (escalera que sube, pozo que baja) para que el dibujo no contradiga el mapa.
- Los NPC se dibujan de espaldas o en silueta con luz de borde; la cara solo se muestra cuando cuenta algo (el capataz se vuelve a mirarte a corrupción 75).
- Las figuras humanas en primer plano miden unos 28–30 px de alto; las imágenes religiosas, unos 50. Por debajo de eso ya no se leen.
- Iconografía minera y de religiosidad popular asturiana real (Santa Bárbara con su torre de tres ventanas, exvotos de cera, rosario de azabache), deformada lo justo para que inquiete.

## 7. Corrupción

La escena cambia en los mismos umbrales que el juego. Cada umbral tiene un juego de colores que sustituye índices concretos de la paleta base, y unos pocos detalles añadidos:

| Umbral | Paleta | Detalles (ejemplo de la capilla) |
|---|---|---|
| 0 | cálida | escena base |
| 25 | algo más fría y apagada | la Santa llora negro |
| 50 | la roca enrojece; latido en la paleta | las inscripciones brillan en el índice 14; los exvotos laten |
| 75 | sombras granates, la cera parece carne | el capataz te mira; algo asoma del pozo |
| 100 | velas pálidas verdosas, todo carne | otro ojo en la Santa; el capataz ya no está |

Lo que cambie en el dibujo por la corrupción tiene que estar respaldado en el pack (percepciones, `quest.ambiente`, estados de NPC). Si no lo está, se añade al pack o no se dibuja.

## 8. Cómo hacer una sala nueva

1. Lee la sala en `packs/*/locations.json` (hechos, `desc_base`, objetos, salidas, percepciones) y sus objetos en `items.json`.
2. Haz una lista de lo que se dibuja y comprueba que cada cosa tiene ficha en el pack (principio 3).
3. Parte de la capilla: cambia luces, geometría y sprites, no el motor de dibujo ni la paleta base.
4. Revisa los cinco umbrales con el selector.
5. Que la sala se lea en un móvil a 360 px de ancho.

## Dónde está el código

- `web/arte/salas.js`: el dibujo de las seis salas (una función `build` para la escena estática y otra `draw` para los sprites de cada fotograma) y el bucle de animación. Registro por id de sala del pack.
- `web/arte/vista.ts`: lo único que el arte sabe del estado (sala, umbral, luz, lámpara, ojo, objetos que siguen en la sala, cuélebre, hueco, capataz, cuadrilla). Solo lee; tiene test en `test/arte.test.ts`.
- `docs/arte/salas.html`: galería para revisar cada sala con selectores de corrupción y de estado, sin jugar. Al cambiar una sala, cámbiala también aquí.
- El botón «img» de la web oculta la ilustración (se recuerda en el navegador).
