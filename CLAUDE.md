# Inventario de Servicios y Solicitudes — Departamento de Base de Datos

Sitio web interno (intranet) para que el departamento de Base de Datos:

- Lleve el inventario de lo que administra: proyectos, servicios (aplicaciones, APIs y bases de datos), servidores virtuales, hosts físicos, direcciones IP, redes y VLANs.
- Reciba solicitudes de los programadores (un proyecto y sus servicios), las asigne y les dé seguimiento hasta cerrarlas.

## Estado actual

4 de diciembre de 2026. Las reglas de negocio, las historias, los atributos (v1.3) y el backlog están consolidados con D-87 (alcance, vínculo y permisos de las solicitudes) y D-88 (decisiones técnicas); D-89 y D-90 cerraron las últimas preguntas. La base de datos ya está definida en SQL (`db/00_crear_bd.sql` a `db/05_pruebas.sql`, probada en PostgreSQL 16) y sus decisiones son D-91 a D-98: sin `nombre_normalizado`, vencimiento por fecha, sin usuario «Sistema», sin `programador_id`, extensión obligatoria, reglas en la base, roles y RLS, y convenciones físicas. Las pantallas (módulos 0 a 7) están diseñadas en Claude Design y se agregan a `docs/diseno/`. El backlog y las historias de usuario están en la raíz del repositorio (`BACKLOG.md` y `HISTORIAS-DE-USUARIO.md`) y son la guía para programar. Hito H0 de `BACKLOG.md` terminado (repo, Docker, HTTPS, pruebas, arquitectura): HT-01 terminada (monorepo pnpm con lint, formato y `pnpm verify`); HT-02 terminada (API NestJS 12 con Prisma 7 conectada con `app_api`, `pnpm db:create` que aplica `db/00` a `db/04`, y la función `sugerencias_texto()` que faltaba en `db/02`); HT-22 terminada (Vitest en API y web, base aislada `inventario_pruebas` con `db/05` en cada corrida, utilidades de rechazo por rol y `pnpm verify` con pruebas); HT-13 terminada (Docker Compose con db, db-init, api, web y proxy nginx HTTPS; `/api/health`; web SvelteKit mínima con adapter-node); HT-14 terminada (`docs/07-arquitectura.md` y `docs/09-convenciones.md`); el código está en inglés (D-99) y el hito H0 está cerrado; hito H1 (esquema y auditoría) en curso: HT-16.1 a HT-16.5, HT-05.1 y HT-05.2 terminadas (esquema cargado en Prisma con `pnpm db:pull`, 32 modelos); HT-08 terminada (las semillas son datos de ejemplo; se vaciará la base al final, D-101); HT-05.3 terminada (`TransactionService.run()`, único acceso a la base; corrigió `registrar_historial()`, D-102); HT-05.4 terminada (`historial.spec.ts`: el historial desde NestJS con roles reales); HT-27 terminada (roles y RLS probados desde NestJS con la base real; D-103: alta de solicitud con las columnas que envía Prisma y `validar_asignado()` sin `SELECT *`); HT-06 terminada (`EliminacionLogicaService`, filtros `soloVigentes` y `filtroEliminados`, y errores de dominio de la base); HT-17 terminada (`ServicioService`: servicio y extensión en una transacción con el mismo `cambio_id`, relaciones y errores de dominio); HT-19 terminada (`SolicitudService.update()` con control de versión en un solo `UPDATE ... WHERE id AND version`; probada también con transacciones reales simultáneas, `test/utils/committed.ts`); HT-20 terminada (el folio, probado con altas simultáneas reales en `folio.spec.ts`: consecutivo, sin repetirse, sin huecos si la alta no se confirma, y sin cambiar); HT-23 terminada (`packages/shared` con las utilidades de fecha de America/Mazatlan, compilado a `dist/` y usado por la API; `TZ` en los contenedores); HT-29 terminada (corrección de tres errores de TypeScript que impedían construir la imagen de la API, y `pnpm verify` ahora revisa tipos con `pnpm typecheck`); HT-15 terminada (`pnpm db:seed` carga datos ficticios de desarrollo, probados en una base temporal por `seed-dev.spec.ts`); todas las tareas de H1 están terminadas y se verificó su «Terminado cuando»; hito H2 (acceso) en curso: HT-03 terminada (armazón de la web con menú por rol y componentes de formulario hechos a mano con Tailwind, según las pantallas de `design/`; `menuFor(rol)` en `packages/shared`); HT-25 terminada (error único de la API con mensajes en español, cliente HTTP de la web, avisos, diálogos de confirmación y bloqueante, y `Alert`); HT-09.1 terminada (logs en JSON con una línea por petición, `requestId` y el `errorId` del error inesperado; `LOG_FORMAT`); HT-04.1 terminada (`PasswordService` argon2id, `SessionService` con el token guardado solo como SHA-256, cookie `__Host-sid` y limpieza de sesiones vencidas); HT-04.2 terminada (`POST /api/auth/login` y `/api/auth/logout`, mensaje genérico, bloqueo de 15 minutos tras 5 intentos, probado también con fallos simultáneos reales); HT-04.3 terminada (guards globales de autenticación y de rol: toda ruta exige sesión salvo `@Public()`, `@Roles`, `@AllowPasswordChange`, `contextOf()` y `GET /api/auth/me`); HT-04.4 terminada (pruebas de acceso por HTTP real: cookie, bloqueo y expiración con el reloj adelantado, rechazo por rol y revisión de que solo login, logout y health son públicas); HU-01 terminada (pantalla `/login`, `locals.usuario` desde `/api/auth/me` en `hooks.server.ts`, cierre de sesión, sesión vencida, aviso de contraseña temporal y esqueletos de Inicio y Mis solicitudes); HU-02 terminada (`rutaPermitida()` en `packages/shared`, 403 desde el layout `(app)` con las pantallas «Acceso denegado» y «Registro no encontrado»); HU-04 terminada (`/api/cuenta` y `/mi-cuenta`: cambio de contraseña con verificación de la actual, cierre de las otras sesiones y nombre de usuario; D-104); HT-18 terminada (`pnpm db:admin-password`: define la contraseña del primer administrador o recupera el acceso desde la línea de comandos, sin ruta web; D-105); HU-03 terminada (`/api/usuarios` y `/administracion/usuarios`: listado con búsqueda y filtros, alta, edición de nombre y rol, restablecer contraseña, desactivar y activar; un administrador no se desactiva ni cambia su rol, y para quitárselo a otro hace falta la contraseña de ese administrador; D-106); HT-24 terminada (seguridad web, D-107: CSRF por `Origin` con `PUBLIC_ORIGIN` obligatoria, la API solo lee JSON, cabeceras en el proxy y CSP con nonce en SvelteKit, `no-store`, límite de 20 fallos por IP en 15 minutos, cuerpo de 64 kb y una prueba que recorre todas las rutas que escriben); HT-21 terminada (política de acceso a solicitudes en un solo lugar, D-108: `decidirAccesoSolicitud` en `packages/shared` y `SolicitudAccessService` en la API; una prueba compara la política con la base real para cada rol, acción y estado, y dejó ver que la base no impedía que el programador cambiara el estado de su solicitud); HT-21b terminada (cierra ese hueco en `db/02`, D-109: el programador solo cancela y el DBA no devuelve a Asignado, comprobado por el rol real de PostgreSQL, con la prueba T16 de `db/05`); con ellas quedan terminadas todas las tareas de H2; hito H3 (catálogos y datalist) terminado: HT-07 terminada (`GET /api/sugerencias` y `/api/sugerencias/parecido`: sugerencias por letra y aviso de «ya existe uno parecido» con las funciones de normalización de la base, para 20 entidades; el programador solo pide proyecto, dependencia, área, lenguaje y motor; D-110) y HT-07b (RLS en `proyecto` para que el programador no vea los eliminados, prueba T17 de `db/05`) y HT-11 (API de catálogos genéricos, `/api/catalogos`: listar con «En uso», agregar, renombrar, desactivar, activar y eliminar solo lo que no se usa; D-111) y HU-06 (componente `Datalist` con sugerencias por letra y aviso de «ya existe uno parecido», adelantado antes de HU-05; D-112) y HU-05 (pantalla `/administracion/catalogos`: selector por grupos, lista con «En uso», agregar, renombrar, desactivar, activar y eliminar; D-113) y HU-48 (dependencias con sus áreas: columna y «Ver áreas», filtro por dependencia y «Agregar área» con la dependencia elegida de la lista; D-114); todas las tareas de H3 están terminadas y se verificó su «Terminado cuando»; hito H4 en curso: HU-16.1 terminada (`GET /api/listados/:entidad`: búsqueda sin acentos, filtros, orden, páginas de 12/25/50/100/todos y eliminados para redes, VLANs, IP, hosts y servidores virtuales, con la prueba de 10 000 direcciones en menos de 2 s; D-115); HU-16.2 terminada (componente `DataTable` con encabezado y pie fijos, filas de 44 px, 12/25/50/100/todas, orden por encabezado y búsqueda en vivo, y los cinco listados de lectura del menú de Inventario; D-116). HU-16.3 terminada (barra de filtros de los listados: listas desplegables, «Mostrar eliminados», recuadros de filtros activos y «Quitar filtros»; `disponibilidad` de la IP en la API; la criticidad como texto sencillo queda como regla probada; `pnpm verify` ahora construye la web; D-117). HU-17 terminada (detalle de Red, VLAN, IP, Host físico y Servidor virtual con pestañas Datos y Relaciones, enlaces entre registros y `GET /api/inventario/:entidad/:id`; las acciones están en su lugar pero desactivadas hasta H5; D-118). HU-18 terminada (marcas de estado, campos pendientes calculados al consultar con un solo registro en la API, casilla «Con campos pendientes» y «No aplica» en las celdas vacías; D-119). HU-19 terminada (pestaña «Historial de cambios» del detalle: `GET /api/inventario/:entidad/:id/historial` con guardados agrupados por `cambio_id`, 25 por página con «Ver más», los ids de otros registros dicho con su nombre y el motivo de las restauraciones; D-120). HU-07 terminada (alta de redes y VLANs: `POST /api/inventario/:entidad`, pantalla `/inventario/<seccion>/nueva` y un solo formulario para las dos; el forti se elige o se agrega en la misma transacción, el nombre repetido es 409 bajo su campo y un forti distinto al de la red solo avisa; D-121). `siguiente_folio()` también quedó `SECURITY DEFINER` (D-102, prueba T13). Se programa con backend real por cortes verticales (pantalla + API + base de datos). `apps/api` aún no tiene controladores de negocio (solo `auth` y `health`), y `apps/web` el armazón, los avisos y diálogos, el inicio y cierre de sesión, y esqueletos de Inicio y Mis solicitudes. Una pregunta abierta: P-85 (alta disponibilidad, se revisa conforme avance el proyecto).

