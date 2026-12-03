# Inventario de Servicios y Solicitudes — Departamento de Base de Datos

Sitio web interno (intranet) para que el departamento de Base de Datos:

- Lleve el inventario de lo que administra: proyectos, servicios (aplicaciones, APIs y bases de datos), servidores virtuales, hosts físicos, direcciones IP, redes y VLANs.
- Reciba solicitudes de los programadores (un proyecto y sus servicios), las asigne y les dé seguimiento hasta cerrarlas.

## Estado actual

3 de diciembre de 2026. Las reglas de negocio, las historias, los atributos (v1.3) y el backlog están consolidados con D-87 (alcance, vínculo y permisos de las solicitudes) y D-88 (decisiones técnicas); D-89 y D-90 cerraron las últimas preguntas. La base de datos ya está definida en SQL (`db/00_crear_bd.sql` a `db/05_pruebas.sql`, probada en PostgreSQL 16) y sus decisiones son D-91 a D-98: sin `nombre_normalizado`, vencimiento por fecha, sin usuario «Sistema», sin `programador_id`, extensión obligatoria, reglas en la base, roles y RLS, y convenciones físicas. Las pantallas (módulos 0 a 7) están diseñadas en Claude Design y se agregan a `docs/diseno/`. El backlog y las historias de usuario están en la raíz del repositorio (`BACKLOG.md` y `HISTORIAS-DE-USUARIO.md`) y son la guía para programar. Hito H0 de `BACKLOG.md` en curso (repo, Docker, HTTPS, pruebas, arquitectura): HT-01 terminada (monorepo pnpm con lint, formato y `pnpm verificar`); siguiente, HT-02. Se programa con backend real por cortes verticales (pantalla + API + base de datos). `apps/api` y `apps/web` aún no tienen código de la aplicación. No hay preguntas abiertas.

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

Son dos aplicaciones (SvelteKit y NestJS) en un monorepo (`apps/web`, `apps/api`, `packages/compartido`). Motivos en `docs/decisiones.md` (D-88, D-97, D-98).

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

## Mapa de documentación

En la raíz del repositorio:

- `BACKLOG.md`: qué programar y en qué orden (hitos H0 a H9, tareas con tamaño, prioridad y dependencias, "terminado cuando" de cada hito).
- `HISTORIAS-DE-USUARIO.md`: historias con criterios de aceptación, la definición de terminado y las historias técnicas.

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
- `decisiones.md`: decisiones D-01 a D-98 y sus motivos; sin preguntas abiertas.
- `diseno/`: pantallas exportadas de Claude Design (ver `diseno/README.md`).
- `07-arquitectura.md` y `09-convenciones.md`: aún no existen; se escriben en la tarea HT-14 del hito H0.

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
5. Las pantallas de `docs/diseno/` son la referencia visual, no la lógica. Si una pantalla contradice una decisión (ver la lista en `docs/diseno/README.md`), manda `decisiones.md`.
6. Los cambios a la base de datos se hacen con SQL nuevo en `db/` (y se vuelve a correr `05_pruebas.sql`), seguido de `prisma db pull`; no se edita el esquema desde `schema.prisma`.
7. No inventes campos de formularios ni de tablas: los define el usuario. Lo marcado *(propuesta)* en `docs/12-atributos.md` ya quedó confirmado (D-89); la marca solo indica su origen.
8. Si algo contradice estos documentos, pregunta antes de cambiar el diseño y actualiza el documento correspondiente (y `docs/decisiones.md` si cambia una decisión).
9. Menciona el ID de la tarea en cada commit.
