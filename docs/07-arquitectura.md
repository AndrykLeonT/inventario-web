# Arquitectura

*Versión 1.0 · 4 de diciembre de 2026 (cierre del hito H0).* Describe cómo está armado el sistema y qué parte ya existe. Lo que todavía no se construye se marca **pendiente** con su tarea del `BACKLOG.md`; no se inventa diseño que el backlog no haya decidido. Se actualiza al cerrar cada hito (ver el final).

Las decisiones y sus motivos están en `decisiones.md`; aquí se cita su ID. Las palabras técnicas del código van en inglés y el vocabulario de dominio (tablas, columnas, entidades) en español (D-99, D-82); las reglas están en `09-convenciones.md`.

## 1. Visión general

Son dos aplicaciones independientes (D-16) detrás de un mismo proxy y un solo dominio (D-88):

```
Navegador ──HTTPS──▶ proxy (nginx)
                       ├─ /       ▶ web  (SvelteKit, servidor Node)   :3000
                       └─ /api/*  ▶ api  (NestJS)                     :3000
                                        │
                                        └─ cuenta app_api ▶ PostgreSQL 16
                                           (cada petición asume un rol: SET LOCAL ROLE rol_*)
```

- **Un solo dominio** evita CORS y deja la cookie de sesión en un único sitio.
- **El navegador nunca habla con la base de datos.** La web llama a la API y la API a la base.
- Solo navegadores de escritorio (D-63). Interfaz y datos en español; zona horaria America/Mazatlan (D-90).

## 2. Estructura del repositorio

```
apps/
  api/                    NestJS 12 (ESM) + Prisma 7
    src/
      main.ts             arranque; prefijo global /api
      app.module.ts
      config/env.ts       validación de las variables de entorno
      prisma/             PrismaModule; PrismaService (conexión con app_api, interno) y TransactionService (único acceso a la base)
      health/             GET /api/health
      errors/             to-api-error.ts (traductor puro de cualquier error al error único) y ApiExceptionFilter (HT-25)
      auth/               PasswordService, SessionService, AuthService, AuthController, AuthGuard, RolesGuard, decoradores, cookie de sesión y AuthModule (HT-04.1 a HT-04.3)
      logging/            createLogger (logs en JSON o texto) y RequestLogMiddleware (una línea por petición, HT-09.1)
      generated/          cliente de Prisma generado (no se sube; ver .gitignore)
    prisma/schema.prisma  32 modelos y 6 enums generados con `pnpm db:pull` (no se edita a mano, salvo nombres de relaciones)
    prisma.config.ts
    scripts/              create-db.ts y lib/create-database.ts (crea la base con db/00 a db/04)
    test/                 pruebas (Vitest); utils/db.ts con las utilidades de rechazo por rol
    Dockerfile
  web/                    SvelteKit 3 (adapter-node), Svelte 5 en modo runes
    src/app.css           valores del diseño (colores, tipografía) como variables de Tailwind
    src/lib/api/          client.ts: cliente HTTP (`ApiError`, `createApiClient`, `api`) que entiende el error único de la API (HT-25)
    src/lib/feedback/     toast.svelte.ts (avisos) y dialogs.svelte.ts (`confirm()` y `showBlocked()` imperativos); sus componentes están en components/feedback/
    src/lib/components/   feedback/ (Toaster, DialogHost, ConfirmDialog, BlockingDialog), layout/ (AppShell, Header, Sidebar) y ui/ (Button, Input, Textarea, Checkbox, Label, FormField, Icon), hechos a mano
    src/routes/           (app)/ las pantallas dentro del armazón; (dev)/vista-previa solo en desarrollo
    Dockerfile
packages/
  shared/                 @inventario/shared: utilidades de fecha y zona horaria (HT-23); después roles, estados y enums comunes. Se compila a dist/ (`pnpm --filter @inventario/shared build`); la API lo compila antes de construirse y de probarse
db/                       esquema de la base en SQL (00 a 05); ver sección 5
docs/                     reglas de negocio, atributos, decisiones, arquitectura, convenciones, diseño
proxy/                    plantilla de nginx y generador del certificado de desarrollo
compose.yaml              base común de Docker Compose
compose.override.yaml     desarrollo (se aplica solo)
compose.prod.yaml         producción
BACKLOG.md, HISTORIAS-DE-USUARIO.md, CLAUDE.md, README.md
```

Es un monorepo pnpm (D-88). `pnpm verify` corre lint, formato, revisión de tipos (`pnpm typecheck`) y las pruebas de todo el repositorio.

## 3. La API (`apps/api`)

