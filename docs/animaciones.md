# Animaciones: lo elegido y cómo aplicarlo

**Fecha de la elección:** 23 de diciembre de 2026.
**Origen:** el usuario eligió estas opciones viendo cada una reproducida sobre las pantallas de Claude Design (artefacto «Animaciones del Inventario DBA», privado del usuario: https://claude.ai/artifact/Vo8YGYv9dKm276verM9Zub). Este documento traduce esa referencia a valores exactos: **duraciones, curvas, distancias y colores de aquí son los que se vieron en la referencia; no los cambies.**

## Elección

| # | Punto | Elegida |
|---|---|---|
| 1 | Diálogos | A. Crecer |
| 2 | Avisos | A. Deslizar desde la derecha |
| 3 | Botones | A. Color suave y hundimiento |
| 4 | Gráficas | A. Crecer en cascada |
| 5 | Menú lateral | A. Plegado suave |
| 6 | Tarjetas y su entrada | A. Elevar + C. Flecha que avanza · entrada: C. Cascada |
| 7 | Pasos de la solicitud | A. Deslizar según la dirección + C. Línea de progreso |
| 8 | Solicitud enviada | A. Latido |
| 9 | Espera | A. Esqueleto (y círculo giratorio en los botones) |
| 10 | Tarjetas de servicio | A. Crecer y desvanecer |
| 11 | Tablas | A. Color suave al pasar el puntero |
| 12 | Errores | B. Sacudida |
| 13 | Acceso | A. Entrada suave |
| N1 | Cambio de pantalla | B. Fundido y subida |
| N2 | Pestañas del detalle | B. Subrayado y contenido |
| N3 | Foco en los campos | A. Halo suave |
| N4 | Fila que sale de «Sin asignar» | A. Desvanecer y cerrar hueco |
| N5 | Cambio de estado | A. Cruce de color y pulso |

Lo que **no** se eligió no se implementa: nada de rebote, barra de tiempo en avisos, brillo en botones, números que cuentan, confeti, filas en cascada, tarjeta que voltea ni entrada en cascada de filas de tabla.

---

## Instrucciones para Claude Code

### Antes de empezar
1. Lee este documento completo y `CLAUDE.md`. Las animaciones **no cambian colores, tamaños, textos ni disposición** del diseño; solo añaden movimiento. Las únicas excepciones visuales son las que este documento pide de forma explícita (la línea de progreso de 2 px del punto 7, el subrayado móvil de N2, los colores de hover del punto 3 si el botón no tiene y el halo de N3).
2. Si `BACKLOG.md` no tiene una tarea para esto, agrégala en el hito en curso con el siguiente ID libre (`HT-xx`, «Animaciones según `docs/animaciones.md`»), márcala `[~]` y menciona su ID en cada commit.
3. Inspecciona `apps/web` antes de escribir código:
   - Versión de **Svelte** (4 o 5) y de **Tailwind** (v3 con `tailwind.config` o v4 con `@import "tailwindcss"`/`@theme`).
   - Si se usa **bits-ui** o **shadcn-svelte** para diálogos y avisos, y su versión.
   - Los componentes que ya existen: botón, diálogo, aviso, campo de formulario, tabla o listado, menú lateral, pasos de la solicitud, tarjetas de Inicio y del panel, pestañas del detalle, insignia de estado. **Aplica las animaciones en esos componentes; no crees duplicados.**
4. **Sin librerías de animación.** Solo CSS, más el helper de TypeScript de abajo. No uses `svelte/transition` salvo que un componente de bits-ui lo exija para animar la salida (ver punto 1).

### Archivos que se crean
| Archivo | Qué contiene |
|---|---|
| `apps/web/src/lib/styles/animaciones.css` | Todo el CSS de la sección «CSS completo», copiado tal cual. Se importa en el CSS global (`app.css` o equivalente) **después** de Tailwind. |
| `apps/web/src/lib/animaciones.ts` | Los helpers de la sección «Helpers». |

Las clases llevan el prefijo `anim-` y se aplican añadiéndolas a los componentes existentes. Si el proyecto prefiere utilidades de Tailwind, puedes registrar las mismas reglas como utilidades (`@utility` en v4, `addUtilities` o `@layer components` en v3), pero **con los mismos valores**.

### Reglas generales
- **Usa las propiedades sueltas `translate`, `scale` y `rotate`**, como en el CSS de abajo, y no `transform`, salvo en las barras de las gráficas y en la línea de progreso, donde ya se indica. Así no se pisan las utilidades de Tailwind (`-translate-x-1/2`, etc.) que centran diálogos o colocan avisos. Si un elemento animado tiene utilidades de `translate` o `scale` de Tailwind, envuelve el contenido y anima el envoltorio.
- La transición se declara en el estado base, no en `:hover`, para que también regrese suave.
- Nunca `transition: all`.
- Las animaciones de entrada corren **al montar** el elemento, no en cada re-render. En Svelte, cuando haga falta repetirlas, usa `{#key valor}` o la acción `reanimarAlCambiar`.
- Las salidas (diálogos, avisos, tarjetas de servicio, filas de N4) siguen siempre el mismo patrón: añadir la clase de salida, `await esperar(ms)` y luego quitar el elemento del estado.
- **Movimiento reducido:** la regla global del final del CSS es obligatoria, y `esperar()` devuelve de inmediato en ese caso.

### Orden de trabajo sugerido
1. `animaciones.css`, `animaciones.ts` y el import global.
2. Piezas que afectan a toda la app: 3 (botones), N3 (campos), 11 (filas de tabla), N1 (cambio de pantalla).
3. Componentes compartidos: 1 (diálogo), 2 (aviso), 9 (esqueleto y girador), N2 (pestañas), N5 (insignia de estado), 12 (sacudida).
4. Pantallas: 4 y 6 (Inicio y panel), 5 (menú), 7, 8 y 10 (nueva solicitud), 13 (acceso), N4 (Sin asignar).
5. Verificación (al final del documento).

---

## Especificación por punto

### 1. Diálogos: A. Crecer
- **Dónde:** todos los diálogos modales (confirmar, eliminar, asignar, reasignar, iniciar, finalizar, restaurar, restablecer, exportar, catálogos, etc.).
- **Entrada (180 ms, ease-out):** el fondo oscuro (`rgba(9,20,19,.4)`) pasa de opacidad 0 a 1, y el cuadro pasa de opacidad 0 y `scale: .96` a 1.
- **Salida (120 ms, ease-in):** el fondo se desvanece; el cuadro se desvanece y baja a `scale: .98`. Después se desmonta.
- **Clases:** `anim-fondo-dialogo` en el fondo y `anim-dialogo` en el cuadro; para salir, añade `saliendo` a los dos, `await esperar(120)` y cierra.
- **Si es bits-ui:** usa sus atributos (`data-state="open"` / `"closed"`) con los mismos keyframes. Comprueba en la documentación de la versión instalada cómo espera la animación de salida (algunas versiones usan `forceMount` y manejan el desmontaje a mano). Si con la versión instalada la salida no se puede animar sin complicar el componente, deja la entrada y avisa al usuario en vez de inventar otra solución.

### 2. Avisos: A. Deslizar desde la derecha
- **Dónde:** los avisos breves («Cambios guardados», «Registro creado», «Eliminado», «Restaurado»…), en su posición del diseño (arriba a la derecha, bajo el encabezado).
- **Entrada (220 ms, ease-out):** de opacidad 0 y `translate: 24px 0` a su lugar.
- **Salida (200 ms, ease-in):** solo se desvanece, sin moverse.
- **Clases:** `anim-aviso`; para salir, `saliendo` + `await esperar(200)`.
- El tiempo que el aviso queda visible es el que ya tenga el componente. Si no tiene ninguno, usa 2.4 s, que es el de la referencia.

### 3. Botones: A. Color suave y hundimiento
- **Dónde:** el componente de botón, en todas sus variantes (principal, secundario, peligro, chico de tabla).
- El color de fondo, borde y texto cambian en **150 ms, ease**; al presionar, el botón baja a `scale: .98` en **100 ms**. Un botón deshabilitado no se hunde.
- **Clase:** `anim-boton`.
- **Colores de hover:** si el botón ya tiene colores de hover, consérvalos. Si no tiene, usa los de la referencia:

| Variante | Normal | Hover |
|---|---|---|
| Principal | fondo `#285A48` | fondo y borde `#1F4A3B` |
| Secundario | fondo `#FFFFFF`, borde `#CFE3D9` | fondo `#E3F2EA` |
| Peligro | fondo `#9B2C2C` | fondo y borde `#832424` |

### 4. Gráficas: A. Crecer en cascada
- **Dónde:** las barras de «Panel de indicadores»: «Aplicaciones por tipo de despliegue», «Aplicaciones por criticidad» (y las demás gráficas de barras del panel, para cada tipo de servicio) y «Carga por encargado» del administrador.
- Cada barra coloreada (el `span` interior con el ancho en %) crece desde la izquierda con `scaleX(0) → 1`, **600 ms, ease-out**. Cada barra empieza **80 ms después** de la anterior **dentro de su gráfica** (el índice vuelve a 0 en cada gráfica; todas las gráficas arrancan a la vez).
- **Clase:** `anim-barra` con `style="--i: {indice}"` en el `span` interior, no en el riel blanco.
- Las cifras **no** cuentan desde 0: aparecen ya con su valor.

### 5. Menú lateral: A. Plegado suave
- **Dónde:** los grupos del menú lateral (Solicitudes, Inventario, Administración) en todos los roles.
- El título del grupo es un `button` con `aria-expanded`. Al cerrar, la lista se pliega como persiana: `grid-template-rows: 1fr → 0fr` en **220 ms, ease**. La flecha gira a `-90deg` (apunta a la derecha) en **200 ms, ease**; abierta apunta hacia abajo, como en el diseño.
- **Estructura:** contenedor `anim-grupo-lista` → un solo hijo que envuelve los enlaces. Cerrado: clase `cerrado` en el contenedor **y** `inert` en él, para que los enlaces ocultos no reciban el teclado. Flecha con `anim-chevron` (y `cerrado` cuando corresponda).
- Si el menú no guarda hoy qué grupos están abiertos, no lo agregues: solo se anima lo que ya existe.

### 6. Tarjetas de Inicio y del panel: A. Elevar + C. Flecha que avanza · entrada: C. Cascada
- **Elevar, solo en lo que es enlace:** los renglones de «Asignadas sin revisar», «En curso y pendientes» y «Servicios por vencer»; los accesos del inventario de Inicio (IP, VLANs, Bases de datos…); las tarjetas de cifras del panel. Al pasar el puntero suben **2 px** y ganan la sombra `0 6px 16px rgba(9,20,19,.10)`, en **150 ms, ease**. Clase `anim-elevar`. La regla incluye `:focus-visible` para que el teclado vea lo mismo.
- **Flecha que avanza:** en cada enlace «Ver todas ›», el ícono se mueve **4 px** a la derecha en **150 ms, ease**. Clase `anim-flecha` en el enlace.
- **Entrada en cascada (al cargar la página):** cada bloque aparece desde opacidad 0 y `translate: 0 6px`, en **300 ms, ease-out**, **60 ms** después del anterior. Clase `anim-entrada` con `style="--i: {orden}"`.
  - **Inicio:** las tarjetas grandes en orden de lectura (Asignadas sin revisar, En curso y pendientes) y después cada acceso del inventario; la lista de «Servicios por vencer» entra como un solo bloque.
  - **Panel de indicadores:** las tarjetas de cifras y después cada gráfica, como bloques.
  - El índice se **limita a 10** (`min(i, 10)`), para que nada espere más de 600 ms.
  - Corre una vez, cuando llega el contenido real (después del esqueleto del punto 9). No se repite al volver a pedir datos en la misma página.

### 7. Pasos de «Nueva solicitud»: A. Deslizar según la dirección + C. Línea de progreso
- **Dónde:** el asistente de tres pasos (Datos generales, Elementos solicitados, Revisión), al crear y al editar una solicitud.
- **Contenido del paso:** al **Continuar**, el paso nuevo entra desde `translate: 24px 0` y opacidad 0; al **Regresar**, entra desde `-24px`. **220 ms, ease-out.** El paso anterior desaparece de inmediato (no hay animación de salida). En el primer render no se anima.
  - En Svelte: guarda la dirección (`1` o `-1`) al cambiar de paso y envuelve el contenido en `{#key paso}` con la clase `anim-paso-adelante` o `anim-paso-atras`.
- **Línea de progreso:** reemplaza la línea gris de 1 px entre los círculos por un riel de **40 × 2 px** `#CFE3D9` con un relleno `#285A48` que crece de izquierda a derecha (`scaleX`, **300 ms, ease**). Un conector está lleno cuando el paso a su izquierda está completo. Clases `anim-conector` (riel) con un `span` hijo, y `lleno` en el riel.
- Los círculos cambian de color al instante, como en el diseño.

### 8. «Solicitud enviada»: A. Latido
- **Dónde:** solo el círculo verde con la palomita de «Solicitud enviada». No lo extiendas a otros mensajes de éxito sin preguntar.
- Al montar, una sola vez: escala `0 → 1.2 (55 %) → .92 (75 %) → 1`, **500 ms, ease-out**. Clase `anim-latido`.

### 9. Espera: A. Esqueleto (y círculo giratorio en los botones)
- **Esqueleto** en las cargas de **Inicio**, **Panel de indicadores** y los **detalles** (inventario y solicitudes); en los **listados**, solo si hoy muestran «Cargando…», con 5 filas esqueleto de 40 px.
  - Bloques `#DCEBE4`, radio 6 px, con la **forma del contenido** que van a ocupar (cifras grandes: 44 × 30 px; renglones de tarjeta: 50 px de alto; campos de un detalle: etiqueta de 90 × 18 px y valor de 60 % × 16 px).
  - Pulso de opacidad `1 → .5`, **1 s, ease-in-out, infinito, alternado**. Clase `anim-esqueleto`.
  - Cuando llegan los datos: en Inicio y en el panel, la entrada en cascada del punto 6; en los detalles y listados, un fundido de **150 ms, ease-out** (clase `anim-contenido-llega`).
  - Un esqueleto por pantalla, con su estructura. No hay un esqueleto genérico.
- **Botones con espera** (Exportar a Excel o PDF, Guardar, Importar, Asignar…): el botón se deshabilita, muestra un círculo giratorio de **14 px** (borde de 2 px `rgba(255,255,255,.35)`, arco superior `#FFFFFF`, una vuelta cada **0.8 s, lineal**) y el texto pasa a gerundio («Generando…», «Guardando…»). Clase `anim-girador`; en botones secundarios añade `anim-girador--verde` (riel `rgba(40,90,72,.25)`, arco `#285A48`).

### 10. Tarjetas de servicio de la solicitud: A. Crecer y desvanecer
- **Dónde:** las tarjetas del paso «Elementos solicitados».
- **Al agregar** (solo las que el usuario agrega, no las que ya vienen al editar): de opacidad 0 y `scale: .96` a 1, **200 ms, ease-out**. Clase `anim-tarjeta-servicio-entra`.
- **Al quitar:** se desvanece y baja a `scale: .98` en **150 ms, ease-in** (clase `anim-tarjeta-servicio-sale`), `await esperar(150)` y se quita del arreglo. Las de abajo suben de golpe (es lo elegido; no se pliega el hueco).
- Después de quitar, el foco pasa a la tarjeta siguiente o, si no hay, al primer botón «Agregar…».
- Nota: la referencia visual mostraba un botón «Agregar servidor virtual»; **las solicitudes no piden VMs (D-87)**. La animación se aplica a las tarjetas que la pantalla realmente tenga.

### 11. Tablas y listados: A. Color suave al pasar el puntero
- **Dónde:** las filas de datos de todos los listados (no el encabezado).
- El fondo de la fila pasa a `#F7FCF9` en **100 ms, ease**. Clase `anim-fila`.
- No hay animación al cambiar de página, filtrar u ordenar.

### 12. Errores de formulario: B. Sacudida
- Al **intentar enviar** un formulario con errores, cada campo con error (`aria-invalid="true"`) se sacude una vez: `translate` en x de `-6, 6, -4, 4, 0` px, **300 ms, ease-in-out**. Clase `anim-sacudida`.
- El mensaje rojo y el borde rojo aparecen **al instante**, sin fundido (así está la opción B).
- Se repite en cada intento fallido. Usa la acción `reanimarAlCambiar` con un contador de intentos como `valor`.
- No se sacude mientras el usuario escribe ni en la validación en vivo; solo al enviar.
- **Dónde:** formularios del inventario, pasos de la solicitud, diálogos con campos (agregar a catálogo, pendiente, restablecer contraseña…) y **acceso**: ahí se sacuden los dos campos al fallar el inicio de sesión. En campos con botón interno (la contraseña con el ojo), sacude el envoltorio, no solo el `input`.

### 13. Pantalla de acceso: A. Entrada suave
- La tarjeta blanca de inicio de sesión sube desde `translate: 0 12px` y opacidad 0, **300 ms, ease-out**, al cargar la página. Clase `anim-acceso`.
- No se repite al mostrar un error de acceso: si el formulario recarga la página, usa `use:enhance` o una bandera para no volver a lanzarla.

### N1. Cambio de pantalla: B. Fundido y subida
- Al navegar entre pantallas, **solo el área de contenido** cambia: lo anterior se desvanece en **150 ms, ease-in** y lo nuevo aparece desde opacidad 0 y `translate: 0 6px` en **200 ms, ease-out**. El encabezado y el menú lateral no se mueven.
- **Implementación** con View Transitions, en el layout que contiene el encabezado y el menú:

```ts
// +layout.svelte (el que tiene encabezado y menú)
import { onNavigate } from '$app/navigation';
import { prefiereMenosMovimiento } from '$lib/animaciones';

onNavigate((navegacion) => {
  if (!document.startViewTransition || prefiereMenosMovimiento()) return;
  // Filtros, paginación, orden y pestañas que cambian solo la query no animan.
  if (navegacion.from?.url.pathname === navegacion.to?.url.pathname) return;
  return new Promise((resolve) => {
    document.startViewTransition(async () => {
      resolve();
      await navegacion.complete;
    });
  });
});
```

- El `<main>` del área de contenido lleva `style="view-transition-name: contenido"` (o la clase `anim-vista-contenido`). Debe ser **único** en la página.
- Si las pestañas de un detalle cambian la ruta (no la query), exclúyelas también de esta transición: N2 ya las anima.
- En navegadores sin `startViewTransition` simplemente no se anima.

### N2. Pestañas del detalle: B. Subrayado y contenido
- **Dónde:** las pestañas de los detalles (Información general, Relaciones, Historial, Servicios, Solicitudes, Comentarios…).
- **Subrayado:** la pestaña activa ya no dibuja su propio borde inferior; un solo indicador de 2 px `#285A48` (clase `anim-indicador`, dentro de la lista de pestañas con `anim-pestanas`) viaja a la pestaña elegida animando `translate` en x y `width`, **200 ms, ease**. Su posición sale de `offsetLeft` y `offsetWidth` de la pestaña activa; se recalcula al redimensionar la ventana. La primera vez se coloca **sin** transición: añade la clase `listo` a la lista después del primer cuadro.
- **Contenido:** el panel de la pestaña nueva aparece con un fundido de **150 ms, ease-out** (clase `anim-panel-pestana` dentro de `{#key pestana}`). En el primer render no se anima.

### N3. Foco en los campos: A. Halo suave
- **Dónde:** `input` de texto, número, fecha y contraseña, `select`, `textarea` y los datalists. No en casillas ni botones de opción.
- Con foco: borde `#408A71` y halo `0 0 0 3px rgba(64,138,113,.25)`, en **120 ms, ease**; sin el contorno del navegador. Clase `anim-campo` en el componente base de campo.
- Un campo con error y con foco conserva el borde rojo, con un halo rojo `rgba(155,44,44,.18)`. Esto no estaba en la referencia; es para no perder la señal de error.
- Botones y enlaces conservan su `:focus-visible` actual.

### N4. Fila que sale de «Sin asignar»: A. Desvanecer y cerrar hueco
- **Dónde:** cuando una acción hecha desde un listado saca la fila de ese listado: «Asignar» en «Sin asignar» y, con el mismo patrón, «Restaurar» en la vista de eliminados o una IP que sale de «Pendientes».
- Tras confirmar la acción (y después de que cierre el diálogo), la fila se desvanece en **200 ms, ease-in** y su alto se cierra (`grid-template-rows: 1fr → 0fr`, **200 ms, ease**, con **80 ms** de retraso); las filas de abajo suben. Después, `await esperar(320)` y se quita de los datos. «Mostrando 1–N de N» se actualiza al empezar la salida.
- **Estructura:** fila con `anim-fila-colapsable` y un solo hijo con el contenido (las celdas). Para salir, añade `saliendo`. Si la tabla es un `<table>` real, pon `anim-fila-colapsable` en un `div` dentro de **cada celda** y desvanece el `<tr>`; no animes la altura del `<tr>`.

### N5. Cambio de estado: A. Cruce de color y pulso
- **Dónde:** la insignia de estado en el encabezado del detalle de una solicitud (gestión y la vista del programador).
- Al cambiar de estado (Iniciar, Pendiente, Retomar, Finalizar, Reabrir, Cancelar…), fondo, texto y borde cambian en **200 ms, ease**, y la insignia hace un solo pulso: `scale` 1 → **1.08** → 1 en **300 ms, ease-out**. No hay pulso en el primer render.
- **Clases:** `anim-estado` siempre; `use:reanimarAlCambiar={{ clase: 'cambio', valor: estado }}`.
- Los colores de cada estado son los del diseño (no cambian):

| Estado | Fondo | Texto | Borde |
|---|---|---|---|
| Solicitado | `#FBEFD3` | `#7A5410` | `#F3D28E` |
| Asignado | `#B0E4CC` | `#173D30` | `#86D5B4` |
| En curso | `#DCEBE4` | `#285A48` | `#B8D8CD` |
| Pendiente | `#FBEFD3` | `#7A5410` | `#F3D28E` |
| Finalizado | `#E3F1E6` | `#25613A` | `#C1E3C8` |
| Cancelado | `#ECEBEA` | `#55534F` | `#D5D3D1` |

---

## CSS completo

Copia esto en `apps/web/src/lib/styles/animaciones.css`.

```css
/* Animaciones del Inventario DBA. Valores elegidos por el usuario (docs/animaciones.md). */

/* ---------- Keyframes ---------- */
@keyframes anim-aparecer { from { opacity: 0; } }
@keyframes anim-desaparecer { to { opacity: 0; } }
@keyframes anim-subir { from { opacity: 0; translate: 0 6px; } }
@keyframes anim-dialogo-entra { from { opacity: 0; scale: .96; } }
@keyframes anim-dialogo-sale { to { opacity: 0; scale: .98; } }
@keyframes anim-aviso-entra { from { opacity: 0; translate: 24px 0; } }
@keyframes anim-barra-crece { from { transform: scaleX(0); } }
@keyframes anim-paso-derecha { from { opacity: 0; translate: 24px 0; } }
@keyframes anim-paso-izquierda { from { opacity: 0; translate: -24px 0; } }
@keyframes anim-latido {
  0% { transform: scale(0); }
  55% { transform: scale(1.2); }
  75% { transform: scale(.92); }
  100% { transform: scale(1); }
}
@keyframes anim-pulso-esqueleto { to { opacity: .5; } }
@keyframes anim-girar { to { rotate: 360deg; } }
@keyframes anim-tarjeta-entra { from { opacity: 0; scale: .96; } }
@keyframes anim-tarjeta-sale { to { opacity: 0; scale: .98; } }
@keyframes anim-sacudida {
  20% { translate: -6px 0; }
  40% { translate: 6px 0; }
  60% { translate: -4px 0; }
  80% { translate: 4px 0; }
}
@keyframes anim-acceso-entra { from { opacity: 0; translate: 0 12px; } }
@keyframes anim-pulso-estado { 50% { scale: 1.08; } }

/* ---------- 1. Diálogos ---------- */
.anim-fondo-dialogo { animation: anim-aparecer 180ms ease-out both; }
.anim-dialogo { animation: anim-dialogo-entra 180ms ease-out both; }
.anim-fondo-dialogo.saliendo { animation: anim-desaparecer 120ms ease-in both; }
.anim-dialogo.saliendo { animation: anim-dialogo-sale 120ms ease-in both; }

/* ---------- 2. Avisos ---------- */
.anim-aviso { animation: anim-aviso-entra 220ms ease-out both; }
.anim-aviso.saliendo { animation: anim-desaparecer 200ms ease-in both; }

/* ---------- 3. Botones ---------- */
.anim-boton {
  transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease, scale 100ms ease;
}
.anim-boton:active:not(:disabled) { scale: .98; }

/* ---------- 4. Gráficas ---------- */
.anim-barra {
  transform-origin: left;
  animation: anim-barra-crece 600ms ease-out both;
  animation-delay: calc(var(--i, 0) * 80ms);
}

/* ---------- 5. Menú lateral ---------- */
.anim-grupo-lista { display: grid; grid-template-rows: 1fr; transition: grid-template-rows 220ms ease; }
.anim-grupo-lista.cerrado { grid-template-rows: 0fr; }
.anim-grupo-lista > * { overflow: hidden; min-height: 0; }
.anim-chevron { transition: rotate 200ms ease; }
.anim-chevron.cerrado { rotate: -90deg; }

/* ---------- 6. Tarjetas de Inicio y del panel ---------- */
.anim-elevar { transition: translate 150ms ease, box-shadow 150ms ease; }
.anim-elevar:hover,
.anim-elevar:focus-visible { translate: 0 -2px; box-shadow: 0 6px 16px rgba(9, 20, 19, .10); }
.anim-flecha svg { transition: translate 150ms ease; }
.anim-flecha:hover svg,
.anim-flecha:focus-visible svg { translate: 4px 0; }
.anim-entrada {
  animation: anim-subir 300ms ease-out both;
  animation-delay: calc(min(var(--i, 0), 10) * 60ms);
}

/* ---------- 7. Pasos de la solicitud ---------- */
.anim-paso-adelante { animation: anim-paso-derecha 220ms ease-out both; }
.anim-paso-atras { animation: anim-paso-izquierda 220ms ease-out both; }
.anim-conector { width: 40px; height: 2px; background: #CFE3D9; border-radius: 1px; overflow: hidden; }
.anim-conector > span {
  display: block; height: 100%; background: #285A48;
  transform: scaleX(0); transform-origin: left; transition: transform 300ms ease;
}
.anim-conector.lleno > span { transform: scaleX(1); }

/* ---------- 8. Solicitud enviada ---------- */
.anim-latido { animation: anim-latido 500ms ease-out both; }

/* ---------- 9. Espera ---------- */
.anim-esqueleto {
  background: #DCEBE4; border-radius: 6px;
  animation: anim-pulso-esqueleto 1s ease-in-out infinite alternate;
}
.anim-contenido-llega { animation: anim-aparecer 150ms ease-out both; }
.anim-girador {
  width: 14px; height: 14px; flex: none; border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, .35); border-top-color: #FFFFFF;
  animation: anim-girar .8s linear infinite;
}
.anim-girador--verde { border-color: rgba(40, 90, 72, .25); border-top-color: #285A48; }

/* ---------- 10. Tarjetas de servicio ---------- */
.anim-tarjeta-servicio-entra { animation: anim-tarjeta-entra 200ms ease-out both; }
.anim-tarjeta-servicio-sale { animation: anim-tarjeta-sale 150ms ease-in both; }

/* ---------- 11. Tablas ---------- */
.anim-fila { transition: background-color 100ms ease; }
.anim-fila:hover { background-color: #F7FCF9; }

/* ---------- 12. Errores ---------- */
.anim-sacudida { animation: anim-sacudida 300ms ease-in-out; }

/* ---------- 13. Acceso ---------- */
.anim-acceso { animation: anim-acceso-entra 300ms ease-out both; }

/* ---------- N1. Cambio de pantalla ---------- */
.anim-vista-contenido { view-transition-name: contenido; }
::view-transition-old(root),
::view-transition-new(root) { animation: none; }
::view-transition-old(contenido) { animation: anim-desaparecer 150ms ease-in both; }
::view-transition-new(contenido) { animation: anim-subir 200ms ease-out both; }

/* ---------- N2. Pestañas ---------- */
.anim-pestanas { position: relative; }
.anim-indicador {
  position: absolute; left: 0; bottom: -1px; height: 2px; width: 0;
  background: #285A48; pointer-events: none;
}
.anim-pestanas.listo .anim-indicador { transition: translate 200ms ease, width 200ms ease; }
.anim-panel-pestana { animation: anim-aparecer 150ms ease-out both; }

/* ---------- N3. Foco en los campos ---------- */
.anim-campo { transition: border-color 120ms ease, box-shadow 120ms ease; }
.anim-campo:focus { outline: none; border-color: #408A71; box-shadow: 0 0 0 3px rgba(64, 138, 113, .25); }
.anim-campo[aria-invalid="true"]:focus { border-color: #9B2C2C; box-shadow: 0 0 0 3px rgba(155, 44, 44, .18); }

/* ---------- N4. Fila que sale ---------- */
.anim-fila-colapsable { display: grid; grid-template-rows: 1fr; }
.anim-fila-colapsable > * { overflow: hidden; min-height: 0; }
.anim-fila-colapsable.saliendo {
  animation: anim-desaparecer 200ms ease-in both;
  grid-template-rows: 0fr;
  transition: grid-template-rows 200ms ease 80ms;
  border-bottom-color: transparent;
}

/* ---------- N5. Cambio de estado ---------- */
.anim-estado { transition: background-color 200ms ease, color 200ms ease, border-color 200ms ease; }
.anim-estado.cambio { animation: anim-pulso-estado 300ms ease-out; }

/* ---------- Movimiento reducido (obligatorio) ---------- */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    animation-delay: 0s !important;
    transition-duration: .01ms !important;
    transition-delay: 0s !important;
  }
  ::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation: none !important; }
}
```

Nota sobre el movimiento reducido: con esa regla, el esqueleto y el girador quedan quietos. Es lo esperado; el texto «Cargando…» o «Generando…» sigue diciendo que hay espera.

## Helpers

Copia esto en `apps/web/src/lib/animaciones.ts`. Funciona igual en Svelte 4 y 5 (las acciones con `use:` existen en ambos).

```ts
/** true si el sistema pide menos movimiento. Seguro en SSR y en pruebas sin matchMedia. */
export function prefiereMenosMovimiento(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Espera a que termine una animación de salida antes de quitar el elemento.
 * Usa un tiempo fijo (no animationend) para que sea predecible; con movimiento reducido no espera.
 */
export function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, prefiereMenosMovimiento() ? 0 : ms));
}

/**
 * Acción: vuelve a lanzar `clase` cada vez que cambia `valor`, pero no en el primer render.
 * Uso: <span class="anim-estado" use:reanimarAlCambiar={{ clase: 'cambio', valor: estado }}>
 *      <div use:reanimarAlCambiar={{ clase: 'anim-sacudida', valor: intentosFallidos }}>
 */
export function reanimarAlCambiar(node: HTMLElement, params: { clase: string; valor: unknown }) {
  let anterior = params.valor;
  return {
    update(nuevos: { clase: string; valor: unknown }) {
      if (nuevos.valor === anterior) return;
      anterior = nuevos.valor;
      node.classList.remove(nuevos.clase);
      void node.offsetWidth; // fuerza el reinicio de la animación
      node.classList.add(nuevos.clase);
    },
  };
}
```

Patrón de salida, por ejemplo al quitar una tarjeta de servicio:

```ts
async function quitarTarjeta(indice: number, el: HTMLElement) {
  el.classList.add('anim-tarjeta-servicio-sale');
  await esperar(150);
  tarjetas = tarjetas.filter((_, i) => i !== indice);
}
```

## Pruebas
- **Playwright:** en `playwright.config.ts`, `use: { reducedMotion: 'reduce' }`. Así las animaciones duran 0.01 ms, `esperar()` no espera y las pruebas no se vuelven inestables.
- **Vitest con jsdom:** jsdom no tiene `matchMedia`, así que `esperar()` usaría el tiempo real. En el setup de pruebas, simula `matchMedia` con `matches: true` para `prefers-reduced-motion`, o usa temporizadores falsos.
- Las pruebas existentes que buscan un elemento justo después de quitarlo deben esperar a que desaparezca (`expect(...).not.toBeVisible()` / `waitFor`), no suponer que se quita en el mismo tic.

## Terminado cuando
- [ ] `animaciones.css` y `animaciones.ts` existen con el contenido de este documento y el CSS se importa después de Tailwind.
- [ ] Cada uno de los 18 puntos se ve como se describe aquí, en las pantallas indicadas, con los valores indicados.
- [ ] Con «Mostrar animaciones» desactivado en Windows (o `reducedMotion: 'reduce'` en el navegador) nada se desplaza ni gira y todas las salidas son inmediatas.
- [ ] Ninguna animación mueve el centrado de diálogos ni la posición de los avisos (no se pisan utilidades de Tailwind).
- [ ] Los enlaces de los grupos plegados del menú no reciben el foco con Tab.
- [ ] Filtrar, ordenar o paginar un listado no dispara la transición de pantalla (N1).
- [ ] Las pruebas pasan con `reducedMotion: 'reduce'`.
- [ ] Si algo de aquí choca con un componente existente (por ejemplo, la salida animada de un diálogo de bits-ui), se dejó anotado y se le preguntó al usuario en vez de cambiar el diseño.