## Stack

| Capa | Tecnología |
|---|---|
| Frontend | SvelteKit |
| Backend / API | NestJS (TypeScript) |
| Base de datos | PostgreSQL 16 (esquema creado con SQL: tablas, triggers, roles y RLS) |
| ORM | Prisma, que lee la base con `prisma db pull`; no se usa `prisma migrate dev` desde el `schema.prisma` (D-98) |
| Historial del inventario | Triggers de PostgreSQL + usuario por `set_config` dentro de una transacción interactiva (un solo helper) |
| Permisos | En NestJS y en la base de datos: roles de PostgreSQL, permisos por columna y RLS (D-97) |
| Despliegue | Docker Compose con proxy HTTPS (`/` a SvelteKit, `/api` a NestJS) |

Son dos aplicaciones (SvelteKit y NestJS) en un monorepo (`apps/web`, `apps/api`, `packages/shared`). Motivos en `docs/decisiones.md` (D-88, D-97, D-98).

## Roles (resumen)

| Rol | Usuarios | Puede |
|---|---|---|
| Programador | Varios | Crear solicitudes; ver, editar y cancelar solo las suyas hasta antes de Finalizado; ver de cada servicio creado su VM e IP. No ve el inventario general, las Notas ni solicitudes ajenas. Nunca crea valores de catálogo. |
| Trabajador de BD (en la interfaz, DBA) | ~10 | Consultar y editar el inventario completo; ver en listados solo sus solicitudes asignadas; modificar, cancelar y reabrir solo las que atiende; mantener catálogos, restaurar con motivo e importar. |
| Administrador | 2-3 | Todo lo del DBA, más ver y modificar todas las solicitudes, asignar y reasignar, y gestionar usuarios. |

