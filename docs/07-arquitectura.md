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

## 4. La web (`apps/web`)

SvelteKit 3 con `adapter-node`: se compila y corre como un servidor Node (`node build`) detrás del proxy. Usa Svelte 5 en modo runes. El navegador llama a la API en el mismo dominio (`/api/...`), así que no hay CORS.

Existe el armazón (HT-03): encabezado y menú lateral fijos, con el menú de cada rol, y los componentes de formulario; el inicio y cierre de sesión (HU-01) y el control de acceso por ruta con las pantallas «Acceso denegado» y «Registro no encontrado» (HU-02). **Pendiente:** Mi cuenta (HU-04) y todas las pantallas de datos; la tabla y el datalist se construyen en HU-16 y HU-06, los diálogos y avisos en HT-25.

- **Estilos:** Tailwind 4 con los valores de las pantallas de `design/` en `src/app.css` (`@theme`: verdes de la Secretaría, IBM Plex Sans instalada con `@fontsource`, sin Google Fonts porque es una intranet). Los componentes usan esos nombres (`bg-primary`, `border-line`), no colores sueltos.
- **Menú por rol:** las reglas viven en `packages/shared` (`menuFor(rol)`, `activeItem()`), no en la web, para que la API las reutilice en HU-02. Cada opción tiene `disponible`: mientras su pantalla no exista se muestra deshabilitada (no lleva a un 404) y la historia que la entrega la activa.
- **Sesión en la web (HU-01):** `hooks.server.ts` pasa la cookie de cada petición a `GET /api/auth/me` (`lib/server/session-user.ts`, por la red interna de Docker: `API_INTERNAL_URL=http://api:3000`) y deja el resultado en `locals.usuario`; sin cookie, con sesión vencida (401) o con la API caída queda vacío. La web no lee ni guarda el token: la cookie `__Host-sid` la pone y la borra la API. El layout de `(app)` redirige a `/login` si no hay usuario; `/login` redirige a la pantalla del rol si ya hay sesión (`inicioPara(rol)` en `packages/shared`: el programador a `/mis-solicitudes`, el departamento a `/`). Cerrar sesión llama a `POST /api/auth/logout` y vuelve a `/login`; un 401 en medio de una pantalla (60 minutos de inactividad) lo manda también al login (`onSessionEnded` en el cliente HTTP). El mensaje de un login fallido es el genérico de la API, tal cual: la variante «cuenta bloqueada» del diseño (`Login-Bloqueada`) no se usa, porque distinguirla revelaría qué cuentas existen. Con contraseña inicial o temporal (`debeCambiarContrasena`) el layout de `(app)` redirige toda ruta a `/mi-cuenta` (HU-04) hasta que se cambie.
- **Acceso por ruta (HU-02):** el menú solo muestra lo propio de cada rol; esto frena a quien escribe la dirección a mano. Las reglas son una lista de zonas de ruta en `packages/shared/src/rutas.ts` (`rutaPermitida(rol, pathname)`; gana la zona más específica; la ruta se decodifica y normaliza antes de comparar, así `%75suarios`, `..`, mayúsculas y barras repetidas no sirven para colarse; una ruta sin zona queda para el router y la pantalla protege sus datos). Solo el programador entra a `/mis-solicitudes` y `/solicitudes/nueva` (solo él crea solicitudes); `/inventario`, `/administracion` y las bandejas del DBA son del departamento; `/administracion/usuarios`, `/solicitudes/sin-asignar` y `/solicitudes` (Todas) solo del administrador; `/mi-cuenta`, de todos. Una prueba exige que cada ruta del menú de un rol esté permitida para él y denegada para los otros, de modo que menú y zonas no se separen. **Dónde se aplica:** el layout `(app)/+layout.server.ts` lanza `error(403)`; una ruta comodín `(app)/[...rest]` responde 404 después de pasar por ese layout, así una pantalla que aún no existe pero es de otro rol da 403 y no 404. **No** se lanza desde `hooks.server.ts`: SvelteKit pinta un error de `handle` con su página básica, sin armazón. `routes/+error.svelte` dibuja el 403, el 404 y los errores inesperados dentro del armazón (el `usuario` lo da `routes/+layout.server.ts`); el botón vuelve a `inicioPara(rol)`. Los futuros `+server.ts` no pasan por el layout: tienen que validar con la API.
- **Usuarios (HU-03, D-72, D-106):** tres pantallas solo del administrador bajo `/administracion/usuarios` (listado, `nuevo` y `[id]`; la zona ya las protege, HU-02). El listado trae búsqueda (con espera de 300 ms), filtros de rol y estado, avisos de filtros activos y las acciones de cada fila; la tabla es la sencilla hasta que HU-16 traiga la genérica, y por eso no pagina. `UsuarioForm` sirve para alta y edición (en la edición el usuario no se cambia y el rol propio queda fijo; al quitarle el rol a otro administrador pide su contraseña). Las acciones (`lib/usuarios-acciones.ts`) abren los diálogos: `dialogs.askPassword` (nuevo, `PasswordDialog`) para la contraseña temporal y la del administrador, `confirm` para desactivar y activar, y el diálogo bloqueante con la lista de solicitudes que impiden desactivar. Para un administrador, desactivar primero se intenta sin contraseña: si la API contesta que hace falta, se abre el diálogo; si contesta con solicitudes, se muestran antes de pedirla. `UsuarioSesion` ahora lleva el `id`, para distinguir la fila propia.
- **Mi cuenta (HU-04, D-104):** `/mi-cuenta` muestra nombre completo, usuario y rol, y dos formularios (`NombreUsuarioForm`, `CambiarContrasenaForm`, con los requisitos marcados mientras se escribe); la página carga los datos de `GET /api/cuenta` desde el navegador. Los formularios solo recolectan y muestran errores (`ApiError.fields` por campo); la llamada a la API la hace la página. El encabezado enlaza a esta pantalla. Al cambiar la contraseña obligatoria se recarga la sesión (`invalidateAll`) y se va a `inicioPara(rol)`.
- **Pantallas provisionales:** `/` (Inicio del DBA y del administrador, HU-51 en H8) y `/mis-solicitudes` (HU-22 en H6) son esqueletos sin datos con el título y las secciones del diseño, para que las rutas ya existan y no cambien después.
- **Campo con sugerencias (HU-06, D-112):** `Datalist.svelte` es el campo de texto que sugiere lo que ya existe mientras se escribe (espera 200 ms, solo vale la última respuesta, teclado con flechas, Enter y Esc, ARIA de combobox) y, al salir del campo sin elegir, pide `GET /api/sugerencias/parecido` y muestra `AvisoParecido.svelte`. Entrega el texto (`value`) y el registro elegido (`seleccion`, `onelegir`); qué hacer con un texto nuevo es de cada formulario. Se usa dentro de `FormField`. «Ver el existente» es un botón que selecciona, o un enlace si el formulario pasa `verExistente`. Un fallo de la API no estorba al campo.
- **Listados del inventario (HU-16.2, D-116):** `/inventario/redes`, `/vlans`, `/ip`, `/hosts-fisicos` y `/servidores-virtuales` para el DBA y el administrador, sobre `GET /api/listados/:entidad`. La tabla (`lib/components/table/DataTable.svelte`) solo dibuja una página y avisa lo que la persona hizo; la pantalla (`routes/(app)/inventario/[seccion=listado]/`) guarda `buscar`, `orden`, `dir`, `tamano`, `pagina` y los filtros (`estado`, `eliminados`, `disponibilidad` y los `*_id`, HU-16.3, D-117) en la dirección y pide los datos. La barra de filtros (`lib/components/table/BarraFiltros.svelte`) se arma con los `filtros` de cada sección y sus opciones salen de `lib/listado-opciones.ts` (catálogos, otros listados o listas fijas). Las columnas de cada listado están en `lib/listado-columnas.ts`; la conversión dirección ↔ consulta y los botones de página, en `lib/listado.ts`. El validador de la ruta está en `src/params.ts` (SvelteKit 3).
- **Catálogos (HU-05, D-113):** `/administracion/catalogos` para el DBA y el administrador. Selector lateral con los 4 grupos y el total de cada lista; la lista abierta va en `?lista=`. La tabla muestra Valor, En uso, Estado y las acciones Renombrar, Desactivar o Activar y Eliminar (desactivado si está en uso). Las reglas (qué está en uso, qué se puede eliminar, los nombres repetidos) son de la API; `catalogos-acciones.ts` abre los cuadros y muestra sus respuestas. Agregar y renombrar usan `dialogs.askText` (`TextDialog.svelte`); agregar lleva el campo con sugerencias. Las dependencias muestran cuántas áreas tienen y «Ver áreas» (el filtro `?dependencia=` de las áreas); «Agregar área» pide primero la dependencia, elegida de la lista (HU-48, D-114).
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
- El primer administrador sale de la semilla sin contraseña válida; la herramienta de línea de comandos `set-admin-password` define la contraseña y sirve también si el acceso se pierde (HT-18, D-105). Ver «Recuperación del acceso» en la sección 9.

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
- **Usuarios (HU-03, D-72, D-106), `apps/api/src/usuarios/`:** solo `@Roles('administrador')` y la base lo repite (D-97). `GET /api/usuarios?buscar&rol&estado` (la búsqueda usa `normalizar_texto()`, D-91, con `position()` y no `LIKE`, así `%` y `_` no son comodines), `GET /:id`, `POST` (contraseña inicial con `debe_cambiar_contrasena`), `PATCH /:id` (nombre y rol; el usuario no, D-82), `PUT /:id/contrasena` (la temporal: también quita el bloqueo, cierra las sesiones de esa persona y la obliga a cambiarla) y `PUT /:id/estado`. Nunca se devuelve ni se lee el hash (solo `rol_login`, y solo para comparar la contraseña de un administrador). Reglas de D-106: nadie desactiva su cuenta, cambia su rol ni restablece su propia contraseña (para eso está Mi cuenta, que pide la actual); desactivar o quitar el rol a otro administrador exige la contraseña de ese administrador, y un intento fallido cuenta contra **quien adivina** (mismo bloqueo de 5 intentos en 15 minutos), no contra la cuenta adivinada; quien tiene solicitudes vigentes asignadas no se desactiva ni pasa a programador, y la respuesta es 409 `dependientes_vigentes` con la lista (`ItemsException`, folio y proyecto, y estado) para el diálogo bloqueante; la base repite la regla de desactivar con `tg_desactivar_usuario`. Las escrituras usan `create` y `updateMany` con `select` de las columnas permitidas; el listado usa SQL con parámetros. Al desactivar se cierran las sesiones (`SessionService.destroyAll`).
- **Mi cuenta (HU-04, D-104), `apps/api/src/cuenta/`:** `GET /api/cuenta` (nombre completo, usuario y rol; se lee con `rol_login` porque el rol del programador no puede leer sus columnas `usuario` y `rol`), `PUT /api/cuenta/contrasena` `{ actual, nueva }` (204) y `PUT /api/cuenta/usuario` `{ usuario }`. Ninguna ruta recibe un id: siempre es la persona de la sesión. La contraseña actual se verifica con `rol_login` (único que lee `contrasena_hash`) y el cambio se escribe con el rol de la persona, que solo puede actualizar su fila; una actual equivocada se cuenta como intento fallido (`AuthService.recordFailure`) y con la cuenta bloqueada no se prueba nada; al cambiar se cierran las otras sesiones (`SessionService.destroyOthers`). Los errores por campo salen como `FieldsException` (`fields` del error único). Las reglas de contraseña y de nombre de usuario están en `packages/shared/src/cuenta.ts`.
- `GET /api/auth/me` devuelve `{ id, nombreCompleto, rol, debeCambiarContrasena }`; la web lo usará al cargar (HU-01). `SessionUser` ahora incluye `nombreCompleto`.
- Pruebas (`auth-guards.spec.ts`): aplicación Nest real con el `AuthModule` de la aplicación y rutas de prueba, por HTTP y con la base real. La aplicación y los usuarios de prueba están en `test/utils/auth-app.ts`.