**Hoy existe:**
- Arranque de NestJS con prefijo `/api`, variables de entorno validadas al iniciar (`validateEnv`; si falta alguna o `DATABASE_URL` no usa `app_api`, la API no arranca) y cierre ordenado.
- `PrismaService`: una sola conexión con `app_api`; **no se exporta**, el resto de la aplicación no lo ve.
- `TransactionService.run(contexto, fn)` (HT-05.3): el único acceso a la base. Abre una transacción interactiva, ejecuta `SET LOCAL ROLE` del rol pedido y fija con `set_config(..., true)` `app.usuario_id`, `app.solicitud_id`, `app.accion`, `app.nota` y `app.cambio_id`; entrega `tx` a la función y hace commit, o rollback si lanza. Valida todo antes de enviarlo (lista cerrada de roles, ids enteros positivos, acción del enum, uuid). Las lecturas pasan por el mismo método. `rolBaseDe()` convierte el rol de la sesión (`programador`, `trabajador`, `administrador`) en el rol de la base; `rol_login` es solo para autenticar. Al arrancar comprueba que `app_api` puede asumir un rol (`checkConnection`).
- `EliminacionLogicaService` (HT-06, `src/inventario/`): `eliminar(contexto, tabla, id)` y `restaurar(contexto, tabla, id, motivo)` para las 8 tablas con `eliminado_en` (`ELIMINABLES`; aplicación, API y base de datos son `servicio`). Cada llamada es una transacción del helper; el motivo viaja en `nota`. `soloVigentes` y `filtroEliminados('vigentes' | 'eliminados' | 'todos')` son el filtro de toda consulta de listado, datalist o búsqueda del inventario.
- `src/prisma/database-error.ts` (HT-06): `readDatabaseError()` lee el SQLSTATE y el mensaje real de PostgreSQL, y `translateDatabaseError()` los convierte en `RegistroConflictError` (`kind`: `dependientes_vigentes`, `padre_eliminado`, `valor_unico_vigente`, `motivo_requerido`) o `RegistroNotFoundError`. Sin formato HTTP: HT-25 lo define. Cualquier otro error (permisos, conexión) pasa sin cambios.
- `SolicitudService` (HT-19, `src/solicitudes/`): `update(contexto, id, versionVista, datos)` guarda con un solo `UPDATE ... WHERE id AND version` y devuelve `{ id, version }` (nunca `notas`, que el programador no lee). La base suma 1 a `version` pero no la compara; la comparación es atómica porque, si dos guardan la misma versión a la vez, PostgreSQL hace esperar a la segunda, vuelve a evaluar la fila y no encuentra coincidencia. Si no coincide ninguna fila se vuelve a leer: otra versión → `RegistroConflictError('version_desactualizada')` («La solicitud cambió, recarga.»); fila invisible o que RLS no deja modificar (ajena, DBA que no es el encargado, cancelada o finalizada) → `RegistroNotFoundError`. Solo acepta las columnas generales (lista blanca) y rechaza una edición vacía. `updateInTransaction(tx, ...)` hace lo mismo dentro de una transacción ya abierta, para las ediciones que guardan algo más (tarjetas, evento `editada`: HU-24, HU-53). Los errores de los triggers (transiciones) pasan sin cambios.
- **Error único (HT-25):** toda respuesta de error tiene la forma `ApiErrorBody` de `packages/shared` (`statusCode`, `code`, `message` en español, y opcionales `fields`, `items` y `errorId`). `toApiError()` lo arma: los errores de dominio (`RegistroConflictError`: 409 o 422, `RegistroNotFoundError`: 404), los `HttpException` de Nest (sus textos en inglés se sustituyen), y los de la base por SQLSTATE (23503/23505: 409; 23514/23502: 422; 42501 y RLS: 403 sin decir qué se negó; 22xxx: 400; 40001/40P01: «inténtalo de nuevo»; conexión: 503). Los textos de los triggers de `db/02` ya están en español y se conservan; los de PostgreSQL en inglés se reemplazan por una frase genérica. Lo inesperado sale como 500 «Ocurrió un error inesperado» con un `errorId` y queda en el log. El filtro `ApiExceptionFilter` está registrado con `APP_FILTER`.
- **Logs (HT-09.1):** `createLogger(LOG_FORMAT)` es el logger de toda la API (`app.useLogger` en `main.ts`, con `bufferLogs` para que el arranque también salga con el formato). En `json` cada línea es un objeto con `level`, `timestamp`, `context`, `message` y los campos del evento en la raíz; en `text`, el formato legible de Nest. `RequestLogMiddleware` escribe una línea `request` por petición (`requestId`, `method`, `path` sin query string, `statusCode`, `durationMs`; `warn` en 4xx, `error` en 5xx; sin `/api/health`) y devuelve el `requestId` en `X-Request-Id`. Es un middleware para ver también los 404 y los rechazos de los guards. El error inesperado lo escribe el filtro con `event: 'unexpected_error'`, el `errorId` que ve la persona, el `requestId` y el stack, que nunca sale en la respuesta. Nunca se registran cuerpos, cabeceras, cookies ni query string, y `password`, `token`, `cookie` y `authorization` se ocultan aunque alguien los registre. El `usuarioId` se agrega a la línea de petición con el guard de HT-04.3.
- `GET /api/health`: 200 `{ "status": "ok" }` si la base contesta, 503 con el error único (`code: "unavailable"`) si no. Sin sesión; lo usan los healthchecks de Docker.