La matriz completa está en `docs/reglas-de-negocio.md`.

## Reglas que no se deben romper

- **Eliminación lógica** (`eliminado_en`) en todo el inventario: nunca `DELETE` físico de registros de negocio (la base lo impide con un trigger; las únicas excepciones son `servicio_relacion` y los valores de catálogo sin uso). Un registro con dependientes vigentes no se puede eliminar (D-76). Las solicitudes no se eliminan. Cualquier usuario del departamento restaura con motivo obligatorio (D-87).
- **Estado del registro:** activo o inactivo; Eliminado es `eliminado_en` (D-57, D-86). Distinto de los estados de solicitud.
- **Historial de cambios del inventario** por triggers de PostgreSQL en `historial_cambios` (una fila por campo, D-84). Toda escritura desde NestJS va dentro de una transacción interactiva de Prisma que fija usuario, solicitud y acción con `set_config`; el trigger rechaza escrituras sin usuario y ningún rol de base de datos puede insertar, actualizar ni borrar en esa tabla (D-88, D-97). No existe usuario «Sistema»: los cambios automáticos los firma quien ejecuta la acción (D-93).
- **Historial de estados de las solicitudes:** tabla propia (`historial_solicitud`) escrita por NestJS.
- **Autenticación** con cuentas propias, contraseñas con argon2id, sesión en servidor (cookie httpOnly, tabla `sesion`, con una tarea que borra las expiradas), bloqueo de 15 minutos tras 5 intentos fallidos, expiración a 60 minutos de inactividad.
- **No guardar credenciales** de los servicios en el inventario.
- **Los permisos se validan dos veces** (D-97): en NestJS (guards y una sola política de acceso a solicitudes) y en la base de datos. NestJS se conecta con `app_api`, que no tiene permisos propios: cada petición, lecturas incluidas, va en una transacción que empieza con `SET LOCAL ROLE` del rol del usuario y fija `app.usuario_id`. Las consultas del programador con Prisma usan siempre `select` con las columnas permitidas. Entrar por URL a algo no permitido devuelve rechazo, no datos.
- **Reglas que también viven en la base** (D-96): transiciones de la solicitud, `cerrada_en`, `version`, requisitos para finalizar, al menos una tarjeta, servicio con su extensión, IP en un solo equipo, liberación de la IP al eliminar una VM o un host, y las demás de `db/02_triggers.sql`. NestJS las repite para dar mensajes claros, pero no son la única barrera.
- **Solicitud:** la entidad se llama Solicitud (no "oficio"); solo se guarda el número de oficio. Cada solicitud tiene un folio consecutivo que no cambia con el estado. El programador que la creó es `creado_por_id` (no hay `programador_id`, D-94).
- **Qué se pide:** una solicitud pide únicamente un proyecto (nuevo o existente) y servicios (aplicación, API, base de datos), cada uno como tarjeta (`elemento_solicitado`). No se piden VMs, IP, VLANs, redes ni hosts físicos (D-87): la VM se relaciona con los servicios y la IP con la VM, por el inventario.
- **Vínculo solicitud–servicio:** la tarjeta tiene un `servicio_id` único y nulo. El proyecto nuevo se guarda como `proyecto_nuevo_nombre` y se vincula con `proyecto.solicitud_origen_id`. Servicio, VM e IP no llevan `solicitud_origen_id`. Todo servicio tiene su fila de extensión (1 : 1, D-95).
- **Nada se registra solo en el inventario:** el encargado crea proyecto y servicios uno a uno (ruta A desde la solicitud, ruta B desde el inventario eligiendo solicitud y tarjeta). Para finalizar todas las tarjetas deben estar creadas (D-59).
- **Dependencia, área y proyecto** escritos por el programador quedan como texto en la solicitud; el DBA decide si los crea en el catálogo.
- **Estados de solicitud:** Solicitado → Asignado → En curso ⇄ Pendiente → Finalizado, más Cancelado. Reabrir es Finalizado → Pendiente (solo administrador o encargado, con motivo).
- **Edición y cancelación** (D-87): el programador edita y cancela en cualquier estado hasta antes de Finalizado (motivo obligatorio desde Asignado). Tarjetas y proyecto ya creados quedan bloqueados. Solo el administrador y el encargado modifican, cancelan y reabren. Edición concurrente con `version`.
- **Vencimiento** (D-92): proyecto, servicio, VM, IP, VLAN y tarjeta tienen solo `fecha_vencimiento` (vacía = indefinido); no hay duración en meses ni conteo desde la finalización. Se elige en un calendario (la web bloquea el primer mes) y la base exige que sea al menos un día posterior a hoy al guardarla o cambiarla.
- **Cancelar** (D-68, D-92, D-93): los servicios y el proyecto creados para la solicitud reciben vencimiento el día siguiente, con la nota de cancelación y la etiqueta "Solicitud cancelada" en Servicios por vencer; VMs e IP no se tocan. Lo hace NestJS en la misma transacción y firma quien cancela.
- **Visibilidad:** cada DBA ve en sus listados solo sus solicitudes; las ajenas, en solo lectura, desde el servicio creado para ellas. Sin hilo de comentarios: la solicitud tiene el campo Notas (interno).
- **Relaciones entre servicios** (D-80): aplicación y API consumen aplicaciones y APIs y consultan bases de datos; una base de datos no consume ni consulta.
- **Catálogos** (D-89): todos se comportan igual, sin "cerrados" ni "abiertos". Se agregan, renombran, desactivan y activan; un valor en uso solo se desactiva, y uno sin uso (En uso = 0) se puede eliminar de verdad (D-90). Tipo de componente no lleva "Base de Datos" ni "API / Microservicio". La VLAN se identifica por su nombre (D-81).
- Sin funciones de migración (solo las banderas "Migrar a Nube" y "Convertir a contenedor" en VMs).
- Los campos de texto usan datalists con búsqueda sin mayúsculas, espacios ni acentos, con las funciones `normalizar_texto()` y `normalizar_nombre()` de la base. No hay columnas `nombre_normalizado` (D-91).
- **Índices** (D-98): no se indexan columnas que cambian seguido (`actualizado_en`, `estado` del inventario, `version`, `ultima_actividad_en`, `expira_en`) para conservar los UPDATE HOT.
- Exportación a PDF y Excel; Importar desde Excel (DBA y administrador), cada tipo por separado. Sin notificaciones, adjuntos, prioridad ni fecha límite.
- `snake_case` en tablas, columnas y valores de lista (D-82). Ids `integer` autoincrementales; `timestamptz`; IP y CIDR con `varchar` y `CHECK`.
- Solo navegadores de escritorio (D-63). Interfaz y datos en español; zona horaria America/Mazatlan (D-90).
- **Idioma del código (D-99):** las palabras **técnicas** van en **inglés** (verbos y tipos como `create`, `find`, `Controller`, `Service`, `Dto`; comentarios, logs, mensajes de la línea de comandos, variables de entorno, scripts de `package.json`, servicios de Compose, títulos de pruebas, `/api/health`) y el **vocabulario de dominio** en **español**, también en el código: tablas, columnas, roles y catálogos de la base de datos y los nombres de las entidades (dependencia, área, proyecto, servicio, aplicación, API, base de datos, solicitud, tarjeta, catálogo, IP, VLAN…). Se combinan: `ServicioController`, `CreateSolicitudDto`, `findServiciosByProyecto`, `/api/servicios`. Siguen en español la interfaz y los mensajes al usuario, los mensajes de los triggers, los `.md` y los commits. Las reglas están en `docs/09-convenciones.md`.

