-- seed-dev.sql (HT-15, D-101)
-- FICTITIOUS data to develop and to show the screens: users of the three roles, catalogs of the organization,
-- networks, VLANs, IPs, hosts, VMs, projects, services with their relations and backups, and solicitudes in
-- every state. NOTHING here is real: names say "Demo", addresses are the ranges reserved for documentation
-- (192.0.2.0/24, 198.51.100.0/24, 203.0.113.0/24, RFC 5737) and domains end in ".invalid" (RFC 2606).
--
-- It is NOT part of db/ and it is NOT loaded by the tests of the database. Run it with `pnpm db:seed`, on a
-- database just created by `pnpm db:create` (it refuses to run if inventory data already exists; the database
-- forbids physical deletes, so to start over use `pnpm db:create --recreate`).
--
-- It runs with every trigger enabled, so it goes through the same rules as the application: the history of
-- changes is filled by the triggers, folios come from siguiente_folio(), transitions of the solicitud are the
-- real ones. If a rule of db/ changes and this file stops being valid, the load fails (and so does the test
-- test/seed-dev.spec.ts). Each block acts as the user that would do it (`pg_temp.act`), because the database
-- fixes creado_por_id and the history from app.usuario_id.
--
-- The users have NO valid password (same marker as the first administrator): signing in with them arrives
-- with HT-04 and HT-18. Dates are relative to today (hoy_local() + N), so there are always records in every
-- range of "Servicios por vencer" (H8).

BEGIN;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM proyecto) OR EXISTS (SELECT 1 FROM solicitud) OR EXISTS (SELECT 1 FROM red)
       OR EXISTS (SELECT 1 FROM dependencia) OR EXISTS (SELECT 1 FROM forti)
       OR (SELECT count(*) FROM usuario) > 1 THEN
        RAISE EXCEPTION 'The database already has inventory data: the development seed only loads into a freshly created database (pnpm db:create --recreate).';
    END IF;
END $$;

-- ============================================================================
-- Helpers (they live in this session only: pg_temp)
-- ============================================================================
-- id of a row by its `nombre` (unique among the seed rows of that table).
CREATE FUNCTION pg_temp.id(p_tabla text, p_nombre text) RETURNS integer
    LANGUAGE plpgsql AS $$
DECLARE v integer;
BEGIN
    EXECUTE format('SELECT id FROM %I WHERE nombre = $1', p_tabla) INTO v USING p_nombre;
    IF v IS NULL THEN RAISE EXCEPTION 'Seed: % "%" does not exist', p_tabla, p_nombre; END IF;
    RETURN v;
END $$;

CREATE FUNCTION pg_temp.usr(p_login text) RETURNS integer
    LANGUAGE sql AS $$ SELECT id FROM usuario WHERE usuario = p_login $$;

CREATE FUNCTION pg_temp.ip(p_direccion text) RETURNS integer
    LANGUAGE sql AS $$ SELECT id FROM ip WHERE direccion = p_direccion $$;

CREATE FUNCTION pg_temp.sol(p_oficio text) RETURNS integer
    LANGUAGE sql AS $$ SELECT id FROM solicitud WHERE num_oficio = p_oficio $$;

-- "Who is doing it now": what the application does with set_config at the start of every transaction.
CREATE FUNCTION pg_temp.act(p_login text) RETURNS void
    LANGUAGE sql AS $$ SELECT set_config('app.usuario_id', pg_temp.usr(p_login)::text, true) $$;

-- Text that the application writes in "motivo de creación" when the element is created for a solicitud.
CREATE FUNCTION pg_temp.motivo(p_oficio text) RETURNS text
    LANGUAGE sql AS $$ SELECT 'Creado para la solicitud ' || folio FROM solicitud WHERE num_oficio = p_oficio $$;

-- Event of historial_solicitud, signed by the current user. NestJS writes these in the real application.
CREATE FUNCTION pg_temp.ev(p_oficio text, p_evento evento_solicitud,
                           p_anterior estado_solicitud DEFAULT NULL, p_nuevo estado_solicitud DEFAULT NULL,
                           p_asignado_anterior text DEFAULT NULL, p_asignado_nuevo text DEFAULT NULL,
                           p_motivo text DEFAULT NULL, p_detalle text DEFAULT NULL) RETURNS void
    LANGUAGE sql AS $$
    INSERT INTO historial_solicitud (solicitud_id, evento, estado_anterior, estado_nuevo,
                                     asignado_anterior_id, asignado_nuevo_id, motivo, detalle, usuario_id, fecha)
    VALUES (pg_temp.sol(p_oficio), p_evento, p_anterior, p_nuevo,
            CASE WHEN p_asignado_anterior IS NULL THEN NULL ELSE pg_temp.usr(p_asignado_anterior) END,
            CASE WHEN p_asignado_nuevo IS NULL THEN NULL ELSE pg_temp.usr(p_asignado_nuevo) END,
            p_motivo, p_detalle, usuario_actual(), clock_timestamp())
$$;

-- Everything the seed writes is recorded in historial_cambios as an import (like db/04 does).
SELECT set_config('app.usuario_id', '1', true);                            -- the first administrator
SELECT set_config('app.accion', 'importar', true);
SELECT set_config('app.nota', 'Datos ficticios de desarrollo (HT-15)', true);

-- ============================================================================
-- 1. Organization: dependencias, áreas and forti
-- ============================================================================
INSERT INTO dependencia (nombre) VALUES
    ('Secretaría Demo de Finanzas'), ('Secretaría Demo de Salud'), ('Secretaría Demo de Educación'),
    ('Secretaría Demo de Turismo');
