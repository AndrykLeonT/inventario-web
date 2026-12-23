# Backlog — Inventario de Servicios y Solicitudes

*Versión 1.2 del 3 de diciembre de 2026. Derivado de `HISTORIAS-DE-USUARIO.md`, `docs/reglas-de-negocio.md`, `docs/12-atributos.md`, `docs/decisiones.md` (hasta D-98) y el esquema SQL de `db/`. Sin preguntas abiertas. Reemplaza a `docs/08-plan-implementacion.md`. **Cambios de la v1.2:** se retiró la tabla de trazabilidad requisito → historia → hito (dependía del documento de requisitos, que ya no está en el repositorio; cada historia conserva su línea «Cubre») y se corrigió el punto 14 de «Decisiones tomadas» porque `HISTORIAS-DE-USUARIO.md` ya está ajustado a D-92 y D-93. **Cambios de la v1.1:** la base de datos ya está escrita y probada en SQL (`db/00_crear_bd.sql` a `db/05_pruebas.sql`), así que el hito H1 pasa de "diseñar" a "cargar, verificar y conectar"; el vencimiento es una fecha (D-92) y desaparece el usuario «Sistema» (D-93); se agrega la tarea HT-27 (roles de base de datos y RLS, D-97).*

## Cómo trabajar con este backlog
1. **Un hito a la vez, en orden (H0 → H9).** No se empieza un hito sin cumplir el "Terminado cuando" del anterior. Los solapes permitidos están en "Camino crítico".
2. **Una tarea a la vez:** la primera `[ ]` del hito cuyas dependencias estén `[x]`. Marcar `[~]` al empezar y `[x]` solo cuando se cumpla la **Definición de terminado** de `HISTORIAS-DE-USUARIO.md`.
3. **Cortes verticales:** cada historia se entrega con esquema y API → pantalla → permisos y prueba de rechazo. Nada se da por terminado solo con la pantalla.
4. **Los criterios de aceptación** de cada historia están en `HISTORIAS-DE-USUARIO.md`; los campos, en `docs/12-atributos.md`; los permisos, los estados y las transiciones, en `docs/reglas-de-negocio.md`; el porqué de cada regla, en `docs/decisiones.md`. Las pantallas están en `docs/diseno/`.
5. **No inventar campos** ni cambiar el diseño. Si algo contradice los documentos, preguntar y actualizar el documento (y `docs/decisiones.md`).
6. Mencionar el ID de la tarea en cada commit (por ejemplo, `HU-21.2: paso de servicios solicitados`).
7. **La base de datos se cambia con SQL nuevo en `db/`**, se vuelve a correr `db/05_pruebas.sql` y luego `prisma db pull` (D-98). No se edita el esquema desde `schema.prisma`. Las tareas de este backlog que dicen "(SQL ya escrito)" no se programan de nuevo: se cargan, se verifican y se prueban.
8. **Documentos de consulta fuera del repositorio:** `02-requisitos`, `05-modelo-de-datos`, `10-fuentes-de-datos` y `13-revision-pre-backlog`. Si una tarea o una decisión los cita, el criterio vigente está en `HISTORIAS-DE-USUARIO.md`, en `docs/12-atributos.md` y en `db/`; ante una duda, preguntar. `10-fuentes-de-datos.md` se agrega al repositorio al llegar a H9 (Importar).

**Leyenda.** Estado: `[ ]` pendiente · `[~]` en curso · `[x]` terminada · `[-]` descartada. Tamaño: S menos de 1 día, M de 1 a 3 días, L de 3 a 5 días (un desarrollador; relativo, se reajusta tras H1). Prioridad: **M** imprescindible para producción, **D** deseable. `HU-` = historia de usuario; `HT-` = historia técnica; `HU-21.2` = parte de una historia grande.

## Resumen de hitos
| Hito | Resultado que se puede mostrar | Tareas | Depende de |
|---|---|:-:|---|
| **H0** · Preparación | Repo, contenedores y pruebas; "hola mundo" detrás de HTTPS | 5 | — |
| **H1** · Esquema y auditoría | Base cargada desde `db/`, con historial por trigger, roles de base de datos y datos de catálogo | 10 | H0 |
| **H2** · Acceso | Inicio y cierre de sesión, Mi cuenta, usuarios y menú por rol | 11 | H1 |
| **H3** · Catálogos y datalist | Catálogos editables y campos de texto con sugerencias | 5 | H2 |
| **H4** · Infraestructura | Redes, VLAN, IP, hosts y VMs, con listados y detalle reutilizables | 8 | H3 |
| **H5** · Proyectos y servicios | Proyectos, aplicaciones, APIs y BD con relaciones, edición, eliminar y restaurar | 9 | H4 |
| **H6** · Solicitudes del programador | Crear, ver, editar y cancelar solicitudes | 7 | H5 |
| **H7** · Gestión de solicitudes | Asignar, atender, crear elementos, finalizar, cancelar y reabrir | 15 | H6 |
| **H8** · Vigencia, Inicio y salidas | Fecha de vencimiento, Inicio con servicios por vencer, exportaciones e indicadores | 8 | H7 |
| **H9** · Importar y puesta en marcha | Carga de datos reales, respaldos, rendimiento y despliegue | 4 | H8 |
| Posterior | Colaboradores en una solicitud | 1 | H7 |