**Pruebas de acceso (HT-04.4):**
- `auth-flow.spec.ts`: el recorrido completo por HTTP real: login, cabecera `Set-Cookie` exacta (`__Host-sid`, `Path=/`, `HttpOnly`, `Secure`, `SameSite=Lax`, sin `Domain` ni `Max-Age`), `/me`, logout; el mismo cuerpo, byte por byte, para usuario inexistente, contraseña mala, usuario desactivado y cuenta bloqueada; el bloqueo de 5 fallos y 15 minutos y la expiración a 60 minutos de inactividad con el reloj adelantado (`vi.useFakeTimers({ toFake: ['Date'] })`: solo `Date`, para que sockets y temporizadores sigan reales); el rechazo por rol después de un login real y la contraseña pendiente.
- `auth-routes.spec.ts`: lee todos los `*.controller.ts` y exige que las únicas rutas sin sesión sean `GET /health`, `POST /auth/login` y `POST /auth/logout`. Una ruta pública nueva hace fallar la prueba hasta que se agregue a la lista a propósito.
- Ya existían: `auth-login.spec.ts` y `auth-login-concurrente.spec.ts` (reglas del login y fallos simultáneos), `session.spec.ts` (sesiones) y `role-access.spec.ts` (rechazos por rol en la base).
- No se guardan credenciales de los servicios inventariados.

## 6.1 Seguridad web (HT-24, D-107)

Quién hace qué, de la puerta hacia adentro:

| Capa | Qué hace | Dónde |
|---|---|---|
| Proxy (nginx) | HSTS, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP, y oculta `X-Powered-By`. Con `always`, también en los errores. | `proxy/templates/inventory.conf.template` (en el bloque `server`: un `add_header` dentro de un `location` borraría los del servidor) |
| Web (SvelteKit) | CSP con *nonce* (`kit.csp`, modo `auto`) y `Cache-Control: no-store` en lo que dibuja. | `apps/web/vite.config.ts`, `src/lib/csp.ts`, `src/hooks.server.ts` |
| API, `configureApp` | Prefijo `/api`, `trust proxy` = 1, sin `X-Powered-By`, límite de 64 kb al JSON. | `src/app.setup.ts` |
| API, guards globales (en este orden, tras el de sesión) | `OriginGuard` (CSRF por `Origin`/`Referer`) y `JsonBodyGuard` (solo `application/json`). | `src/security/` |
| API, login | `LoginThrottle`: 20 fallos en 15 minutos por IP, 429 con el mensaje genérico. | `src/security/login-throttle.ts`, `AuthController` |
| API, errores | `Cache-Control: no-store`; mensajes en español para 400, 413, 415, 429; `InputException` para los 400 propios. | `src/security/no-store.middleware.ts`, `src/errors/` |

`PUBLIC_ORIGIN` (en el `.env`) es obligatoria en la API: la lee como origen exacto (esquema, host y puerto), sin ruta. Si la dirección del sitio cambia, cambia ahí. Quien agregue una ruta que escriba solo tiene que hacer su `parseXxxDto`: la prueba `security.spec.ts` la recorre sola con cuerpos basura. Un `+server.ts` de la web no pasa por el chequeo del layout ni por estas guards: debe validar contra la API.

Pruebas: `security.spec.ts` (CSRF, límite por IP, cuerpo, 4xx nunca 5xx, `no-store`), `login-throttle.spec.ts` (la ventana), `proxy-headers.spec.ts` (la plantilla del proxy), `code-safety.spec.ts` (lo que el código no debe hacer), `csp.spec.ts` y `hooks.server.spec.ts` en la web.

## 6.2 Política de acceso a solicitudes (HT-21, D-108)

La regla «quién puede hacer qué con una solicitud» está escrita una sola vez:

| Pieza | Qué hace | Dónde |
|---|---|---|
| `decidirAccesoSolicitud(actor, acción, hechos)` y `decidirCrearSolicitud(actor)` | Función pura: con el rol, el id y tres datos de la solicitud (quién la creó, quién la atiende, su estado) responde permitido o rechazado, con el mensaje en español y si la persona puede saber que existe. La usan la API y, para los botones, la web. | `packages/shared/src/solicitud-acceso.ts` |
| `SolicitudAccessService.authorize(tx, usuario, acción, id)` | Lee con el rol de la petición solo esos tres datos (nunca las Notas), decide y devuelve los hechos. 404 si no existe o si es de otro programador; 403 con el motivo en cualquier otro rechazo. Va **dentro de la transacción de la ruta**. | `apps/api/src/solicitudes/solicitud-access.service.ts` |
| `scope(usuario)` | El `where` y el `select` de un listado «mío»: el programador, las que creó; el DBA, las que tiene asignadas; el administrador, todas. Las Notas solo van en el `select` del DBA y del administrador. | ídem |
| `selectFor(usuario, hechos)` | Las columnas de una solicitud abierta por identificador: con Notas solo para el encargado y el administrador. | ídem |
| `authorizeCreate(usuario)` | 403 salvo el programador. | ídem |