INSERT INTO area (dependencia_id, nombre) VALUES
    (pg_temp.id('dependencia', 'Secretaría Demo de Finanzas'),  'Tesorería Demo'),
    (pg_temp.id('dependencia', 'Secretaría Demo de Finanzas'),  'Contabilidad Demo'),
    (pg_temp.id('dependencia', 'Secretaría Demo de Salud'),     'Epidemiología Demo'),
    (pg_temp.id('dependencia', 'Secretaría Demo de Salud'),     'Hospitales Demo'),
    (pg_temp.id('dependencia', 'Secretaría Demo de Educación'), 'Planeación Educativa Demo'),
    (pg_temp.id('dependencia', 'Secretaría Demo de Educación'), 'Escuelas Demo'),
    (pg_temp.id('dependencia', 'Secretaría Demo de Turismo'),   'Promoción Demo');
-- A dependencia that is no longer used: turning it off turns off its áreas (D-82).
UPDATE dependencia SET activo = false WHERE nombre = 'Secretaría Demo de Turismo';
INSERT INTO forti (nombre) VALUES ('Forti Demo Matriz'), ('Forti Demo Norte'), ('Forti Demo Sur');

-- ============================================================================
-- 2. Users (no valid password: see the header). Three DBAs, a second administrator, three programadores and
--    one programador who left (inactive; he has no solicitudes, so the database lets him be turned off).
-- ============================================================================
INSERT INTO usuario (nombre_completo, usuario, contrasena_hash, rol, activo, dependencia_id) VALUES
    ('Administrador Demo',        'admin_demo', '!sin-contrasena-definir-con-HT-18', 'administrador', true,  NULL),
    ('DBA Demo Uno',              'dba_demo1',  '!sin-contrasena-definir-con-HT-18', 'trabajador',    true,  NULL),
    ('DBA Demo Dos',              'dba_demo2',  '!sin-contrasena-definir-con-HT-18', 'trabajador',    true,  NULL),
    ('DBA Demo Tres',             'dba_demo3',  '!sin-contrasena-definir-con-HT-18', 'trabajador',    true,  NULL),
    ('Programador Demo Uno',      'prog_demo1', '!sin-contrasena-definir-con-HT-18', 'programador',   true,
        pg_temp.id('dependencia', 'Secretaría Demo de Finanzas')),
    ('Programador Demo Dos',      'prog_demo2', '!sin-contrasena-definir-con-HT-18', 'programador',   true,
        pg_temp.id('dependencia', 'Secretaría Demo de Salud')),
    ('Programador Demo Tres',     'prog_demo3', '!sin-contrasena-definir-con-HT-18', 'programador',   true,
        pg_temp.id('dependencia', 'Secretaría Demo de Educación')),
    ('Programador Demo Baja',     'prog_baja',  '!sin-contrasena-definir-con-HT-18', 'programador',   false,
        pg_temp.id('dependencia', 'Secretaría Demo de Finanzas'));

-- ============================================================================
-- 3. Infrastructure (as DBA Demo Uno): networks, VLANs, IPs, hosts and VMs
-- ============================================================================
SELECT pg_temp.act('dba_demo1');

INSERT INTO red (nombre, forti_id, descripcion, segmento_cidr) VALUES
    ('Red Demo Servidores',  pg_temp.id('forti', 'Forti Demo Matriz'), 'Servidores de producción de demostración', '203.0.113.0/24'),
    ('Red Demo Desarrollo',  pg_temp.id('forti', 'Forti Demo Norte'),  'Desarrollo y pruebas de demostración',      '198.51.100.0/24'),
    ('Red Demo Respaldos',   pg_temp.id('forti', 'Forti Demo Sur'),    'Respaldos de demostración',                 '192.0.2.0/24');

INSERT INTO vlan (nombre, red_id, forti_id, descripcion, segmento_cidr, puerta_enlace, estado, fecha_vencimiento) VALUES
    ('VLAN Demo Producción',   pg_temp.id('red', 'Red Demo Servidores'), pg_temp.id('forti', 'Forti Demo Matriz'),
        'Aplicaciones y APIs',   '203.0.113.0/25',   '203.0.113.1',   'activo',   NULL),
    ('VLAN Demo Base de Datos', pg_temp.id('red', 'Red Demo Servidores'), pg_temp.id('forti', 'Forti Demo Matriz'),
        'Bases de datos',        '203.0.113.128/25', '203.0.113.129', 'activo',   NULL),
    ('VLAN Demo Desarrollo',   pg_temp.id('red', 'Red Demo Desarrollo'), pg_temp.id('forti', 'Forti Demo Norte'),
        'Equipos de desarrollo', '198.51.100.0/25',  '198.51.100.1',  'activo',   hoy_local() + 45),
    ('VLAN Demo Pruebas',      pg_temp.id('red', 'Red Demo Desarrollo'), pg_temp.id('forti', 'Forti Demo Norte'),
        'En desuso',             '198.51.100.128/25', '198.51.100.129', 'inactivo', NULL),
    ('VLAN Demo Respaldos',    pg_temp.id('red', 'Red Demo Respaldos'),  pg_temp.id('forti', 'Forti Demo Sur'),
        'Servidores de respaldo', '192.0.2.0/24',    '192.0.2.1',     'activo',   NULL);