**Cómo se organizan los módulos nuevos:** un módulo de NestJS por área funcional, con el nombre de dominio en español y en plural (`src/servicios/`), con `servicio.module.ts`, `servicio.controller.ts`, `servicio.service.ts` y `dto/`. Los controladores solo validan la entrada y llaman al servicio; las reglas de negocio viven en el servicio, y las que también protege la base (D-96) se repiten ahí para dar mensajes claros.

**Pendiente (cada pieza con su tarea):**

| Pieza | Tarea |
|---|---|
| Guards de autenticación y de rol, usuario y rol en el contexto de la petición | HT-04.3 |
| Política de acceso a solicitudes en un solo lugar (guard y servicio) | HT-21 |
| Seguridad web: CSRF, cabeceras, DTO con lista blanca, límite de intentos de acceso | HT-24 |

## 4. La web (`apps/web`)

SvelteKit 3 con `adapter-node`: se compila y corre como un servidor Node (`node build`) detrás del proxy. Usa Svelte 5 en modo runes. El navegador llama a la API en el mismo dominio (`/api/...`), así que no hay CORS.

Existe el armazón (HT-03): encabezado y menú lateral fijos, con el menú de cada rol, y los componentes de formulario; el inicio y cierre de sesión (HU-01) y el control de acceso por ruta con las pantallas «Acceso denegado» y «Registro no encontrado» (HU-02). **Pendiente:** Mi cuenta (HU-04) y todas las pantallas de datos; la tabla y el datalist se construyen en HU-16 y HU-06, los diálogos y avisos en HT-25.

- **Estilos:** Tailwind 4 con los valores de las pantallas de `design/` en `src/app.css` (`@theme`: verdes de la Secretaría, IBM Plex Sans instalada con `@fontsource`, sin Google Fonts porque es una intranet). Los componentes usan esos nombres (`bg-primary`, `border-line`), no colores sueltos.
- **Menú por rol:** las reglas viven en `packages/shared` (`menuFor(rol)`, `activeItem()`), no en la web, para que la API las reutilice en HU-02. Cada opción tiene `disponible`: mientras su pantalla no exista se muestra deshabilitada (no lleva a un 404) y la historia que la entrega la activa.
- **Sesión en la web (HU-01):** `hooks.server.ts` pasa la cookie de cada petición a `GET /api/auth/me` (`lib/server/session-user.ts`, por la red interna de Docker: `API_INTERNAL_URL=http://api:3000`) y deja el resultado en `locals.usuario`; sin cookie, con sesión vencida (401) o con la API caída queda vacío. La web no lee ni guarda el token: la cookie `__Host-sid` la pone y la borra la API. El layout de `(app)` redirige a `/login` si no hay usuario; `/login` redirige a la pantalla del rol si ya hay sesión (`inicioPara(rol)` en `packages/shared`: el programador a `/mis-solicitudes`, el departamento a `/`). Cerrar sesión llama a `POST /api/auth/logout` y vuelve a `/login`; un 401 en medio de una pantalla (60 minutos de inactividad) lo manda también al login (`onSessionEnded` en el cliente HTTP). El mensaje de un login fallido es el genérico de la API, tal cual: la variante «cuenta bloqueada» del diseño (`Login-Bloqueada`) no se usa, porque distinguirla revelaría qué cuentas existen. Con contraseña inicial o temporal (`debeCambiarContrasena`) el layout de `(app)` redirige toda ruta a `/mi-cuenta` (HU-04) hasta que se cambie.
- **Acceso por ruta (HU-02):** el menú solo muestra lo propio de cada rol; esto frena a quien escribe la dirección a mano. Las reglas son una lista de zonas de ruta en `packages/shared/src/rutas.ts` (`rutaPermitida(rol, pathname)`; gana la zona más específica; la ruta se decodifica y normaliza antes de comparar, así `%75suarios`, `..`, mayúsculas y barras repetidas no sirven para colarse; una ruta sin zona queda para el router y la pantalla protege sus datos). Solo el programador entra a `/mis-solicitudes` y `/solicitudes/nueva` (solo él crea solicitudes); `/inventario`, `/administracion` y las bandejas del DBA son del departamento; `/administracion/usuarios`, `/solicitudes/sin-asignar` y `/solicitudes` (Todas) solo del administrador; `/mi-cuenta`, de todos. Una prueba exige que cada ruta del menú de un rol esté permitida para él y denegada para los otros, de modo que menú y zonas no se separen. **Dónde se aplica:** el layout `(app)/+layout.server.ts` lanza `error(403)`; una ruta comodín `(app)/[...rest]` responde 404 después de pasar por ese layout, así una pantalla que aún no existe pero es de otro rol da 403 y no 404. **No** se lanza desde `hooks.server.ts`: SvelteKit pinta un error de `handle` con su página básica, sin armazón. `routes/+error.svelte` dibuja el 403, el 404 y los errores inesperados dentro del armazón (el `usuario` lo da `routes/+layout.server.ts`); el botón vuelve a `inicioPara(rol)`. Los futuros `+server.ts` no pasan por el layout: tienen que validar con la API.
- **Mi cuenta (HU-04, D-104):** `/mi-cuenta` muestra nombre completo, usuario y rol, y dos formularios (`NombreUsuarioForm`, `CambiarContrasenaForm`, con los requisitos marcados mientras se escribe); la página carga los datos de `GET /api/cuenta` desde el navegador. Los formularios solo recolectan y muestran errores (`ApiError.fields` por campo); la llamada a la API la hace la página. El encabezado enlaza a esta pantalla. Al cambiar la contraseña obligatoria se recarga la sesión (`invalidateAll`) y se va a `inicioPara(rol)`.
- **Pantallas provisionales:** `/` (Inicio del DBA y del administrador, HU-51 en H8) y `/mis-solicitudes` (HU-22 en H6) son esqueletos sin datos con el título y las secciones del diseño, para que las rutas ya existan y no cambien después.
- **Vista previa:** `/vista-previa?rol=programador|trabajador|administrador` muestra el armazón de cada rol y los componentes. Solo existe con `vite dev`; en la imagen de producción responde 404.
- **Referencia visual:** `design/` (ver su `LEEME.md` e `INDICE-PANTALLAS.md`). Si una pantalla contradice una decisión, manda `decisiones.md` (lista en `docs/diseno/README.md`).