Cómo se usa en una ruta nueva de solicitudes: `@Roles(...)` para el rol, y dentro de `transaction.run(contextOf(user), async (tx) => { await access.authorize(tx, user, 'editar', id); ... })`. Un listado parte de `access.scope(user)`. La prueba `solicitud-access.spec.ts` falla si un controlador de `/solicitudes` no usa el servicio.

La base repite la regla con roles, privilegios por columna, RLS y triggers (D-97). `solicitud-access.spec.ts` compara las dos con la operación real y el rol real para cada rol, acción y estado: lo que la política permite lo permite la base, y lo que rechaza lo rechaza. Hay una sola diferencia declarada a propósito (las Notas de un DBA que no es el encargado) y la lista de huecos conocidos de la base está vacía: el que encontró esta prueba (el programador cambiaba el estado de su solicitud) se cerró en HT-21b (D-109).

## 6.3 Sugerencias y aviso de «ya existe» (HT-07, D-110)

Dos rutas de solo lectura que alimentan los datalists (el componente de la pantalla es HU-06):

| Ruta | Qué responde |
|---|---|
| `GET /api/sugerencias?entidad=&q=&limite=&dependencia_id=` | Los valores que **contienen** lo escrito, sin importar mayúsculas, acentos, espacios ni guiones, primero los que empiezan con ello. Catálogos inactivos y registros eliminados no se sugieren. |
| `GET /api/sugerencias/parecido?entidad=&q=&dependencia_id=` | `{ exacto, similares }`: el registro igual una vez normalizado y hasta 3 que contienen lo escrito o están contenidos en ello (mínimo 4 caracteres). Cuentan los inactivos, porque el índice único también los cuenta. |

| Pieza | Qué hace | Dónde |
|---|---|---|
| `ENTIDADES_SUGERENCIA`, `entidadDisponiblePara(rol, entidad)` | Las 20 entidades y cuáles puede pedir cada rol; la web la usará para saber qué campos llevan sugerencias. | `packages/shared/src/sugerencias.ts` |
| `FUENTES` | Registro constante de tabla, columna y normalizador (`normalizar_texto` o `normalizar_nombre`) de cada entidad. Una prueba lo compara con la base real y con el índice único de cada tabla. | `apps/api/src/sugerencias/fuentes.ts` |
| `consultaSugerencias`, `consultaParecido` | Las consultas, con `strpos` (sin comodines: `%` y `_` son texto). Los nombres salen solo de `FUENTES`; es uno de los dos únicos lugares con `Prisma.raw`. | ídem |
| `SugerenciasService.sugerir` y `parecido` | Corren con el rol de la petición (D-97). `lenguaje_framework` y `motor` usan `sugerencias_texto()`. | `sugerencias.service.ts` |
| `parseSugerenciasQuery` | Valida la entrada: entidad conocida, texto de hasta 100 caracteres sin control, límite entero (se acota a 20), dependencia obligatoria para área. | `sugerencias.dto.ts` |

El programador solo puede pedir proyecto, dependencia, área, `lenguaje_framework` y `motor`; lo demás es 403 en español, y la base se lo negaría de todos modos. De `proyecto` solo lee `id` y `nombre`, y no puede filtrar por `eliminado_en`: por eso `proyecto` tiene RLS (`db/03_roles.sql`), que le oculta los eliminados. La consulta no filtra eliminados cuando el rol es programador.

## 6.4 Catálogos (HT-11, D-111)

Una sola API para los 13 catálogos; solo DBA y administrador (el programador recibe 403 y la base tampoco le da escritura):

| Ruta | Qué hace |
|---|---|
| `GET /api/catalogos` | Los 13 catálogos por grupo (Servicios y aplicaciones, Servidores, Red, Organización) con su total: el selector lateral de HU-05. |
| `GET /api/catalogos/:catalogo?buscar=&estado=&dependencia_id=` | Los valores con `activo`, `enUso` y `eliminable`; el área con su dependencia y la dependencia con su número de áreas. Búsqueda sin mayúsculas, acentos ni espacios. |
| `POST /api/catalogos/:catalogo` | Agrega un valor (el área, con `dependenciaId`). Nombre repetido: 409 `nombre_duplicado`. |
| `PATCH /api/catalogos/:catalogo/:id` | Renombra. Un área no cambia de dependencia. |
| `PUT /api/catalogos/:catalogo/:id/estado` | Activa o desactiva (desactivar una dependencia desactiva sus áreas por trigger). |
| `DELETE /api/catalogos/:catalogo/:id` | Elimina de verdad solo si En uso = 0; si no, 409 `en_uso`. |

| Pieza | Qué hace | Dónde |
|---|---|---|
| `CATALOGOS`, `CATALOGO_GRUPOS`, `validarNombreCatalogo`, `CatalogoValor` | La lista, los grupos del selector, la regla del nombre y la forma de una fila; la pantalla usará los mismos. | `packages/shared/src/catalogos.ts` |
| `DEFINICIONES` | Para cada catálogo, las columnas de otras tablas que lo usan. `catalogos-registry.spec.ts` la compara con las llaves foráneas reales. | `apps/api/src/catalogos/catalogos.registry.ts` |
| `consultaValores`, `consultaTotales` | Las consultas con «En uso» como suma de subconsultas. Los identificadores pasan por `identifier()` de `fuentes.ts`: sigue habiendo solo dos archivos con `Prisma.raw`. | ídem |
| `CatalogosService` | Cada operación en una transacción con el rol y el usuario de la petición; la base registra crear, editar y eliminar en `historial_cambios`. | `catalogos.service.ts` |
| `parseCatalogo`, `parseId`, `parseValoresFilter`, `parseCreateValorDto`, `parseRenameValorDto`, `parseSetEstadoDto` | Validan la entrada con el mensaje de cada campo; una lista o un id que no existen son 404. | `catalogos.dto.ts` |

## 6.5 Listado genérico (HU-16.1, D-115)

Una sola ruta para los listados del inventario; solo DBA y administrador (el programador recibe 403).

| Ruta | Qué hace |
|---|---|
| `GET /api/listados/:entidad` | `red`, `vlan`, `ip`, `host_fisico` o `servidor_virtual`. Parámetros: `buscar`, `estado`, `eliminados` (`ocultar`, `incluir`, `solo`), `orden`, `dir`, `pagina`, `tamano` (12, 25, 50, 100, `todos`) y los filtros por id de la entidad. Responde `{ filas, total, pagina, tamano, truncado }`. |

| Pieza | Qué hace | Dónde |
|---|---|---|
| `ENTIDADES_LISTADO`, `LISTADO_OPCIONES`, `ListadoConsulta`, `ListadoRespuesta` | El contrato: entidades, columnas ordenables, filtros, tamaños y la forma de la respuesta; la tabla de HU-16.2 usará los mismos. | `packages/shared/src/listados.ts` |
| `DEFINICIONES` | Por entidad: `FROM` con sus uniones, columnas, textos donde busca, expresiones de orden y filtros. Es lo único que conoce las columnas; se agrega una entrada por tipo de registro. | `apps/api/src/listados/listado.registry.ts` |
| `ListadoService.list()` | Arma el `WHERE`, el orden (siempre con `id` al final) y el `LIMIT` con `Prisma.sql`; cuenta y lee en la misma transacción del rol del usuario. «Todos» tiene tope de 5 000. | `apps/api/src/listados/listado.service.ts` |
| `parseListadoConsulta()` | Valida los parámetros y rechaza con 400, nombrándolo, el que no es válido, está repetido o no existe en esa entidad. | `apps/api/src/listados/listado.dto.ts` |

## 6.6 Detalle de un registro (HU-17, D-118)

Una sola ruta para el detalle de los cinco tipos de infraestructura; solo DBA y administrador.

| Ruta | Qué hace |
|---|---|
| `GET /api/inventario/:entidad/:id` | Devuelve el registro (`datos`, `notas`, quién lo creó, actualizó o eliminó), su estado y sus `relaciones` con `total` y `registros` (hasta 200). 404 si la entidad o el registro no existen, o el id no es un entero positivo. |

| Pieza | Qué hace | Dónde |
|---|---|---|
| `DetalleRespuesta`, `RelacionRegistro`, `GrupoRelacion`, `TOPE_RELACION` | El contrato entre la API y la pantalla. | `packages/shared/src/detalle.ts` |
| `DEFINICIONES_DETALLE` | Por entidad: `FROM` con sus uniones, título, columnas y consultas de relaciones, con `Prisma.sql`. Se agrega una entrada por tipo de registro. | `apps/api/src/inventario/detalle/detalle.registry.ts` |
| `DetalleService.get()` | Lee el registro y cada relación en la transacción del rol del usuario; convierte los instantes a ISO. | `apps/api/src/inventario/detalle/detalle.service.ts` |
| `DETALLES`, `camposDe()`, `gruposDe()` | Etiquetas, orden, formatos y enlaces de cada tipo en la web. | `apps/web/src/lib/detalle.ts` |
| `DetalleRegistro` | Cabecera, acciones (desactivadas hasta H5), pestañas y paneles; dibuja lo que recibe. | `apps/web/src/lib/components/detail/DetalleRegistro.svelte` |