INSERT INTO ip (direccion, vlan_id, nombre, tipo_asignacion_id, fecha_vencimiento) VALUES
    ('203.0.113.2',   pg_temp.id('vlan', 'VLAN Demo Producción'),    'host-demo-01',   pg_temp.id('tipo_asignacion_ip', 'Host físico'),      NULL),
    ('203.0.113.3',   pg_temp.id('vlan', 'VLAN Demo Producción'),    'host-demo-02',   pg_temp.id('tipo_asignacion_ip', 'Host físico'),      NULL),
    ('203.0.113.10',  pg_temp.id('vlan', 'VLAN Demo Producción'),    'srv-demo-web-01', pg_temp.id('tipo_asignacion_ip', 'Servidor virtual'), NULL),
    ('203.0.113.11',  pg_temp.id('vlan', 'VLAN Demo Producción'),    'srv-demo-api-01', pg_temp.id('tipo_asignacion_ip', 'Servidor virtual'), NULL),
    ('203.0.113.12',  pg_temp.id('vlan', 'VLAN Demo Producción'),    'Reservada',      pg_temp.id('tipo_asignacion_ip', 'Servidor virtual'), hoy_local() + 3),
    ('203.0.113.50',  pg_temp.id('vlan', 'VLAN Demo Producción'),    'Impresora demo', pg_temp.id('tipo_asignacion_ip', 'Impresora'),        NULL),
    ('203.0.113.51',  pg_temp.id('vlan', 'VLAN Demo Producción'),    'Estación demo',  pg_temp.id('tipo_asignacion_ip', 'Usuario'),          NULL),
    ('203.0.113.130', pg_temp.id('vlan', 'VLAN Demo Base de Datos'), 'srv-demo-bd-01', pg_temp.id('tipo_asignacion_ip', 'Servidor virtual'), NULL),
    ('203.0.113.131', pg_temp.id('vlan', 'VLAN Demo Base de Datos'), 'srv-demo-bd-02', pg_temp.id('tipo_asignacion_ip', 'Servidor virtual'), NULL),
    ('203.0.113.200', pg_temp.id('vlan', 'VLAN Demo Base de Datos'), 'Dada de baja',   pg_temp.id('tipo_asignacion_ip', 'Otro'),             NULL),
    ('198.51.100.10', pg_temp.id('vlan', 'VLAN Demo Desarrollo'),    'srv-demo-dev-01', pg_temp.id('tipo_asignacion_ip', 'Servidor virtual'), NULL),
    ('198.51.100.130', pg_temp.id('vlan', 'VLAN Demo Pruebas'),      'Libre',          pg_temp.id('tipo_asignacion_ip', 'Otro'),             NULL),
    ('192.0.2.10',    pg_temp.id('vlan', 'VLAN Demo Respaldos'),     'srv-demo-bkp-01', pg_temp.id('tipo_asignacion_ip', 'Servidor virtual'), NULL);
UPDATE ip SET eliminado_en = now() WHERE direccion = '203.0.113.200';       -- a deleted record, for "mostrar eliminados"

INSERT INTO host_fisico (nombre, descripcion, ip_id, ubicacion, estado) VALUES
    ('host-demo-01', 'Servidor físico de demostración 1', pg_temp.ip('203.0.113.2'), 'Rack demo A1', 'activo'),
    ('host-demo-02', 'Servidor físico de demostración 2', pg_temp.ip('203.0.113.3'), 'Rack demo B2', 'activo'),
    ('host-demo-03', 'Servidor físico apagado',           NULL,                      'Rack demo C3', 'inactivo');

INSERT INTO servidor_virtual (nombre, cpu, memoria_gb, num_discos, espacio_disco_gb, sistema_operativo_id,
                              version_docker_id, version_compose_id, host_fisico_id, ip_id, migrar_nube,
                              convertir_contenedor, estado, fecha_vencimiento) VALUES
    ('srv-demo-web-01', 4, 8,  2, 200, pg_temp.id('sistema_operativo', 'Ubuntu 22.04.6 LTS'),
        pg_temp.id('version_docker', '20.10.18'), pg_temp.id('version_compose', '2.11.0'),
        pg_temp.id('host_fisico', 'host-demo-01'), pg_temp.ip('203.0.113.10'),  false, false, 'activo',   NULL),
    ('srv-demo-api-01', 4, 16, 2, 300, pg_temp.id('sistema_operativo', 'Ubuntu 22.04.6 LTS'),
        pg_temp.id('version_docker', '20.10.18'), pg_temp.id('version_compose', '2.11.0'),
        pg_temp.id('host_fisico', 'host-demo-01'), pg_temp.ip('203.0.113.11'),  false, false, 'activo',   NULL),
    ('srv-demo-bd-01',  8, 32, 3, 1000, pg_temp.id('sistema_operativo', 'CentOS 7.9'),
        pg_temp.id('version_docker', 'N/A'),      pg_temp.id('version_compose', 'N/A'),
        pg_temp.id('host_fisico', 'host-demo-02'), pg_temp.ip('203.0.113.130'), false, false, 'activo',   NULL),
    ('srv-demo-bd-02',  8, 32, 3, 1000, pg_temp.id('sistema_operativo', 'Ubuntu 20.04.6 LTS'),
        pg_temp.id('version_docker', '20.10.18'), pg_temp.id('version_compose', '2.11.0'),
        pg_temp.id('host_fisico', 'host-demo-02'), pg_temp.ip('203.0.113.131'), false, true,  'activo',   NULL),
    ('srv-demo-dev-01', 2, 4,  1, 100, pg_temp.id('sistema_operativo', 'Ubuntu 22.04.6 LTS'),
        pg_temp.id('version_docker', '20.10.18'), pg_temp.id('version_compose', '2.11.0'),
        pg_temp.id('host_fisico', 'host-demo-02'), pg_temp.ip('198.51.100.10'), false, false, 'activo',   NULL),
    ('srv-demo-bkp-01', 2, 8,  2, 2000, pg_temp.id('sistema_operativo', 'CentOS 6.5'),
        pg_temp.id('version_docker', 'N/A'),      pg_temp.id('version_compose', 'N/A'),
        pg_temp.id('host_fisico', 'host-demo-01'), pg_temp.ip('192.0.2.10'),    true,  false, 'inactivo', hoy_local() + 20);

-- ============================================================================
-- 4. Existing inventory (as DBA Demo Dos): projects, services, relations and backups that were not born
--    from a solicitud. The services that DO come from a solicitud are created in section 5.
-- ============================================================================
SELECT pg_temp.act('dba_demo2');

INSERT INTO proyecto (nombre, descripcion, dependencia_id, area_id, fecha_vencimiento) VALUES
    ('Proyecto Demo Padrón', 'Padrón de beneficiarios de demostración',
        pg_temp.id('dependencia', 'Secretaría Demo de Finanzas'), pg_temp.id('area', 'Tesorería Demo'), hoy_local() + 120),
    ('Proyecto Demo Expedientes', 'Expediente clínico de demostración',
        pg_temp.id('dependencia', 'Secretaría Demo de Salud'), pg_temp.id('area', 'Hospitales Demo'), hoy_local() + 45),
    ('Proyecto Demo Piloto Descartado', 'Prueba de concepto que ya no se usa',
        pg_temp.id('dependencia', 'Secretaría Demo de Salud'), NULL, NULL);
