# inventario-web

Sitio web interno del Departamento de Base de Datos para llevar el inventario de lo que administra (proyectos, aplicaciones, APIs, bases de datos, servidores virtuales, hosts físicos, IP, redes y VLANs) y para recibir, asignar y dar seguimiento a las solicitudes de los programadores.

**Stack:** SvelteKit · NestJS · PostgreSQL 16 · Prisma (lee la base con `db pull`) · Docker Compose con proxy HTTPS.

## Estado
Etapa de diseño terminada; la base de datos está definida en SQL y todavía no hay código de la aplicación. Se avanza por hitos (H0 a H9) según `BACKLOG.md`.

## Cómo empezar
Requiere Node 24 o superior y pnpm (la versión exacta está en `packageManager` de `package.json`).

```
pnpm install      # instala las dependencias de todo el monorepo
pnpm verificar    # lint y verificación de formato (HT-22 le suma las pruebas)
pnpm formato      # da formato al código con Prettier
```

Estructura: `apps/web` (SvelteKit), `apps/api` (NestJS) y `packages/compartido` (roles, estados y enums). `apps/web` y `apps/api` son por ahora carpetas vacías con su `package.json`; el código llega en HT-02 y HT-13.

## Documentación
- `CLAUDE.md`: reglas del proyecto e instrucciones para el asistente de código.
- `BACKLOG.md`: hitos y tareas.
- `HISTORIAS-DE-USUARIO.md`: criterios de aceptación y definición de terminado.
- `docs/`: reglas de negocio, atributos, decisiones y diseños de pantallas.
- `db/`: esquema de la base de datos.

## Base de datos
Orden de ejecución (conectado como superusuario; el detalle de cada archivo está en su encabezado):

```
psql -U postgres -f db/00_crear_bd.sql
psql -U postgres -d inventario -v ON_ERROR_STOP=1 -f db/01_esquema.sql
psql -U postgres -d inventario -v ON_ERROR_STOP=1 -f db/02_triggers.sql
psql -U postgres -d inventario -v ON_ERROR_STOP=1 -f db/03_roles.sql
psql -d inventario -v ON_ERROR_STOP=1 -f db/04_semilla.sql
psql -d inventario -v ON_ERROR_STOP=1 -f db/05_pruebas.sql    # debe terminar con "TODAS LAS PRUEBAS PASARON"
```
