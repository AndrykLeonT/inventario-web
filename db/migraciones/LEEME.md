# Migraciones del esquema (HT-28, D-100)

**Hasta el primer despliegue a producción (H9) esta carpeta se queda vacía:** los cambios se hacen en `db/00` a `db/04` y la base se recrea con `pnpm db:create --recreate`.

**Desde el primer despliegue**, `db/00` a `db/04` ya no se editan y cada cambio es un archivo nuevo aquí.

## Cómo escribir un cambio

- **Nombre:** cuatro dígitos, guion bajo y descripción en minúsculas, sin acentos: `0001_agregar_columna_x.sql`. El número sigue al último.
- **Permisos:** una tabla o columna nueva necesita sus `GRANT` y, si aplica, sus políticas RLS en el mismo archivo (D-97).
- **Sin `BEGIN`, `COMMIT` ni `ROLLBACK`:** cada archivo corre en su propia transacción. Tampoco caben instrucciones que no admiten transacción, como `CREATE INDEX CONCURRENTLY`, y un valor agregado con `ALTER TYPE ... ADD VALUE` se usa hasta el archivo siguiente.
- **Un archivo aplicado no se edita ni se borra:** se corrige con otro archivo.
- Agrega o ajusta su prueba en `db/05_pruebas.sql`, corre `pnpm verify` y luego `pnpm db:pull`.

## Cómo se aplican

- En desarrollo: `pnpm db:migrate`.
- Con Docker Compose: `db-init` las aplica al levantar (`docker compose up -d --build`); si una falla, la API no arranca. A mano: `docker compose run --rm db-init node scripts/migrate-db.ts`.

Las aplicadas quedan anotadas en `control.migracion`. **Haz un respaldo de la base antes de migrar en producción** (HT-09.2).