UPDATE proyecto SET eliminado_en = now() WHERE nombre = 'Proyecto Demo Piloto Descartado';

-- Padrón: web application -> API -> database. One more application that was taken out.
INSERT INTO servicio (tipo, nombre, proyecto_id, criticidad_id, servidor_virtual_id, fecha_vencimiento) VALUES
    ('aplicacion', 'App Demo Padrón Web',  pg_temp.id('proyecto', 'Proyecto Demo Padrón'), pg_temp.id('criticidad', 'Alta (Tier 2)'),
        pg_temp.id('servidor_virtual', 'srv-demo-web-01'), hoy_local() + 3),
    ('api',        'API Demo Padrón',      pg_temp.id('proyecto', 'Proyecto Demo Padrón'), pg_temp.id('criticidad', 'Alta (Tier 2)'),
        pg_temp.id('servidor_virtual', 'srv-demo-api-01'), NULL),
    ('base_datos', 'BD Demo Padrón',       pg_temp.id('proyecto', 'Proyecto Demo Padrón'), pg_temp.id('criticidad', 'Crítica (Tier 1)'),
        pg_temp.id('servidor_virtual', 'srv-demo-bd-01'),  NULL),
    ('aplicacion', 'App Demo Retirada',    pg_temp.id('proyecto', 'Proyecto Demo Padrón'), pg_temp.id('criticidad', 'Baja (Tier 4)'),
        pg_temp.id('servidor_virtual', 'srv-demo-web-01'), NULL);
INSERT INTO servicio (tipo, nombre, proyecto_id, criticidad_id, servidor_virtual_id, estado) VALUES
    ('base_datos', 'BD Demo Padrón Histórica', pg_temp.id('proyecto', 'Proyecto Demo Padrón'), pg_temp.id('criticidad', 'Baja (Tier 4)'),
        pg_temp.id('servidor_virtual', 'srv-demo-bd-01'), 'inactivo');
-- Expedientes: the application and the database (its API comes from a solicitud, section 5).
INSERT INTO servicio (tipo, nombre, proyecto_id, criticidad_id, servidor_virtual_id, fecha_vencimiento) VALUES
    ('aplicacion', 'App Demo Expedientes', pg_temp.id('proyecto', 'Proyecto Demo Expedientes'), pg_temp.id('criticidad', 'Crítica (Tier 1)'),
        pg_temp.id('servidor_virtual', 'srv-demo-web-01'), hoy_local() + 45),
    ('base_datos', 'BD Demo Expedientes',  pg_temp.id('proyecto', 'Proyecto Demo Expedientes'), pg_temp.id('criticidad', 'Crítica (Tier 1)'),
        pg_temp.id('servidor_virtual', 'srv-demo-bd-02'),  NULL);

-- Every servicio needs its extension row in the same transaction (D-95).
INSERT INTO aplicacion (servicio_id, tipo_componente_id, arquitectura_id, despliegue_id, lenguaje_framework,
                        version_lenguaje, repositorio, es_propia, propietario, host_fqdn) VALUES
    (pg_temp.id('servicio', 'App Demo Padrón Web'), pg_temp.id('tipo_componente', 'Frontend'),
        pg_temp.id('arquitectura', 'Multicapa (3-tier)'), pg_temp.id('despliegue', 'Contenedores (Docker/K8s)'),
        'SvelteKit', '2.x', 'https://git.demo.invalid/padron-web', true, 'Equipo Demo Padrón', 'padron.demo.invalid'),
    (pg_temp.id('servicio', 'App Demo Retirada'), pg_temp.id('tipo_componente', 'Fullstack'),
        pg_temp.id('arquitectura', 'Monolítica'), pg_temp.id('despliegue', 'Standalone (VM/Físico)'),
        'PHP', '7.4', 'https://git.demo.invalid/retirada', true, 'Equipo Demo Padrón', NULL),
    (pg_temp.id('servicio', 'App Demo Expedientes'), pg_temp.id('tipo_componente', 'Fullstack'),
        pg_temp.id('arquitectura', 'Multicapa (3-tier)'), pg_temp.id('despliegue', 'Contenedores (Docker/K8s)'),
        'Angular', '17', 'https://git.demo.invalid/expedientes-web', true, 'Equipo Demo Expedientes', 'expedientes.demo.invalid');
INSERT INTO api (servicio_id, estilo_id, version_api, despliegue_id, lenguaje_framework, version_lenguaje, repositorio, propietario) VALUES
    (pg_temp.id('servicio', 'API Demo Padrón'), pg_temp.id('estilo_api', 'REST'), 'v2',
        pg_temp.id('despliegue', 'Contenedores (Docker/K8s)'), 'NestJS', '11', 'https://git.demo.invalid/padron-api', 'Equipo Demo Padrón');
INSERT INTO base_datos (servicio_id, motor, version, en_contenedor, ruta_servidor, estado_respaldo_id, puerto, usuario_bd) VALUES
    (pg_temp.id('servicio', 'BD Demo Padrón'), 'PostgreSQL', '16.4', false, '/var/lib/demo/padron',
        pg_temp.id('estado_respaldo', 'Sí'), '5432', 'usuario_demo_padron'),
    (pg_temp.id('servicio', 'BD Demo Padrón Histórica'), 'MySQL', '5.7', false, '/var/lib/demo/padron_historica',
        pg_temp.id('estado_respaldo', 'No'), '3306', 'usuario_demo_historica'),
    (pg_temp.id('servicio', 'BD Demo Expedientes'), 'PostgreSQL', '15.8', true, '/var/lib/demo/expedientes',
        pg_temp.id('estado_respaldo', 'Próximo a respaldar'), '5433', 'usuario_demo_expedientes');
UPDATE servicio SET eliminado_en = now() WHERE nombre = 'App Demo Retirada';

