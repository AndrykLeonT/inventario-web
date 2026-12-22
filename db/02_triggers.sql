-- 02_triggers.sql
-- Reglas de integridad que viven en la base de datos (funciones y triggers).
-- Ejecutar después de 01_esquema.sql:  psql -U postgres -d inventario -v ON_ERROR_STOP=1 -f 02_triggers.sql
--
-- Contexto de la transacción (lo fija un único helper de NestJS con set_config(..., true)):
--   app.usuario_id   (obligatorio)  usuario que escribe
--   app.solicitud_id (opcional)     solicitud a la que pertenece el cambio
--   app.accion       (opcional)     fuerza la acción del historial; si falta, se deduce
--   app.nota         (opcional)     nota o motivo (obligatorio al restaurar)
--   app.cambio_id    (opcional)     uuid que agrupa los campos de un mismo guardado

-- ============================================================================
-- 1. AUDITORÍA DE FILA: creado_*, actualizado_*, eliminado_*  (el cliente no puede falsearlos)
-- ============================================================================
CREATE FUNCTION auditoria_fila() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.creado_en := now();
        NEW.creado_por_id := usuario_actual();
        NEW.actualizado_en := NEW.creado_en;
        NEW.actualizado_por_id := NEW.creado_por_id;
    ELSE
        NEW.creado_en := OLD.creado_en;
        NEW.creado_por_id := OLD.creado_por_id;
        NEW.actualizado_en := now();
        NEW.actualizado_por_id := usuario_actual();
    END IF;
    RETURN NEW;
END $$;