## Mapa de documentación

En la raíz del repositorio:

- `BACKLOG.md`: qué programar y en qué orden (hitos H0 a H9, tareas con tamaño, prioridad y dependencias, "terminado cuando" de cada hito).
- `HISTORIAS-DE-USUARIO.md`: historias con criterios de aceptación, la definición de terminado y las historias técnicas.

En `design/`: las 201 pantallas exportadas de Claude Design (`project/`, sin renombrar sus archivos), el índice por módulo y un `LEEME.md` con sus reglas.

En `db/` (el esquema de la base de datos, en el orden en que se ejecutan):

- `00_crear_bd.sql`: crea la base `inventario` (UTF8, ICU es-MX, zona horaria America/Mazatlan).
- `01_esquema.sql`: enums, funciones de apoyo, tablas, `CHECK` e índices.
- `02_triggers.sql`: auditoría, historial, eliminación lógica, IP única, vencimiento, servicio y extensión, solicitudes.
- `03_roles.sql`: roles de PostgreSQL, permisos por columna y RLS (D-97); se puede volver a ejecutar.
- `04_semilla.sql`: primer administrador (sin contraseña válida) y valores de los catálogos.
- `05_pruebas.sql`: pruebas de las reglas; corre en una transacción con ROLLBACK y debe terminar con "TODAS LAS PRUEBAS PASARON".

