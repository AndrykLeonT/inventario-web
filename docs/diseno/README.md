# Diseños de pantallas

Aquí van los diseños creados en Claude Design (módulos 0 a 7). Son la **referencia visual** de cada pantalla: distribución, componentes, textos y estados. No son la fuente de la lógica.

## Cómo agregarlos
Exporta cada módulo desde Claude Design (**Export → Hand off to Claude Code**, o descarga el `.zip`) y descomprímelo en su propia carpeta, por ejemplo `docs/diseno/modulo-0-acceso/`. Agrega los diseños de un módulo cuando llegues al hito que los usa, no todos de una vez.

## Mapa módulo → historias
Completar al agregar cada carpeta (no inventar: usar los nombres de las pantallas del diseño).

| Módulo | Carpeta | Historias | Hito |
|---|---|---|---|
| 0 · Acceso (incluye 0.3 "Acceso denegado") y Mi cuenta | | HU-01 a HU-04 | H2 |
| 1 | | | |
| 2 | | | |
| 3 | | | |
| 4 · Gestión de solicitudes | | HU-26 a HU-34, HU-42, HU-47, HU-53, HU-54 | H7 |
| 5 · Inventario (incluye 5.8 API) | | HU-07 a HU-19, HU-44, HU-45, HU-49, HU-50 | H4 y H5 |
| 6 | | | |
| 7 | | | |

## Reglas para quien implementa
1. **El diseño manda en lo visual; las historias, `12-atributos.md`, `reglas-de-negocio.md` y `db/` mandan en todo lo demás** (campos, permisos, estados, validaciones).
2. Los diseños son anteriores a varias decisiones. Si una pantalla muestra algo de esta lista, **no se implementa tal cual**; manda `decisiones.md`:
   - Número en la VLAN: la VLAN se identifica solo por su nombre (D-81).
   - Tarjeta "En producción" en el panel: quedan tres tarjetas (D-73, D-87).
   - Pestaña "Comentarios internos": ya no existe; hay un campo Notas (D-87).
   - Tiempo de actividad "Temporal" con meses o conteo desde la finalización: ahora es una fecha de vencimiento elegida en un calendario (D-92).
   - Usuario "Sistema" en el historial: lo firma quien ejecuta la acción (D-93).
   - Solicitar VM o IP: la solicitud pide solo proyecto y servicios (D-87).
   - Restaurar solo para el administrador: restauran todos los usuarios del departamento, con motivo (D-87).
3. Si un diseño contradice un documento y no está en la lista, preguntar antes de cambiar nada, y actualizar el documento si cambia una decisión.
4. Textos de la interfaz en español. Solo navegadores de escritorio (D-63).
