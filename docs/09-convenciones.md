# Convenciones

*Versión 1.0 · 4 de diciembre de 2026 (cierre del hito H0).* Cómo se escribe y se prueba el código de este proyecto. Para cómo está armado el sistema, ver `07-arquitectura.md`; para qué hacer y en qué orden, `BACKLOG.md`. Lo que aún no está decidido se lista en la sección 11 con la tarea que lo decide.

## 1. Idioma (D-99)

Las palabras **técnicas** van en inglés y el **vocabulario de dominio** va en español, también en el código.

| En **inglés** (palabras técnicas) | En **español** (dominio y lo que ve el usuario) |
|---|---|
| Verbos y tipos técnicos: `create`, `find`, `update`, `restore`, `Controller`, `Service`, `Module`, `Dto`, `Guard` | Nombres de las entidades: dependencia, área, proyecto, servicio, aplicación, API, base de datos, servidor virtual, host físico, IP, red, VLAN, solicitud, tarjeta, catálogo, folio, oficio, usuario… |
| Nombres de archivos y carpetas técnicos | Tablas, columnas, roles y valores de lista de la base de datos (D-82) y los mensajes de sus triggers |
| Comentarios, logs y mensajes de la línea de comandos | Los modelos de Prisma tal como los genera `db pull` (`solicitud`, `servicio`…) |
| Variables de entorno, scripts de `package.json`, servicios de Compose | La interfaz y los mensajes que ve el usuario |
| Títulos de pruebas | Los documentos `.md` y los mensajes de commit |

### Cómo se combinan

El verbo y el tipo técnico van en inglés y el sustantivo de dominio en español:

| Qué | Ejemplo |
|---|---|
| Clases | `ServicioController`, `SolicitudService`, `CreateSolicitudDto`, `ProyectoModule` |
| Métodos | `createSolicitud`, `findServiciosByProyecto`, `restoreProyecto` |
| Variables y propiedades | `solicitudId`, `proyectoNuevoNombre`, `fechaVencimiento` |
| Carpetas y archivos | `src/servicios/servicio.controller.ts`, `src/servidores-virtuales/` |
| Rutas de la API | `/api/servicios`, `/api/servidores-virtuales`, `/api/solicitudes` |
| Lo puramente técnico | `HealthController`, `checkConnection`, `/api/health`, `API_PORT` |

Reglas para decidir:
1. Si la palabra es una cosa del negocio o de la base de datos, va en español y tal como se llama allí. Ante la duda, manda el nombre de `db/` o de `12-atributos.md`.
2. Si la palabra es un concepto de programación (controlador, servicio de NestJS, guard, transacción, conexión), va en inglés. «Service» como clase de NestJS es técnico (`SolicitudService`); «servicio» como entidad del inventario es de dominio (`Servicio`).
3. Las carpetas y rutas están en plural (`servicios/`, `/api/servicios`) y las clases en singular (`ServicioController`).
4. No se traducen nombres de dominio al inglés ni se mezclan dos nombres para lo mismo.

Un nombre técnico en español, o uno de dominio en inglés, es un error de convención.

## 2. Nombres

| Qué | Formato | Ejemplo |
|---|---|---|
| Archivos y carpetas | `kebab-case`; en NestJS, con tipo: `nombre.tipo.ts` | `create-database.ts`, `health.controller.ts`, `servicio.controller.ts` |
| Clases, tipos, interfaces | `PascalCase` | `PrismaService`, `HealthModule`, `Env` |
| Funciones, métodos, variables | `camelCase`; los métodos son verbos | `checkConnection`, `validateEnv` |
| Constantes | `UPPER_SNAKE_CASE` | `TEST_DATABASE`, `ROLES` |
| Variables de entorno | `UPPER_SNAKE_CASE` | `API_PORT`, `DB_ADMIN_URL` |
| Scripts de `package.json` | `kebab-case`, con `:` para variantes | `db:create`, `format:check`, `start:dev` |
| DTO | `<Acción><Dominio>Dto` | `CreateSolicitudDto` |
| Rutas de la API | plural en `kebab-case`, con el nombre de dominio en español | `/api/solicitudes`, `/api/servidores-virtuales` |
| Pruebas | `<thing>.spec.ts` en `apps/<app>/test/` | `roles.spec.ts` |