## 6.7 Estado de registro y campos pendientes (HU-18, D-119)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `CAMPOS_PENDIENTES`, `pendientesDe()`, `faltaAlguno()` | Por tipo, los campos esperados como condiciones SQL «falta». El listado los pide como columna `pendientes` y como filtro `pendientes=1`; el detalle, como `pendientes`. Se calcula al consultar. | `apps/api/src/inventario/campos-pendientes.ts` |
| `Columna.marca`, `Columna.aviso`, `atenuada` | `DataTable` dibuja el círculo del estado, el icono de «Con campos pendientes» y atenúa las filas eliminadas. | `apps/web/src/lib/components/table/` |
| `etiquetasPendientes()`, `marcaDeEstado()` | Las etiquetas de lo que falta (las de «Datos») y la marca del estado en el detalle. | `apps/web/src/lib/detalle.ts` |

## 6.8 Historial de cambios (HU-19, D-120)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `HistorialService.get()` | Lee `historial_cambios` de un registro en la transacción con el rol de la persona: cuenta los guardados, toma la página (de más nuevo a más antiguo), agrupa las filas por `cambio_id` y traduce los ids. Solo lee: la tabla es de solo agregar. | `apps/api/src/inventario/historial/historial.service.ts` |
| `TABLA_HISTORIAL`, `CAMPOS_ENLAZADOS` | La tabla de cada tipo y, por campo que apunta a otro registro, cómo se dice su nombre. Es el único lugar que conoce las tablas; todo va con `Prisma.sql`. | `historial.registry.ts` |
| `HistorialController`, `parseHistorialParams()` | `GET /api/inventario/:entidad/:id/historial?pagina=`; solo DBA y administrador. Entidad o id que no existen, 404; página inválida, 400 que la nombra. | `historial.controller.ts`, `historial.dto.ts` |
| `HistorialRespuesta`, `TAMANO_HISTORIAL` | Lo que contesta la API (compartido con la web) y el tamaño de la página. | `packages/shared/src/historial.ts` |
| `pedirHistorial()`, `cambioDe()`, `juntarCambios()` | La llamada, las etiquetas y formatos que la web escribe, y la unión de páginas sin repetir guardados. | `apps/web/src/lib/historial.ts` |
| `HistorialCambios` | Dibuja los guardados, «Ver más (N)», la carga y el error con «Reintentar». La pantalla del detalle lo pide al abrir la pestaña y lo pasa a `DetalleRegistro` como `historial`. | `apps/web/src/lib/components/detail/` |

## 6.9 Alta de redes y VLANs (HU-07, D-121)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `AltaService.crear()` | Una transacción con un solo `cambio_id`: resuelve el forti (por id, por nombre existente o agregándolo), comprueba red vigente y forti activo, y crea. Traduce el nombre repetido a 409 bajo su campo. | `apps/api/src/inventario/alta/alta.service.ts` |
| `parseAltaDto()`, `parseAltaEntidad()` | Valida el cuerpo y dice cada campo mal escrito (400); una entidad sin alta es 404. | `alta.dto.ts` |
| `AltaController` | `POST /api/inventario/:entidad`, solo DBA y administrador, `201 { id }`. | `alta.controller.ts` |
| `translateAltaError()` | Índices únicos de nombre → `nombre_duplicado`. | `apps/api/src/prisma/database-error.ts` |
| `ENTIDADES_ALTA`, validadores, `esIpv4`, `esCidrIpv4` | Lo que la web y la API validan igual. | `packages/shared/src/altas.ts` |
| `RedVlanForm` | Formulario de red y de VLAN: forti con `Datalist`, red de la VLAN, aviso de forti distinto, mensajes del servidor bajo su campo. | `apps/web/src/lib/components/inventario/` |
| `[seccion=listado]/nueva` | La pantalla del alta; un listado sin alta responde «No encontramos esa página». | `apps/web/src/routes/(app)/inventario/` |

## 6.10 Alta de direcciones IP (HU-08, D-122)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `AltaService.crear()` | Para `ip`: resuelve el tipo de asignación con `resolverCatalogo()` (el mismo código que el forti), comprueba la VLAN vigente y crea, todo con un solo `cambio_id`. La dirección repetida es 409 bajo `direccion`. | `apps/api/src/inventario/alta/alta.service.ts` |
| `parseAltaDto('ip', …)` | Valida `direccion`, `vlanId`, `nombre`, `tipoAsignacion`, `activo` y `notas`. | `alta.dto.ts` |
| `validarDireccionIp()`, `ipEnSegmento()` | La dirección y la comprobación del segmento que la web y la API comparten. | `packages/shared/src/altas.ts` |
| `IpForm` | Formulario de IP: VLAN y tipo con `Datalist`, aviso de dirección fuera del segmento, mensajes del servidor bajo su campo. | `apps/web/src/lib/components/inventario/IpForm.svelte` |

La IP no se asigna a un equipo aquí: el host físico (HU-09) y el servidor virtual (HU-10) guardan su `ip_id`.

## 6.11 Alta de hosts físicos (HU-09, D-123)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `AltaService.crear()` | Para `host_fisico`: comprueba la IP (`exigirIpParaHost`: vigente, tipo host físico, sin host ni servidor virtual) y crea. La IP ocupada es 409 bajo `ipId`; el nombre repetido, bajo `nombre`. | `apps/api/src/inventario/alta/alta.service.ts` |
| `parseAltaDto('host_fisico', …)` | Valida nombre o dominio (255), descripción, `ipId`, ubicación, `activo` y notas. | `alta.dto.ts` |
| Fuente `ip_para_host` | Las IP que se ofrecen en el formulario: libres y de tipo «Host físico». Es una fuente con `condicion` fija: no tiene aviso de parecido. | `apps/api/src/sugerencias/fuentes.ts` |
| `translateAltaError()` | Suma `uq_host_fisico_nombre`, `host_fisico_ip_id_key` y el mensaje de `validar_ip_equipo()`. | `apps/api/src/prisma/database-error.ts` |
| `HostForm` | Formulario del host con la IP como `Datalist` (`ip_para_host`, `sinParecido`). | `apps/web/src/lib/components/inventario/HostForm.svelte` |

El host no tiene vigencia (D-85) y no se solicita (D-31). El servidor virtual (HU-10) usa la misma lista para su IP con otro tipo.

## 6.12 Alta de servidores virtuales (HU-10, D-124)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `AltaService.crear()` | Para `servidor_virtual`: comprueba el host vigente y la IP (`exigirIpLibre`, que también sirve al host), resuelve sistema operativo y versiones con `resolverCatalogo()` y crea, con un solo `cambio_id`. | `apps/api/src/inventario/alta/alta.service.ts` |
| `parseAltaDto('servidor_virtual', …)` | Valida nombre, host, números (`validarCpu`, `validarMemoriaGb`, `validarNumDiscos`, `validarEspacioDiscoGb`), catálogos opcionales, IP, las dos banderas, `activo` y notas. | `alta.dto.ts` |
| Fuente `ip_para_servidor_virtual` | Las IP que se ofrecen: libres y de tipo «Servidor virtual». Comparte con `ip_para_host` la función `ipLibreDeTipo()`. | `apps/api/src/sugerencias/fuentes.ts` |
| `ServidorVirtualForm` | Formulario de la VM; Docker y Compose vienen escritos con sus versiones usuales. | `apps/web/src/lib/components/inventario/ServidorVirtualForm.svelte` |

Con esta tarea el recorrido red → VLAN → IP → host → VM está completo y se prueba con registros reales. «Servicios que aloja» en el detalle de la VM se agrega en H5.

## 6.13 Proyectos: listado, detalle y alta (HU-11, D-125)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `proyecto` en los registros genéricos | Listado (`GET /api/listados/proyecto`), detalle, historial y campos pendientes (`area`) se declaran en los mismos archivos que las otras cinco entidades. | `listado.registry.ts`, `detalle.registry.ts`, `historial.registry.ts`, `campos-pendientes.ts` |
| `AltaService.crear()` | Para `proyecto`: resuelve la dependencia con `resolverCatalogo()` y el área con `resolverArea()` (que la busca o la agrega bajo esa dependencia) y crea, con un solo `cambio_id`. | `apps/api/src/inventario/alta/alta.service.ts` |
| `parseAltaDto('proyecto', …)` | Valida nombre, dependencia (id o nombre), área opcional, descripción, `activo` y notas. | `alta.dto.ts` |
| `ProyectoForm` | Formulario: nombre con aviso de parecido y «Ver el existente», dependencia y área con `Datalist`; el área se busca dentro de la dependencia elegida. | `apps/web/src/lib/components/inventario/ProyectoForm.svelte` |