## 5. Base de datos

**El esquema nace en SQL y Prisma lo lee** (D-98). `db/` se ejecuta en este orden y `pnpm db:create` lo hace por ti:

| Archivo | Contenido |
|---|---|
| `00_crear_bd.sql` | Crea la base `inventario` (UTF8, ICU es-MX, zona horaria America/Mazatlan) |
| `01_esquema.sql` | Enums, funciones de apoyo, tablas, `CHECK` e índices |
| `02_triggers.sql` | Auditoría, historial, eliminación lógica, IP única, vencimiento, servicio y extensión, solicitudes, `sugerencias_texto()` |
| `03_roles.sql` | Roles, permisos por columna y RLS (D-97) |
| `04_semilla.sql` | Primer administrador (sin contraseña válida) y valores de los catálogos |
| `05_pruebas.sql` | Pruebas de las reglas; corre en una transacción con `ROLLBACK` |

`pnpm db:pull` ejecuta `prisma db pull` y `prisma generate` conectándose como superusuario (`app_api` no ve las tablas y daría un esquema vacío); no se usa `prisma migrate dev` ni se edita el esquema desde `schema.prisma`. Cómo se cambia el esquema (D-100) está en `09-convenciones.md`.

**Cada petición, lecturas incluidas, va en una transacción** (D-97). NestJS se conecta como `app_api`, que no tiene permisos propios:

```sql
BEGIN;
SET LOCAL ROLE rol_dba;                          -- el rol del usuario de la sesión
SELECT set_config('app.usuario_id', '42', true); -- además app.solicitud_id, app.accion y app.nota si aplica
-- ... consultas ...
COMMIT;
```

Sin eso, `app_api` no puede leer ni escribir nada. El programador tiene permisos por columna y seguridad por fila (RLS), por lo que sus consultas con Prisma llevan siempre `select` con las columnas permitidas.

**Reglas que viven en la base** (D-96): transiciones de solicitud, `cerrada_en`, `version`, requisitos para finalizar, al menos una tarjeta, servicio con su extensión, IP en un solo equipo, liberación de la IP, vencimiento y las demás de `02_triggers.sql`.

**Historial** (D-84, D-88): triggers que escriben en `historial_cambios`, una fila por campo; rechazan escrituras sin usuario y ningún rol puede insertar, modificar ni borrar en esa tabla. El historial de estados de solicitud (`historial_solicitud`) lo escribe NestJS.

**Eliminación lógica** con `eliminado_en`: nunca `DELETE` físico de registros de negocio (la base lo impide). **Búsqueda sin mayúsculas, espacios ni acentos** con `normalizar_texto()` y `normalizar_nombre()` (D-91). Clúster con `--data-checksums` (D-98).

## 6. Autenticación y sesión (HT-04, en curso)