## 3. Estilo del código

- **TypeScript estricto** en todo el repositorio (`tsconfig.base.json`).
- **Prettier y ESLint** (`pnpm format`, `pnpm lint`); `pnpm verify` los exige. Comillas simples, punto y coma, coma final, 100 columnas, LF.
- **ESM en la API.** Los imports relativos de `src/` llevan extensión `.js` (`import { x } from './x.js'`). Los scripts y las pruebas que Node o Vitest ejecutan directamente (`scripts/`, `test/`) importan con `.ts`.
- `import type` para los tipos. Sin `any` salvo con comentario que lo justifique.
- **Comentarios:** explican el porqué y citan la decisión (`D-97`) o la tarea (`HT-05.3`), no repiten lo que hace la línea.
- **Fechas (HT-23, D-90):** la zona de referencia es America/Mazatlan y se usa siempre mediante `@inventario/shared` (`todayLocal`, `tomorrowLocal`, `isValidVencimiento`...). Un día (vencimiento, fecha de oficio) viaja como texto `YYYY-MM-DD`; nunca se calcula «hoy» con `new Date().toISOString().slice(0, 10)` (da el día en UTC, y desde las 5 p. m. locales ya es el siguiente). Las columnas `date` de Prisma llegan y salen como `Date` a medianoche UTC: solo se convierten con `dateOnlyToDate()` y `dateToDateOnly()`. Las pruebas dan siempre el instante `now`, nunca dependen del reloj.
- **Sin credenciales en el repositorio.** Las contraseñas y URL van al `.env` (ignorado); toda variable nueva se agrega a `.env.example` y se valida en `config/env.ts`.

### Interfaz web (HT-03)

- **Estilos con Tailwind 4:** los colores, la tipografía y los radios salen de `apps/web/src/app.css` (`@theme`), tomados de las pantallas de `design/`. En los componentes se usan sus nombres (`bg-primary`, `text-muted`, `border-line`, `text-danger`), nunca un color suelto.
- **Tipografía:** IBM Plex Sans (400, 500, 600 y 700, solo `latin`) instalada con `@fontsource/ibm-plex-sans`. No se carga nada de Google Fonts: la intranet puede no tener salida a internet.
- **Componentes a mano** en `src/lib/components/ui` (formularios) y `src/lib/components/layout` (armazón). Los tamaños son los del diseño: botón y campo de 36 px en formularios, 40 px en el inicio de sesión, botón de 32 px en el encabezado. Un campo inválido lleva `aria-invalid` y su mensaje se asocia con `aria-describedby` (`FormField`). bits-ui se agrega cuando haga falta (diálogos en HT-25, calendario en HT-10).
- **Importaciones (SvelteKit 3):** `$lib` ya no existe; se usa `#lib/...` (mapa `imports` del `package.json`) **con la extensión** en archivos `.ts` (`#lib/utils.ts`). `$app/environment` ahora es `$app/env`.
- **Dependencias de la web en `devDependencies`:** la imagen final no lleva `node_modules`; `adapter-node` empaqueta lo que está ahí (incluido `@inventario/shared`, que se compila antes con los scripts `dev`, `build`, `check` y `test`).
- **Opciones del menú sin pantalla** se muestran deshabilitadas (`disponible: false` en `packages/shared/src/roles.ts`); la historia que entrega la pantalla pone `true`.
- **Rutas del menú provisionales:** las de `roles.ts` se confirman en cada historia.

## 4. Base de datos

Resumen de D-82, D-91 a D-98:
- `snake_case` en tablas, columnas y valores de lista; en español.
- Ids `integer GENERATED BY DEFAULT AS IDENTITY` (`bigint` en `historial_cambios`); `timestamptz` para fechas con hora, `date` para fechas; enums de PostgreSQL para estados y tipos; IP y CIDR con `varchar` y `CHECK`.
- **Eliminación lógica** (`eliminado_en`): nunca `DELETE` físico de registros de negocio; un registro con dependientes vigentes no se elimina (D-76).
- **Unicidad** entre no eliminados con índices únicos parciales. **Sin columnas `nombre_normalizado`:** se usan `normalizar_texto()` y `normalizar_nombre()` (D-91).
- **Índices:** solo los de D-98; no se indexan columnas que cambian seguido (`actualizado_en`, `estado` del inventario, `version`, `ultima_actividad_en`, `expira_en`) para conservar los UPDATE HOT.
- **Las reglas de negocio importantes también viven en la base** (D-96); NestJS las repite para dar mensajes claros.