**Camino crítico:** H0 → H1 → H2 → H3 → H4 → H5 → H6 → H7. H8 y H9 pueden solaparse con H7: HU-46 puede empezar cuando exista el servicio (H5); HT-12 puede avanzar en cuanto existan las tablas de H4 y H5; HT-09.2 puede adelantarse a partir de H0.

**Prerrequisitos que no son código** (conseguirlos antes de H9): certificado interno para HTTPS (D-88), servidor interno de despliegue, los listados actuales en Excel (sus campos y catálogos están descritos en `10-fuentes-de-datos.md`, que se agrega a `docs/` al llegar a H9) para la carga inicial y la lista de usuarios iniciales. Al definir el servidor, ajustar los parámetros de PostgreSQL que dependen del hardware (`shared_buffers`, `effective_cache_size`, `work_mem`, autovacuum, `max_connections`; D-98).

**Fuera de alcance (no programar):** solicitar VMs, IP, VLANs, redes u hosts (D-87); hilo de comentarios internos (D-87); notificaciones, adjuntos, prioridad y fecha límite (D-09, D-10); funciones de migración (D-32); versión móvil o de tableta (D-63); LDAP o Active Directory (D-02); guardar credenciales de servicios (RNF-SEG-06); colaboradores (HU-39, fase posterior).

---

## H0 · Preparación
**Meta:** poder desarrollar, probar y desplegar desde el primer día.

| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [x] | HT-01 | Monorepo pnpm (`apps/web`, `apps/api`, `packages/shared`), lint, formato y scripts. Copiar `db/` a la raíz del repositorio. | S | M | — |
| [x] | HT-02 | NestJS + Prisma + PostgreSQL 16: conexión con la cuenta `app_api` (sin permisos propios, D-97), variables de entorno y script que aplica `db/00` a `db/04`. El esquema y su primera migración entran en HT-16.1. | S | M | HT-01 |
| [x] | HT-22 | Infraestructura de pruebas: runner en API y web, base de datos de pruebas aislada (creada con `db/00` a `db/04`; `db/05_pruebas.sql` se corre en cada verificación), utilidades para probar rechazos por rol y script `pnpm verify` (lint y pruebas). | M | M | HT-02 |
| [x] | HT-13 | Docker Compose (desarrollo y producción) y proxy HTTPS: `/` a SvelteKit y `/api` a NestJS bajo un solo dominio. PostgreSQL 16 con checksums de datos al crear el clúster (`--data-checksums`; ICU `es-MX` no necesita locales del sistema). En desarrollo, certificado local. | M | M | HT-02 |
| [x] | HT-14 | Escribir `docs/07-arquitectura.md` y `docs/09-convenciones.md` (carpetas, autenticación, despliegue, `snake_case`, errores, pruebas, uso de `db/` y de `prisma db pull`). | M | M | HT-01 |

**Terminado cuando:** `docker compose up` levanta web, API y base; la página responde por HTTPS; `/api/health` contesta; `pnpm verify` pasa en limpio.

## H1 · Esquema y auditoría
**Meta:** la base de datos completa y su historial, antes de cualquier pantalla. **El SQL ya está escrito y probado** (`db/01_esquema.sql`, `db/02_triggers.sql`, `db/03_roles.sql`, `db/04_semilla.sql`, `db/05_pruebas.sql`): las tareas marcadas `[~]` consisten en cargarlo en el repositorio, conectarlo con Prisma y NestJS y comprobar que sigue pasando sus pruebas.

| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [x] | HT-16.1 | **(SQL ya escrito.)** Acceso y catálogos: `usuario` (sin usuario «Sistema», D-93), `sesion`, `dependencia`, `area`, `forti` y las otras 10 listas de catálogo con la forma común (`docs/12`). Cargar `db/00` a `db/04` como migración inicial, correr `prisma db pull` y `prisma generate`. | S | M | HT-02 |
| [x] | HT-16.2 | **(SQL ya escrito.)** Infraestructura: `red`, `vlan`, `ip`, `host_fisico`, `servidor_virtual`, con campos comunes, estado y `fecha_vencimiento` (D-92). | S | M | HT-16.1 |
| [x] | HT-16.3 | **(SQL ya escrito.)** Proyecto y servicios: `proyecto`, `servicio`, `aplicacion`, `api`, `base_datos`, `respaldo_base_datos`, `servicio_relacion`; todo servicio con su extensión (D-95). | S | M | HT-16.2 |
| [x] | HT-16.4 | **(SQL ya escrito.)** Solicitudes: `solicitud` (con `version` y sin `programador_id`, D-94), `elemento_solicitado`, `historial_solicitud` y contador de folio. | S | M | HT-16.3 |
| [x] | HT-16.5 | **(SQL ya escrito.)** Índices únicos parciales (`WHERE eliminado_en IS NULL`) sobre `normalizar_texto()` y `normalizar_nombre()` (sin columnas `nombre_normalizado`, D-91), `CHECK`, `ON DELETE RESTRICT` hacia catálogos y regla "una IP en un solo equipo". Verificar que `db/05_pruebas.sql` termina con "TODAS LAS PRUEBAS PASARON" en la base del repositorio. | S | M | HT-16.4 |
| [x] | HT-05.1 | **(SQL ya escrito.)** Tabla `historial_cambios` con su índice; ningún rol de base de datos tiene `INSERT`, `UPDATE` ni `DELETE` sobre ella (solo el trigger). | S | M | HT-16.1 |
| [x] | HT-05.2 | **(SQL ya escrito.)** Función de trigger genérica `registrar_historial()` (una fila por campo; sin `contrasena_hash`, `intentos_fallidos` ni `ultimo_acceso_en`) aplicada a inventario, extensiones, `servicio_relacion`, usuario y catálogos. | S | M | HT-05.1, HT-16.3 |
| [x] | HT-05.3 | Helper único de transacción interactiva en NestJS: empieza con `SET LOCAL ROLE` del rol del usuario (D-97) y fija con `set_config(..., true)` usuario, solicitud, acción, nota y `cambio_id`; **lo usan también las lecturas**. La base ya rechaza escrituras sin usuario. | M | M | HT-05.1 |
| [x] | HT-05.4 | Pruebas desde NestJS: crear, editar, eliminar y restaurar dejan una fila por campo con el usuario correcto; sin usuario se rechaza; UPDATE o DELETE sobre el historial se rechaza. (La suite de la base está en `db/05_pruebas.sql`.) | S | M | HT-05.2, HT-05.3 |
| [x] | HT-27 | **Roles de base de datos y RLS en NestJS (D-97).** Conexión con `app_api` y rol asumido por petición; inicio de sesión con `rol_login`; consultas del programador siempre con `select` de las columnas permitidas; `sugerencias_texto()` para sus datalists; pruebas de rechazo por rol (programador, DBA, administrador y login) contra la base real. | M | M | HT-05.3, HT-16.5 |
| [x] | HT-06 | Eliminación lógica transversal: filtro por defecto en consultas, restauración con motivo (en `nota`), manejo de los errores de la base (dependientes vigentes, padre eliminado, valor único ya vigente). La liberación de la IP al eliminar VM o host y el bloqueo ya están en triggers. | S | M | HT-05.4 |
| [x] | HT-17 | Integridad del servicio: NestJS crea servicio y extensión en una transacción con el mismo `cambio_id`; la base rechaza el servicio sin extensión, el tipo distinto y las relaciones inválidas de `servicio_relacion`. Pruebas desde la API. | S | M | HT-16.3, HT-05.3 |
| [x] | HT-19 | Control de versión (concurrencia optimista) en la solicitud: NestJS compara la versión enviada con la actual; la base suma 1 en cada edición. | S | M | HT-16.4 |
| [x] | HT-20 | Folio consecutivo por año: lo asigna la base (`siguiente_folio()` y su contador; ya es `SECURITY DEFINER`, D-102, con prueba T13 en `db/05`); NestJS solo comprueba, con dos altas simultáneas, que no se repite. | S | M | HT-16.4 |
| [x] | HT-23 | Zona horaria America/Mazatlan: contenedores y utilidades de fecha compartidas (el día de hoy, "al menos mañana" para el vencimiento), con pruebas en los límites del día. La base ya la fija en `db/00_crear_bd.sql`. | S | M | HT-13 |
| [x] | HT-08 | **(SQL ya escrito.)** Semillas de catálogos (origen: `10-fuentes-de-datos.md`, documento de consulta) en `db/04_semilla.sql`, sin Estado operativo, Ambiente ni Migración de BD; Tipo de componente sin "Base de Datos" ni "API / Microservicio". Cargadas. Son **datos de ejemplo** para pruebas y para mostrar el funcionamiento al departamento; al final del proyecto se vaciará la base y se cargarán los datos reales (D-101). | S | M | HT-16.1 |
| [x] | HT-15 | Semilla de datos ficticios para desarrollo y pruebas (sin datos reales), como script aparte que no es parte de `db/`. | S | M | HT-08, HT-16.5 |
| [x] | HT-29 | **Revisión de tipos en la verificación.** Corregir los tres errores de TypeScript que `pnpm verify` no detectaba (uno impedía construir la imagen de la API desde HT-17) y agregar `typecheck` a `pnpm verify` (API, paquete compartido y web). Comprobar que las imágenes de Docker se construyen y que `docker compose up` levanta con `/api/health` en verde. | S | M | HT-22, HT-13 |

