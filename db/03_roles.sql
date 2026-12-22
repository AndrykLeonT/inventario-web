-- 03_roles.sql
-- Roles de base de datos, permisos por tabla/columna y seguridad por fila (RLS). Nivel 3 acotado.
-- Ejecutar como superusuario o dueño de las tablas, después de 01 y 02:
--   psql -U postgres -d inventario -v ON_ERROR_STOP=1 -f 03_roles.sql
-- Se puede volver a ejecutar (reinicia los permisos y las políticas). Requiere PostgreSQL 16 o superior.
--
-- MODELO
--   app_api            Único usuario que usa NestJS (se le activa LOGIN y contraseña en cada ambiente).
--                      NO tiene permisos propios: si NestJS olvida cambiar de rol, la base rechaza todo.
--   rol_login          Solo para autenticar: leer usuario, actualizar intentos/bloqueo y manejar sesion.
--   rol_programador    Crea, edita y cancela SUS solicitudes; ve sus servicios con su VM e IP.
--   rol_dba            Inventario completo; solicitudes: lee todas y modifica las asignadas a él.
--   rol_administrador  Todo lo del DBA + asignar solicitudes y gestionar usuarios.
--
-- CADA TRANSACCIÓN de NestJS (lecturas incluidas) debe empezar así:
--   BEGIN;
--   SET LOCAL ROLE rol_<el de la sesión>;
--   SELECT set_config('app.usuario_id', '<id>', true);   -- además de app.solicitud_id / accion / nota si aplica
-- app_api NO debe ser dueño de las tablas ni tener BYPASSRLS (el dueño y los superusuarios se saltan las políticas).
--
-- Importante para Prisma: los permisos del programador son por COLUMNA (no ve solicitud.notas, ni lo demás del
-- inventario). Sus consultas deben usar siempre `select` con los campos permitidos; un `findMany()` sin `select`
-- pide todas las columnas y la base lo rechaza con "permission denied".

-- ============================================================================
-- 1. ROLES
-- ============================================================================
DO $$
DECLARE r text;
BEGIN
    FOREACH r IN ARRAY ARRAY['app_api', 'rol_login', 'rol_programador', 'rol_dba', 'rol_administrador'] LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
            EXECUTE format('CREATE ROLE %I NOLOGIN', r);
        END IF;
    END LOOP;
END $$;

-- app_api puede cambiar a cada rol (SET ROLE) pero no hereda sus permisos.
GRANT rol_login, rol_programador, rol_dba, rol_administrador TO app_api WITH INHERIT FALSE, SET TRUE;
-- Para habilitar la conexión en cada ambiente (la contraseña no se guarda en el repositorio):
--   ALTER ROLE app_api LOGIN PASSWORD '...';