### Cómo se cambia el esquema (D-100)

1. **Hasta el primer despliegue a producción (H9):** se edita el archivo correspondiente de `db/` (tablas y enums en `01`, triggers y funciones en `02`, permisos y RLS en `03`, datos iniciales en `04`) y se recrea la base: `pnpm db:create --recreate`.
2. **Desde el primer despliegue:** cada cambio es un archivo numerado en `db/migraciones/` (`0001_descripcion.sql`), que `pnpm db:migrate` aplica y anota (HT-28, D-156; reglas en `db/migraciones/LEEME.md`). Los archivos `00` a `04` quedan como la línea base; `05` sigue creciendo con las pruebas.
3. En ambos casos: se agrega o ajusta su prueba en `db/05_pruebas.sql` (ver sección 7), se corre `pnpm verify` y se actualiza el modelo de Prisma con `pnpm db:pull` (hace `prisma db pull` y `prisma generate`) y se sube el `schema.prisma` resultante. `db:pull` se conecta como superusuario (`DB_ADMIN_URL`) porque `app_api` no ve las tablas (D-97) y devolvería un esquema vacío; es solo de desarrollo. Una prueba de `pnpm verify` falla si `schema.prisma` no coincide con la base, así que olvidar este paso no pasa inadvertido.
   - Los nombres que Prisma genera para las relaciones son largos (`usuario_solicitud_creado_por_idTousuario`). Se pueden renombrar a mano en `schema.prisma`: `db pull` los conserva y la prueba de sincronía lo tolera. Se renombran solo cuando una historia los use.
4. **No** se usa `prisma migrate dev` ni se edita el esquema desde `schema.prisma` (Prisma no modela triggers, RLS ni índices parciales o de expresión).
5. Si el cambio contradice `decisiones.md` o `12-atributos.md`, se pregunta antes y se actualiza el documento.

## 5. API (NestJS)