-- Igual, para tablas con eliminación lógica.
CREATE FUNCTION auditoria_fila_eliminable() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.creado_en := now();
        NEW.creado_por_id := usuario_actual();
        NEW.actualizado_en := NEW.creado_en;
        NEW.actualizado_por_id := NEW.creado_por_id;
        NEW.eliminado_en := NULL;
        NEW.eliminado_por_id := NULL;
    ELSE
        NEW.creado_en := OLD.creado_en;
        NEW.creado_por_id := OLD.creado_por_id;
        NEW.actualizado_en := now();
        NEW.actualizado_por_id := usuario_actual();
        IF OLD.eliminado_en IS NULL AND NEW.eliminado_en IS NOT NULL THEN        -- eliminar
            NEW.eliminado_en := now();
            NEW.eliminado_por_id := usuario_actual();
        ELSIF OLD.eliminado_en IS NOT NULL AND NEW.eliminado_en IS NULL THEN     -- restaurar
            NEW.eliminado_por_id := NULL;
        ELSE                                                                     -- sin cambio
            NEW.eliminado_en := OLD.eliminado_en;
            NEW.eliminado_por_id := OLD.eliminado_por_id;
        END IF;
    END IF;
    RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['red','vlan','ip','host_fisico','servidor_virtual','proyecto','servicio','respaldo_base_datos'] LOOP
        EXECUTE format('CREATE TRIGGER tg_a_auditoria BEFORE INSERT OR UPDATE ON %I
                        FOR EACH ROW EXECUTE FUNCTION auditoria_fila_eliminable()', t);
    END LOOP;
    FOREACH t IN ARRAY ARRAY['usuario','solicitud'] LOOP
        EXECUTE format('CREATE TRIGGER tg_a_auditoria BEFORE INSERT OR UPDATE ON %I
                        FOR EACH ROW EXECUTE FUNCTION auditoria_fila()', t);
    END LOOP;
END $$;

-- ============================================================================
-- 2. HISTORIAL DE CAMBIOS (D-84): una fila por campo modificado
-- ============================================================================
-- SECURITY DEFINER: ningún rol tiene INSERT sobre historial_cambios (D-84, D-97); solo esta función lo escribe,
-- con los permisos de su dueño. El usuario sigue saliendo de usuario_actual() (app.usuario_id), no del llamante.
CREATE FUNCTION registrar_historial() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    v_usuario  integer := usuario_actual();                                  -- rechaza si no hay usuario
    v_cambio    uuid    := coalesce(nullif(current_setting('app.cambio_id', true), '')::uuid, gen_random_uuid());
    v_solicitud integer := nullif(current_setting('app.solicitud_id', true), '')::integer;
    v_nota      text    := nullif(current_setting('app.nota', true), '');
    v_accion    accion_historial := nullif(current_setting('app.accion', true), '')::accion_historial;
    v_header    accion_historial;
    v_campos    accion_historial;
    j_old       jsonb;
    j_new       jsonb;
    v_reg       integer;
    k           text;
    -- Campos que nunca se registran; TG_ARGV[0] agrega los propios de cada tabla (lista separada por comas).
    v_excluidas text[] := ARRAY['actualizado_en','actualizado_por_id','creado_en','creado_por_id',
                                'eliminado_en','eliminado_por_id'] || string_to_array(coalesce(TG_ARGV[0], ''), ',');
BEGIN
    IF TG_OP = 'INSERT' THEN
        j_new := to_jsonb(NEW);
        v_reg := coalesce(j_new->>'id', j_new->>'servicio_id')::integer;
        INSERT INTO historial_cambios (cambio_id, tabla, registro_id, accion, usuario_id, solicitud_id, nota)
        VALUES (v_cambio, TG_TABLE_NAME, v_reg,
                CASE WHEN v_accion = 'importar' THEN 'importar'::accion_historial ELSE 'crear'::accion_historial END,
                v_usuario, v_solicitud, v_nota);
        RETURN NULL;

    ELSIF TG_OP = 'DELETE' THEN                                               -- solo catálogos y servicio_relacion
        j_old := to_jsonb(OLD);
        v_reg := coalesce(j_old->>'id', j_old->>'servicio_id')::integer;
        INSERT INTO historial_cambios (cambio_id, tabla, registro_id, accion, valor_anterior, usuario_id, solicitud_id, nota)
        VALUES (v_cambio, TG_TABLE_NAME, v_reg, 'eliminar', j_old::text, v_usuario, v_solicitud, v_nota);
        RETURN NULL;
    END IF;

    -- UPDATE
    j_old := to_jsonb(OLD);
    j_new := to_jsonb(NEW);
    v_reg := coalesce(j_new->>'id', j_new->>'servicio_id')::integer;

    IF (j_old->>'eliminado_en') IS NULL AND (j_new->>'eliminado_en') IS NOT NULL THEN
        v_header := 'eliminar';
    ELSIF (j_old->>'eliminado_en') IS NOT NULL AND (j_new->>'eliminado_en') IS NULL THEN
        v_header := 'restaurar';
        IF v_nota IS NULL THEN
            RAISE EXCEPTION 'Restaurar exige un motivo (app.nota)' USING ERRCODE = '23502';
        END IF;
    END IF;

    IF v_header IS NOT NULL THEN
        INSERT INTO historial_cambios (cambio_id, tabla, registro_id, accion, usuario_id, solicitud_id, nota)
        VALUES (v_cambio, TG_TABLE_NAME, v_reg, v_header, v_usuario, v_solicitud, v_nota);
        v_campos := 'editar';          -- los demás campos que cambien junto con eliminar/restaurar (p. ej. ip_id liberada)
    ELSE
        v_campos := coalesce(v_accion, CASE
            WHEN j_old->>'estado' IS DISTINCT FROM j_new->>'estado' AND j_new->>'estado' = 'activo'   THEN 'activar'
            WHEN j_old->>'estado' IS DISTINCT FROM j_new->>'estado' AND j_new->>'estado' = 'inactivo' THEN 'inactivar'
            WHEN j_old->>'activo' IS DISTINCT FROM j_new->>'activo' AND j_new->>'activo' = 'true'     THEN 'activar'
            WHEN j_old->>'activo' IS DISTINCT FROM j_new->>'activo' AND j_new->>'activo' = 'false'    THEN 'inactivar'
            ELSE 'editar' END::accion_historial);
    END IF;

    FOR k IN SELECT jsonb_object_keys(j_new) LOOP
        CONTINUE WHEN k = ANY (v_excluidas);
        IF j_old->k IS DISTINCT FROM j_new->k THEN
            INSERT INTO historial_cambios (cambio_id, tabla, registro_id, accion, campo, valor_anterior, valor_nuevo,
                                           usuario_id, solicitud_id, nota)
            VALUES (v_cambio, TG_TABLE_NAME, v_reg, v_campos, k, j_old->>k, j_new->>k, v_usuario, v_solicitud, v_nota);
        END IF;
    END LOOP;
    RETURN NULL;
END $$;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['dependencia','area','forti','tipo_componente','arquitectura','estilo_api','despliegue',
                             'criticidad','sistema_operativo','version_docker','version_compose','estado_respaldo',
                             'tipo_asignacion_ip','proyecto','servicio','aplicacion','api','base_datos',
                             'respaldo_base_datos','servicio_relacion','servidor_virtual','host_fisico','ip','vlan','red'] LOOP
        EXECUTE format('CREATE TRIGGER tg_z_historial AFTER INSERT OR UPDATE OR DELETE ON %I
                        FOR EACH ROW EXECUTE FUNCTION registrar_historial()', t);
    END LOOP;
END $$;

-- El usuario se registra sin contraseña, intentos, bloqueo ni último acceso (D-84).
CREATE TRIGGER tg_z_historial AFTER INSERT OR UPDATE OR DELETE ON usuario
    FOR EACH ROW EXECUTE FUNCTION registrar_historial('contrasena_hash,intentos_fallidos,ultimo_acceso_en,bloqueado_hasta');

-- Los historiales son solo para agregar: ni UPDATE ni DELETE, ni siquiera del dueño de las tablas.
CREATE FUNCTION historial_solo_agregar() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'El historial es solo para agregar: no se modifica ni se borra' USING ERRCODE = '42501';
END $$;

CREATE TRIGGER tg_solo_agregar BEFORE UPDATE OR DELETE ON historial_cambios
    FOR EACH ROW EXECUTE FUNCTION historial_solo_agregar();
CREATE TRIGGER tg_solo_agregar BEFORE UPDATE OR DELETE ON historial_solicitud
    FOR EACH ROW EXECUTE FUNCTION historial_solo_agregar();

-- ============================================================================
-- 3. NUNCA DELETE FÍSICO de registros de negocio (eliminación lógica, D-05).
--    Sí se borran: catálogos (si no están en uso, D-90), servicio_relacion y sesion.
-- ============================================================================
CREATE FUNCTION impedir_borrado_fisico() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'No se borran registros de %: use la eliminación lógica (eliminado_en)', TG_TABLE_NAME
        USING ERRCODE = '42501';
END $$;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['usuario','proyecto','servicio','aplicacion','api','base_datos','respaldo_base_datos',
                             'servidor_virtual','host_fisico','ip','vlan','red','solicitud','elemento_solicitado'] LOOP
        EXECUTE format('CREATE TRIGGER tg_no_borrar BEFORE DELETE ON %I
                        FOR EACH ROW EXECUTE FUNCTION impedir_borrado_fisico()', t);
    END LOOP;
END $$;

-- ============================================================================
-- 4. ELIMINAR Y RESTAURAR (D-76, D-87): dependientes vigentes y padres eliminados
-- ============================================================================
CREATE FUNCTION validar_eliminacion_restauracion() RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE
    eliminando  boolean := OLD.eliminado_en IS NULL AND NEW.eliminado_en IS NOT NULL;
    restaurando boolean := OLD.eliminado_en IS NOT NULL AND NEW.eliminado_en IS NULL;
BEGIN
    IF eliminando THEN
        IF TG_TABLE_NAME = 'proyecto' AND EXISTS (SELECT 1 FROM servicio WHERE proyecto_id = NEW.id AND eliminado_en IS NULL) THEN
            RAISE EXCEPTION 'No se puede eliminar el proyecto: tiene servicios vigentes' USING ERRCODE = '23503';
        ELSIF TG_TABLE_NAME = 'servidor_virtual' AND EXISTS (SELECT 1 FROM servicio WHERE servidor_virtual_id = NEW.id AND eliminado_en IS NULL) THEN
            RAISE EXCEPTION 'No se puede eliminar el servidor virtual: aloja servicios vigentes' USING ERRCODE = '23503';
        ELSIF TG_TABLE_NAME = 'host_fisico' AND EXISTS (SELECT 1 FROM servidor_virtual WHERE host_fisico_id = NEW.id AND eliminado_en IS NULL) THEN
            RAISE EXCEPTION 'No se puede eliminar el host físico: tiene servidores virtuales vigentes' USING ERRCODE = '23503';
        ELSIF TG_TABLE_NAME = 'red' AND EXISTS (SELECT 1 FROM vlan WHERE red_id = NEW.id AND eliminado_en IS NULL) THEN
            RAISE EXCEPTION 'No se puede eliminar la red: tiene VLAN vigentes' USING ERRCODE = '23503';
        ELSIF TG_TABLE_NAME = 'vlan' AND EXISTS (SELECT 1 FROM ip WHERE vlan_id = NEW.id AND eliminado_en IS NULL) THEN
            RAISE EXCEPTION 'No se puede eliminar la VLAN: tiene IP vigentes' USING ERRCODE = '23503';
        ELSIF TG_TABLE_NAME = 'ip' AND (EXISTS (SELECT 1 FROM servidor_virtual WHERE ip_id = NEW.id AND eliminado_en IS NULL)
                                     OR EXISTS (SELECT 1 FROM host_fisico WHERE ip_id = NEW.id AND eliminado_en IS NULL)) THEN
            RAISE EXCEPTION 'No se puede eliminar la IP: está asignada a un equipo vigente' USING ERRCODE = '23503';
        END IF;                                         -- servicio y respaldo sí se pueden eliminar (D-76)

    ELSIF restaurando THEN
        -- CASE anidado (no ELSIF con AND): PL/pgSQL resuelve NEW.<campo> al evaluar la condición completa,
        -- y no todas las tablas tienen todos los campos.
        CASE TG_TABLE_NAME
            WHEN 'servicio' THEN
                IF EXISTS (SELECT 1 FROM proyecto WHERE id = NEW.proyecto_id AND eliminado_en IS NOT NULL) THEN
                    RAISE EXCEPTION 'No se puede restaurar: su proyecto está eliminado; restaure primero el proyecto' USING ERRCODE = '23503';
                END IF;
                IF NEW.servidor_virtual_id IS NOT NULL AND EXISTS (SELECT 1 FROM servidor_virtual WHERE id = NEW.servidor_virtual_id AND eliminado_en IS NOT NULL) THEN
                    RAISE EXCEPTION 'No se puede restaurar: su servidor virtual está eliminado' USING ERRCODE = '23503';
                END IF;
            WHEN 'servidor_virtual' THEN
                IF EXISTS (SELECT 1 FROM host_fisico WHERE id = NEW.host_fisico_id AND eliminado_en IS NOT NULL) THEN
                    RAISE EXCEPTION 'No se puede restaurar: su host físico está eliminado' USING ERRCODE = '23503';
                END IF;
            WHEN 'ip' THEN
                IF EXISTS (SELECT 1 FROM vlan WHERE id = NEW.vlan_id AND eliminado_en IS NOT NULL) THEN
                    RAISE EXCEPTION 'No se puede restaurar: su VLAN está eliminada' USING ERRCODE = '23503';
                END IF;
            WHEN 'vlan' THEN
                IF EXISTS (SELECT 1 FROM red WHERE id = NEW.red_id AND eliminado_en IS NOT NULL) THEN
                    RAISE EXCEPTION 'No se puede restaurar: su red está eliminada' USING ERRCODE = '23503';
                END IF;
            WHEN 'respaldo_base_datos' THEN
                IF EXISTS (SELECT 1 FROM servicio WHERE id = NEW.base_datos_id AND eliminado_en IS NOT NULL) THEN
                    RAISE EXCEPTION 'No se puede restaurar: su base de datos está eliminada' USING ERRCODE = '23503';
                END IF;
            ELSE NULL;
        END CASE;
        -- Si ya existe un registro vigente con el mismo valor único, el índice único parcial rechaza la restauración.
    END IF;
    RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['proyecto','servicio','servidor_virtual','host_fisico','ip','vlan','red','respaldo_base_datos'] LOOP
        EXECUTE format('CREATE TRIGGER tg_eliminar_restaurar BEFORE UPDATE OF eliminado_en ON %I
                        FOR EACH ROW EXECUTE FUNCTION validar_eliminacion_restauracion()', t);
    END LOOP;
END $$;

-- ============================================================================
-- 5. IP: una sola por equipo, y se libera al eliminar la VM o el host (D-30, D-87)
-- ============================================================================
-- La misma IP no puede estar en un servidor virtual y en un host físico. Se bloquea la fila de la IP para que
-- dos transacciones simultáneas (una por tabla) no pasen la validación a la vez.
CREATE FUNCTION validar_ip_equipo() RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE v_eliminada timestamptz;
BEGIN
    IF NEW.ip_id IS NULL THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' AND NEW.ip_id IS NOT DISTINCT FROM OLD.ip_id THEN RETURN NEW; END IF;

    SELECT eliminado_en INTO v_eliminada FROM ip WHERE id = NEW.ip_id FOR NO KEY UPDATE;
    IF v_eliminada IS NOT NULL THEN
        RAISE EXCEPTION 'La IP está eliminada y no se puede asignar' USING ERRCODE = '23503';
    END IF;

    IF TG_TABLE_NAME = 'servidor_virtual' AND EXISTS (SELECT 1 FROM host_fisico WHERE ip_id = NEW.ip_id) THEN
        RAISE EXCEPTION 'Esa IP ya está asignada a un host físico' USING ERRCODE = '23505';
    ELSIF TG_TABLE_NAME = 'host_fisico' AND EXISTS (SELECT 1 FROM servidor_virtual WHERE ip_id = NEW.ip_id) THEN
        RAISE EXCEPTION 'Esa IP ya está asignada a un servidor virtual' USING ERRCODE = '23505';
    END IF;
    RETURN NEW;
END $$;

CREATE FUNCTION liberar_ip_al_eliminar() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.eliminado_en IS NULL AND NEW.eliminado_en IS NOT NULL THEN
        NEW.ip_id := NULL;                              -- el valor anterior queda en historial_cambios
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER tg_ip_equipo BEFORE INSERT OR UPDATE OF ip_id ON servidor_virtual
    FOR EACH ROW EXECUTE FUNCTION validar_ip_equipo();
CREATE TRIGGER tg_ip_equipo BEFORE INSERT OR UPDATE OF ip_id ON host_fisico
    FOR EACH ROW EXECUTE FUNCTION validar_ip_equipo();
CREATE TRIGGER tg_liberar_ip BEFORE UPDATE OF eliminado_en ON servidor_virtual
    FOR EACH ROW EXECUTE FUNCTION liberar_ip_al_eliminar();
CREATE TRIGGER tg_liberar_ip BEFORE UPDATE OF eliminado_en ON host_fisico
    FOR EACH ROW EXECUTE FUNCTION liberar_ip_al_eliminar();

-- ============================================================================
-- 6. FECHA DE VENCIMIENTO: al guardarla o cambiarla debe ser al menos un día posterior a hoy.
--    Es un trigger y no un CHECK a propósito: un CHECK con "hoy" se volvería a evaluar en cada UPDATE y
--    dejaría de poder editar (o restaurar un respaldo de) cualquier registro ya vencido.
-- ============================================================================
CREATE FUNCTION validar_fecha_vencimiento() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.fecha_vencimiento IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.fecha_vencimiento IS DISTINCT FROM OLD.fecha_vencimiento)
       AND NEW.fecha_vencimiento <= hoy_local() THEN
        RAISE EXCEPTION 'La fecha de vencimiento debe ser al menos un día posterior a hoy (%)', hoy_local()
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['proyecto','servicio','servidor_virtual','ip','vlan','elemento_solicitado'] LOOP
        EXECUTE format('CREATE TRIGGER tg_vencimiento BEFORE INSERT OR UPDATE OF fecha_vencimiento ON %I
                        FOR EACH ROW EXECUTE FUNCTION validar_fecha_vencimiento()', t);
    END LOOP;
END $$;

-- ============================================================================
-- 7. SERVICIO y sus extensiones (HT-17, D-80)
-- ============================================================================
CREATE FUNCTION servicio_tipo_inmutable() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.tipo <> OLD.tipo THEN
        RAISE EXCEPTION 'El tipo de un servicio no cambia después del alta' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tg_tipo_inmutable BEFORE UPDATE OF tipo ON servicio
    FOR EACH ROW EXECUTE FUNCTION servicio_tipo_inmutable();

-- La fila de la extensión debe colgar de un servicio del tipo correcto.
CREATE FUNCTION validar_tipo_extension() RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE v_tipo tipo_servicio;
BEGIN
    SELECT tipo INTO v_tipo FROM servicio WHERE id = NEW.servicio_id;
    IF v_tipo IS DISTINCT FROM TG_ARGV[0]::tipo_servicio THEN
        RAISE EXCEPTION 'El servicio % es de tipo %, no de tipo %', NEW.servicio_id, v_tipo, TG_ARGV[0]
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tg_tipo_extension BEFORE INSERT ON aplicacion  FOR EACH ROW EXECUTE FUNCTION validar_tipo_extension('aplicacion');
CREATE TRIGGER tg_tipo_extension BEFORE INSERT ON api         FOR EACH ROW EXECUTE FUNCTION validar_tipo_extension('api');
CREATE TRIGGER tg_tipo_extension BEFORE INSERT ON base_datos  FOR EACH ROW EXECUTE FUNCTION validar_tipo_extension('base_datos');

-- Todo servicio debe tener su extensión. Se verifica al confirmar la transacción (diferido), de modo que
-- NestJS pueda insertar primero el servicio y luego la extensión dentro de la misma transacción.
CREATE FUNCTION exigir_extension() RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE v_ok boolean;
BEGIN
    v_ok := CASE NEW.tipo
        WHEN 'aplicacion' THEN EXISTS (SELECT 1 FROM aplicacion WHERE servicio_id = NEW.id)
        WHEN 'api'        THEN EXISTS (SELECT 1 FROM api        WHERE servicio_id = NEW.id)
        ELSE                   EXISTS (SELECT 1 FROM base_datos WHERE servicio_id = NEW.id)
    END;
    IF NOT v_ok THEN
        RAISE EXCEPTION 'El servicio % (%) no tiene su fila de extensión', NEW.id, NEW.tipo USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER tg_exigir_extension AFTER INSERT ON servicio
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exigir_extension();

-- Si cambia la extensión, el servicio muestra la "última actualización" de ese cambio.
CREATE FUNCTION tocar_servicio() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    UPDATE servicio SET actualizado_en = now() WHERE id = NEW.servicio_id;   -- tg_a_auditoria fija el usuario
    RETURN NULL;
END $$;
CREATE TRIGGER tg_tocar_servicio AFTER UPDATE ON aplicacion FOR EACH ROW EXECUTE FUNCTION tocar_servicio();
CREATE TRIGGER tg_tocar_servicio AFTER UPDATE ON api        FOR EACH ROW EXECUTE FUNCTION tocar_servicio();
CREATE TRIGGER tg_tocar_servicio AFTER UPDATE ON base_datos FOR EACH ROW EXECUTE FUNCTION tocar_servicio();

-- Reglas de consumo y consulta (D-80): el origen es una aplicación o una API; una base de datos solo es consultada.
CREATE FUNCTION validar_servicio_relacion() RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE v_origen tipo_servicio;
BEGIN
    SELECT tipo INTO v_origen FROM servicio WHERE id = NEW.origen_id;
    IF v_origen = 'base_datos' THEN
        RAISE EXCEPTION 'Una base de datos no consume ni consulta otros servicios; solo es consultada'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tg_relacion BEFORE INSERT OR UPDATE ON servicio_relacion
    FOR EACH ROW EXECUTE FUNCTION validar_servicio_relacion();

-- ============================================================================
-- 8. ÁREA Y DEPENDENCIA
-- ============================================================================
CREATE FUNCTION validar_area_dependencia() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.area_id IS NOT NULL AND NOT EXISTS (
           SELECT 1 FROM area WHERE id = NEW.area_id AND dependencia_id = NEW.dependencia_id) THEN
        RAISE EXCEPTION 'El área no pertenece a la dependencia indicada' USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tg_area_dependencia BEFORE INSERT OR UPDATE OF area_id, dependencia_id ON proyecto
    FOR EACH ROW EXECUTE FUNCTION validar_area_dependencia();
CREATE TRIGGER tg_area_dependencia BEFORE INSERT OR UPDATE OF area_id, dependencia_id ON solicitud
    FOR EACH ROW EXECUTE FUNCTION validar_area_dependencia();

-- Al desactivar una dependencia se desactivan sus áreas (D-82).
CREATE FUNCTION desactivar_areas() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.activo AND NOT NEW.activo THEN
        UPDATE area SET activo = false WHERE dependencia_id = NEW.id AND activo;
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER tg_desactivar_areas AFTER UPDATE OF activo ON dependencia
    FOR EACH ROW EXECUTE FUNCTION desactivar_areas();

-- ============================================================================
-- 9. USUARIO
-- ============================================================================
-- No se puede desactivar a quien tenga solicitudes vigentes asignadas (RF-AUT-08).
CREATE FUNCTION validar_desactivar_usuario() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF OLD.activo AND NOT NEW.activo AND EXISTS (
           SELECT 1 FROM solicitud WHERE asignado_a_id = NEW.id AND estado IN ('asignado', 'en_curso', 'pendiente')) THEN
        RAISE EXCEPTION 'El usuario tiene solicitudes vigentes asignadas; reasígnelas primero' USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tg_desactivar_usuario BEFORE UPDATE OF activo ON usuario
    FOR EACH ROW EXECUTE FUNCTION validar_desactivar_usuario();

-- ============================================================================
-- 10. SOLICITUD (04-flujo-solicitudes.md)
-- ============================================================================
CREATE FUNCTION validar_asignado() RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE u_activo boolean; u_rol rol_usuario;
BEGIN
    IF NEW.asignado_a_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.asignado_a_id IS DISTINCT FROM OLD.asignado_a_id) THEN
        -- Solo las columnas que hacen falta: el trigger corre con los permisos de quien asigna (DBA o administrador),
        -- que no pueden leer contrasena_hash; un SELECT * fallaría con "permission denied" (D-97).
        SELECT activo, rol INTO u_activo, u_rol FROM usuario WHERE id = NEW.asignado_a_id;
        IF NOT u_activo OR u_rol = 'programador' THEN
            RAISE EXCEPTION 'La solicitud solo se asigna a un usuario activo del departamento' USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tg_asignado BEFORE INSERT OR UPDATE OF asignado_a_id ON solicitud
    FOR EACH ROW EXECUTE FUNCTION validar_asignado();

-- Transiciones de estado, versión, cerrada_en y requisitos para finalizar.
CREATE FUNCTION solicitud_antes_de_actualizar() RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE v_ok boolean;
BEGIN
    NEW.version := OLD.version + 1;                                            -- concurrencia optimista

    IF OLD.estado = 'cancelado' THEN
        RAISE EXCEPTION 'Una solicitud cancelada no se modifica' USING ERRCODE = '23514';
    END IF;

    IF NEW.estado = OLD.estado THEN
        IF OLD.estado = 'finalizado' THEN
            RAISE EXCEPTION 'Una solicitud finalizada no se modifica; hay que reabrirla' USING ERRCODE = '23514';
        END IF;
        IF OLD.estado = 'solicitado' AND NEW.asignado_a_id IS DISTINCT FROM OLD.asignado_a_id THEN
            RAISE EXCEPTION 'Para asignar una solicitud cambie su estado a asignado' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;

    -- Quién puede pedir cada cambio de estado (D-97, D-109). Se mira el rol de PostgreSQL con el que corre la petición
    -- (NestJS lo asume con SET LOCAL ROLE): el programador solo cancela, y reasignar es del administrador. Quien escribe
    -- como dueño de la base (semillas, pruebas, mantenimiento) no es ninguno de estos roles y no se restringe.
    IF current_user = 'rol_programador' AND NEW.estado <> 'cancelado' THEN
        RAISE EXCEPTION 'El programador solo puede cancelar su solicitud' USING ERRCODE = '23514';
    END IF;
    IF current_user = 'rol_dba' AND NEW.estado = 'asignado' THEN
        RAISE EXCEPTION 'Solo el administrador asigna o reasigna una solicitud' USING ERRCODE = '23514';
    END IF;

    v_ok := CASE OLD.estado
        WHEN 'solicitado' THEN NEW.estado IN ('asignado', 'cancelado')
        WHEN 'asignado'   THEN NEW.estado IN ('en_curso', 'cancelado')
        WHEN 'en_curso'   THEN NEW.estado IN ('pendiente', 'finalizado', 'asignado', 'cancelado')   -- asignado = reasignar
        WHEN 'pendiente'  THEN NEW.estado IN ('en_curso', 'asignado', 'cancelado')
        WHEN 'finalizado' THEN NEW.estado = 'pendiente'                                              -- reabrir
        ELSE false END;
    IF NOT v_ok THEN
        RAISE EXCEPTION 'Transición no permitida: % -> %', OLD.estado, NEW.estado USING ERRCODE = '23514';
    END IF;

    IF NEW.estado = 'finalizado' THEN
        IF NEW.proyecto_id IS NULL THEN
            RAISE EXCEPTION 'No se puede finalizar: falta crear el proyecto nuevo' USING ERRCODE = '23514';
        END IF;
        IF EXISTS (SELECT 1 FROM elemento_solicitado
                   WHERE solicitud_id = NEW.id AND servicio_id IS NULL AND retirado_en IS NULL) THEN
            RAISE EXCEPTION 'No se puede finalizar: faltan servicios por crear en el inventario' USING ERRCODE = '23514';
        END IF;
    END IF;

    IF NEW.estado IN ('finalizado', 'cancelado') THEN
        NEW.cerrada_en := now();
    ELSIF OLD.estado = 'finalizado' THEN
        NEW.cerrada_en := NULL;                                                -- reapertura
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tg_solicitud_actualizar BEFORE UPDATE ON solicitud
    FOR EACH ROW EXECUTE FUNCTION solicitud_antes_de_actualizar();

-- Alta: la versión siempre empieza en 1. El cliente Prisma envía las columnas con DEFAULT (estado, version,
-- creado_en, actualizado_en) y por eso rol_programador tiene INSERT sobre ellas (03_roles.sql); aquí se evita que
-- elija la versión. creado_en y actualizado_en los fija tg_a_auditoria; el estado inicial lo exige la política
-- RLS solicitud_prog_crear (solo 'solicitado', sin asignado) y cerrada_en no se puede insertar (D-96, D-97).
CREATE FUNCTION solicitud_antes_de_insertar() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    NEW.version := 1;
    RETURN NEW;
END $$;
CREATE TRIGGER tg_solicitud_alta BEFORE INSERT ON solicitud
    FOR EACH ROW EXECUTE FUNCTION solicitud_antes_de_insertar();

-- Toda solicitud debe incluir al menos una tarjeta (se verifica al confirmar la transacción).
CREATE FUNCTION exigir_tarjeta() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM elemento_solicitado WHERE solicitud_id = NEW.id AND retirado_en IS NULL) THEN
        RAISE EXCEPTION 'La solicitud % debe incluir al menos un servicio solicitado', NEW.id USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER tg_exigir_tarjeta AFTER INSERT ON solicitud
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exigir_tarjeta();

-- Editar la solicitud (HU-24, D-139): el proyecto ya creado no se cambia y la solicitud no se queda sin tarjetas.
-- El programador no lee proyecto.solicitud_origen_id, así que la pregunta la contesta una función (solo de las suyas).
CREATE FUNCTION proyecto_bloqueado(p_solicitud integer) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (SELECT 1 FROM solicitud s WHERE s.id = p_solicitud AND s.creado_por_id = usuario_actual())
       AND (EXISTS (SELECT 1 FROM proyecto p WHERE p.solicitud_origen_id = p_solicitud)
            OR EXISTS (SELECT 1 FROM elemento_solicitado e
                       WHERE e.solicitud_id = p_solicitud AND e.servicio_id IS NOT NULL AND e.retirado_en IS NULL))
$$;

-- Efecto de cancelar sobre lo ya creado (HU-47, D-68, D-148): el proyecto nuevo y los servicios creados para la solicitud
-- vencen mañana y lo dicen en sus Notas. El programador no escribe en el inventario, así que lo hace esta función, con los
-- permisos de su dueño y firmado por quien cancela (app.usuario_id). No toca VM, IP, eliminados, lo que ya vence mañana o
-- antes, ni un proyecto que use otra solicitud vigente.
CREATE OR REPLACE FUNCTION aplicar_cancelacion(p_solicitud integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    v_manana date := hoy_local() + 1;
    v_nota constant text := 'La solicitud de creación del programador fue cancelada';
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM solicitud s JOIN usuario u ON u.id = usuario_actual()
        WHERE s.id = p_solicitud AND s.estado = 'cancelado'
          AND (s.creado_por_id = u.id OR s.asignado_a_id = u.id OR u.rol = 'administrador')
    ) THEN
        RAISE EXCEPTION 'Solo quien cancela la solicitud aplica su efecto' USING ERRCODE = '42501';
    END IF;

    UPDATE servicio sv
       SET fecha_vencimiento = v_manana, notas = concat_ws(E'\n', nullif(sv.notas, ''), v_nota)
     WHERE sv.id IN (SELECT e.servicio_id FROM elemento_solicitado e
                     WHERE e.solicitud_id = p_solicitud AND e.retirado_en IS NULL AND e.servicio_id IS NOT NULL)
       AND sv.eliminado_en IS NULL
       AND (sv.fecha_vencimiento IS NULL OR sv.fecha_vencimiento > v_manana);

    UPDATE proyecto p
       SET fecha_vencimiento = v_manana, notas = concat_ws(E'\n', nullif(p.notas, ''), v_nota)
     WHERE p.solicitud_origen_id = p_solicitud
       AND p.eliminado_en IS NULL
       AND (p.fecha_vencimiento IS NULL OR p.fecha_vencimiento > v_manana)
       AND NOT EXISTS (SELECT 1 FROM solicitud s WHERE s.proyecto_id = p.id AND s.id <> p_solicitud
                       AND s.estado NOT IN ('finalizado', 'cancelado'));
END $$;

CREATE FUNCTION proteger_proyecto_creado() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF current_user = 'rol_programador'
       AND (NEW.proyecto_id IS DISTINCT FROM OLD.proyecto_id
            OR NEW.proyecto_nuevo_nombre IS DISTINCT FROM OLD.proyecto_nuevo_nombre)
       AND proyecto_bloqueado(OLD.id) THEN
        RAISE EXCEPTION 'El proyecto ya se creó: no se puede cambiar' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tg_solicitud_proyecto_creado BEFORE UPDATE OF proyecto_id, proyecto_nuevo_nombre ON solicitud
    FOR EACH ROW EXECUTE FUNCTION proteger_proyecto_creado();

-- Retirar tarjetas no puede dejar la solicitud sin ninguna (se verifica al confirmar la transacción).
CREATE FUNCTION exigir_tarjeta_vigente() RETURNS trigger
    LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM elemento_solicitado WHERE solicitud_id = NEW.solicitud_id AND retirado_en IS NULL) THEN
        RAISE EXCEPTION 'La solicitud % debe incluir al menos un servicio solicitado', NEW.solicitud_id
            USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER tg_exigir_tarjeta_vigente AFTER UPDATE OF retirado_en ON elemento_solicitado
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION exigir_tarjeta_vigente();

-- La tarjeta y el servicio que la cumple deben ser del mismo tipo.
CREATE FUNCTION validar_tarjeta_tipo() RETURNS trigger
    LANGUAGE plpgsql
AS $$
DECLARE v_tipo tipo_servicio;
BEGIN
    IF NEW.servicio_id IS NOT NULL THEN
        SELECT tipo INTO v_tipo FROM servicio WHERE id = NEW.servicio_id;
        IF v_tipo IS DISTINCT FROM NEW.tipo THEN
            RAISE EXCEPTION 'La tarjeta es de tipo % pero el servicio es de tipo %', NEW.tipo, v_tipo USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER tg_tarjeta_tipo BEFORE INSERT OR UPDATE OF servicio_id, tipo ON elemento_solicitado
    FOR EACH ROW EXECUTE FUNCTION validar_tarjeta_tipo();

-- ============================================================================
-- Sugerencias de los datalists para el programador (D-97, D-41)
-- ============================================================================
-- Valores ya registrados en lenguaje_framework (aplicación y API) o motor (base de datos), sin darle al
-- programador permiso sobre esas tablas. Solo acepta esos dos campos; cualquier otro es un error, no un vacío.
-- Excluye los servicios eliminados, busca sin mayúsculas, espacios ni acentos (strpos: sin comodines) y no
-- repite valores que solo difieren en eso. El límite se acota a 1-50 para no extraer el inventario de una vez.
-- Los permisos (REVOKE a PUBLIC y GRANT a los roles) están en 03_roles.sql.
CREATE FUNCTION sugerencias_texto(campo text, busqueda text, limite integer DEFAULT 10)
    RETURNS SETOF text
    LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
    n integer := least(greatest(coalesce(limite, 10), 1), 50);
    q text := normalizar_texto(coalesce(busqueda, ''));
BEGIN
    IF campo = 'lenguaje_framework' THEN
        RETURN QUERY
        SELECT d.v::text FROM (
            SELECT DISTINCT ON (normalizar_texto(t.v)) t.v
            FROM (
                SELECT a.lenguaje_framework AS v FROM aplicacion a JOIN servicio s ON s.id = a.servicio_id
                 WHERE s.eliminado_en IS NULL
                UNION ALL
                SELECT p.lenguaje_framework FROM api p JOIN servicio s ON s.id = p.servicio_id
                 WHERE s.eliminado_en IS NULL
            ) t
            WHERE btrim(t.v) <> '' AND strpos(normalizar_texto(t.v), q) > 0
            ORDER BY normalizar_texto(t.v), t.v
        ) d ORDER BY d.v LIMIT n;
    ELSIF campo = 'motor' THEN
        RETURN QUERY
        SELECT d.v::text FROM (
            SELECT DISTINCT ON (normalizar_texto(b.motor)) b.motor AS v
            FROM base_datos b JOIN servicio s ON s.id = b.servicio_id
            WHERE s.eliminado_en IS NULL AND btrim(b.motor) <> '' AND strpos(normalizar_texto(b.motor), q) > 0
            ORDER BY normalizar_texto(b.motor), b.motor
        ) d ORDER BY d.v LIMIT n;
    ELSE
        RAISE EXCEPTION 'Campo no permitido para sugerencias: %', campo USING ERRCODE = '42501';
    END IF;
END $$;