-- ============================================================================
-- 2. PUNTO DE PARTIDA: nadie tiene nada; todo se concede abajo
-- ============================================================================
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM app_api, rol_login, rol_programador, rol_dba, rol_administrador;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM app_api, rol_login, rol_programador, rol_dba, rol_administrador;
REVOKE ALL ON FUNCTION sugerencias_texto(text, text, integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION proyecto_bloqueado(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION aplicar_cancelacion(integer) FROM PUBLIC;

GRANT USAGE ON SCHEMA public TO app_api, rol_login, rol_programador, rol_dba, rol_administrador;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO rol_login, rol_programador, rol_dba, rol_administrador;

-- ============================================================================
-- 3. rol_login (antes de saber quién es)
-- ============================================================================
GRANT SELECT ON usuario TO rol_login;
GRANT UPDATE (intentos_fallidos, bloqueado_hasta, ultimo_acceso_en) ON usuario TO rol_login;
GRANT SELECT, INSERT, UPDATE, DELETE ON sesion TO rol_login;

-- ============================================================================
-- 4. DBA y administrador: inventario completo
--    (DELETE solo en catálogos y servicio_relacion; el resto nunca se borra, y el historial no se escribe a mano)
-- ============================================================================
GRANT SELECT, INSERT, UPDATE ON
    proyecto, servicio, aplicacion, api, base_datos, respaldo_base_datos,
    servidor_virtual, host_fisico, ip, vlan, red
    TO rol_dba, rol_administrador;

GRANT SELECT, INSERT, UPDATE, DELETE ON
    dependencia, area, forti, tipo_componente, arquitectura, estilo_api, despliegue, criticidad,
    sistema_operativo, version_docker, version_compose, estado_respaldo, tipo_asignacion_ip,
    servicio_relacion
    TO rol_dba, rol_administrador;

GRANT SELECT ON historial_cambios TO rol_dba, rol_administrador;        -- sin INSERT: lo escriben los triggers

-- Solicitudes: el DBA modifica datos generales, estado y Notas de las asignadas (no reasigna).
GRANT SELECT ON solicitud TO rol_dba, rol_administrador;
GRANT UPDATE (num_oficio, fecha_oficio, proyecto_id, proyecto_nuevo_nombre, dependencia_id, dependencia_texto,
              area_id, area_texto, responsable, comentarios_adicionales, notas, estado)
    ON solicitud TO rol_dba;
GRANT UPDATE (num_oficio, fecha_oficio, proyecto_id, proyecto_nuevo_nombre, dependencia_id, dependencia_texto,
              area_id, area_texto, responsable, comentarios_adicionales, notas, estado, asignado_a_id)
    ON solicitud TO rol_administrador;
GRANT SELECT, INSERT, UPDATE ON elemento_solicitado TO rol_dba, rol_administrador;
GRANT SELECT, INSERT ON historial_solicitud TO rol_dba, rol_administrador;

-- Usuarios: ninguno lee contrasena_hash, intentos_fallidos ni bloqueado_hasta.
GRANT SELECT (id, nombre_completo, usuario, rol, activo, debe_cambiar_contrasena, ultimo_acceso_en, dependencia_id,
              creado_en, creado_por_id, actualizado_en, actualizado_por_id)
    ON usuario TO rol_dba, rol_administrador;
GRANT UPDATE (usuario, contrasena_hash, debe_cambiar_contrasena) ON usuario TO rol_dba;          -- Mi cuenta (solo su fila)
GRANT INSERT, UPDATE ON usuario TO rol_administrador;

-- ============================================================================
-- 5. PROGRAMADOR: permisos mínimos por columna (lo demás lo recortan las políticas por fila)
-- ============================================================================
-- Sugerencias de los datalists (solo lectura de catálogos que usa el formulario de solicitud).
GRANT SELECT ON dependencia, area, tipo_componente, arquitectura, estilo_api, despliegue, criticidad, estado_respaldo
    TO rol_programador;
-- "Todos los programadores ven los nombres de todos los proyectos" (D-90): solo id y nombre.
GRANT SELECT (id, nombre) ON proyecto TO rol_programador;

-- Su solicitud: ve todo menos las Notas internas.
GRANT SELECT (id, folio, num_oficio, fecha_oficio, proyecto_id, proyecto_nuevo_nombre, dependencia_id, dependencia_texto,
              area_id, area_texto, responsable, comentarios_adicionales, estado, asignado_a_id, cerrada_en, version,
              creado_en, creado_por_id, actualizado_en, actualizado_por_id, clave_envio)
    ON solicitud TO rol_programador;
-- estado, version, creado_en y actualizado_en: el cliente Prisma los envía siempre (son columnas con DEFAULT).
-- No dan poder: RLS exige estado = 'solicitado', tg_solicitud_alta fija version = 1 y tg_a_auditoria las fechas.
GRANT INSERT (num_oficio, fecha_oficio, proyecto_id, proyecto_nuevo_nombre, dependencia_id, dependencia_texto,
              area_id, area_texto, responsable, comentarios_adicionales, estado, version, creado_en, actualizado_en, clave_envio)
    ON solicitud TO rol_programador;
GRANT UPDATE (num_oficio, fecha_oficio, proyecto_id, proyecto_nuevo_nombre, dependencia_id, dependencia_texto,
              area_id, area_texto, responsable, comentarios_adicionales, estado)       -- estado: el trigger solo admite cancelar (el DBA no vuelve a Asignado: D-109)
    ON solicitud TO rol_programador;

-- Sus tarjetas (no puede vincular servicio_id).
GRANT SELECT ON elemento_solicitado TO rol_programador;
GRANT INSERT (solicitud_id, tipo, nombre, datos_solicitados, fecha_vencimiento) ON elemento_solicitado TO rol_programador;
GRANT UPDATE (nombre, datos_solicitados, fecha_vencimiento, retirado_en) ON elemento_solicitado TO rol_programador;

GRANT SELECT, INSERT ON historial_solicitud TO rol_programador;

-- Lo que ve de cada servicio creado para él: el servicio, su VM y su IP.
GRANT SELECT (id, tipo, nombre, proyecto_id, servidor_virtual_id, estado) ON servicio TO rol_programador;
GRANT SELECT (id, nombre, ip_id) ON servidor_virtual TO rol_programador;
GRANT SELECT (id, direccion) ON ip TO rol_programador;

-- Nombre del encargado y Mi cuenta.
GRANT SELECT (id, nombre_completo) ON usuario TO rol_programador;
GRANT UPDATE (usuario, contrasena_hash, debe_cambiar_contrasena) ON usuario TO rol_programador;

GRANT EXECUTE ON FUNCTION sugerencias_texto(text, text, integer) TO rol_programador, rol_dba, rol_administrador;
GRANT EXECUTE ON FUNCTION proyecto_bloqueado(integer) TO rol_programador, rol_dba, rol_administrador;
GRANT EXECUTE ON FUNCTION aplicar_cancelacion(integer) TO rol_programador, rol_dba, rol_administrador;

-- ============================================================================
-- 6. SEGURIDAD POR FILA (RLS)
--    Se aplica a todos los roles menos al dueño de la tabla. Al leer, lo que no corresponde simplemente no aparece;
--    al escribir, lo que no corresponde se rechaza con "violates row-level security policy".
-- ============================================================================
DO $$
DECLARE p record;
BEGIN
    FOR p IN SELECT policyname, tablename FROM pg_policies WHERE schemaname = 'public' LOOP
        EXECUTE format('DROP POLICY %I ON %I', p.policyname, p.tablename);
    END LOOP;
END $$;

ALTER TABLE usuario             ENABLE ROW LEVEL SECURITY;
ALTER TABLE solicitud           ENABLE ROW LEVEL SECURITY;
ALTER TABLE elemento_solicitado ENABLE ROW LEVEL SECURITY;
ALTER TABLE historial_solicitud ENABLE ROW LEVEL SECURITY;
ALTER TABLE servicio            ENABLE ROW LEVEL SECURITY;
ALTER TABLE servidor_virtual    ENABLE ROW LEVEL SECURITY;
ALTER TABLE ip                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE proyecto            ENABLE ROW LEVEL SECURITY;

-- ---- usuario
CREATE POLICY usuario_login       ON usuario FOR ALL    TO rol_login         USING (true) WITH CHECK (true);
CREATE POLICY usuario_admin       ON usuario FOR ALL    TO rol_administrador USING (true) WITH CHECK (true);
CREATE POLICY usuario_dba_ver     ON usuario FOR SELECT TO rol_dba           USING (true);
CREATE POLICY usuario_dba_cuenta  ON usuario FOR UPDATE TO rol_dba
    USING (id = usuario_actual()) WITH CHECK (id = usuario_actual());
-- El programador ve su propia fila y la de los encargados de SUS solicitudes (la subconsulta ya viene filtrada).
CREATE POLICY usuario_prog_ver    ON usuario FOR SELECT TO rol_programador
    USING (id = usuario_actual() OR id IN (SELECT asignado_a_id FROM solicitud WHERE asignado_a_id IS NOT NULL));
CREATE POLICY usuario_prog_cuenta ON usuario FOR UPDATE TO rol_programador
    USING (id = usuario_actual()) WITH CHECK (id = usuario_actual());

-- ---- solicitud
CREATE POLICY solicitud_admin     ON solicitud FOR ALL    TO rol_administrador USING (true) WITH CHECK (true);
CREATE POLICY solicitud_dba_ver   ON solicitud FOR SELECT TO rol_dba           USING (true);
CREATE POLICY solicitud_dba_mod   ON solicitud FOR UPDATE TO rol_dba
    USING (asignado_a_id = usuario_actual()) WITH CHECK (asignado_a_id = usuario_actual());
CREATE POLICY solicitud_prog_ver  ON solicitud FOR SELECT TO rol_programador
    USING (creado_por_id = usuario_actual());
CREATE POLICY solicitud_prog_crear ON solicitud FOR INSERT TO rol_programador
    WITH CHECK (creado_por_id = usuario_actual() AND estado = 'solicitado' AND asignado_a_id IS NULL);
CREATE POLICY solicitud_prog_mod  ON solicitud FOR UPDATE TO rol_programador       -- hasta antes de Finalizado (D-87)
    USING (creado_por_id = usuario_actual() AND estado NOT IN ('finalizado', 'cancelado'))
    WITH CHECK (creado_por_id = usuario_actual());

-- ---- elemento_solicitado (tarjetas)
CREATE POLICY tarjeta_admin       ON elemento_solicitado FOR ALL    TO rol_administrador USING (true) WITH CHECK (true);
CREATE POLICY tarjeta_dba_ver     ON elemento_solicitado FOR SELECT TO rol_dba           USING (true);
CREATE POLICY tarjeta_dba_crear   ON elemento_solicitado FOR INSERT TO rol_dba
    WITH CHECK (EXISTS (SELECT 1 FROM solicitud s WHERE s.id = solicitud_id AND s.asignado_a_id = usuario_actual()));
CREATE POLICY tarjeta_dba_mod     ON elemento_solicitado FOR UPDATE TO rol_dba
    USING      (EXISTS (SELECT 1 FROM solicitud s WHERE s.id = solicitud_id AND s.asignado_a_id = usuario_actual()))
    WITH CHECK (EXISTS (SELECT 1 FROM solicitud s WHERE s.id = solicitud_id AND s.asignado_a_id = usuario_actual()));
CREATE POLICY tarjeta_prog_ver    ON elemento_solicitado FOR SELECT TO rol_programador
    USING (solicitud_id IN (SELECT id FROM solicitud));
CREATE POLICY tarjeta_prog_crear  ON elemento_solicitado FOR INSERT TO rol_programador
    WITH CHECK (servicio_id IS NULL AND EXISTS (
        SELECT 1 FROM solicitud s WHERE s.id = solicitud_id AND s.estado NOT IN ('finalizado', 'cancelado')));
CREATE POLICY tarjeta_prog_mod    ON elemento_solicitado FOR UPDATE TO rol_programador   -- una tarjeta ya creada queda bloqueada
    USING      (servicio_id IS NULL AND EXISTS (
        SELECT 1 FROM solicitud s WHERE s.id = solicitud_id AND s.estado NOT IN ('finalizado', 'cancelado')))
    WITH CHECK (servicio_id IS NULL);

-- ---- historial_solicitud
CREATE POLICY histsol_admin       ON historial_solicitud FOR SELECT TO rol_administrador USING (true);
CREATE POLICY histsol_admin_ins   ON historial_solicitud FOR INSERT TO rol_administrador
    WITH CHECK (usuario_id = usuario_actual());
CREATE POLICY histsol_dba_ver     ON historial_solicitud FOR SELECT TO rol_dba USING (true);
CREATE POLICY histsol_dba_ins     ON historial_solicitud FOR INSERT TO rol_dba
    WITH CHECK (usuario_id = usuario_actual()
                AND EXISTS (SELECT 1 FROM solicitud s WHERE s.id = solicitud_id AND s.asignado_a_id = usuario_actual()));
CREATE POLICY histsol_prog_ver    ON historial_solicitud FOR SELECT TO rol_programador
    USING (solicitud_id IN (SELECT id FROM solicitud));
CREATE POLICY histsol_prog_ins    ON historial_solicitud FOR INSERT TO rol_programador
    WITH CHECK (usuario_id = usuario_actual() AND evento IN ('creada', 'editada', 'cancelada')
                AND solicitud_id IN (SELECT id FROM solicitud));

-- ---- servicio, servidor_virtual, ip: DBA y administrador todo; el programador, solo la cadena de SUS tarjetas
CREATE POLICY servicio_dba        ON servicio FOR ALL TO rol_dba, rol_administrador USING (true) WITH CHECK (true);
CREATE POLICY servicio_prog_ver   ON servicio FOR SELECT TO rol_programador
    USING (eliminado_en IS NULL AND EXISTS (SELECT 1 FROM elemento_solicitado e WHERE e.servicio_id = servicio.id));

CREATE POLICY servidor_dba        ON servidor_virtual FOR ALL TO rol_dba, rol_administrador USING (true) WITH CHECK (true);
CREATE POLICY servidor_prog_ver   ON servidor_virtual FOR SELECT TO rol_programador
    USING (id IN (SELECT servidor_virtual_id FROM servicio WHERE servidor_virtual_id IS NOT NULL));

-- ---- proyecto: el programador ve los nombres de todos los proyectos (D-90), pero no los eliminados. Solo puede leer
--      id y nombre, así que no puede filtrar por eliminado_en: lo recorta esta política (HT-07b, D-110).
CREATE POLICY proyecto_dba        ON proyecto FOR ALL TO rol_dba, rol_administrador USING (true) WITH CHECK (true);
CREATE POLICY proyecto_prog_ver   ON proyecto FOR SELECT TO rol_programador USING (eliminado_en IS NULL);

CREATE POLICY ip_dba              ON ip FOR ALL TO rol_dba, rol_administrador USING (true) WITH CHECK (true);
CREATE POLICY ip_prog_ver         ON ip FOR SELECT TO rol_programador
    USING (id IN (SELECT ip_id FROM servidor_virtual WHERE ip_id IS NOT NULL));