INSERT INTO respaldo_base_datos (base_datos_id, nombre, ubicacion, ruta, frecuencia, notas) VALUES
    (pg_temp.id('servicio', 'BD Demo Padrón'), 'Respaldo completo',   'srv-demo-bkp-01', '/respaldos/demo/padron/completo', 'Diario',   NULL),
    (pg_temp.id('servicio', 'BD Demo Padrón'), 'Respaldo incremental', 'srv-demo-bkp-01', '/respaldos/demo/padron/incremental', 'Cada 6 horas', 'Conserva 7 días'),
    (pg_temp.id('servicio', 'BD Demo Expedientes'), 'Respaldo completo', 'srv-demo-bkp-01', '/respaldos/demo/expedientes', 'Semanal', NULL);

-- Relations (D-80): applications and APIs consume applications and APIs and query databases.
INSERT INTO servicio_relacion (origen_id, destino_id) VALUES
    (pg_temp.id('servicio', 'App Demo Padrón Web'),  pg_temp.id('servicio', 'API Demo Padrón')),
    (pg_temp.id('servicio', 'API Demo Padrón'),      pg_temp.id('servicio', 'BD Demo Padrón')),
    (pg_temp.id('servicio', 'App Demo Expedientes'), pg_temp.id('servicio', 'API Demo Padrón'));

-- ============================================================================
-- 5. Solicitudes, one story each. The programador creates; the administrator assigns; the DBA works.
-- ============================================================================

-- 5.1 Solicitado: a new project with two tarjetas. Nobody has seen it yet.
SELECT pg_temp.act('prog_demo1');
INSERT INTO solicitud (num_oficio, fecha_oficio, proyecto_nuevo_nombre, dependencia_id, area_id, responsable, comentarios_adicionales)
VALUES ('OF-DEMO-001', hoy_local() - 2, 'Proyecto Demo Trámites en Línea',
        pg_temp.id('dependencia', 'Secretaría Demo de Finanzas'), pg_temp.id('area', 'Contabilidad Demo'),
        'Responsable Demo Uno', 'Se necesita además un servidor nuevo para pruebas.');
INSERT INTO elemento_solicitado (solicitud_id, tipo, nombre, fecha_vencimiento) VALUES
    (pg_temp.sol('OF-DEMO-001'), 'aplicacion', 'App Demo Trámites', hoy_local() + 90),
    (pg_temp.sol('OF-DEMO-001'), 'base_datos', 'BD Demo Trámites',  NULL);
SELECT pg_temp.ev('OF-DEMO-001', 'creada', NULL, 'solicitado');

-- 5.2 Solicitado: an existing project, and a dependencia that is not in the catalog (it stays as text).
SELECT pg_temp.act('prog_demo2');
INSERT INTO solicitud (num_oficio, fecha_oficio, proyecto_id, dependencia_texto, area_texto, responsable)
VALUES ('OF-DEMO-002', hoy_local() - 1, pg_temp.id('proyecto', 'Proyecto Demo Padrón'),
        'Dirección Demo de Archivo (no está en el catálogo)', 'Digitalización Demo', 'Responsable Demo Dos');
INSERT INTO elemento_solicitado (solicitud_id, tipo, nombre, fecha_vencimiento) VALUES
    (pg_temp.sol('OF-DEMO-002'), 'api', 'API Demo Padrón Consulta Pública', hoy_local() + 60);
SELECT pg_temp.ev('OF-DEMO-002', 'creada', NULL, 'solicitado');

-- 5.3 Asignado, edited by the programador after the assignment ("Editada después de asignar") and reassigned.
SELECT pg_temp.act('prog_demo1');
INSERT INTO solicitud (num_oficio, fecha_oficio, proyecto_nuevo_nombre, dependencia_id, responsable)
VALUES ('OF-DEMO-003', hoy_local() - 6, 'Proyecto Demo Reportes',
        pg_temp.id('dependencia', 'Secretaría Demo de Finanzas'), 'Responsable Demo Uno');
INSERT INTO elemento_solicitado (solicitud_id, tipo, nombre, fecha_vencimiento) VALUES
    (pg_temp.sol('OF-DEMO-003'), 'base_datos', 'BD Demo Reportes',  hoy_local() + 60),
    (pg_temp.sol('OF-DEMO-003'), 'aplicacion', 'App Demo Reportes', NULL);
SELECT pg_temp.ev('OF-DEMO-003', 'creada', NULL, 'solicitado');
SELECT pg_temp.act('admin_demo');
UPDATE solicitud SET estado = 'asignado', asignado_a_id = pg_temp.usr('dba_demo1') WHERE num_oficio = 'OF-DEMO-003';
SELECT pg_temp.ev('OF-DEMO-003', 'asignada', 'solicitado', 'asignado', NULL, 'dba_demo1');
SELECT pg_temp.act('prog_demo1');
UPDATE solicitud SET comentarios_adicionales = 'Aclaración: los reportes se consultan desde la intranet.' WHERE num_oficio = 'OF-DEMO-003';
SELECT pg_temp.ev('OF-DEMO-003', 'editada', NULL, NULL, NULL, NULL, NULL, 'Se actualizaron los comentarios adicionales');
SELECT pg_temp.act('admin_demo');
UPDATE solicitud SET asignado_a_id = pg_temp.usr('dba_demo3'), notas = 'Reasignada por carga de trabajo.' WHERE num_oficio = 'OF-DEMO-003';
SELECT pg_temp.ev('OF-DEMO-003', 'reasignada', 'asignado', 'asignado', 'dba_demo1', 'dba_demo3', 'DBA Demo Uno tiene la agenda llena');

-- 5.4 En curso: a new project, with its application already created and linked; the API and the database are
--     still "Sin crear". The DBA does the work (route A of reglas-de-negocio.md).
SELECT pg_temp.act('prog_demo2');
INSERT INTO solicitud (num_oficio, fecha_oficio, proyecto_nuevo_nombre, dependencia_id, area_id, responsable)
VALUES ('OF-DEMO-004', hoy_local() - 12, 'Proyecto Demo Citas',
        pg_temp.id('dependencia', 'Secretaría Demo de Salud'), pg_temp.id('area', 'Epidemiología Demo'), 'Responsable Demo Dos');
