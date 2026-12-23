# inventario-web

Sitio web interno del Departamento de Base de Datos para llevar el inventario de lo que administra (proyectos, aplicaciones, APIs, bases de datos, servidores virtuales, hosts físicos, IP, redes y VLANs) y para recibir, asignar y dar seguimiento a las solicitudes de los programadores.

**Stack:** SvelteKit · NestJS · PostgreSQL 16 · Prisma (lee la base con `db pull`) · Docker Compose con proxy HTTPS.

## Estado
Etapa de diseño terminada; la base de datos está definida en SQL y la API de NestJS arranca y se conecta a ella (HT-02); todavía no tiene rutas. Se avanza por hitos (H0 a H9) según `BACKLOG.md`.

## Cómo empezar
Requiere Node 24 o superior y pnpm (la versión exacta está en `packageManager` de `package.json`).

```
pnpm install      # instala las dependencias de todo el monorepo
pnpm verify    # lint, formato, tipos, pruebas y construcción de la web (necesita PostgreSQL encendido y el .env; ver "Pruebas")
pnpm test         # solo las pruebas
pnpm format      # da formato al código con Prettier
```

Estructura: `apps/web` (SvelteKit), `apps/api` (NestJS 12 con Prisma 7) y `packages/shared` (roles, estados y enums). `apps/web` es por ahora una carpeta vacía con su `package.json`; el código llega en HT-03.

### API (`apps/api`)
```
cp .env.example .env                     # y cambia las contraseñas (el .env no se sube al repositorio)
pnpm db:create                          # crea la base aplicando db/00 a db/04 (ver abajo)
pnpm db:migrate                          # aplica los cambios pendientes de db/migraciones/ sin borrar datos
pnpm db:pull                             # actualiza prisma/schema.prisma desde la base (superusuario) y regenera el cliente
pnpm db:seed                             # carga datos ficticios de desarrollo (HT-15); solo en una base recién creada
pnpm --filter @inventario/api build   # genera el cliente de Prisma y compila
pnpm --filter @inventario/api start    # arranca la API en el puerto API_PORT, con prefijo /api
```
La API se conecta con `app_api`, que no tiene permisos propios (D-97): al arrancar comprueba que puede asumir un rol. Si `DATABASE_URL` falta o usa otra cuenta, no arranca.

## Documentación
- `CLAUDE.md`: reglas del proyecto e instrucciones para el asistente de código.
- `BACKLOG.md`: hitos y tareas.
- `HISTORIAS-DE-USUARIO.md`: criterios de aceptación y definición de terminado.
- `docs/`: reglas de negocio, atributos, decisiones y diseños de pantallas.
- `docs/07-arquitectura.md`: cómo está armado el sistema y qué parte ya existe.
- `docs/09-convenciones.md`: idioma (palabras técnicas en inglés, vocabulario de dominio en español), nombres, estilo, pruebas, Git y cómo se cambia la base.
- `db/`: esquema de la base de datos.

## Base de datos
**Con el script (no requiere `psql`):** `pnpm db:create` aplica `db/00` a `db/04` tal como están, activa el acceso de `app_api` con la contraseña de `DATABASE_URL` y comprueba la conexión. Necesita en el `.env` el superusuario (`DB_ADMIN_URL`, que solo usa el script). Si la base ya existe se detiene sin tocar nada; `pnpm db:create --recreate` la borra y la vuelve a crear (solo desarrollo y pruebas). No ejecuta `db/05_pruebas.sql`: lo corren las pruebas.

**Datos ficticios de desarrollo (HT-15, D-101):** `pnpm db:seed` carga `apps/api/scripts/seed-dev.sql` en la base `inventario`: usuarios de los tres roles, dependencias, redes, VLAN, IP, hosts, VM, proyectos, servicios con sus relaciones y respaldos, y siete solicitudes, una por cada estado y situación (asignada y editada después, reasignada, reabierta, cancelada con sus efectos). Todo es ficticio: los nombres dicen «Demo», las IP son de los rangos reservados para documentación y los dominios terminan en `.invalid`. Solo corre sobre una base recién creada (la base prohíbe borrar, así que para empezar de nuevo: `pnpm db:create --recreate` y `pnpm db:seed`) y se niega con `NODE_ENV=production`. Los usuarios de la semilla no tienen contraseña válida: para entrar, ver «Primer administrador y acceso perdido» abajo. Al terminar el proyecto se vacía la base y se importan los datos reales (H9). Las pruebas no la usan: empiezan con la base vacía, salvo `seed-dev.spec.ts`, que la carga en una base temporal para comprobar que sigue siendo válida.

**A mano con `psql`:** orden de ejecución (conectado como superusuario; el detalle de cada archivo está en su encabezado):

```
psql -U postgres -f db/00_crear_bd.sql
psql -U postgres -d inventario -v ON_ERROR_STOP=1 -f db/01_esquema.sql
psql -U postgres -d inventario -v ON_ERROR_STOP=1 -f db/02_triggers.sql
psql -U postgres -d inventario -v ON_ERROR_STOP=1 -f db/03_roles.sql
psql -d inventario -v ON_ERROR_STOP=1 -f db/04_semilla.sql
psql -d inventario -v ON_ERROR_STOP=1 -f db/05_pruebas.sql    # debe terminar con "TODAS LAS PRUEBAS PASARON"
```