*(HT-16 y HT-05 son de tamaño L en el plan original y se entregan en las partes de arriba; contados como una tarea cada una, el hito tiene 10 con HT-27; HT-29 se agregó después, al detectar errores de tipos que `pnpm verify` no revisaba.)*

**Terminado cuando:** `db/00` a `db/05` corren limpias en la base del repositorio ("TODAS LAS PRUEBAS PASARON"); `prisma db pull` y `prisma generate` funcionan; una prueba automática desde NestJS crea, modifica y elimina un registro y el historial muestra una fila por campo con el usuario correcto; una escritura sin usuario es rechazada; `app_api` sin rol asumido no puede leer ni escribir nada; ningún rol puede modificar ni borrar `historial_cambios`; el programador no puede leer `solicitud.notas` ni una solicitud ajena; dos solicitudes simultáneas no repiten folio; y `pnpm verify` pasa.

**Riesgos que se atienden aquí:** Prisma no modela triggers, RLS ni los índices parciales o de expresión (por eso el esquema nace en SQL y se lee con `db pull`; D-98); comprobar que `set_config` y `SET LOCAL ROLE` solo se usan dentro de la transacción interactiva y siempre mediante el helper; comprobar que un `findMany` del programador sin `select` falla (es lo esperado).

## H2 · Acceso
**Meta:** entrar al sistema con el rol correcto y ver solo lo que corresponde.

| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [x] | HT-03 | Layout base de SvelteKit, navegación por rol, Tailwind y componentes sin estilo propio, componentes de formulario. | M | M | H0 |
| [x] | HT-25 | Formato único de errores del API en español, cliente HTTP del web y componentes base: diálogo de confirmación, diálogo bloqueante con lista y aviso breve. Traducción de los mensajes de la base (triggers y permisos) a mensajes claros. | M | M | HT-03 |
| [x] | HT-09.1 | Logs estructurados y filtro global de excepciones en NestJS. | S | M | HT-25 |
| [x] | HT-04.1 | Hash argon2id, tabla `sesion` (ya creada en `db/01`), cookie httpOnly y secure, expiración a 60 minutos de inactividad y tarea que borra las sesiones expiradas. | M | M | HT-16.1 |
| [x] | HT-04.2 | Inicio y cierre de sesión en la API (con `rol_login`), bloqueo de 15 minutos tras 5 intentos, mensaje genérico. | M | M | HT-04.1 |
| [x] | HT-04.3 | Guard de autenticación y de rol (decoradores), usuario y rol en el contexto de la petición (alimentan el helper de HT-05.3) y obligación de cambiar la contraseña inicial o temporal. | M | M | HT-04.2 |
| [x] | HT-04.4 | Pruebas: bloqueo, expiración, rechazo por rol. | S | M | HT-04.3, HT-22 |
| [x] | HT-18 | Primer administrador: la semilla `db/04_semilla.sql` lo crea sin contraseña válida; script de recuperación que define la contraseña y permite recuperar el acceso. | S | M | HT-04.2 |
| [x] | HT-21 | Política de acceso a solicitudes en un solo lugar (guard y servicio) con pruebas de rechazo. La base repite las reglas con RLS (HT-27); aquí se prueba que NestJS responde con el mensaje adecuado antes de llegar a la base. | M | M | HT-04.3 |
| [x] | HT-21b | Quién puede pedir cada cambio de estado también en la base (D-109): el programador solo cancela y el DBA no devuelve a Asignado; prueba T16 en `db/05` y comparación con la política de HT-21. Surgió de la prueba de HT-21. | S | M | HT-21 |
| [x] | HT-24 | Seguridad web: CSRF, cabeceras de seguridad, validación de toda entrada (DTO con lista blanca), consultas parametrizadas, escape de salida y límite de intentos de login. | M | M | HT-04.3 |
| [x] | HU-01 | Iniciar y cerrar sesión. | M | M | HT-04.3, HT-03 |
| [x] | HU-02 | Navegación restringida por rol y pantalla "Acceso denegado". | S | M | HU-01 |
| [x] | HU-03 | Gestionar usuarios. | M | M | HU-01, HT-25 |
| [x] | HU-04 | Mi cuenta (contraseña y nombre de usuario). | S | M | HU-01 |

*(HT-04 es una sola tarea L entregada en cuatro partes; el hito tiene 11 tareas.)*

