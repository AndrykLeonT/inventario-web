# Diseño: animaciones y transformaciones posibles

Basado en los documentos «14. Transformaciones» y «17. Transiciones y animaciones» (Aplicaciones Web II). Es una propuesta: **nada de esto está implementado**.

Cómo leerlo: cada punto tiene varias alternativas. ⭐ marca la recomendada. Al final hay tres paquetes completos y una hoja para anotar tu elección.

**Costo para el rendimiento**

| Nivel | Qué anima | Efecto |
|---|---|---|
| Muy bajo | `transform`, `opacity` | No recalcula la página |
| Bajo | color, borde, sombra | Vuelve a pintar el elemento |
| Medio | alto, ancho, `grid-template-rows` | Recalcula posiciones; usar solo en piezas pequeñas |

---

## 1. Diálogos (confirmar, eliminar, asignar)

| Opción | Cómo se ve | Duración | Costo |
|---|---|---|---|
| ⭐ A. Crecer | El fondo se oscurece y el cuadro pasa de 96 % a 100 % mientras aparece | 180 ms | Muy bajo |
| B. Bajar | El cuadro cae unos 16 px desde arriba | 200 ms | Muy bajo |
| C. Solo desvanecer | Aparece sin moverse; la más sobria | 150 ms | Muy bajo |
| D. Rebote | Crece, se pasa un poco y regresa (`cubic-bezier(.34,1.56,.64,1)`) | 260 ms | Muy bajo |

D llama la atención; en un diálogo de eliminar puede sentirse fuera de tono. El centrado actual usa `translate`, así que la animación debe usar la propiedad `scale` suelta para no pisarlo.

## 2. Avisos («Cambios guardados»)

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Deslizar desde la derecha | Entra desde el borde y sale desvaneciéndose | Muy bajo |
| B. Bajar desde el encabezado | Cae bajo la barra superior | Muy bajo |
| C. Solo desvanecer | Discreta | Muy bajo |
| D. Con barra de tiempo | Deslizar, más una línea que se vacía hasta que se cierra (`scaleX`) | Muy bajo |

D es la más informativa, pero solo sirve en los avisos que se cierran solos.

## 3. Botones

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Color suave y hundimiento | El color cambia en 150 ms y al pulsar se encoge a 98 % | Bajo |
| B. Solo color suave | Lo mínimo | Bajo |
| C. Elevación | Sube 1 px y gana sombra al pasar el puntero | Bajo |
| D. Brillo que cruza | Una franja clara atraviesa el botón | Muy bajo |

D cansa en una herramienta de uso diario.

## 4. Gráficas del panel

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Crecer en cascada | Cada barra crece desde la izquierda, 80 ms después de la anterior | Muy bajo |
| B. Crecer a la vez | Todas juntas | Muy bajo |
| C. Aparecer | Se desvanecen sin crecer | Muy bajo |
| D. Números que cuentan | Las cifras suben de 0 al total (con código, no solo CSS) | Bajo |

```css
.barra { transform-origin: left; animation: crecer .6s ease-out both; }
@keyframes crecer { from { transform: scaleX(0); } }
/* cascada: animation-delay: calc(var(--i) * 80ms); */
```

D se puede sumar a A, pero retrasa la lectura del dato.

## 5. Secciones del menú lateral

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Plegado suave | La lista se abre y cierra como persiana (`grid-template-rows: 0fr → 1fr`) | Medio (pieza pequeña) |
| B. Desvanecer los elementos | El hueco cambia de golpe y los enlaces aparecen suaves | Muy bajo |
| C. Solo la flecha | Como está hoy | Muy bajo |

Con A, los enlaces plegados siguen en la página y hay que marcarlos como `inert` para que no reciban el teclado.

## 6. Tarjetas de Inicio y del panel (solo las que son enlace)

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Elevar | Sube 2 px y aparece una sombra | Bajo |
| B. Resaltar borde | El borde se vuelve verde oscuro | Bajo |
| C. Flecha que avanza | «Ver todas ›» mueve su flecha 4 px | Muy bajo |
| D. Agrandar | Crece a 102 % | Muy bajo |

A y C se combinan bien. D puede encimar tarjetas vecinas y ver borroso el texto durante el cambio.

### Entrada de las tarjetas al cargar

| Opción | Cómo se ve |
|---|---|
| ⭐ A. Ninguna | El contenido aparece de inmediato; es lo más rápido de leer |
| B. Desvanecer | Todo junto, 200 ms |
| C. Cascada | Una tras otra, 60 ms de diferencia |

## 7. Pasos de «Nueva solicitud»

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Deslizar según la dirección | Al avanzar entra por la derecha; al regresar, por la izquierda | Muy bajo |
| B. Desvanecer | Cambio tranquilo | Muy bajo |
| C. Línea de progreso | Una línea entre los círculos que se llena (`scaleX`) | Muy bajo |
| D. Sin movimiento | Solo cambia el color del círculo | Muy bajo |