## Pruebas
`pnpm verify` corre lint, formato, revisión de tipos, las pruebas (Vitest) y la construcción de la web (`pnpm build:web`). Las pruebas de la API necesitan PostgreSQL 16 encendido y el `.env` de la raíz con `DB_ADMIN_URL` y `DATABASE_URL`.

- Antes de cualquier prueba se recrea la base aislada `inventario_pruebas` con `db/00` a `db/04` (la de desarrollo, `inventario`, nunca se toca) y se corre `db/05_pruebas.sql`: si una regla de la base falla, no corre ninguna prueba y se muestra cuál fue. Las utilidades se niegan a usar otra base.
- Para crear una base con otro nombre, solo se cambia en memoria el nombre en `CREATE/ALTER DATABASE` de `db/00`; el archivo no se edita.
- `apps/api/test/utils/db.ts` trae lo necesario para probar rechazos por rol: `inTransactionAs(role, userId, fn)` (conecta como `app_api`, asume el rol y fija el usuario, igual que cada petición, y siempre termina en `ROLLBACK`), `asAdmin(fn)` y `expectRejection(client, sql)`. `test/roles.spec.ts` sirve de ejemplo.
- `apps/web` tiene el runner configurado sin pruebas; el entorno de SvelteKit llega en HT-03.

## Primer administrador y acceso perdido (HT-18)
La semilla (`db/04`) crea el administrador inicial (`admin`, id 1) **sin una contraseña válida**, a propósito: no hay contraseñas en el repositorio. Para definirla, y también cuando ningún administrador pueda entrar (contraseña olvidada, cuenta bloqueada o desactivada), quien tenga acceso al servidor ejecuta:

```
pnpm db:admin-password                       # desarrollo; pide la contraseña sin mostrarla
docker compose exec api node scripts/set-admin-password.ts [--usuario maria]    # en los contenedores
printf '%s\n' "$CONTRASENA" | docker compose exec -T api node scripts/set-admin-password.ts    # sin terminal
```
Sin `--usuario` recupera al administrador con id 1; con `--usuario` otro administrador (a los demás usuarios los restablece un administrador desde Usuarios). La contraseña nunca va como argumento. La cuenta queda activa y sin bloqueo, con las sesiones cerradas, y **debe cambiar la contraseña al entrar** (Mi cuenta). No es una ruta de la aplicación: solo funciona con acceso al servidor.

## Docker Compose (HT-13)
Levanta todo con un solo dominio HTTPS: `/` va a la web (SvelteKit) y `/api` a la API (NestJS), con nginx como proxy y PostgreSQL 16 (checksums de datos activos).

```
cp .env.example .env     # y cambia las contraseñas (POSTGRES_PASSWORD, APP_API_PASSWORD y las URL de conexión)
docker compose up -d --build        # desarrollo (equivale a `pnpm docker:dev`)
```
- **Primer arranque:** el servicio `db-init` crea la base con `db/00` a `db/04` solo si no existe; en los siguientes no la toca. Los datos viven en el volumen `inventario_postgres-data`; `docker compose down -v` los borra.
- **Desarrollo:** entra por `https://inventario.localhost:9443` (HTTP en el 9080 redirige). El navegador resuelve `*.localhost` al propio equipo. La base de Compose queda en `127.0.0.1:5440`, así que `pnpm db:create`, `pnpm test` y `prisma db pull` funcionan contra ella con el `.env` de ejemplo.
- **Certificado de desarrollo:** se genera solo en `.docker-data/certificates/`. Para quitar la advertencia del navegador, instala una sola vez `ca.crt` como autoridad raíz de confianza (en Windows: doble clic en `ca.crt` → Instalar certificado → Equipo local → «Entidades de certificación raíz de confianza»). Nunca se usa en producción.
- **Comprobar:** `https://inventario.localhost:9443/api/health` responde `{"estado":"ok"}` (503 si la base no contesta). Con `curl` en Windows agrega `--ssl-no-revoke` (la autoridad local no publica revocaciones).
- **`PUBLIC_ORIGIN`:** debe ser exactamente la dirección con la que se abre el sitio (esquema, host y puerto). La API rechaza con 403 cualquier escritura cuyo `Origin` sea otro (protección contra CSRF, D-107). Si cambias el puerto o el dominio, cámbiala en el `.env` y reinicia la API.
- **Producción:** `pnpm docker:prod` usa los puertos 80 y 443, no publica la base y reinicia los contenedores solos. Pon el certificado interno de la institución en `certificates/server.crt` (con la cadena completa) y `certificates/server.key`; no se suben al repositorio. Define `DOMAIN` y `PUBLIC_ORIGIN` (sin puerto) en el `.env`.
- **Desarrollo con recarga:** Compose levanta todo compilado, para comprobar la integración. Para iterar con `pnpm`, usa solo la base de Compose (`docker compose up -d db`).