**Nota:** el DBA y el administrador aterrizan en una pantalla de Inicio **provisional** y el programador en una "Mis solicitudes" **provisional** hasta que existan HU-51 (H8) y HU-22 (H6). La navegación y la protección por rol sí quedan completas.

**Terminado cuando:** los tres roles entran, cada uno ve su menú, una URL no permitida devuelve el rechazo, el administrador crea usuarios y restablece contraseñas, y las pruebas de rechazo por rol pasan.

## H3 · Catálogos y datalist
**Meta:** los valores de apoyo y el comportamiento de sugerencias que usarán todos los formularios.

| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [x] | HT-07 | Endpoint de sugerencias por letra y aviso de duplicados al terminar de escribir, usando las funciones `normalizar_texto()` y `normalizar_nombre()` de la base (sin columna `nombre_normalizado`, D-91) y `sugerencias_texto()` para el programador. | M | M | H2 |
| [x] | HT-07b | RLS en `proyecto` (D-110): el programador ve los nombres de los proyectos vigentes, no los eliminados (no puede filtrar por `eliminado_en`); prueba T17 en `db/05`. Surgió de la prueba de HT-07. | S | M | HT-07 |
| [x] | HT-11 | Catálogos genéricos: estado, conteo de uso, renombrar, desactivar, eliminar solo si no está en uso; áreas ligadas a su dependencia (la cascada al desactivar ya la hace un trigger). | M | M | HT-16.1, HT-05.4 |
| [x] | HU-05 | Mantener catálogos (selector lateral agrupado). | M | M | HT-11 |
| [x] | HU-48 | Dependencias y áreas. | S | M | HU-05 |
| [x] | HU-06 | Datalist con sugerencias (componente reutilizable). | M | M | HT-07 |

**Terminado cuando:** el departamento agrega, renombra y desactiva valores y elimina los que no están en uso; el programador nunca puede crear uno; el componente de datalist está listo para reutilizarse. El programador con "Ver el existente" solo lo selecciona (D-90).

## H4 · Infraestructura
**Meta:** el inventario de infraestructura y los componentes de listado y detalle que usarán los demás módulos.

| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [x] | HU-16.1 | Listado genérico en el API: búsqueda normalizada, filtros, orden, paginación y "mostrar eliminados". | M | M | H3 |
| [x] | HU-16.2 | Componente de tabla: 12 filas (12, 25, 50, 100, todas), filas de altura fija, menú y encabezado fijos. | M | M | HU-16.1, HT-03 |
| [x] | HU-16.3 | Filtros en la interfaz y criticidad como texto sencillo. | S | M | HU-16.2 |
| [x] | HU-17 | Detalle con relaciones navegables (componente genérico). | M | M | HU-16.3 |
| [x] | HU-18 | Estado de registro, "No aplica" y campos pendientes. | S | M | HU-16.3 |
| [x] | HU-19 | Historial de cambios en el detalle. | M | M | HU-17, HT-05.4 |
| [x] | HU-07 | Redes y VLANs (con forti). | M | M | HU-17, HU-18 |
| [x] | HU-08 | Direcciones IP. | M | M | HU-07 |
| [x] | HU-09 | Hosts físicos. | S | M | HU-08 |
| [x] | HU-10 | Servidores virtuales. | M | M | HU-09 |

*(HU-16 es una sola tarea L entregada en tres partes; el hito tiene 8 tareas.)*

**Nota:** en H4 cada tipo queda con alta, listado, detalle e historial. Editar, eliminar, restaurar y activar o inactivar los cinco tipos de infraestructura llegan en H5 con HU-49, HU-15 y HU-45, que aplican a todo el inventario. El campo de fecha de vencimiento de la VM, IP y VLAN llega en H8 (HU-46); hasta entonces nacen indefinidos (sin fecha).

**Terminado cuando:** se recorre red → VLAN → IP → host → VM navegando entre detalles; el historial se ve en cada registro; no se puede asignar la misma IP a dos equipos; y los listados cumplen 12 filas por página y responden en menos de 2 s.

## H5 · Proyectos y servicios
**Meta:** todo el inventario de servicios con sus relaciones, edición, eliminación y restauración.

| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [x] | HU-11 | Proyectos (con aviso de duplicado). | M | M | H4 |
| [x] | HU-12 | Servicios: aplicaciones y APIs (alta común con extensión). | M | M | HU-11, HT-17 |
| [x] | HU-13 | Servicios de base de datos, con respaldos. | M | M | HU-12 |
| [x] | HU-50 | API: alta, detalle, edición y eliminación. Cubierta por HU-12, HU-14, HU-49 y HU-15. | M | M | HU-12 |
| [x] | HU-14 | Dependencias entre servicios (consume y consulta). Al editar, las filas de `servicio_relacion` se reemplazan y el cambio queda en el historial. | S | M | HU-12, HU-13 |
| [x] | HU-44.1 | Paso 1 del alta: "¿activo?" y Notas, sin la pregunta de origen todavía. | S | M | HU-12 |
| [x] | HU-45 | Activar o inactivar un registro (los nueve tipos). | S | M | HU-44.1 |
| [x] | HU-49 | Editar un registro con el mismo formulario del alta (los nueve tipos). En tres cortes: Hecha en tres cortes: A (red, VLAN, IP, host y servidor virtual), B (proyecto, aplicación y API) y C (base de datos con sus respaldos). | M | M | HU-12, HU-44.1 |
| [x] | HU-15 | Eliminación lógica y restauración con motivo (los nueve tipos). | M | M | HT-06, HU-17, HU-49 |

**Terminado cuando:** se da de alta un proyecto con una aplicación, una API y una BD relacionadas entre sí y con su VM; los **nueve** tipos del inventario se editan, activan o inactivan, eliminan y restauran con motivo; el historial muestra cada cambio; y un DBA no puede eliminar con dependientes vigentes.

## H6 · Solicitudes del programador
**Meta:** el programador pide servicios y da seguimiento. Aún sin atención del departamento.

| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [x] | HU-20 | Crear solicitud: datos generales y proyecto (texto libre con sugerencias, sin crear catálogo). Solo pantalla y validación; el guardado (folio, fecha y usuario) se comprueba en HU-21.1. | M | M | HU-06, HT-20 |
| [x] | HU-21.1 | API de alta de solicitud en una transacción: folio, tarjetas y evento `creada` en `historial_solicitud`. | M | M | HU-20, HT-21 |
| [x] | HU-21.2 | Pantalla de servicios solicitados (aplicación, API, BD; BD solo con nombre y su diálogo; **fecha de vencimiento por tarjeta con un calendario** que bloquea el primer mes y la opción "Indefinido"). | M | M | HU-21.1 |
| [x] | HU-21.3 | Paso de confirmación y envío; si algo falla no se guarda nada. | S | M | HU-21.2, HT-25 |
| [x] | HU-22 | Mis solicitudes (reemplaza la pantalla provisional de H2). | S | M | HU-21.3 |
| [x] | HU-23 | Detalle de mi solicitud (VM e IP a través del servicio creado). | M | M | HU-22 |
| [x] | HU-24 | Editar mi solicitud (bloqueos, etiqueta, control de versión). | M | M | HU-23, HT-19 |
| [x] | HU-25 | Cancelar mi solicitud (el efecto sobre lo creado llega en H7). | S | M | HU-23 |
| [x] | HU-40 | Historial de mi solicitud. | S | M | HU-23 |

*(HU-21 es una sola tarea L entregada en tres partes; el hito tiene 7 tareas.)*

**Terminado cuando:** el programador crea una solicitud con varias tarjetas, la edita, la cancela y solo ve las suyas; no se crea nada en el inventario al enviarla; un programador no puede abrir la solicitud de otro (prueba de rechazo, también contra la base).

## H7 · Gestión de solicitudes
**Meta:** el departamento atiende las solicitudes de principio a fin.

| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [x] | HU-26 | Bandeja del administrador. | M | M | H6 |
| [x] | HU-27 | Asignar y reasignar. | S | M | HU-26 |
| [x] | HU-28 | Mis asignaciones (el DBA ve solo las suyas). | S | M | HU-27 |
| [x] | HU-54 | Detalle de la solicitud para el departamento (datos, elementos, Notas, historial, etiqueta). | M | M | HU-27 |
| [x] | HU-29 | Cambiar el estado de una solicitud (transiciones de `docs/reglas-de-negocio.md`; la base las valida). | M | M | HU-54 |
| [x] | HU-34 | Historial de una solicitud. | S | M | HU-54 |
| [x] | HU-31 | Notas de la solicitud. | S | M | HU-54 |
| [x] | HU-53 | Modificar la solicitud (encargado y administrador). | S | M | HU-29, HT-19 |
| [x] | HU-44.2 | Paso 2 del alta: pregunta de origen y vínculo con la tarjeta (ruta B) en proyecto y servicio. | M | M | HU-29 |
| [x] | HU-30.1 | Ruta A: botón "Crear en el inventario" por tarjeta y por proyecto nuevo, con alta ya ligada; evento `elemento_creado`. | M | M | HU-44.2, HU-54 |
| [x] | HU-30.2 | Finalizar: validación de elementos, diálogo bloqueante con la lista de pendientes y confirmación. | M | M | HU-30.1 |
| [x] | HU-52 | Ver la solicitud de origen desde un servicio o proyecto, en solo lectura. | S | M | HU-30.1 |
| [x] | HU-32 | Cancelar una solicitud (administrador o encargado, con motivo). | S | M | HU-29 |
| [x] | HU-47 | Efecto de cancelar sobre lo ya creado (regla automática en NestJS: vencimiento al día siguiente, firmado por quien cancela, misma transacción; D-92, D-93). | M | M | HU-32, HU-30.1, HU-25, HT-23 |
| [x] | HU-42 | Reabrir una solicitud finalizada. | S | M | HU-30.2 |
| [x] | HU-33 | Archivo de solicitudes. | S | M | HU-29 |