- **Toda petición va en la transacción del helper** (HT-05.3): `TransactionService.run({ rol, usuarioId, solicitudId, accion, nota, cambioId }, async (tx) => ...)` hace `SET LOCAL ROLE` y fija las variables `app.*`. Es la única forma de llegar a la base: `PrismaService` no se exporta, y `app_api` directo lo rechaza la base. El rol de la sesión se convierte con `rolBaseDe()`. Se pasa `usuarioId` en toda escritura, `cambioId` cuando varias filas deben agruparse en un solo guardado (servicio y extensión), y `nota` al restaurar.
- **Errores de la base:** el `error.message` de Prisma no trae lo que dijo PostgreSQL (solo «User was denied access on the database»); el código SQLSTATE y el mensaje real de los triggers y restricciones están en `error.meta.driverAdapterError.cause` (`originalCode`, `originalMessage`). En las pruebas se leen con `databaseError()` y `expectDatabaseRejection()` (`test/utils/transaction.ts`); la aplicación lo lee con `readDatabaseError()` (`src/prisma/database-error.ts`) y `translateDatabaseError()` convierte los casos de la eliminación lógica en `RegistroConflictError` / `RegistroNotFoundError` (HT-06); el formato HTTP de esos errores lo define HT-25.
- **Si una función de la base debe escribir donde el rol no puede** (como el historial), es `SECURITY DEFINER` con `search_path` fijo (D-102), y su prueba corre con el rol real, no con el superusuario.
- **Programador:** sus consultas con Prisma llevan siempre `select` con las columnas permitidas; un `findMany()` sin `select` falla con `permission denied` (D-97).
- **Sin SQL armado con texto.** Consultas con Prisma o con *tagged template* (`$queryRaw`\`...\`) para que los valores viajen como parámetros.
- **Entrada validada** a mano, con una función `parseXxxDto(body)` por ruta que escribe, sin `class-validator` (HT-24, D-107): acepta solo los campos esperados, con su tipo y su largo máximo, y lanza `InputException` (400 en español); un campo de más se ignora, nunca se pasa a la base. Los controladores no tienen lógica de negocio.
- **Toda ruta que escribe** exige `Origin` del sitio y cuerpo JSON (guards globales); no se desactivan. Una ruta de subida de archivos (HT-12) tendrá su propia guarda y su límite.
- **Permisos en dos lugares** (guards y política de acceso a solicitudes, más la base). No se omite ninguno. Una ruta de solicitudes pide permiso a `SolicitudAccessService` (`authorize`, `authorizeCreate` o `scope`) dentro de su transacción, nunca decide por su cuenta con `if (user.rol === ...)` (HT-21, D-108).
- **Logs** con el `Logger` de NestJS, sin datos personales ni contraseñas. Un evento se escribe como `logger.log('event_name', { campo: valor })`: mensaje corto en inglés y los datos como objeto, que en JSON quedan como campos de la línea (HT-09.1). Para un error, `logger.error(error, { event, ...campos })`. Nunca se registran cuerpos de petición, cookies, cabeceras ni query strings. Tampoco se guarda ni se registra el token de sesión ni una contraseña: de la sesión solo existe su SHA-256 en `sesion.id`, y de la contraseña su hash argon2id (HT-04.1).
- **Documentación de rutas:** cuando una historia agregue endpoints, se anotan en `07-arquitectura.md`.

## 6. Errores y mensajes

- Los mensajes que ve el usuario van en **español**, claros y accionables.
- Los mensajes técnicos (logs, línea de comandos, validación de entorno) van en **inglés**.
- `GET /api/health` responde `{ "status": "ok" }`, o el error único (503) sin detalles internos.
- **Error único de la API (HT-25):** `{ statusCode, code, message, fields?, items?, errorId? }` (tipo `ApiErrorBody` en `packages/shared`). `code` es estable, en inglés y en `snake_case` (la pantalla decide por `code`, nunca por el texto de `message`); `message` va en español y se puede mostrar tal cual.
- **Lanzar errores en la API:** los de negocio con `RegistroConflictError(kind, mensaje)` o `RegistroNotFoundError(mensaje)`; un guard, con `UnauthorizedException`/`ForbiddenException` y un mensaje en español. Un `Error` normal es un fallo del programa: sale como 500 genérico y queda en el log, así que los mensajes técnicos en inglés nunca llegan al usuario. Un código nuevo se agrega a `ERROR_CODES` y a `to-api-error.ts`.
- **Nunca** se muestra el texto de PostgreSQL en inglés ni nombres de tablas, columnas o restricciones; los mensajes de los triggers (`db/02`) sí, porque ya están en español.
- **En la web:** se llama a la API con `api.get/post/...` (o `createApiClient({ fetch })` en el servidor). Todo fallo es un `ApiError` con `message` listo para mostrar. Un `409` con `items` se muestra con `dialogs.showBlocked({ title, items: error.items })`; un error sin formulario, con `toast.error(error.message, { detail })`; uno dentro de un formulario, con `Alert` o `fields` en `FormField`. Para confirmar: `await dialogs.confirm({ title, reason: 'none' | 'optional' | 'required', tone })`. «Cambios guardados»: `toast.success()`.

## 7. Pruebas

- **Todas se corren con `pnpm verify`** (lint, formato, tipos, pruebas y construcción de la web), que hay que pasar en limpio. Vitest no revisa tipos: por eso `pnpm typecheck` (`tsc --noEmit` en la API, incluidas las pruebas, y en el paquete compartido; `svelte-check` en la web) es un paso aparte de `verify` (HT-29). Solo las pruebas: `pnpm test`. Necesitan PostgreSQL encendido y el `.env`; con Compose basta `docker compose up -d db`.
- **Base aislada:** antes de cualquier prueba se recrea `inventario_pruebas` con `db/00` a `db/04` y se corre `db/05_pruebas.sql`. La base de desarrollo no se toca y las utilidades se niegan a usar otra.
- **Semilla de desarrollo (HT-15):** `apps/api/scripts/seed-dev.sql` se edita como cualquier archivo SQL del repositorio y su prueba (`seed-dev.spec.ts`, en una base temporal) falla si una regla de `db/` la vuelve inválida. Todo dato nuevo debe ser evidentemente ficticio: nombres con «Demo», IP de 192.0.2.0/24, 198.51.100.0/24 o 203.0.113.0/24 y dominios `.invalid`. Nunca se carga en las pruebas de la base ni en producción.
- **Pruebas de reglas de la base:** se agregan en `db/05_pruebas.sql`, una sección `T<n>` por tema, con los ayudantes `afirmar` y `debe_fallar` que ya tiene. Si una falla, no corre ninguna otra.
- **Pruebas de rechazo por rol** (obligatorias en cada historia): con `inTransactionAs(role, userId, fn)` se ejecuta como la API (rol asumido y usuario fijado, siempre con `ROLLBACK`) y `expectRejection(client, sql)` exige el rechazo. Cada una lleva un **control positivo** (lo que el rol sí puede hacer) para demostrar que no falla todo. El ejemplo está en `apps/api/test/roles.spec.ts`.
- **Pruebas unitarias** (sin base): construir la clase a mano con sus dependencias simuladas, como en `health.spec.ts`.
- **Pruebas con transacciones reales simultáneas** (la excepción al `ROLLBACK`: solo para lo que únicamente PostgreSQL garantiza, como dos guardados a la vez): `createCommittedFixture()` crea usuarios, solicitudes y tarjetas confirmados (o `beginCommitted()` y `trackCommitted()` si el spec los crea por su cuenta) y `removeCommitted()` los borra en el `afterAll` con el superusuario y devuelve `folio_contador` a su valor (`test/utils/committed.ts`); `waitUntilBlocked()` espera a que una sentencia esté bloqueada por un candado de fila, para que la prueba no dependa de tiempos. El ejemplo está en `solicitud-version-concurrente.spec.ts`; `folio.spec.ts` (HT-20, folios simultáneos) usa lo mismo.
- **Títulos de pruebas en inglés**; una prueba comprueba una cosa.
- **Web:** Vitest con jsdom y `@testing-library/svelte` (el plugin `svelteTesting` va en `vite.config.ts`); las pruebas de componentes viven junto al componente (`layout.spec.ts`). Los componentes reciben todo por parámetros (el usuario, la ruta actual), sin leer `$app/*`, para probarlos sin SvelteKit. Las reglas puras (menú por rol) se prueban en `packages/shared`.

## 8. Git

- **Cada commit menciona el ID de la tarea** (`HT-22`, `HU-05`…).
- Mensajes en español con prefijo de tipo, como en el primer commit: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`.
- Un commit por tarea o por corte coherente; el árbol de trabajo debe pasar `pnpm verify`.
- No se suben `.env`, certificados, volcados ni el cliente de Prisma generado.

## 9. Definición de terminado y flujo de trabajo

La definición completa está en `HISTORIAS-DE-USUARIO.md`. El flujo con el asistente está en `CLAUDE.md`: **propuesta y autorización antes de programar**, una tarea a la vez en cortes verticales (esquema y API, luego la pantalla y al final la regla de permisos con su prueba de rechazo), y la tarea se marca `[~]` al empezar y `[x]` al cumplir la definición.

## 10. Docker y entorno

- Los servicios de Compose y las variables de entorno van en inglés. Toda variable nueva: `.env.example`, `compose.yaml` si Compose la usa, y la validación de `config/env.ts` si es de la API.
- `TZ=America/Mazatlan` está en `compose.yaml` para `db`, `db-init`, `api` y `web`: solo hace coincidir logs y fechas del sistema; el código nombra la zona por su cuenta. La API usa `@inventario/shared` ya compilado: sus scripts `build`, `start:dev` y `test` lo compilan antes, y el `Dockerfile` copia `packages/shared`.
- Las dos aplicaciones corren como usuario sin privilegios; la base no se publica en producción.
- Los puertos de desarrollo son altos (9443, 9080, 5440) para no chocar con otros servicios.

## 11. Por definir (se decide con la tarea indicada)

| Tema | Se decide en |
|---|---|
| Forma de los campos de dominio en las respuestas JSON de la API (siguen en español; `camelCase` o `snake_case` tal como los entrega Prisma) | La primera historia que exponga datos (H3) |
| Estrategia de ramas y revisión de código | Cuando haya más de una persona programando |
| Alta disponibilidad | P-85 (`decisiones.md`) |