Decidido (D-16, D-17, D-88):
- Cuentas propias; contraseñas con argon2id.
- Sesión en servidor: cookie `httpOnly` y `secure`, sesión guardada en la tabla `sesion`, con una tarea que borra las expiradas.
- Expira a los 60 minutos de inactividad; bloqueo de 15 minutos tras 5 intentos fallidos; mensaje genérico en los errores de acceso.
- El inicio de sesión usa el rol `rol_login` (solo lee al usuario que se autentica y actualiza sus intentos).
- El primer administrador sale de la semilla sin contraseña válida; un script de recuperación define la contraseña (HT-18).

**Construido en HT-04.1** (`apps/api/src/auth/`, `AuthModule`):
- `PasswordService`: `hash()` y `verify()` con `@node-rs/argon2` (argon2id, 19 MiB, 2 pasadas, 1 hilo; binarios ya compilados, también para Alpine). Un hash dañado o ajeno da `false`, no un error.
- `SessionService`: `create(usuarioId)` genera 32 bytes al azar y devuelve el token; en `sesion.id` se guarda solo su SHA-256, así que una copia de la base no contiene sesiones usables. `validate(token)` descarta tokens mal formados sin tocar la base y, en un solo `UPDATE`, comprueba que la sesión no venció y que el usuario está activo, y la renueva 60 minutos desde ese momento; devuelve `{ usuarioId, rol, debeCambiarContrasena }` o `null`. `destroy(token)` cierra la sesión y `deleteExpired()` borra las vencidas. Todo va con `rol_login`, el único rol con permisos sobre `sesion`: ni el administrador la lee.
- Limpieza: un `setInterval` de 10 minutos (con `unref`, se detiene al apagar la API); si falla se registra y la siguiente corrida lo reintenta.
- Cookie (`session-cookie.ts`): `__Host-sid` con `HttpOnly`, `Secure`, `SameSite=Lax` y `Path=/`, sin `Domain` ni `Max-Age` (cookie de sesión del navegador; el vencimiento real lo manda el servidor). `readSessionToken()` la lee del encabezado `Cookie` sin `cookie-parser`.
**Construido en HT-04.2** (`AuthService`, `AuthController`, `login.dto.ts`):
- `POST /api/auth/login` recibe `{ usuario, contrasena }` (`parseLoginDto` rechaza con 400 lo que no sea texto o sea absurdo), abre la sesión, pone la cookie `__Host-sid` y devuelve `{ id, nombreCompleto, rol, debeCambiarContrasena }`, nunca el token ni el hash. `POST /api/auth/logout` borra la sesión y la cookie y responde 204, haya o no sesión.
- Un solo mensaje (401) para usuario inexistente, usuario desactivado, contraseña incorrecta y cuenta bloqueada: «Usuario o contraseña incorrectos, o cuenta bloqueada temporalmente». En los tres casos que no llegan a comparar la contraseña se verifica contra un hash falso para que la respuesta tarde lo mismo.
- Bloqueo: 5 fallos seguidos fijan `bloqueado_hasta` a 15 minutos; con la cuenta bloqueada ni la contraseña correcta entra y el bloqueo no se alarga; vencido el bloqueo, un fallo reinicia la cuenta en 1 y un acierto en 0. Un usuario desactivado no suma intentos.
- Tres `UPDATE` condicionales en una transacción (reiniciar si venció, sumar, bloquear si llegó a 5): dos fallos simultáneos se ponen en fila por el bloqueo de la fila y ninguno se pierde (`auth-login-concurrente.spec.ts`, con transacciones reales). El éxito también es un `UPDATE` condicional, así que una contraseña acertada mientras otros fallos bloquean la cuenta no entra.
- Las fechas del bloqueo son siempre las de JavaScript, como en `SessionService`: el `now()` de la base y el `Date` del adaptador de Prisma no coinciden en una zona horaria distinta de UTC (la base está en America/Mazatlan), así que nunca se comparan entre sí.
- El usuario firma la actualización de su propia fila (`usuarioId`) porque el trigger de auditoría de `usuario` exige quién escribe. Cada intento, bueno o malo, deja una línea de log (`login_failed`, `login_locked`, `login_rejected`) sin la contraseña.
**Construido en HT-04.3** (`AuthGuard`, `RolesGuard`, `decorators.ts`, `current-user.ts`):
- Dos guards globales (`APP_GUARD` en `AuthModule`, en este orden). **Toda ruta exige sesión salvo que diga lo contrario**: una ruta nueva olvidada queda cerrada. `@Public()` (login, logout, health), `@Roles('administrador', ...)` y `@AllowPasswordChange()`.
- `AuthGuard` valida y renueva la sesión con `SessionService.validate()` y deja el usuario en `request.user`; sin sesión válida (cookie ausente, token mal formado o desconocido, sesión vencida, usuario desactivado) responde 401. `RolesGuard` responde 403 `forbidden` si el rol no está en `@Roles`, sin decir qué rol hacía falta; sin `@Roles` basta con estar autenticado.
- Contraseña inicial o temporal (`debe_cambiar_contrasena`): toda ruta responde 403 con el código `password_change_required` («Debes cambiar tu contraseña antes de continuar.») salvo las marcadas `@AllowPasswordChange()`, hoy `GET /api/auth/me`, `GET /api/cuenta` y `PUT /api/cuenta/contrasena` (HU-04). La web decide por el código, no por el texto.
- En un controlador: `@CurrentUser() user` entrega el usuario y `contextOf(user, extra?)` arma el contexto de `TransactionService.run()`: el rol de base de datos sale de `rolBaseDe(user.rol)` y quien firma es `user.usuarioId`, nunca algo que mande el cliente.
- **Mi cuenta (HU-04, D-104), `apps/api/src/cuenta/`:** `GET /api/cuenta` (nombre completo, usuario y rol; se lee con `rol_login` porque el rol del programador no puede leer sus columnas `usuario` y `rol`), `PUT /api/cuenta/contrasena` `{ actual, nueva }` (204) y `PUT /api/cuenta/usuario` `{ usuario }`. Ninguna ruta recibe un id: siempre es la persona de la sesión. La contraseña actual se verifica con `rol_login` (único que lee `contrasena_hash`) y el cambio se escribe con el rol de la persona, que solo puede actualizar su fila; una actual equivocada se cuenta como intento fallido (`AuthService.recordFailure`) y con la cuenta bloqueada no se prueba nada; al cambiar se cierran las otras sesiones (`SessionService.destroyOthers`). Los errores por campo salen como `FieldsException` (`fields` del error único). Las reglas de contraseña y de nombre de usuario están en `packages/shared/src/cuenta.ts`.
- `GET /api/auth/me` devuelve `{ id, nombreCompleto, rol, debeCambiarContrasena }`; la web lo usará al cargar (HU-01). `SessionUser` ahora incluye `nombreCompleto`.
- Pruebas (`auth-guards.spec.ts`): aplicación Nest real con el `AuthModule` de la aplicación y rutas de prueba, por HTTP y con la base real. La aplicación y los usuarios de prueba están en `test/utils/auth-app.ts`.