*(HU-30 es una sola tarea L entregada en dos partes; el hito tiene 15 tareas.)*

**Notas:** (a) la zona horaria America/Mazatlan (HT-23) se usa para calcular "el día siguiente" de la cancelación; (b) no hay conteo desde la finalización: finalizar ya no toca ninguna fecha (D-92); (c) "Servicios por vencer" aún no existe hasta H8, así que la etiqueta "Solicitud cancelada" se ve cuando llegue HU-43.

**Terminado cuando:** una solicitud recorre Solicitado → Asignado → En curso → Pendiente → En curso → Finalizado con elementos creados y ligados; no se puede finalizar con tarjetas sin crear; cancelar marca los servicios creados con vencimiento el día siguiente; un DBA que no es el encargado no puede modificarla, cancelarla ni reabrirla (pruebas de rechazo); y la reasignación y la reapertura dejan su motivo en el historial.

## H8 · Vigencia, Inicio y salidas
**Meta:** control del tiempo de vida de los servicios, el Inicio de los usuarios del departamento y los reportes.

| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [x] | HT-10 | Consulta de "Servicios por vencer" sobre `fecha_vencimiento` (rangos, colores y orden) y utilidades de fecha del calendario (primer mes bloqueado, mínimo mañana). Ya no hay regla de conteo ni cálculo desde meses (D-92). | S | M | H7 |
| [x] | HU-46 | Fecha de vencimiento (calendario con "Indefinido") en proyecto, servicio, VM, IP y VLAN (formularios, detalle y listados). | M | M | HT-10 |
| [x] | HU-43 | Servicios por vencer (cuatro colores y etiqueta "Solicitud cancelada"). | M | M | HU-46 |
| [x] | HU-51 | Inicio del DBA y del administrador (reemplaza la pantalla provisional de H2). | S | M | HU-43, HU-28 |
| [x] | HU-35 | Exportar inventario a Excel y PDF (ExcelJS y pdfmake). | M | M | H4, H5 |
| [x] | HU-36 | Exportar solicitudes. | S | M | HU-35, H7 |
| [x] | HU-37 | Panel de indicadores. | M | D | H5 |
| [x] | HU-41 | Indicadores de solicitudes (solo administrador). | S | D | HU-37, H7 |

**Terminado cuando:** el Inicio muestra mis solicitudes por estado y los servicios por vencer con sus cuatro colores; un servicio cancelado aparece arriba con su etiqueta; se exporta un listado filtrado a Excel y PDF; y el programador no ve "Servicios por vencer".

## H9 · Importar y puesta en marcha
**Meta:** datos reales cargados y el sistema funcionando en el servidor interno.

| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [ ] | HT-12.1 | Lectura de Excel con ExcelJS y plantilla de Excel por cada tipo (nueve tipos). | M | M | H4, H5 |
| [ ] | HT-12.2 | Validación por fila: formato, duplicados, valores fuera de catálogo y padres por nombre normalizado (las funciones de la base, D-91). | M | M | HT-12.1 |
| [ ] | HT-12.3 | Vista previa y creación en una sola transacción con historial "importación". | M | M | HT-12.2 |
| [ ] | HU-38.1 | Paso 1, Subir archivo y elegir el tipo. | S | M | HT-12.1 |
| [ ] | HU-38.2 | Paso 2, Revisar (resumen y tabla de problemas con Corregir, Omitir fila, Agregar a la lista). | M | M | HT-12.2 |
| [ ] | HU-38.3 | Paso 3, Confirmar y "Importación terminada". | S | M | HT-12.3 |
| [ ] | HT-09.2 | Respaldo periódico de la base del sistema (con una restauración de prueba) y despliegue en el servidor interno, con el ajuste de parámetros de PostgreSQL al hardware. | M | M | HT-13 |
| [x] | HT-28 | Ejecutor de migraciones del esquema (D-100): desde el primer despliegue cada cambio es un archivo numerado en `db/migraciones/`; el ejecutor aplica en orden los que faltan y anota cada uno en una tabla de control (con su prueba y `prisma db pull` después). Debe existir antes del primer despliegue a producción. | S | M | HT-13 |
| [x] | HT-30 | Animaciones según `docs/animaciones.md` (18 puntos elegidos por el usuario; D-157). | M | P | H8 |
| [ ] | HT-26 | Pruebas de rendimiento: 30 usuarios concurrentes, consultas bajo 2 s, exportaciones de varios miles de registros, revisión de índices. | M | M | H8 |