El proyecto aún no muestra servicios ni solicitudes en el detalle: llegan con HU-12 y H6; mientras tanto el listado los cuenta.

## 6.14 Aplicaciones y APIs: listado, detalle y alta (HU-12, D-126)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `aplicacion` y `api` en los registros genéricos | Listado, detalle, historial y campos pendientes se declaran en los mismos archivos que las demás entidades; cada una es `servicio` (`t`, filtrado por tipo) más su extensión (`e`). | `listado.registry.ts`, `detalle.registry.ts`, `historial.registry.ts`, `campos-pendientes.ts` |
| `crearServicioEn(tx, input)` | Crea el servicio y su extensión dentro de una transacción ya abierta. `ServicioService.crear()` y `AltaService` la usan: un solo camino. | `apps/api/src/inventario/servicio.ts` |
| `AltaService.crear()` | Para `aplicacion` y `api`: comprueba proyecto y servidor virtual vigentes, resuelve los cinco catálogos con `resolverCatalogo()` y crea con un solo `cambio_id`. | `apps/api/src/inventario/alta/alta.service.ts` |
| `parseAltaDto('aplicacion' \| 'api', …)` | Valida nombre, proyecto, servidor virtual, catálogos, textos con el tope de su columna, «¿es propia?», `activo` y notas. | `alta.dto.ts` |
| `TABLAS_DEL_HISTORIAL` | El historial de un servicio junta las filas de `servicio` y de su extensión. | `historial.registry.ts`, `historial.service.ts` |
| `ServicioForm` | Un formulario para las dos; `tipo` agrega los campos de cada una. | `apps/web/src/lib/components/inventario/ServicioForm.svelte` |

Con esta tarea el detalle del proyecto lista sus aplicaciones y APIs y el del servidor virtual «Servicios que aloja». Las bases de datos entran con HU-13.

## 6.15 Bases de datos con sus respaldos: listado, detalle y alta (HU-13, D-127)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `base_datos` en los registros genéricos | Listado, detalle, historial y campos pendientes se declaran en los mismos archivos que las demás entidades; es `servicio` (`t`, filtrado por tipo) más su extensión (`e`). | `listado.registry.ts`, `detalle.registry.ts`, `historial.registry.ts`, `campos-pendientes.ts` |
| `AltaService.crear()` | Para `base_datos`: comprueba proyecto y servidor virtual vigentes, resuelve criticidad y estado del respaldo con `resolverCatalogo()`, crea el servicio con `crearServicioEn()` y luego inserta cada respaldo, todo con un solo `cambio_id`. | `apps/api/src/inventario/alta/alta.service.ts` |
| `parseAltaDto('base_datos', …)` | Valida nombre, proyecto, servidor virtual, textos con el tope de su columna, «¿en contenedor?» y la lista de respaldos; un error de un respaldo se nombra por su fila (`respaldos.1.ruta`). | `alta.dto.ts` |
| `respaldos` en `DetalleRespuesta` | Solo para bases de datos: los respaldos vigentes, ordenados por nombre. No son enlaces. | `detalle.service.ts`, `packages/shared/src/detalle.ts` |
| `BaseDatosForm` y `RespaldosCampos` | El formulario del alta y el bloque repetible de respaldos; este último devuelve cada error a su fila aunque se hayan omitido filas vacías. | `apps/web/src/lib/components/inventario/` |
| `DetalleRegistro` | Muestra la sección «Respaldos» en la pestaña «Datos» cuando recibe `respaldos`. | `apps/web/src/lib/components/detail/DetalleRegistro.svelte` |

Con esta tarea el detalle del proyecto y el de la VM incluyen sus bases de datos. Los respaldos sueltos se editan y se eliminan con HU-49 y HU-15.

## 6.16 Dependencias entre servicios: consume y consulta (HU-14, D-128)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `consume` y `consulta` en `AltaServicioInput` | Listas de ids (hasta `RELACIONES_MAX` = 50) que solo llevan la aplicación y la API. | `packages/shared/src/altas.ts` |
| `parseAltaDto` | Valida que sean listas de ids positivos, quita los repetidos y rechaza más de 50; el error va bajo `consume` o `consulta`. | `alta.dto.ts` |
| `AltaService.crearRelaciones()` | Con una consulta por lista comprueba que cada destino exista, esté vigente y sea del tipo de su campo, y crea las filas de `servicio_relacion` en la misma transacción. La base repite que una base de datos no es origen (`tg_relacion`). | `alta.service.ts` |
| Fuentes `servicio_consumible` y `base_datos` | Sugerencias para elegir servicios; buscan por el nombre y devuelven «Nombre · Proyecto» con `Fuente.etiqueta`. Solo DBA y administrador; sin aviso de «parecido». | `apps/api/src/sugerencias/fuentes.ts`, `packages/shared/src/sugerencias.ts` |
| Relaciones del detalle | `consume`, `consulta` y `consumida_por` en aplicaciones y APIs, y `consultada_por` en bases de datos; ocultan la relación si algún extremo está eliminado. | `detalle.registry.ts` |
| `ServiciosElegidos` | Campo que busca mientras se escribe y deja cada servicio elegido como una etiqueta que se puede quitar. | `apps/web/src/lib/components/inventario/` |
| `ServicioForm` y `detalle.ts` | La sección «Relaciones» del formulario y los bloques «Depende de», «Dependen de este servicio» y «Dependen de esta base de datos» del detalle. | `ServicioForm.svelte`, `apps/web/src/lib/detalle.ts` |

Editar las relaciones y ver sus altas y bajas en el historial llegan con HU-49, que reutiliza `ServicioService.reemplazarRelaciones()`.

## 6.17 Activar o inactivar un registro (HU-45, D-130)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `PATCH /api/inventario/:entidad/:id/estado` | Cambia el estado de uno de los nueve tipos; solo DBA y administrador. Una entidad o un id que no pueden existir son 404; un cuerpo sin `activo` booleano es 400. | `apps/api/src/inventario/estado/` |
| `EstadoService.cambiar()` | Un `UPDATE` que solo toca un registro vigente y en el estado contrario; si no cambió, lee el registro para decir por qué (404, `registro_eliminado` o `estado_sin_cambio`). El trigger del historial escribe `activar` o `inactivar`. | `estado.service.ts` |
| `cambiarEstado()` y `confirmacionDeEstado()` | La llamada a la API y las palabras del diálogo. | `apps/web/src/lib/estado.ts` |
| `DetalleRegistro` y la pantalla del detalle | El botón se enciende cuando recibe `onCambiarEstado`; la pantalla confirma, cambia, avisa y vuelve a leer el registro y su historial. | `DetalleRegistro.svelte`, `[id=entero]/+page.svelte` |


## 6.18 Editar con el mismo formulario del alta (HU-49, D-131)

| Pieza | Qué hace | Dónde |
|---|---|---|
| `GET /api/inventario/:entidad/:id/edicion` | Da los valores del formulario con los nombres del alta (lo elegido como `{ id, valor }`) y `actualizadoEn` en milisegundos. Un registro eliminado es 409; uno que no existe o un tipo que todavía no se edita, 404. | `apps/api/src/inventario/edicion/` (`edicion.registry.ts` tiene una consulta por tipo) |
| `PUT /api/inventario/:entidad/:id` | Recibe el cuerpo del alta más `actualizadoEn`; `parseEdicionDto` lo valida con `parseAltaDto` (sin preguntar «activo»). | `edicion.controller.ts`, `edicion.dto.ts` |
| `AltaService.editar()` | Una transacción con un `cambio_id`: bloquea la fila, la compara con `actualizadoEn` y guarda con la misma lógica del alta (`guardar()` crea o actualiza). Nunca escribe el estado. | `alta.service.ts` |
| Servicios y relaciones | `actualizarServicioEn()` actualiza el servicio y su extensión; `guardarRelaciones(..., reemplazar)` deja exactamente las listas «Consume» y «Consulta» (sin tocar las que siguen). El proyecto de un servicio no se cambia. | `servicio.ts`, `alta.service.ts` |
| Respaldos | `conciliarRespaldos()`: la lista que llega es la que queda; actualiza el que cambió, crea el nuevo (sin número) y elimina de forma lógica el que ya no viene. El historial de la base incluye los respaldos como campos suyos. | `alta.service.ts`, `historial.service.ts` |
| `ENTIDADES_EDICION` | Los tipos que se editan (los nueve). | `packages/shared/src/edicion.ts` |
| Formularios con `inicial` | Empiezan con los valores del registro, dicen «Guardar cambios» y no preguntan «¿…activo?». | `apps/web/src/lib/components/inventario/`, `apps/web/src/lib/edicion.ts` |
| Pantalla `/editar` y botón «Editar» | Lee el formulario, guarda con el momento recibido y vuelve al detalle con «Cambios guardados». | `[id=entero]/editar/+page.svelte`, `DetalleRegistro.svelte` |