**Pruebas de acceso (HT-04.4):**
- `auth-flow.spec.ts`: el recorrido completo por HTTP real: login, cabecera `Set-Cookie` exacta (`__Host-sid`, `Path=/`, `HttpOnly`, `Secure`, `SameSite=Lax`, sin `Domain` ni `Max-Age`), `/me`, logout; el mismo cuerpo, byte por byte, para usuario inexistente, contraseña mala, usuario desactivado y cuenta bloqueada; el bloqueo de 5 fallos y 15 minutos y la expiración a 60 minutos de inactividad con el reloj adelantado (`vi.useFakeTimers({ toFake: ['Date'] })`: solo `Date`, para que sockets y temporizadores sigan reales); el rechazo por rol después de un login real y la contraseña pendiente.
- `auth-routes.spec.ts`: lee todos los `*.controller.ts` y exige que las únicas rutas sin sesión sean `GET /health`, `POST /auth/login` y `POST /auth/logout`. Una ruta pública nueva hace fallar la prueba hasta que se agregue a la lista a propósito.
- Ya existían: `auth-login.spec.ts` y `auth-login-concurrente.spec.ts` (reglas del login y fallos simultáneos), `session.spec.ts` (sesiones) y `role-access.spec.ts` (rechazos por rol en la base).- **Pendiente:** límite de intentos por IP y CSRF (HT-24); política de acceso a solicitudes (HT-21).
- No se guardan credenciales de los servicios inventariados.

## 7. Permisos: doble validación (D-97)

1. **NestJS:** guards por rol y una sola política de acceso a solicitudes. Da mensajes claros y rechaza antes de llegar a la base.
2. **PostgreSQL:** roles `rol_login`, `rol_programador`, `rol_dba` y `rol_administrador`, permisos por columna y RLS. Si NestJS olvidara una comprobación, la base rechaza igual.

Entrar por URL a algo no permitido devuelve rechazo, no datos. Cada historia exige al menos una prueba de rechazo (`HISTORIAS-DE-USUARIO.md`, definición de terminado); las utilidades están en `apps/api/test/utils/db.ts`.

## 8. Despliegue y ambientes

Docker Compose con cinco servicios:

| Servicio | Qué hace |
|---|---|
| `db` | PostgreSQL 16 con checksums de datos y volumen `postgres-data` |
| `db-init` | Tarea de una sola vez: crea la base con `db/00` a `db/04` si no existe; si existe, no la toca |
| `api` | NestJS compilado, con usuario sin privilegios; healthcheck en `/api/health` |
| `web` | SvelteKit compilado (`node build`) |
| `proxy` | nginx: HTTPS, `/` a la web y `/api` a la API, redirección de HTTP a HTTPS |