INSERT INTO elemento_solicitado (solicitud_id, tipo, nombre, fecha_vencimiento) VALUES
    (pg_temp.sol('OF-DEMO-004'), 'aplicacion', 'App Demo Citas', hoy_local() + 20),
    (pg_temp.sol('OF-DEMO-004'), 'api',        'API Demo Citas', NULL),
    (pg_temp.sol('OF-DEMO-004'), 'base_datos', 'BD Demo Citas',  NULL);
SELECT pg_temp.ev('OF-DEMO-004', 'creada', NULL, 'solicitado');
SELECT pg_temp.act('admin_demo');
UPDATE solicitud SET estado = 'asignado', asignado_a_id = pg_temp.usr('dba_demo2') WHERE num_oficio = 'OF-DEMO-004';
SELECT pg_temp.ev('OF-DEMO-004', 'asignada', 'solicitado', 'asignado', NULL, 'dba_demo2');
SELECT pg_temp.act('dba_demo2');
UPDATE solicitud SET estado = 'en_curso' WHERE num_oficio = 'OF-DEMO-004';
SELECT pg_temp.ev('OF-DEMO-004', 'cambio_estado', 'asignado', 'en_curso');
INSERT INTO proyecto (nombre, dependencia_id, area_id, solicitud_origen_id, motivo_creacion, fecha_vencimiento)
VALUES ('Proyecto Demo Citas', pg_temp.id('dependencia', 'Secretaría Demo de Salud'), pg_temp.id('area', 'Epidemiología Demo'),
        pg_temp.sol('OF-DEMO-004'), pg_temp.motivo('OF-DEMO-004'), hoy_local() + 20);
UPDATE solicitud SET proyecto_id = pg_temp.id('proyecto', 'Proyecto Demo Citas') WHERE num_oficio = 'OF-DEMO-004';
SELECT pg_temp.ev('OF-DEMO-004', 'elemento_creado', NULL, NULL, NULL, NULL, NULL, 'Proyecto nuevo: Proyecto Demo Citas');
INSERT INTO servicio (tipo, nombre, proyecto_id, criticidad_id, servidor_virtual_id, motivo_creacion, fecha_vencimiento)
VALUES ('aplicacion', 'App Demo Citas', pg_temp.id('proyecto', 'Proyecto Demo Citas'), pg_temp.id('criticidad', 'Media (Tier 3)'),
        pg_temp.id('servidor_virtual', 'srv-demo-dev-01'), pg_temp.motivo('OF-DEMO-004'), hoy_local() + 20);
INSERT INTO aplicacion (servicio_id, tipo_componente_id, despliegue_id, lenguaje_framework, repositorio, es_propia, propietario)
VALUES (pg_temp.id('servicio', 'App Demo Citas'), pg_temp.id('tipo_componente', 'Fullstack'),
        pg_temp.id('despliegue', 'Contenedores (Docker/K8s)'), 'SvelteKit', 'https://git.demo.invalid/citas-web', true, 'Equipo Demo Citas');
UPDATE elemento_solicitado SET servicio_id = pg_temp.id('servicio', 'App Demo Citas')
 WHERE solicitud_id = pg_temp.sol('OF-DEMO-004') AND tipo = 'aplicacion';
SELECT pg_temp.ev('OF-DEMO-004', 'elemento_creado', NULL, NULL, NULL, NULL, NULL, 'Aplicación: App Demo Citas');

-- 5.5 Pendiente: it was finished, then reopened because something was missing (the API of an existing project).
SELECT pg_temp.act('prog_demo3');
INSERT INTO solicitud (num_oficio, fecha_oficio, proyecto_id, dependencia_id, responsable)
VALUES ('OF-DEMO-005', hoy_local() - 20, pg_temp.id('proyecto', 'Proyecto Demo Expedientes'),
        pg_temp.id('dependencia', 'Secretaría Demo de Salud'), 'Responsable Demo Tres');
INSERT INTO elemento_solicitado (solicitud_id, tipo, nombre, fecha_vencimiento) VALUES
    (pg_temp.sol('OF-DEMO-005'), 'api', 'API Demo Expedientes', hoy_local() + 45);
SELECT pg_temp.ev('OF-DEMO-005', 'creada', NULL, 'solicitado');
SELECT pg_temp.act('admin_demo');
UPDATE solicitud SET estado = 'asignado', asignado_a_id = pg_temp.usr('dba_demo1') WHERE num_oficio = 'OF-DEMO-005';
SELECT pg_temp.ev('OF-DEMO-005', 'asignada', 'solicitado', 'asignado', NULL, 'dba_demo1');
SELECT pg_temp.act('dba_demo1');
UPDATE solicitud SET estado = 'en_curso' WHERE num_oficio = 'OF-DEMO-005';
SELECT pg_temp.ev('OF-DEMO-005', 'cambio_estado', 'asignado', 'en_curso');
INSERT INTO servicio (tipo, nombre, proyecto_id, criticidad_id, servidor_virtual_id, motivo_creacion, fecha_vencimiento)
VALUES ('api', 'API Demo Expedientes', pg_temp.id('proyecto', 'Proyecto Demo Expedientes'), pg_temp.id('criticidad', 'Crítica (Tier 1)'),
        pg_temp.id('servidor_virtual', 'srv-demo-api-01'), pg_temp.motivo('OF-DEMO-005'), hoy_local() + 45);
INSERT INTO api (servicio_id, estilo_id, version_api, despliegue_id, lenguaje_framework, repositorio, propietario)
VALUES (pg_temp.id('servicio', 'API Demo Expedientes'), pg_temp.id('estilo_api', 'REST'), 'v1',
        pg_temp.id('despliegue', 'Contenedores (Docker/K8s)'), 'NestJS', 'https://git.demo.invalid/expedientes-api', 'Equipo Demo Expedientes');