## 6.19 Eliminar y restaurar (HU-15, D-132)

- **API** (`inventario/eliminacion/`): `EliminacionController` y `EliminacionService`. `eliminacion.registry.ts` dice, por tipo, qué depende de él, quién lo usa, qué padre tiene que estar vigente y qué IP se libera. La escritura la hace `EliminacionLogicaService` y los bloqueos son de la base (`db/02`).
- **Web** (`lib/eliminacion.ts`): `flujoEliminar` y `flujoRestaurar`, los mismos diálogos para el detalle y para el botón «Restaurar» de las filas eliminadas.

## 6.20 Nueva solicitud, paso 1 (HU-20, D-133)

- **Web:** `/solicitudes/nueva` (solo programador) con `DatosGeneralesForm` y `Pasos`; lo capturado está en `lib/solicitud-nueva.ts` y vive en la pantalla hasta el envío (HU-21).
- **Compartido:** `solicitud-alta.ts` define `DatosGeneralesSolicitud` y `validarDatosGenerales()`.

## 6.21 API de alta de solicitud (HU-21.1, D-134)

- **API** (`solicitudes/alta/`): `POST /api/solicitudes`. El DTO valida con las reglas de `packages/shared`; `SolicitudAltaService` vincula lo que ya existe y guarda solicitud, tarjetas y evento `creada` en una transacción con el rol del programador. La web todavía no la llama (HU-21.3).

## 6.22 Nueva solicitud, paso 2 (HU-21.2, D-135)

- **API** (`solicitudes/catalogos/`): `GET /api/solicitudes/catalogos`, las listas de las tarjetas, solo para el programador.
- **Web:** `ElementosSolicitados` y `TarjetaServicio`; lo capturado está en `lib/solicitud-tarjetas.ts`. El paso 3 y el envío son HU-21.3.

## 6.23 Nueva solicitud, paso 3 y envío (HU-21.3, D-136)

- **Base:** `solicitud.clave_envio` y `uq_solicitud_clave_envio`, con permiso de lectura y alta para `rol_programador`.
- **API:** `POST /api/solicitudes` recibe `claveEnvio` y responde `{ id, folio, yaExistia }`.
- **Web:** `RevisionSolicitud`, `SolicitudEnviada` y `lib/solicitud-envio.ts`, que además devuelve los errores de la API a su paso.

## 6.24 Mis solicitudes (HU-22, D-137)

- **API** (`solicitudes/listado/`): `GET /api/solicitudes`, las propias, de la más reciente a la más antigua y sin Notas.
- **Web:** `/mis-solicitudes` con las dos vistas y el filtro por estado (`lib/mis-solicitudes.ts`).

## 6.25 Detalle de mi solicitud e historial (HU-23, HU-40, D-138)

- **API** (`solicitudes/detalle/`): `GET /api/solicitudes/:id`; el controlador aplica `SolicitudAccessService.authorize` y lee en la misma transacción.
- **Web:** `/solicitudes/[id]`; se llega desde «Mis solicitudes» y desde «Solicitud enviada». `EstadoSolicitud` es la marca de estado compartida.

## 6.26 Editar mi solicitud (HU-24, D-139)

- **Base:** `proyecto_bloqueado()`, `tg_solicitud_proyecto_creado` y `tg_exigir_tarjeta_vigente` (prueba T18 de `db/05`).
- **API:** `solicitudes/edicion/`; lo que comparte con el alta está en `solicitudes/valores.ts`.
- **Web:** los tres pasos están en `AsistenteSolicitud`, que usan `/solicitudes/nueva` y `/solicitudes/[id]/editar`.

## 6.27 Cancelar mi solicitud (HU-25, D-140)

- **API** (`solicitudes/cancelacion/`): `POST /api/solicitudes/:id/cancelar`.
- **Web:** botón en el detalle, con el diálogo de confirmación y su motivo (`lib/solicitud-cancelacion.ts`).

## 6.28 Bandeja del administrador (HU-26, D-141)

- **API** (`solicitudes/bandeja/`): `GET /api/solicitudes/bandeja` y `/bandeja/opciones`; se registran antes de las rutas con `:id`.
- **Web:** `BandejaSolicitudes` en `/solicitudes` y `/solicitudes/sin-asignar`; los filtros viven en la dirección.

## 6.29 Asignar y reasignar (HU-27, D-142)

- **API** (`solicitudes/asignacion/`): `GET /api/solicitudes/encargados` y `POST /api/solicitudes/:id/asignar`; guarda con `SolicitudService.assignInTransaction()` y escribe el historial.
- **Web:** `DialogoAsignar`, desde la columna Acciones de la bandeja.

## 6.30 Mis asignaciones y detalle del departamento (HU-28, HU-54, HU-34; D-143)

- **API** (`solicitudes/atencion/`): `GET /api/solicitudes/asignadas` y `GET /api/solicitudes/:id/atencion`; las fechas de asignación, inicio y el motivo salen del historial.
- **Web:** `MisAsignaciones` en `/solicitudes/asignadas` y `/en-curso`; `DetalleAtencion` en `/solicitudes/[id]` para el departamento.

## 6.31 Cambiar el estado y Notas (HU-29, HU-31; D-144)

- **API** (`solicitudes/estado/`): `POST /api/solicitudes/:id/estado` y `PUT /api/solicitudes/:id/notas`; las dos escriben el historial.
- **Web:** botones y caja de Notas en `DetalleAtencion`.

## 6.32 Modificar la solicitud (HU-53, D-145)

- **API:** `solicitudes/edicion/` admite también al DBA encargado y al administrador; la política de acceso decide.
- **Web:** «Modificar» en `DetalleAtencion` abre `/solicitudes/[id]/editar`.

## 6.33 Crear en el inventario desde una solicitud (HU-44.2, HU-30.1, D-146)

- **API:** `GET /api/solicitudes/para-crear?entidad=` da lo que falta y con qué empieza el formulario; el alta del inventario acepta `origen` y `motivoCreacion`, y `solicitudes/creacion/vinculo.ts` liga lo creado dentro de su transacción.
- **Web:** `AltaConOrigen` envuelve los formularios de proyecto y servicios; «Crear en el inventario» en `DetalleAtencion` abre el alta con `?solicitud=&tarjeta=`.

## 6.34 Finalizar y reabrir (HU-30.2, HU-42, D-147)

- **API:** `POST /api/solicitudes/:id/estado` acepta `finalizar` y `reabrir`; `atencion/faltantes.ts` dice qué impide finalizar, para la pantalla y para la API.
- **Web:** botones en `DetalleAtencion`; `DialogoAsignar` elige al nuevo encargado cuando el actual está inactivo.

## 6.35 Cancelar (HU-32, HU-47, D-148)

- **API:** `POST /api/solicitudes/:id/cancelar` para los tres roles; llama `aplicar_cancelacion()` (`db/02`) en la misma transacción.
- **Web:** «Cancelar solicitud» en `DetalleAtencion`.

## 6.36 Solicitud de origen y archivo (HU-52, HU-33, D-149)

- **API:** el detalle del inventario da `solicitudOrigen`; `GET /api/solicitudes/:id/atencion` responde `soloLectura` a un DBA ajeno; `GET /api/solicitudes/archivo` reutiliza el servicio de la bandeja.
- **Web:** `/solicitudes/archivo` es la bandeja con `archivo`.

## 6.37 Fecha de vencimiento y por vencer (HT-10, HU-46, D-150)

- **API:** el alta y la edición aceptan `fechaVencimiento`; una nueva o cambiada tiene que ser posterior a hoy. `GET /api/inventario/por-vencer` da la lista con su color.
- **Web:** `FechaVencimiento` en los formularios; los rangos y la regla del primer mes están en `shared/src/vencimiento.ts`.

## 6.38 Inicio del departamento (HU-43, HU-51, D-151)

- **Web:** `components/inicio/` tiene las solicitudes, los accesos al inventario y «Servicios por vencer»; `lib/inicio.ts` reúne las consultas. El DBA usa `/solicitudes/asignadas` y el administrador la bandeja.
- **API:** `por-vencer` agrega el proyecto y quién lo solicitó; la bandeja y las asignadas dan además la hora.