| | Desarrollo (`docker compose up -d --build`) | Producción (`pnpm docker:prod`) |
|---|---|---|
| Puertos | `127.0.0.1:9443` (HTTPS) y `9080` (HTTP); base en `127.0.0.1:5440` | 443 y 80; la base no se publica |
| Certificado | Autoridad local generada por el servicio `dev-certificate` (`.docker-data/certificates/`) | El certificado interno de la institución en `certificates/` (D-88); se consigue antes de H9 |
| Reinicio | No | `unless-stopped` |

Las variables vienen del `.env` de la raíz (ver `.env.example`; nunca se suben contraseñas). Las dos URL de conexión del `.env` sirven para trabajar desde el equipo (`pnpm db:create`, `pnpm test`, `prisma db pull`) contra la base de Compose. El detalle de uso está en el `README.md`.

## 9. Operación

- **Alta disponibilidad: sin diseñar por ahora.** El usuario no está seguro de si hace falta; se revisa conforme avance el proyecto (**P-85**). Mientras tanto, el diseño es de un solo servidor con una instancia de cada servicio. Quedan por decidir el tiempo de caída tolerable, el horario de servicio y si habrá un segundo servidor.
- **Respaldo y restauración:** pendiente, con su restauración de prueba (HT-09.2). Antes del primer despliegue debe existir.
- **Cambios al esquema en producción:** ejecutor de migraciones pendiente (HT-28, D-100).
- **Rendimiento esperado:** unos 30 usuarios concurrentes y consultas normales por debajo de 2 s; se mide en H9 (HT-26).
- **Observabilidad:** registros en la salida estándar de cada contenedor, ya estructurados (HT-09.1, sección «Logs»).

## 10. Estado de construcción (cierre de H0)