UPDATE elemento_solicitado SET servicio_id = pg_temp.id('servicio', 'API Demo Expedientes') WHERE solicitud_id = pg_temp.sol('OF-DEMO-005');
SELECT pg_temp.ev('OF-DEMO-005', 'elemento_creado', NULL, NULL, NULL, NULL, NULL, 'API: API Demo Expedientes');
INSERT INTO servicio_relacion (origen_id, destino_id) VALUES
    (pg_temp.id('servicio', 'App Demo Expedientes'), pg_temp.id('servicio', 'API Demo Expedientes')),
    (pg_temp.id('servicio', 'API Demo Expedientes'), pg_temp.id('servicio', 'BD Demo Expedientes'));
UPDATE solicitud SET estado = 'finalizado' WHERE num_oficio = 'OF-DEMO-005';
SELECT pg_temp.ev('OF-DEMO-005', 'cambio_estado', 'en_curso', 'finalizado');
UPDATE solicitud SET estado = 'pendiente' WHERE num_oficio = 'OF-DEMO-005';
SELECT pg_temp.ev('OF-DEMO-005', 'reabierta', 'finalizado', 'pendiente', NULL, NULL, 'Falta documentar el contrato de la API');

-- 5.6 Finalizado: new project with an application (PaaS: no virtual server) and a database, all linked.
SELECT pg_temp.act('prog_demo3');
INSERT INTO solicitud (num_oficio, fecha_oficio, proyecto_nuevo_nombre, dependencia_id, area_id, responsable)
VALUES ('OF-DEMO-006', hoy_local() - 40, 'Proyecto Demo Inventario Escolar',
        pg_temp.id('dependencia', 'Secretaría Demo de Educación'), pg_temp.id('area', 'Escuelas Demo'), 'Responsable Demo Tres');
INSERT INTO elemento_solicitado (solicitud_id, tipo, nombre) VALUES
    (pg_temp.sol('OF-DEMO-006'), 'aplicacion', 'App Demo Inventario Escolar'),
    (pg_temp.sol('OF-DEMO-006'), 'base_datos', 'BD Demo Inventario Escolar');
SELECT pg_temp.ev('OF-DEMO-006', 'creada', NULL, 'solicitado');
SELECT pg_temp.act('admin_demo');
UPDATE solicitud SET estado = 'asignado', asignado_a_id = pg_temp.usr('dba_demo3') WHERE num_oficio = 'OF-DEMO-006';
SELECT pg_temp.ev('OF-DEMO-006', 'asignada', 'solicitado', 'asignado', NULL, 'dba_demo3');
SELECT pg_temp.act('dba_demo3');
UPDATE solicitud SET estado = 'en_curso' WHERE num_oficio = 'OF-DEMO-006';
SELECT pg_temp.ev('OF-DEMO-006', 'cambio_estado', 'asignado', 'en_curso');
INSERT INTO proyecto (nombre, dependencia_id, area_id, solicitud_origen_id, motivo_creacion)
VALUES ('Proyecto Demo Inventario Escolar', pg_temp.id('dependencia', 'Secretaría Demo de Educación'), pg_temp.id('area', 'Escuelas Demo'),
        pg_temp.sol('OF-DEMO-006'), pg_temp.motivo('OF-DEMO-006'));
UPDATE solicitud SET proyecto_id = pg_temp.id('proyecto', 'Proyecto Demo Inventario Escolar') WHERE num_oficio = 'OF-DEMO-006';
SELECT pg_temp.ev('OF-DEMO-006', 'elemento_creado', NULL, NULL, NULL, NULL, NULL, 'Proyecto nuevo: Proyecto Demo Inventario Escolar');
INSERT INTO servicio (tipo, nombre, proyecto_id, criticidad_id, servidor_virtual_id, motivo_creacion) VALUES
    ('aplicacion', 'App Demo Inventario Escolar', pg_temp.id('proyecto', 'Proyecto Demo Inventario Escolar'),
        pg_temp.id('criticidad', 'Media (Tier 3)'), NULL, pg_temp.motivo('OF-DEMO-006')),
    ('base_datos', 'BD Demo Inventario Escolar',  pg_temp.id('proyecto', 'Proyecto Demo Inventario Escolar'),
        pg_temp.id('criticidad', 'Media (Tier 3)'), pg_temp.id('servidor_virtual', 'srv-demo-bd-02'), pg_temp.motivo('OF-DEMO-006'));
INSERT INTO aplicacion (servicio_id, tipo_componente_id, despliegue_id, lenguaje_framework, es_propia, propietario)
VALUES (pg_temp.id('servicio', 'App Demo Inventario Escolar'), pg_temp.id('tipo_componente', 'Fullstack'),
        pg_temp.id('despliegue', 'PaaS'), 'SvelteKit', true, 'Equipo Demo Escuelas');
INSERT INTO base_datos (servicio_id, motor, version, en_contenedor, estado_respaldo_id, puerto, usuario_bd)
VALUES (pg_temp.id('servicio', 'BD Demo Inventario Escolar'), 'PostgreSQL', '16.4', true,
        pg_temp.id('estado_respaldo', 'Sí'), '5434', 'usuario_demo_escuelas');
INSERT INTO respaldo_base_datos (base_datos_id, nombre, ubicacion, ruta, frecuencia)
VALUES (pg_temp.id('servicio', 'BD Demo Inventario Escolar'), 'Respaldo completo', 'srv-demo-bkp-01', '/respaldos/demo/escolar', 'Diario');
UPDATE elemento_solicitado SET servicio_id = pg_temp.id('servicio', 'App Demo Inventario Escolar')
 WHERE solicitud_id = pg_temp.sol('OF-DEMO-006') AND tipo = 'aplicacion';
UPDATE elemento_solicitado SET servicio_id = pg_temp.id('servicio', 'BD Demo Inventario Escolar')
 WHERE solicitud_id = pg_temp.sol('OF-DEMO-006') AND tipo = 'base_datos';