## 6.39 Estilo del diseño y búsqueda de solicitudes (D-152)

- **Web:** `detail/CampoDetalle` es el campo de todos los detalles; `ui/CajaBusqueda`, la búsqueda de los listados de solicitudes.
- **API:** la bandeja y el archivo aceptan `buscar` (folio, proyecto o programador), sin acentos ni mayúsculas.

## 6.40 Exportar a Excel y PDF (HU-35, HU-36, D-153)

- **API:** `GET /api/listados/:entidad/exportacion` y `GET /api/solicitudes/{bandeja,archivo,asignadas}/exportacion`, con `formato=xlsx|pdf` y los filtros del listado. Reutilizan sus consultas y permisos; `exportacion/` arma el archivo en memoria.
- **`shared`:** columnas, formatos y límite (`exportacion.ts`); una prueba de la web las compara con las columnas de la pantalla.
- **Web:** `components/exportar/Exportar.svelte` (botones y diálogo) en los listados.

## 6.41 Panel de indicadores (HU-37, D-154)

`GET /api/inventario/indicadores` (`apps/api/src/inventario/indicadores/`, solo el departamento) calcula en una transacción los totales y las barras por despliegue y por criticidad de las aplicaciones; «incompletas» reutiliza `faltaAlguno()` de `campos-pendientes.ts`. La pantalla es `/inventario/panel`, con `GraficaBarras.svelte`. El contrato está en `packages/shared/src/indicadores.ts`.

## 6.42 Indicadores de solicitudes (HU-41, D-155)

`GET /api/solicitudes/indicadores` (`apps/api/src/solicitudes/indicadores/`, solo el administrador) cuenta dentro del alcance de `SolicitudAccessService.scope()`. La pantalla es la tarjeta `IndicadoresSolicitudes.svelte` del panel, que solo se monta para el administrador.

## 6.43 Migraciones del esquema (HT-28, D-156)

`scripts/lib/migrate-database.ts` (`migrateDatabase()`) aplica los archivos de `db/migraciones/` que falten y los anota en `control.migracion`. Lo usan `createDatabase()` (una base nueva: `db/00` a `db/04` y después las migraciones), `create-db.ts --if-missing` (el servicio `db-init`, en cada arranque de Compose) y `pnpm db:migrate`. Las dos conexiones del `.env` se leen en `scripts/lib/connection.ts`. Cómo escribir un cambio: `db/migraciones/LEEME.md`.

## 6.44 Animaciones (HT-30, D-157)

Los valores están en `docs/animaciones.md`. `apps/web/src/lib/styles/animaciones.css` (clases `anim-`, importado en `app.css` fuera de las capas de Tailwind) y `lib/animaciones.ts` (`prefiereMenosMovimiento`, `esperar`, `reanimarAlCambiar`); además `lib/sacudida.ts` (errores de formulario, instalado en el layout raíz), `lib/pestanas.ts` (subrayado que viaja) y los esqueletos `Esqueleto`, `EsqueletoFilas` y `EsqueletoDetalle`. Toda salida espera con `esperar()` antes de quitar el elemento; con movimiento reducido es inmediata. Las pruebas corren así (`src/test-setup.ts`).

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

