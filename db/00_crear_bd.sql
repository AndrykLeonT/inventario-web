-- 00_crear_bd.sql
-- Crea la base de datos. Ejecutar conectado a la base "postgres" como superusuario:
--   psql -U postgres -f 00_crear_bd.sql
--
-- Lo que NO se puede cambiar después sin reconstruir el clúster (decidirlo al crearlo):
--   * Checksums de datos: se activan al crear el clúster (initdb --data-checksums).
--     En Docker: POSTGRES_INITDB_ARGS="--data-checksums"
--   * Codificación y collation (abajo).

CREATE DATABASE inventario
    TEMPLATE        template0
    ENCODING        'UTF8'
    LOCALE_PROVIDER icu
    ICU_LOCALE      'es-MX'          -- orden alfabético en español (Ñ después de N, acentos junto a su letra)
    LC_COLLATE      'C.UTF-8'        -- solo lo usa PostgreSQL internamente; el orden visible lo da ICU
    LC_CTYPE        'C.UTF-8';

-- Zona horaria fija de la aplicación (D-90). Afecta al folio (año), "hoy" y los vencimientos.
ALTER DATABASE inventario SET timezone TO 'America/Mazatlan';