En `docs/`:

- `reglas-de-negocio.md`: matriz rol × acción, cómo se aplican los permisos en la base, y el flujo de solicitudes (estados, transiciones, ediciones, creación de elementos, cancelación, vencimiento, visibilidad).
- `12-atributos.md`: atributos por entidad (v1.3); de aquí salen los campos de formularios y tablas.
- `decisiones.md`: decisiones D-01 a D-121 y sus motivos; una pregunta abierta (P-85, alta disponibilidad).
- `diseno/README.md`: reglas para usar las pantallas de `design/` y lista de lo que las decisiones cambiaron.
- `07-arquitectura.md`: cómo está armado el sistema (carpetas, API, web, base de datos, autenticación, despliegue) y qué parte ya existe; se actualiza al cerrar cada hito.
- `09-convenciones.md`: idioma y vocabulario de dominio en español (D-99), nombres, estilo, base de datos y cambios al esquema (D-100), API, errores, pruebas y Git.

**Documentos de consulta que no están en el repositorio:** `02-requisitos`, `05-modelo-de-datos`, `10-fuentes-de-datos` (se agrega al llegar a H9) y `13-revision-pre-backlog`. `decisiones.md` y `12-atributos.md` los citan; el criterio vigente está en las historias, en `12-atributos.md` y en `db/`. Los códigos `RF-`/`RNF-` de las historias vienen de ese documento de requisitos y son solo referencia. Los planes anteriores (`08-plan-implementacion`, `11-historias-de-usuario`) fueron reemplazados y no se consultan.