- **Recuperación del acceso (HT-18, D-105):** `apps/api/scripts/set-admin-password.ts` (lógica en `scripts/lib/admin-password.ts`; `pnpm db:admin-password` en desarrollo, `docker compose exec api node scripts/set-admin-password.ts` en los contenedores). No es una ruta ni un endpoint: necesita una terminal en el servidor. Se conecta con `DATABASE_URL` (`app_api`, sin privilegios propios), asume `rol_administrador` para el cambio y `rol_login` para cerrar las sesiones, y firma como el administrador recuperado (el trigger de auditoría exige firmante; el historial no guarda el hash y lleva la nota «Recuperación de acceso desde la línea de comandos»). Por defecto recupera al administrador con id 1 (el id no cambia, el nombre sí); `--usuario` elige otro, y solo acepta administradores. Deja la cuenta activa, sin bloqueo ni intentos, con `debe_cambiar_contrasena = true` y sin sesiones. La contraseña se pide oculta y dos veces, o se lee de la primera línea de la entrada estándar; nunca es un argumento. Usa las reglas de `packages/shared` y los parámetros de argon2 de `auth.constants.ts`.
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
| HT-18 | Hecha | `set-admin-password` (`apps/api/scripts/`): define la contraseña del primer administrador o de otro administrador desde la línea de comandos, sin ruta web; `admin-password.spec.ts` (12 pruebas con `app_api` real) |
| HU-03 | Hecha | Gestionar usuarios: `/api/usuarios` (`apps/api/src/usuarios/`), `/administracion/usuarios` (listado, `nuevo`, `[id]`), `PasswordDialog` y `dialogs.askPassword`, reglas compartidas (`packages/shared/src/usuarios.ts`); `usuarios.spec.ts` (36 pruebas con HTTP real y los tres roles) y pruebas de la web |
| HU-04 | Hecha | Mi cuenta: `GET /api/cuenta`, `PUT /api/cuenta/contrasena` y `/usuario` (`apps/api/src/cuenta/`), reglas compartidas (`packages/shared/src/cuenta.ts`), pantalla `/mi-cuenta` con sus formularios, redirección por contraseña temporal y cierre de las otras sesiones; `cuenta.spec.ts` (26 pruebas con los tres roles de la base), `cuenta-forms.spec.ts`, `cuenta.spec.ts` de `shared` |
| HU-02 | Hecha | Control de acceso por ruta (`packages/shared/src/rutas.ts`, `rutaPermitida`), 403 desde el layout `(app)` y ruta comodín `[...rest]`, pantallas «Acceso denegado» y «Registro no encontrado» en `+error.svelte` (`PantallaError`); pruebas `rutas.spec.ts`, `access.spec.ts`, `pantalla-error.spec.ts` |
| HT-11 | Hecha | API de catálogos genéricos (`apps/api/src/catalogos/`): listar con «En uso», agregar, renombrar, desactivar, activar y eliminar solo sin uso (D-111); `catalogos.spec.ts`, `catalogos-api.spec.ts` y `catalogos-registry.spec.ts` |
| HU-06 | Hecha | Campo con sugerencias (`components/ui/Datalist.svelte`) y aviso ámbar (`AvisoParecido.svelte`) sobre `/api/sugerencias`; llamadas en `lib/sugerencias.ts`, textos del aviso en `avisosParecido` (`packages/shared`); `datalist.spec.ts` (D-112) |
| HU-05 | Hecha | Pantalla de Catálogos: `/administracion/catalogos` (`?lista=`), `lib/catalogos.ts` y `lib/catalogos-acciones.ts`, cuadro de texto `dialogs.askText` (`TextDialog.svelte`) y menú «Catálogos» disponible para DBA y administrador; `page.spec.ts`, `catalogos.spec.ts`, `catalogos-acciones.spec.ts` (D-113). Las áreas se agregan en HU-48 |
| HU-48 | Hecha | Dependencias y áreas en la misma pantalla de Catálogos: columnas por lista, «Ver áreas», filtro `?dependencia=`, «Agregar área» con la dependencia elegida de la lista (`dependencia` en `dialogs.askText`) y aviso de áreas activas al desactivar; la API de catálogos devuelve `areasActivas` (D-114). Con ella H3 queda terminado |
| HU-16.1 | Hecha | Listado genérico en la API: `GET /api/listados/:entidad` para redes, VLANs, IP, hosts y servidores virtuales, con búsqueda sin acentos, filtros, orden, páginas, eliminados y tope de 5 000 en «todos»; probado con 10 000 direcciones en menos de 2 s (D-115). La tabla es HU-16.2 |
| HU-16.2 | Hecha | Componente de tabla (`DataTable`, `Paginacion`) y listados de lectura de Redes, VLANs, IP, Hosts físicos y Servidores virtuales (`/inventario/[seccion=listado]`), con orden por encabezado, búsqueda en vivo y estado en la dirección (D-116). |
| HU-16.3 | Hecha | Barra de filtros (`BarraFiltros`): listas desplegables por listado, «Mostrar eliminados», recuadros de filtros activos y «Quitar filtros»; `disponibilidad` de la IP en la API; criticidad como texto sencillo (regla probada); `pnpm verify` ahora construye la web (D-117) |
| HU-17 | Hecha | Detalle de Red, VLAN, IP, Host físico y Servidor virtual (`/inventario/<seccion>/<id>`) con pestañas Datos, Relaciones e Historial de cambios (HU-19), enlaces entre registros y `GET /api/inventario/:entidad/:id`; el primer campo de cada fila de los listados lleva al detalle; las acciones están desactivadas hasta H5 (D-118) |
| HU-18 | Hecha | Marcas de estado (círculo lleno, hueco o ninguno con la fila atenuada), campos pendientes calculados al consultar (aviso junto al nombre, aviso amarillo en el detalle y casilla «Con campos pendientes») y «No aplica» en las celdas vacías de los listados (D-119) |
| HU-19 | Hecha | Pestaña «Historial de cambios» del detalle: `GET /api/inventario/:entidad/:id/historial` (`apps/api/src/inventario/historial/`), guardados agrupados por `cambio_id`, 25 por página con «Ver más», ids dichos con su nombre y motivo de las restauraciones; `HistorialCambios.svelte` y `lib/historial.ts` (D-120). |
| HU-07 | Hecha | Alta de redes y VLANs: `POST /api/inventario/:entidad` (`apps/api/src/inventario/alta/`), pantalla `/inventario/<seccion>/nueva` con `RedVlanForm.svelte`, botón «Nueva red» y «Nueva VLAN» en el listado; el forti se elige o se agrega en la misma transacción (D-121). |
| HU-08 | Hecha | Alta de direcciones IP: `ip` en `POST /api/inventario/:entidad`, pantalla `/inventario/ip/nueva` con `IpForm.svelte` y botón «Nueva IP»; el tipo de asignación se elige o se agrega en la misma transacción y la IP se asigna a un equipo desde el host o la VM (D-122). |
| HU-09 | Hecha | Alta de hosts físicos: `host_fisico` en `POST /api/inventario/:entidad`, pantalla `/inventario/hosts-fisicos/nueva` con `HostForm.svelte`; la IP se elige entre las libres de tipo host físico (fuente `ip_para_host`, D-123). |
| HU-10 | Hecha | Alta de servidores virtuales: `servidor_virtual` en `POST /api/inventario/:entidad`, pantalla `/inventario/servidores-virtuales/nueva` con `ServidorVirtualForm.svelte`; host obligatorio, IP libre de tipo servidor virtual (fuente `ip_para_servidor_virtual`) y catálogos que se eligen o se agregan (D-124). |
| HU-11 | Hecha | Proyectos: `proyecto` en el listado, el detalle, el historial y `POST /api/inventario/:entidad`; pantallas `/inventario/proyectos` y `/inventario/proyectos/nueva` con `ProyectoForm.svelte`; dependencia y área que se eligen o se agregan al catálogo, el área dentro de su dependencia (D-125). |
| HU-12 | Hecha | Aplicaciones y APIs: `aplicacion` y `api` en el listado, el detalle, el historial y `POST /api/inventario/:entidad`; pantallas `/inventario/aplicaciones` y `/inventario/apis` (y `/nueva`) con `ServicioForm.svelte`; servicio y extensión con `crearServicioEn()`, catálogos que se eligen o se agregan, y los servicios en el detalle del proyecto y de la VM (D-126). |
| HU-13 | Hecha | Bases de datos con respaldos: `base_datos` en el listado, el detalle, el historial y `POST /api/inventario/:entidad`; pantallas `/inventario/bases-de-datos` y `/nueva` con `BaseDatosForm.svelte` y `RespaldosCampos.svelte`; servicio, extensión y respaldos en una transacción con un solo `cambio_id`, estado del respaldo que se elige o se agrega, y los respaldos en el detalle (D-127). |
| HU-14 | Hecha | Dependencias entre servicios: `consume` y `consulta` en el alta de aplicaciones y APIs, destinos validados por tipo, las dos direcciones en el detalle y las sugerencias `servicio_consumible` y `base_datos` («Nombre · Proyecto»). Editar y ver el historial de las relaciones llega con HU-49 (D-128). |
| HU-44.1 | Hecha | «¿Activo?» y Notas en el alta de los nueve tipos: ya estaban en cada formulario; se corrigió el texto de ayuda (un inactivo se sigue ofreciendo) y se agregaron `altaComun.spec.ts` y `alta-estado.spec.ts` (D-129). La pregunta de origen es HU-44.2. |
| HU-45 | Hecha | Activar o inactivar los nueve tipos: `PATCH /api/inventario/:entidad/:id/estado` (`EstadoService`, un solo `UPDATE`), confirmación y aviso en el detalle (D-130). |
| HU-49 | Hecha | Editar con el mismo formulario del alta, los nueve tipos (`EdicionController`, `AltaService.editar()`, formularios con `inicial`, pantalla `/editar`; D-131). |
| HU-15 | Hecha | Eliminar y restaurar con motivo los nueve tipos, con los diálogos de bloqueo (`EliminacionController`, `lib/eliminacion.ts`; D-132) |
| HU-20 | Hecha | Paso 1 de «Nueva solicitud»: datos generales y proyecto, sin guardar todavía (D-133) |
| HU-21.1 | Hecha | `POST /api/solicitudes`: alta con tarjetas, folio y evento `creada` (D-134) |
| HU-21.2 | Hecha | Paso 2: tarjetas de servicios, fecha de vencimiento y `GET /api/solicitudes/catalogos` (D-135) |
| HU-21.3 | Hecha | Paso 3: revisión, envío con confirmación y folio, sin duplicados (D-136) |
| HU-22 | Hecha | «Mis solicitudes»: `GET /api/solicitudes` y la lista con sus dos vistas (D-137) |
| HU-23 | Hecha | Detalle de mi solicitud: datos, servicios con su VM e IP (D-138) |
| HU-24 | Hecha | Editar mi solicitud: bloqueos, control de versión y evento `editada` (D-139) |
| HU-25 | Hecha | Cancelar mi solicitud, con motivo desde Asignado (D-140) |
| HU-26 | Hecha | Bandeja del administrador: todas y sin asignar, con filtros y páginas (D-141) |
| HU-27 | Hecha | Asignar y reasignar desde la bandeja, con carga por persona e historial (D-142) |
| HU-28 | Hecha | Asignadas a mí y En curso y pendientes (D-143) |
| HU-54 | Hecha | Detalle de la solicitud para el departamento (D-143) |
| HU-34 | Hecha | Historial de la solicitud, pestaña del detalle (D-143) |
| HU-29 | Hecha | Iniciar, dejar pendiente y retomar (D-144) |
| HU-31 | Hecha | Notas de la solicitud (D-144) |
| HU-53 | Hecha | El encargado y el administrador modifican la solicitud (D-145) |
| HU-40 | Hecha | Historial de estados en el detalle, con el motivo de pendiente (D-138) |
| HU-01 | Hecha | Pantalla `/login` (`LoginForm`), `hooks.server.ts` con `locals.usuario` desde `/api/auth/me`, redirección por sesión y rol, cierre de sesión, sesión vencida y aviso de contraseña temporal; esqueletos de Inicio y Mis solicitudes (`session-user.spec.ts`, `login-form.spec.ts`, `auth.spec.ts`) |
| HT-04.4 | Hecha | Pruebas de acceso de punta a punta por HTTP: cookie real, mensaje idéntico en todos los fallos, bloqueo y expiración con el reloj adelantado, rechazo por rol tras un login real y revisión de que ninguna ruta es pública por accidente (`auth-flow.spec.ts`, `auth-routes.spec.ts`) |
| HT-04.3 | Hecha | Guards globales de autenticación y de rol con `@Public`, `@Roles` y `@AllowPasswordChange`, `contextOf()` para la transacción, bloqueo por contraseña pendiente (`password_change_required`) y `GET /api/auth/me` (`auth-guards.spec.ts`) |
| HT-04.2 | Hecha | Inicio y cierre de sesión en la API con bloqueo de 15 minutos tras 5 intentos y mensaje genérico (`auth-login.spec.ts`, `auth-login-concurrente.spec.ts`) |
| HT-04.1 | Hecha | Contraseñas argon2id, sesión en servidor con token hasheado, cookie `__Host-sid` y limpieza de sesiones vencidas (`password.spec.ts`, `session.spec.ts`, `session-cookie.spec.ts`); la imagen de la API carga el binario de argon2 en Alpine |
| H1 completo | Pendiente de revisión | Verificar el «Terminado cuando» de H1 punto por punto |

## 11. Cómo se mantiene este documento

Se actualiza al cerrar cada hito y cuando una tarea cambie la estructura, la autenticación, el despliegue o un contrato de la API. Las piezas pendientes pasan a «existe» con la tarea que las construye. Si una decisión cambia, primero se registra en `decisiones.md` y aquí solo se cita su ID.