C se puede sumar a A o B; agrega un elemento que el diseño no dibuja.

## 8. «Solicitud enviada»

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Latido | La palomita crece, encoge y se acomoda, una sola vez | Muy bajo |
| B. Trazo dibujado | La palomita se dibuja como a mano (`stroke-dashoffset`) | Bajo |
| C. Giro | Entra girando media vuelta | Muy bajo |
| D. Confeti | Partículas cayendo | Medio; no lo recomiendo para una intranet |

```css
@keyframes latido {
  0% { transform: scale(0); } 55% { transform: scale(1.2); }
  75% { transform: scale(.92); } 100% { transform: scale(1); }
}
```

## 9. Espera («Cargando…», «Generando…»)

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Esqueleto | Bloques grises con la forma del contenido, con un pulso de opacidad | Muy bajo |
| B. Círculo giratorio | Junto al texto | Muy bajo |
| C. Tres puntos | Parpadean en secuencia | Muy bajo |
| D. Solo texto | Como está hoy | Ninguno |

Sugerencia: **A** en Inicio, panel y detalle; **B** en botones (exportar, guardar). El esqueleto evita que la página «salte» al llegar los datos, pero hay que hacer uno por pantalla.

## 10. Tarjetas de servicio de la solicitud

| Opción | Al agregar | Al quitar | Costo |
|---|---|---|---|
| ⭐ A. Crecer y desvanecer | Aparece creciendo | Se desvanece | Muy bajo |
| B. Desplegar | Se abre hacia abajo y empuja a las demás | Se pliega | Medio |
| C. Deslizar lateral | Entra por la izquierda | Sale por la derecha | Muy bajo |
| D. Sin movimiento | | | Ninguno |

## 11. Tablas y listados

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Color suave al pasar el puntero | La fila se ilumina en 100 ms | Bajo |
| B. Desvanecer al cambiar de página | La tabla completa, 150 ms | Muy bajo |
| C. Filas en cascada | Aparecen una por una | No recomendada: con «todas» puede haber miles de filas |

## 12. Errores de formulario

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Mensaje que aparece | El texto rojo se desvanece hacia adentro | Muy bajo |
| B. Sacudida | El campo se mueve a los lados una vez | Muy bajo; puede sentirse como regaño |
| C. Como está | | Ninguno |

## 13. Pantalla de acceso

| Opción | Cómo se ve | Costo |
|---|---|---|
| ⭐ A. Entrada suave | La tarjeta sube 12 px mientras aparece | Muy bajo |
| B. Voltear tarjeta (3D) | Gira para mostrar ayuda de acceso (`rotateY`, `perspective`, `backface-visibility`) | Muy bajo |
| C. Sin movimiento | | Ninguno |

B es la única opción con 3D, y **el reverso es contenido que no está en el diseño**. Útil si necesitas demostrar la técnica.

---

## Reglas para cualquier opción

- **Movimiento reducido:** quien desactiva las animaciones en Windows no debe ver desplazamientos.

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
}
```

- Duraciones de 100 a 300 ms; más largas hacen sentir lento el sistema.
- La transición se declara en la regla base, no en `:hover`, para que también regrese suave.
- Evitar `transition: all` y las animaciones infinitas de adorno (solo en esperas).
- Se implementa con CSS y Tailwind, **sin librerías**. Las transiciones de Svelte solo harían falta para animar salidas (puntos 2 y 10) y pueden requerir ajustes en las pruebas.
- El diseño de `design/` no define movimiento: esto lo complementa sin cambiar colores ni disposición.

## Tres paquetes completos

| Paquete | Sensación | Incluye |
|---|---|---|
| Sobrio | Casi imperceptible | 1C, 2C, 3B, 4C, 5C, 6B, 7B, 8A, 9D |
| ⭐ Equilibrado | Ágil y cuidado | Todas las marcadas con ⭐ |
| Expresivo | Más llamativo | 1D, 2D, 3C, 4A+D, 5A, 6A+C, 7A+C, 8B, 9A, 10B, 13B |

Los tres cuidan el rendimiento; lo único con costo medio son los plegados (5A y 10B), en piezas pequeñas.

## Tu elección

| # | Punto | Elegida |
|---|---|---|
| 1 | Diálogos | |
| 2 | Avisos | |
| 3 | Botones | |
| 4 | Gráficas | |
| 5 | Menú lateral | |
| 6 | Tarjetas y su entrada | |
| 7 | Pasos de la solicitud | |
| 8 | Solicitud enviada | |
| 9 | Espera | |
| 10 | Tarjetas de servicio | |
| 11 | Tablas | |
| 12 | Errores | |
| 13 | Acceso | |
