# Diseños de pantallas

Aquí van los diseños creados en Claude Design (módulos 0 a 7). Son la **referencia visual** de cada pantalla: distribución, componentes, textos y estados. No son la fuente de la lógica.

## Dónde están
Las pantallas exportadas de Claude Design están en `design/` (raíz del repositorio): `design/project/` tiene las 201 pantallas, `design/INDICE-PANTALLAS.md` las lista por módulo y `design/LEEME.md` explica cómo leerlas. No se renombran sus archivos porque se importan entre sí. Este README conserva las reglas para quien implementa y la lista de lo que las decisiones cambiaron.

## Mapa módulo → historias
La carpeta de cada módulo es `design/project/` (todas juntas); el archivo de cada pantalla está en `design/INDICE-PANTALLAS.md`.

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
   - Inicio de sesión · Cuenta bloqueada (`Login-Bloqueada`): no se usa. El login responde siempre el mismo mensaje, sin distinguir cuenta bloqueada, inexistente ni contraseña mala (HU-01, HT-04.2), para no revelar qué cuentas existen; se muestra la variante de error de credenciales.
   - Usuarios (6.3, HU-03): el formulario decía del usuario «Después no se puede cambiar»; ahora lo cambia cada persona desde Mi cuenta (D-82), y la pantalla lo dice. La pantalla «Contraseña restablecida» (`Usr-Dialogo-Restablecida`) es un aviso verde «Contraseña restablecida» y no un diálogo. El listado no pagina por ahora (HU-16 trae la tabla genérica, D-106). Al desactivar o quitar el rol a otro administrador se pide su contraseña, y nadie desactiva su cuenta ni cambia su rol (D-106).
   - Campo con sugerencias (HU-06, D-112): las sugerencias son un combobox propio y no el `<datalist>` nativo. El aviso «Ya existe un proyecto parecido» se hace con «Ver el existente» como botón que selecciona (el enlace llega con las pantallas de detalle de H4 y H5). La variante de la solicitud («¿Quisiste decir…?», «Usar el existente» y «Crear uno nuevo») es de HU-22.
   - Catálogos (6.1 y 6.2, HU-05, D-113): las variantes «Vista del DBA», Criticidad y Estilo de la API son la misma pantalla con otra lista abierta; las acciones son las mismas para el DBA y el administrador. «Valor agregado» es un aviso verde, no un diálogo. El diálogo «Agregar valor, ya existe» muestra el error de la API bajo el campo. Dependencias y áreas (HU-48, D-114): «Ver áreas» y el filtro «Dependencia: todas» son el mismo parámetro de la dirección; «Agregar área» pide la dependencia elegida de la lista; «En uso» de una dependencia no cuenta sus áreas.
3. Si un diseño contradice un documento y no está en la lista, preguntar antes de cambiar nada, y actualizar el documento si cambia una decisión.
4. Textos de la interfaz en español. Solo navegadores de escritorio (D-63).