*(HT-12 y HU-38 son de tamaño L y se entregan en las partes de arriba; el hito tiene 4 tareas.)*

**Orden de carga recomendado:** forti, red, VLAN, IP, host, VM, proyecto y servicios (D-78).

**Terminado cuando:** se importan los listados reales con el historial "importación"; la restauración de prueba del respaldo funciona; las pruebas de rendimiento cumplen RNF-REN-01 a 03; y los usuarios aceptan el sistema.

## Fase posterior
| Estado | ID | Tarea | Tam. | Prior. | Depende de |
|:-:|---|---|:-:|:-:|---|
| [ ] | HU-39 | Colaboradores en una solicitud. | — | M (posterior) | H7 |

---

## Decisiones tomadas al armar este backlog
Todas siguen los documentos vigentes; se listan para que las revises.

1. **HU-54 (nueva).** RF-GES-10, RF-GES-16 y RF-SOL-15 no tenían una historia para el DBA y el administrador: el detalle de la solicitud con elementos, Notas, historial y la etiqueta "Editada después de asignar".
2. **Tareas técnicas nuevas, derivadas de requisitos no funcionales sin tarea:** HT-22 (pruebas, necesaria para la definición de terminado), HT-23 (zona horaria, RNF-OPE-08), HT-24 (CSRF, XSS e inyección, RNF-SEG-03), HT-25 (errores en español, confirmaciones y avisos, RNF-USA-01 y 04) y HT-26 (RNF-REN-01 a 03). HT-09 se divide: logs en H2 (HT-09.1) y respaldo y despliegue en H9 (HT-09.2).
3. **HU-45 pasa de "servicio" a "registro"**, como dicen RF-INV-18 y D-57 (activar o inactivar aplica a todo el inventario).
4. **HT-10 ya no incluye la regla de cancelación**; la construye HU-47 en H7, que es donde existe la cancelación.
5. **Fecha de vencimiento (D-92, reemplaza al "tiempo de actividad" de la v1.0):** la columna `fecha_vencimiento` existe desde H1 (vacía = indefinido). El calendario aparece en H6, en las tarjetas de la solicitud (HU-21.2), y en H8 en los formularios del inventario (HU-46). Lo creado en H4 a H7 con datos de desarrollo no necesita migración de datos.
6. **Pantallas provisionales:** en H2 el DBA y el administrador aterrizan en un Inicio mínimo y el programador en una "Mis solicitudes" mínima; se reemplazan en H8 (HU-51) y H6 (HU-22).
7. **Edición, eliminación, restauración y activación de los tipos de H4** (red, VLAN, IP, host, VM) se entregan en H5 junto con los demás tipos (HU-49, HU-15, HU-45); el "Terminado cuando" de H5 exige probarlos en los nueve tipos.
8. **HT-03 y componentes:** la tabla se construye en HU-16 y el datalist en HU-06 (en la versión anterior, HT-03 también los mencionaba).
9. **HU-11** queda en tamaño M (el plan decía M y la historia S).
10. **Certificado HTTPS:** en desarrollo se usa uno local; el certificado interno de producción es un prerrequisito de H9 (D-88).
11. **Base de datos ya escrita (3 de diciembre de 2026):** el esquema, los triggers, los roles, la semilla y las pruebas están en `db/` (D-91 a D-98). Las tareas HT-16, HT-05.1, HT-05.2 y HT-08 pasan a `[~]` (cargar y verificar); HT-05.3, HT-06, HT-17, HT-19, HT-20 y HT-23 conservan solo la parte de NestJS y de utilidades, porque la regla vive también en la base (D-96).
12. **HT-27 (nueva):** roles de PostgreSQL y RLS conectados a NestJS (D-97), con la regla de que cada petición, lecturas incluidas, asuma el rol del usuario y que el programador consulte siempre con `select`. Se solapa con HT-21, que sigue siendo la política de NestJS.
13. **Sin usuario «Sistema» (D-93):** desaparece de HT-16.1 y de HU-47; los cambios automáticos los firma quien cancela o finaliza.
14. **Documentos ajustados (v1.2):** `HISTORIAS-DE-USUARIO.md` ya está corregido según D-92 y D-93 (vencimiento por fecha, sin usuario «Sistema», sin migraciones de Prisma). El documento de requisitos (`02-requisitos.md`) conserva esos puntos viejos, pero no está en el repositorio.
15. **Trazabilidad retirada (v1.2):** la tabla requisito → historia → hito se quitó del repositorio; cada historia indica en su línea «Cubre» qué requisitos y decisiones implementa. La tabla completa sigue en el archivo de consulta (Project).