SELECT pg_temp.ev('OF-DEMO-006', 'elemento_creado', NULL, NULL, NULL, NULL, NULL, 'Aplicación: App Demo Inventario Escolar');
SELECT pg_temp.ev('OF-DEMO-006', 'elemento_creado', NULL, NULL, NULL, NULL, NULL, 'Base de datos: BD Demo Inventario Escolar');
INSERT INTO servicio_relacion (origen_id, destino_id)
VALUES (pg_temp.id('servicio', 'App Demo Inventario Escolar'), pg_temp.id('servicio', 'BD Demo Inventario Escolar'));
UPDATE solicitud SET estado = 'finalizado' WHERE num_oficio = 'OF-DEMO-006';
SELECT pg_temp.ev('OF-DEMO-006', 'cambio_estado', 'en_curso', 'finalizado');

-- 5.7 Cancelado: it was en curso, with its project and two services already created. Cancelling moves what
--     was created to expire tomorrow, with the note of the cancellation, signed by who cancels (D-68, D-92, D-93).
SELECT pg_temp.act('prog_demo1');
INSERT INTO solicitud (num_oficio, fecha_oficio, proyecto_nuevo_nombre, dependencia_id, responsable)
VALUES ('OF-DEMO-007', hoy_local() - 15, 'Proyecto Demo Obras Públicas',
        pg_temp.id('dependencia', 'Secretaría Demo de Finanzas'), 'Responsable Demo Uno');
INSERT INTO elemento_solicitado (solicitud_id, tipo, nombre) VALUES
    (pg_temp.sol('OF-DEMO-007'), 'aplicacion', 'App Demo Obras'),
    (pg_temp.sol('OF-DEMO-007'), 'api',        'API Demo Obras');
SELECT pg_temp.ev('OF-DEMO-007', 'creada', NULL, 'solicitado');
SELECT pg_temp.act('admin_demo');
UPDATE solicitud SET estado = 'asignado', asignado_a_id = pg_temp.usr('dba_demo2') WHERE num_oficio = 'OF-DEMO-007';
SELECT pg_temp.ev('OF-DEMO-007', 'asignada', 'solicitado', 'asignado', NULL, 'dba_demo2');
SELECT pg_temp.act('dba_demo2');
UPDATE solicitud SET estado = 'en_curso' WHERE num_oficio = 'OF-DEMO-007';
SELECT pg_temp.ev('OF-DEMO-007', 'cambio_estado', 'asignado', 'en_curso');
INSERT INTO proyecto (nombre, dependencia_id, solicitud_origen_id, motivo_creacion)
VALUES ('Proyecto Demo Obras Públicas', pg_temp.id('dependencia', 'Secretaría Demo de Finanzas'),
        pg_temp.sol('OF-DEMO-007'), pg_temp.motivo('OF-DEMO-007'));
UPDATE solicitud SET proyecto_id = pg_temp.id('proyecto', 'Proyecto Demo Obras Públicas') WHERE num_oficio = 'OF-DEMO-007';
SELECT pg_temp.ev('OF-DEMO-007', 'elemento_creado', NULL, NULL, NULL, NULL, NULL, 'Proyecto nuevo: Proyecto Demo Obras Públicas');
INSERT INTO servicio (tipo, nombre, proyecto_id, servidor_virtual_id, motivo_creacion) VALUES
    ('aplicacion', 'App Demo Obras', pg_temp.id('proyecto', 'Proyecto Demo Obras Públicas'),
        pg_temp.id('servidor_virtual', 'srv-demo-dev-01'), pg_temp.motivo('OF-DEMO-007')),
    ('api',        'API Demo Obras', pg_temp.id('proyecto', 'Proyecto Demo Obras Públicas'),
        pg_temp.id('servidor_virtual', 'srv-demo-dev-01'), pg_temp.motivo('OF-DEMO-007'));
INSERT INTO aplicacion (servicio_id, lenguaje_framework) VALUES (pg_temp.id('servicio', 'App Demo Obras'), 'SvelteKit');
INSERT INTO api (servicio_id, estilo_id, lenguaje_framework) VALUES
    (pg_temp.id('servicio', 'API Demo Obras'), pg_temp.id('estilo_api', 'REST'), 'NestJS');
UPDATE elemento_solicitado SET servicio_id = pg_temp.id('servicio', 'App Demo Obras')
 WHERE solicitud_id = pg_temp.sol('OF-DEMO-007') AND tipo = 'aplicacion';
UPDATE elemento_solicitado SET servicio_id = pg_temp.id('servicio', 'API Demo Obras')
 WHERE solicitud_id = pg_temp.sol('OF-DEMO-007') AND tipo = 'api';
SELECT pg_temp.ev('OF-DEMO-007', 'elemento_creado', NULL, NULL, NULL, NULL, NULL, 'Aplicación: App Demo Obras');
SELECT pg_temp.ev('OF-DEMO-007', 'elemento_creado', NULL, NULL, NULL, NULL, NULL, 'API: API Demo Obras');
INSERT INTO servicio_relacion (origen_id, destino_id)
VALUES (pg_temp.id('servicio', 'App Demo Obras'), pg_temp.id('servicio', 'API Demo Obras'));
UPDATE solicitud SET estado = 'cancelado' WHERE num_oficio = 'OF-DEMO-007';
SELECT pg_temp.ev('OF-DEMO-007', 'cancelada', 'en_curso', 'cancelado', NULL, NULL, 'El programador ya no necesita el sistema');
-- The effect of cancelling on what was created: expire tomorrow, with the note (VMs and IPs are not touched).
UPDATE proyecto SET fecha_vencimiento = hoy_local() + 1,
       notas = 'La solicitud de creación del programador fue cancelada'
 WHERE nombre = 'Proyecto Demo Obras Públicas';
UPDATE servicio SET fecha_vencimiento = hoy_local() + 1,
       notas = 'La solicitud de creación del programador fue cancelada'
 WHERE nombre IN ('App Demo Obras', 'API Demo Obras');

COMMIT;