## Instrucciones para el asistente

### Regla de trabajo obligatoria: propuesta y autorización antes de programar

Esta regla aplica a **toda petición de programación**, venga del chat o del `BACKLOG.md`. **No se escribe, modifica ni elimina código, SQL ni archivos de la aplicación hasta que el usuario autorice la propuesta.** Cada petición se responde primero con una propuesta, siempre en este orden y en español:

1. **Paso que sigue:** qué petición o tarea del backlog (con su ID) se va a atender.
2. **Resumen sencillo:** en palabras simples, qué implica la funcionalidad y qué busca lograr.
3. **Explicación técnica:** cómo funciona a nivel de código (capas, flujo, reglas de la base y de NestJS que intervienen).
4. **Propuesta por secciones:**
   - Archivos que se **modificarán** y archivos que se **crearán**.
   - De qué manera: qué métodos, funciones, variables, tablas o rutas se crean, modifican o eliminan.
   - **Por cada archivo**, por qué se hace de esa manera.
5. **Alternativas:** otras formas de implementarlo y qué implica cada una (costo, riesgo, impacto en las reglas del proyecto).
6. **Espera de autorización:** la propuesta termina pidiendo el visto bueno. Solo después de que el usuario lo dé se implementa, y solo lo autorizado. Si durante la implementación aparece algo que cambia la propuesta, se detiene y se vuelve a consultar.

Cambios al propio `CLAUDE.md` o a la documentación que el usuario pida de forma explícita no necesitan esta propuesta previa.

### Reglas generales

1. Lee `docs/decisiones.md` antes de proponer cambios; ahí están las decisiones y su motivo.
2. Trabaja desde `BACKLOG.md`: toma el hito actual y, dentro de él, la primera tarea `[ ]` cuyas dependencias estén `[x]`. Márcala `[~]` al empezar y `[x]` solo al cumplir la definición de terminado de `HISTORIAS-DE-USUARIO.md`. No empieces un hito sin cumplir el "Terminado cuando" del anterior.
3. Una tarea a la vez, en cortes verticales: esquema y API, luego la pantalla, y al final la regla de permisos con su prueba de rechazo.
4. Lee los criterios de aceptación de la historia antes de programarla; los campos salen de `docs/12-atributos.md` y los permisos y el flujo de `docs/reglas-de-negocio.md`.
5. Las pantallas de `design/` (ver su `LEEME.md` y `INDICE-PANTALLAS.md`) son la referencia visual, no la lógica. Si una pantalla contradice una decisión (ver la lista en `docs/diseno/README.md`), manda `decisiones.md`.
6. Los cambios a la base de datos (D-100): **hasta el primer despliegue a producción (H9)** se edita el archivo correspondiente de `db/`, se recrea la base (`pnpm db:create --recreate`), se corre `db/05_pruebas.sql` (lo hace `pnpm verify`) y luego `prisma db pull`. **Desde el primer despliegue**, cada cambio es un archivo numerado en `db/migraciones/` con un ejecutor que anota cuáles ya se aplicaron (tarea pendiente en el backlog), seguido de `prisma db pull`. No se edita el esquema desde `schema.prisma`.
7. No inventes campos de formularios ni de tablas: los define el usuario. Lo marcado *(propuesta)* en `docs/12-atributos.md` ya quedó confirmado (D-89); la marca solo indica su origen.
8. Si algo contradice estos documentos, pregunta antes de cambiar el diseño y actualiza el documento correspondiente (y `docs/decisiones.md` si cambia una decisión).
9. Menciona el ID de la tarea en cada commit.