| Tarea | Estado | Qué quedó |
|---|---|---|
| HT-01 | Hecha | Monorepo pnpm, lint, formato y `pnpm verify` |
| HT-02 | Hecha | API con Prisma y `app_api`, variables validadas, `pnpm db:create` |
| HT-22 | Hecha | Vitest, base de pruebas aislada, `db/05` en cada corrida, utilidades de rechazo por rol |
| HT-13 | Hecha | Docker Compose, nginx con HTTPS, `/api/health`, web mínima |
| HT-14 | Hecha | Este documento y `09-convenciones.md` |
| HT-16.1 a HT-16.5, HT-05.1, HT-05.2 | Hechas | Esquema cargado en Prisma (32 modelos, 6 enums) con `pnpm db:pull`; prueba de sincronía con la base; las reglas de la base pasan `db/05` en cada corrida |
| HT-05.3, HT-08 | Hechas | `TransactionService.run()` y su contexto validado; semillas de ejemplo (D-101); corrección de `registrar_historial()` y `siguiente_folio()` (D-102) |
| HT-05.4 | Hecha | `historial.spec.ts`: crear, editar, eliminar y restaurar dejan una fila por campo con el usuario correcto; sin usuario se rechaza; el historial no se modifica desde la aplicación |
| HT-27 | Hecha | Roles y RLS probados desde NestJS con la base real (`role-access.spec.ts`, `roles.spec.ts`, `programador-select.ts`, `sugerencias`); correcciones de D-103 (alta de solicitud con las columnas de Prisma y `validar_asignado()`) |
| HT-06 | Hecha | `EliminacionLogicaService`, filtros de eliminados y errores de dominio de la base (`eliminacion-logica.spec.ts`, `database-error.spec.ts`); lo que falta de HU-15 (listar los dependientes en el diálogo) llega con H5 |
| HT-17 | Hecha | `ServicioService`: servicio y extensión en una transacción con el mismo `cambio_id`, relaciones y errores de dominio (`servicio.spec.ts`) |
| HT-19 | Hecha | `SolicitudService.update()` con control de versión; pruebas en secuencia (`solicitud-version.spec.ts`) y con transacciones reales simultáneas (`solicitud-version-concurrente.spec.ts`, `test/utils/committed.ts`) |
| HT-20 | Hecha | Sin código de producción: el folio lo asigna la base (`siguiente_folio()`); `folio.spec.ts` prueba con transacciones reales que ocho altas simultáneas no repiten ni saltan folio, que la segunda espera a la primera, que una alta que no se confirma no quema su número y que el folio no cambia al editar ni cancelar. `committed.ts` ahora también restaura `folio_contador` |
| HT-23 | Hecha | `packages/shared/src/fechas.ts` (`todayLocal`, `tomorrowLocal`, `addDays`, `isSameLocalDay`, `isValidVencimiento`, `dateOnlyToDate`, `dateToDateOnly`): la zona va escrita en el código, un día viaja como `YYYY-MM-DD` y las columnas `date` de Prisma (medianoche UTC) se convierten solo con los dos conversores. Pruebas de límites con reloj fijo (`packages/shared/test/fechas.spec.ts`) y contra la base (`apps/api/test/fechas.spec.ts`: `hoy_local()`, la zona de la base y el trigger de vencimiento coinciden). `TZ=America/Mazatlan` en `db`, `db-init`, `api` y `web`; el proxy nginx conserva UTC en sus logs |
| HT-29 | Hecha | Se corrigieron tres errores de TypeScript (uno, en `ServicioService.crear`, impedía construir la imagen de la API desde HT-17) y `pnpm verify` agrega `pnpm typecheck`; `docker compose up -d --build` levanta todo y `/api/health` responde por HTTPS |
| HT-15 | Hecha | `pnpm db:seed` (`apps/api/scripts/seed-dev.sql` y `scripts/lib/seed-dev.ts`): datos ficticios de desarrollo, con los triggers activos y firmados por los usuarios que los harían; siete solicitudes en todos los estados. `seed-dev.spec.ts` la carga en una base temporal para que no se rompa en silencio cuando cambie `db/` |
| HT-03 | Hecha | Armazón (`AppShell`, `Header`, `Sidebar`) y componentes de formulario hechos a mano con Tailwind 4, según las pantallas 0.2 del diseño; `menuFor(rol)` en `packages/shared`; la web usa `@inventario/shared` (el Dockerfile lo copia y compila); pruebas de componentes con jsdom |
| HT-25 | Hecha | Error único de la API (`packages/shared/src/api-error.ts`, `src/errors/`), cliente HTTP de la web, avisos (`toast`), diálogos de confirmación y bloqueante (`dialogs`, con `bits-ui`) y `Alert`; probado con los errores reales de PostgreSQL (`api-error.spec.ts`) |
| HT-09.1 | Hecha | Logs estructurados (`apps/api/src/logging/`): `ConsoleLogger` de Nest en modo JSON (`LOG_FORMAT`: `json` en producción, `text` en desarrollo), una línea por petición con `requestId` (también en el encabezado `X-Request-Id`) y el error inesperado con el mismo `errorId` que ve la persona (`logging.spec.ts`). El filtro global ya existía desde HT-25 |
| HU-04 | Hecha | Mi cuenta: `GET /api/cuenta`, `PUT /api/cuenta/contrasena` y `/usuario` (`apps/api/src/cuenta/`), reglas compartidas (`packages/shared/src/cuenta.ts`), pantalla `/mi-cuenta` con sus formularios, redirección por contraseña temporal y cierre de las otras sesiones; `cuenta.spec.ts` (26 pruebas con los tres roles de la base), `cuenta-forms.spec.ts`, `cuenta.spec.ts` de `shared` |
| HU-02 | Hecha | Control de acceso por ruta (`packages/shared/src/rutas.ts`, `rutaPermitida`), 403 desde el layout `(app)` y ruta comodín `[...rest]`, pantallas «Acceso denegado» y «Registro no encontrado» en `+error.svelte` (`PantallaError`); pruebas `rutas.spec.ts`, `access.spec.ts`, `pantalla-error.spec.ts` |
| HU-01 | Hecha | Pantalla `/login` (`LoginForm`), `hooks.server.ts` con `locals.usuario` desde `/api/auth/me`, redirección por sesión y rol, cierre de sesión, sesión vencida y aviso de contraseña temporal; esqueletos de Inicio y Mis solicitudes (`session-user.spec.ts`, `login-form.spec.ts`, `auth.spec.ts`) |
| HT-04.4 | Hecha | Pruebas de acceso de punta a punta por HTTP: cookie real, mensaje idéntico en todos los fallos, bloqueo y expiración con el reloj adelantado, rechazo por rol tras un login real y revisión de que ninguna ruta es pública por accidente (`auth-flow.spec.ts`, `auth-routes.spec.ts`) |
| HT-04.3 | Hecha | Guards globales de autenticación y de rol con `@Public`, `@Roles` y `@AllowPasswordChange`, `contextOf()` para la transacción, bloqueo por contraseña pendiente (`password_change_required`) y `GET /api/auth/me` (`auth-guards.spec.ts`) |
| HT-04.2 | Hecha | Inicio y cierre de sesión en la API con bloqueo de 15 minutos tras 5 intentos y mensaje genérico (`auth-login.spec.ts`, `auth-login-concurrente.spec.ts`) |
| HT-04.1 | Hecha | Contraseñas argon2id, sesión en servidor con token hasheado, cookie `__Host-sid` y limpieza de sesiones vencidas (`password.spec.ts`, `session.spec.ts`, `session-cookie.spec.ts`); la imagen de la API carga el binario de argon2 en Alpine |
| H1 completo | Pendiente de revisión | Verificar el «Terminado cuando» de H1 punto por punto |

## 11. Cómo se mantiene este documento

Se actualiza al cerrar cada hito y cuando una tarea cambie la estructura, la autenticación, el despliegue o un contrato de la API. Las piezas pendientes pasan a «existe» con la tarea que las construye. Si una decisión cambia, primero se registra en `decisiones.md` y aquí solo se cita su ID.
