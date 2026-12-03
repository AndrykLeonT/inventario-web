-- 05_pruebas.sql
-- Pruebas de las reglas de la base de datos. Todo corre dentro de una transacción que termina en ROLLBACK:
-- no deja datos. Requiere haber ejecutado 01 a 04.
--   psql -d inventario -v ON_ERROR_STOP=1 -f 05_pruebas.sql
-- Si algo falla, el script se detiene con el mensaje de la prueba que no se cumplió.

BEGIN;
SELECT set_config('app.usuario_id', '1', true);

-- ---------------------------------------------------------------- utilidades
CREATE FUNCTION pg_temp.afirmar(ok boolean, msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF ok IS NOT TRUE THEN RAISE EXCEPTION 'PRUEBA FALLIDA: %', msg; END IF;
END $$;

-- Ejecuta sql y exige que falle (opcionalmente con cierto texto en el mensaje).
CREATE FUNCTION pg_temp.debe_fallar(sql text, patron text DEFAULT NULL) RETURNS void LANGUAGE plpgsql AS $$
DECLARE exito boolean := false;
BEGIN
    BEGIN
        EXECUTE sql;
        exito := true;
    EXCEPTION WHEN OTHERS THEN
        IF patron IS NOT NULL AND position(patron IN SQLERRM) = 0 THEN
            RAISE EXCEPTION 'PRUEBA FALLIDA: falló con otro mensaje. Esperaba "%", obtuvo "%". SQL: %', patron, SQLERRM, sql;
        END IF;
    END;
    IF exito THEN RAISE EXCEPTION 'PRUEBA FALLIDA: se esperaba un error y no ocurrió. SQL: %', sql; END IF;
END $$;

CREATE FUNCTION pg_temp.verificar_diferidos() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    SET CONSTRAINTS ALL IMMEDIATE;
    SET CONSTRAINTS ALL DEFERRED;
END $$;

CREATE TEMP TABLE ids (k text PRIMARY KEY, v integer NOT NULL);
CREATE FUNCTION pg_temp.id(p text) RETURNS integer LANGUAGE sql AS $$ SELECT v FROM ids WHERE k = p $$;

-- ---------------------------------------------------------------- datos base
WITH d AS (INSERT INTO dependencia (nombre) VALUES ('Secretaría de Prueba') RETURNING id)
INSERT INTO ids SELECT 'dep', id FROM d;
WITH d AS (INSERT INTO dependencia (nombre) VALUES ('Otra Dependencia') RETURNING id)
INSERT INTO ids SELECT 'dep2', id FROM d;
WITH a AS (INSERT INTO area (dependencia_id, nombre) VALUES (pg_temp.id('dep'), 'Dirección de Sistemas') RETURNING id)
INSERT INTO ids SELECT 'area', id FROM a;
WITH u AS (INSERT INTO usuario (nombre_completo, usuario, contrasena_hash, rol)
           VALUES ('Pepe Programador', 'pepe', 'x', 'programador') RETURNING id)
INSERT INTO ids SELECT 'prog', id FROM u;
WITH u AS (INSERT INTO usuario (nombre_completo, usuario, contrasena_hash, rol)
           VALUES ('Dora DBA', 'dora', 'x', 'trabajador') RETURNING id)
INSERT INTO ids SELECT 'dba', id FROM u;

-- ============================================================================
-- T1. Historial: crear, editar, inactivar, eliminar, restaurar
-- ============================================================================
WITH p AS (INSERT INTO proyecto (nombre, dependencia_id, creado_por_id) VALUES ('Proyecto A', pg_temp.id('dep'), 999) RETURNING id, creado_por_id)
INSERT INTO ids SELECT 'proy', id FROM p;

SELECT pg_temp.afirmar((SELECT creado_por_id FROM proyecto WHERE id = pg_temp.id('proy')) = 1,
    'T1: creado_por_id no se puede falsear desde el cliente');
SELECT pg_temp.afirmar((SELECT count(*) FROM historial_cambios WHERE tabla='proyecto' AND registro_id=pg_temp.id('proy') AND accion='crear' AND campo IS NULL) = 1,
    'T1: crear deja una fila sin campo');

UPDATE proyecto SET descripcion = 'desc', notas = 'nota' WHERE id = pg_temp.id('proy');
SELECT pg_temp.afirmar((SELECT count(*) FROM historial_cambios WHERE tabla='proyecto' AND registro_id=pg_temp.id('proy') AND accion='editar') = 2,
    'T1: editar dos campos deja dos filas');
SELECT pg_temp.afirmar((SELECT count(DISTINCT cambio_id) FROM historial_cambios WHERE tabla='proyecto' AND registro_id=pg_temp.id('proy') AND accion='editar') = 1,
    'T1: los dos campos comparten cambio_id');
SELECT pg_temp.afirmar((SELECT bool_and(usuario_id = 1) FROM historial_cambios WHERE tabla='proyecto' AND registro_id=pg_temp.id('proy')),
    'T1: el historial lleva el usuario de la transacción');
SELECT pg_temp.afirmar(NOT EXISTS (SELECT 1 FROM historial_cambios WHERE campo IN ('actualizado_en','actualizado_por_id')),
    'T1: actualizado_* no se registra');

UPDATE proyecto SET estado = 'inactivo' WHERE id = pg_temp.id('proy');
SELECT pg_temp.afirmar(EXISTS (SELECT 1 FROM historial_cambios WHERE tabla='proyecto' AND registro_id=pg_temp.id('proy') AND accion='inactivar' AND campo='estado' AND valor_anterior='activo' AND valor_nuevo='inactivo'),
    'T1: inactivar queda como acción inactivar');

UPDATE proyecto SET eliminado_en = now() WHERE id = pg_temp.id('proy');
SELECT pg_temp.afirmar(EXISTS (SELECT 1 FROM historial_cambios WHERE tabla='proyecto' AND registro_id=pg_temp.id('proy') AND accion='eliminar' AND campo IS NULL),
    'T1: eliminar deja su fila');
SELECT pg_temp.afirmar((SELECT eliminado_por_id FROM proyecto WHERE id = pg_temp.id('proy')) = 1, 'T1: eliminado_por_id se llena solo');

SELECT pg_temp.debe_fallar(format('UPDATE proyecto SET eliminado_en = NULL WHERE id = %s', pg_temp.id('proy')), 'motivo');
SELECT set_config('app.nota', 'Se eliminó por error', true);
UPDATE proyecto SET eliminado_en = NULL WHERE id = pg_temp.id('proy');
SELECT pg_temp.afirmar(EXISTS (SELECT 1 FROM historial_cambios WHERE tabla='proyecto' AND registro_id=pg_temp.id('proy') AND accion='restaurar' AND nota='Se eliminó por error'),
    'T1: restaurar guarda el motivo');
SELECT set_config('app.nota', '', true);

-- ============================================================================
-- T2. Sin usuario la escritura se rechaza
-- ============================================================================
SELECT set_config('app.usuario_id', '', true);
SELECT pg_temp.debe_fallar($$INSERT INTO proyecto (nombre, dependencia_id) VALUES ('Sin usuario', 1)$$, 'no indica el usuario');
SELECT set_config('app.usuario_id', '1', true);

-- ============================================================================
-- T3. El historial no se modifica ni se borra (ni el dueño ni app_api)
-- ============================================================================
SELECT pg_temp.debe_fallar($$UPDATE historial_cambios SET nota = 'x'$$, 'solo para agregar');
SELECT pg_temp.debe_fallar($$DELETE FROM historial_cambios$$, 'solo para agregar');
SELECT pg_temp.debe_fallar($$SET LOCAL ROLE app_api; UPDATE historial_cambios SET nota = 'x'$$, 'permission denied');
SELECT pg_temp.debe_fallar($$SET LOCAL ROLE app_api; DELETE FROM historial_cambios$$, 'permission denied');
SELECT pg_temp.debe_fallar($$SET LOCAL ROLE app_api; DELETE FROM proyecto$$, 'permission denied');

-- ============================================================================
-- T4. Nunca DELETE físico de registros de negocio; catálogos sin uso sí
-- ============================================================================
SELECT pg_temp.debe_fallar('DELETE FROM proyecto', 'No se borran registros');
WITH c AS (INSERT INTO criticidad (nombre) VALUES ('Valor sin uso') RETURNING id) INSERT INTO ids SELECT 'crit_libre', id FROM c;
DELETE FROM criticidad WHERE id = pg_temp.id('crit_libre');
SELECT pg_temp.afirmar(EXISTS (SELECT 1 FROM historial_cambios WHERE tabla='criticidad' AND accion='eliminar' AND valor_anterior LIKE '%Valor sin uso%'),
    'T4: borrar un valor de catálogo queda en el historial con el valor anterior');

-- ============================================================================
-- T5. Unicidad entre no eliminados
-- ============================================================================
INSERT INTO proyecto (nombre, dependencia_id) VALUES ('Mi Proyecto', pg_temp.id('dep'));
SELECT pg_temp.debe_fallar(format($$INSERT INTO proyecto (nombre, dependencia_id) VALUES ('mí-proyecto', %s)$$, pg_temp.id('dep')), 'uq_proyecto_nombre');
UPDATE proyecto SET eliminado_en = now() WHERE nombre = 'Mi Proyecto';
INSERT INTO proyecto (nombre, dependencia_id) VALUES ('MI PROYECTO', pg_temp.id('dep'));   -- ya no choca con el eliminado
SELECT pg_temp.debe_fallar($$INSERT INTO criticidad (nombre) VALUES ('crítica (tier 1)')$$, 'uq_criticidad_nombre');

-- ============================================================================
-- T6. Infraestructura: IP, VM, host
-- ============================================================================
WITH f AS (INSERT INTO forti (nombre) VALUES ('Forti 1') RETURNING id) INSERT INTO ids SELECT 'forti', id FROM f;
WITH r AS (INSERT INTO red (nombre, forti_id, segmento_cidr) VALUES ('Red A', pg_temp.id('forti'), '10.0.0.0/16') RETURNING id) INSERT INTO ids SELECT 'red', id FROM r;
WITH v AS (INSERT INTO vlan (nombre, red_id, forti_id, puerta_enlace) VALUES ('VLAN Servidores', pg_temp.id('red'), pg_temp.id('forti'), '10.0.1.1') RETURNING id) INSERT INTO ids SELECT 'vlan', id FROM v;
SELECT pg_temp.debe_fallar(format($$INSERT INTO ip (direccion, vlan_id, tipo_asignacion_id) VALUES ('10.0.1.300', %s, 1)$$, pg_temp.id('vlan')), 'ip_direccion_check');
SELECT pg_temp.debe_fallar(format($$INSERT INTO vlan (nombre, red_id, forti_id, segmento_cidr) VALUES ('mala', %s, %s, '10.0.0.0/33')$$, pg_temp.id('red'), pg_temp.id('forti')), 'segmento_cidr_check');

WITH i AS (INSERT INTO ip (direccion, vlan_id, tipo_asignacion_id) VALUES ('10.0.1.10', pg_temp.id('vlan'), 1) RETURNING id) INSERT INTO ids SELECT 'ip1', id FROM i;
SELECT pg_temp.debe_fallar(format($$INSERT INTO ip (direccion, vlan_id, tipo_asignacion_id) VALUES ('10.0.1.10', %s, 1)$$, pg_temp.id('vlan')), 'uq_ip_direccion');
WITH h AS (INSERT INTO host_fisico (nombre, descripcion) VALUES ('host-01', 'Host de prueba') RETURNING id) INSERT INTO ids SELECT 'host', id FROM h;
WITH h AS (INSERT INTO host_fisico (nombre) VALUES ('host-02') RETURNING id) INSERT INTO ids SELECT 'host2', id FROM h;
WITH s AS (INSERT INTO servidor_virtual (nombre, host_fisico_id, ip_id, cpu) VALUES ('srv-01', pg_temp.id('host'), pg_temp.id('ip1'), 4) RETURNING id) INSERT INTO ids SELECT 'vm', id FROM s;

SELECT pg_temp.debe_fallar(format('UPDATE host_fisico SET ip_id = %s WHERE id = %s', pg_temp.id('ip1'), pg_temp.id('host2')), 'ya está asignada a un servidor virtual');
SELECT pg_temp.debe_fallar(format($$INSERT INTO servidor_virtual (nombre, host_fisico_id, ip_id) VALUES ('srv-02', %s, %s)$$, pg_temp.id('host'), pg_temp.id('ip1')), 'servidor_virtual_ip_id_key');
SELECT pg_temp.debe_fallar(format($$INSERT INTO servidor_virtual (nombre, host_fisico_id) VALUES ('SRV-01', %s)$$, pg_temp.id('host')), 'uq_servidor_virtual_nombre');
SELECT pg_temp.debe_fallar(format('UPDATE ip SET eliminado_en = now() WHERE id = %s', pg_temp.id('ip1')), 'asignada a un equipo vigente');
SELECT pg_temp.debe_fallar(format('UPDATE host_fisico SET eliminado_en = now() WHERE id = %s', pg_temp.id('host')), 'servidores virtuales vigentes');

-- Eliminar la VM libera su IP (y queda en el historial); luego el host puede tomarla.
UPDATE servidor_virtual SET eliminado_en = now() WHERE id = pg_temp.id('vm');
SELECT pg_temp.afirmar((SELECT ip_id FROM servidor_virtual WHERE id = pg_temp.id('vm')) IS NULL, 'T6: eliminar la VM libera su IP');
SELECT pg_temp.afirmar(EXISTS (SELECT 1 FROM historial_cambios WHERE tabla='servidor_virtual' AND registro_id=pg_temp.id('vm') AND campo='ip_id' AND valor_nuevo IS NULL AND valor_anterior = pg_temp.id('ip1')::text),
    'T6: la IP liberada queda en el historial');
UPDATE host_fisico SET ip_id = pg_temp.id('ip1') WHERE id = pg_temp.id('host2');
-- Restaurar la VM no recupera la IP, y exige que su host exista.
SELECT set_config('app.nota', 'prueba', true);
UPDATE servidor_virtual SET eliminado_en = NULL WHERE id = pg_temp.id('vm');
SELECT set_config('app.nota', '', true);

-- ============================================================================
-- T7. Servicio y extensión, relaciones
-- ============================================================================
INSERT INTO ids SELECT 'proy2', id FROM proyecto WHERE nombre = 'Proyecto A';
WITH s AS (INSERT INTO servicio (tipo, nombre, proyecto_id) VALUES ('aplicacion', 'App Uno', pg_temp.id('proy2')) RETURNING id) INSERT INTO ids SELECT 'app', id FROM s;
INSERT INTO aplicacion (servicio_id, lenguaje_framework) VALUES (pg_temp.id('app'), 'Svelte');
WITH s AS (INSERT INTO servicio (tipo, nombre, proyecto_id) VALUES ('api', 'API Uno', pg_temp.id('proy2')) RETURNING id) INSERT INTO ids SELECT 'api', id FROM s;
INSERT INTO api (servicio_id, version_api) VALUES (pg_temp.id('api'), 'v1');
WITH s AS (INSERT INTO servicio (tipo, nombre, proyecto_id) VALUES ('base_datos', 'BD Uno', pg_temp.id('proy2')) RETURNING id) INSERT INTO ids SELECT 'bd', id FROM s;
INSERT INTO base_datos (servicio_id, motor) VALUES (pg_temp.id('bd'), 'PostgreSQL');
SELECT pg_temp.verificar_diferidos();                         -- los tres tienen extensión: pasa

SELECT pg_temp.debe_fallar(format('INSERT INTO api (servicio_id) VALUES (%s)', pg_temp.id('app')), 'es de tipo aplicacion');
SELECT pg_temp.debe_fallar(format('UPDATE servicio SET tipo = ''api'' WHERE id = %s', pg_temp.id('app')), 'no cambia');
SELECT pg_temp.debe_fallar(format($$INSERT INTO servicio (tipo, nombre, proyecto_id) VALUES ('api', 'API sin ext', %s);
                                    SET CONSTRAINTS ALL IMMEDIATE$$, pg_temp.id('proy2')), 'no tiene su fila de extensión');
SELECT pg_temp.debe_fallar(format($$INSERT INTO servicio (tipo, nombre, proyecto_id) VALUES ('api', 'api uno', %s)$$, pg_temp.id('proy2')), 'uq_servicio_nombre');

INSERT INTO servicio_relacion (origen_id, destino_id) VALUES (pg_temp.id('app'), pg_temp.id('api'));   -- app consume api
INSERT INTO servicio_relacion (origen_id, destino_id) VALUES (pg_temp.id('api'), pg_temp.id('bd'));    -- api consulta bd
SELECT pg_temp.debe_fallar(format('INSERT INTO servicio_relacion (origen_id, destino_id) VALUES (%s, %s)', pg_temp.id('bd'), pg_temp.id('app')), 'solo es consultada');
SELECT pg_temp.debe_fallar(format('INSERT INTO servicio_relacion (origen_id, destino_id) VALUES (%s, %s)', pg_temp.id('app'), pg_temp.id('app')), 'ck_servicio_relacion_distintos');
SELECT pg_temp.debe_fallar(format('INSERT INTO servicio_relacion (origen_id, destino_id) VALUES (%s, %s)', pg_temp.id('app'), pg_temp.id('api')), 'uq_servicio_relacion');

-- Un proyecto con servicios vigentes no se elimina; un servicio con proyecto eliminado no se restaura.
SELECT pg_temp.debe_fallar(format('UPDATE proyecto SET eliminado_en = now() WHERE id = %s', pg_temp.id('proy2')), 'servicios vigentes');
UPDATE servicio SET eliminado_en = now() WHERE id IN (pg_temp.id('app'), pg_temp.id('api'), pg_temp.id('bd'));
UPDATE proyecto SET eliminado_en = now() WHERE id = pg_temp.id('proy2');
SELECT set_config('app.nota', 'prueba', true);
SELECT pg_temp.debe_fallar(format('UPDATE servicio SET eliminado_en = NULL WHERE id = %s', pg_temp.id('app')), 'su proyecto está eliminado');
UPDATE proyecto SET eliminado_en = NULL WHERE id = pg_temp.id('proy2');
UPDATE servicio SET eliminado_en = NULL WHERE id = pg_temp.id('app');
SELECT set_config('app.nota', '', true);

-- ============================================================================
-- T8. Fecha de vencimiento: al menos un día posterior a hoy; los ya vencidos se pueden seguir editando
-- ============================================================================
SELECT pg_temp.debe_fallar(format('UPDATE servicio SET fecha_vencimiento = hoy_local() WHERE id = %s', pg_temp.id('app')), 'al menos un día posterior');
SELECT pg_temp.debe_fallar(format('UPDATE servicio SET fecha_vencimiento = hoy_local() - 3 WHERE id = %s', pg_temp.id('app')), 'al menos un día posterior');
UPDATE servicio SET fecha_vencimiento = hoy_local() + 1 WHERE id = pg_temp.id('app');
-- Se simula un servicio que ya venció (saltando el trigger) y se comprueba que sigue siendo editable.
ALTER TABLE servicio DISABLE TRIGGER tg_vencimiento;
UPDATE servicio SET fecha_vencimiento = hoy_local() - 30 WHERE id = pg_temp.id('app');
ALTER TABLE servicio ENABLE TRIGGER tg_vencimiento;
UPDATE servicio SET notas = 'sigue editable', estado = 'inactivo' WHERE id = pg_temp.id('app');

-- ============================================================================
-- T9. Solicitudes: folio, versión, transiciones, finalizar, reabrir, cancelar
-- ============================================================================
SELECT set_config('app.usuario_id', pg_temp.id('prog')::text, true);       -- el programador crea
WITH s AS (INSERT INTO solicitud (num_oficio, proyecto_nuevo_nombre, dependencia_id, area_id, responsable)
           VALUES ('OF/001/2026', 'Proyecto Nuevo', pg_temp.id('dep'), pg_temp.id('area'), 'Pepe') RETURNING id, folio) INSERT INTO ids SELECT 'sol', id FROM s;
INSERT INTO elemento_solicitado (solicitud_id, tipo, nombre, fecha_vencimiento) VALUES (pg_temp.id('sol'), 'base_datos', 'bd_nueva', hoy_local() + 60);
SELECT pg_temp.verificar_diferidos();
SELECT pg_temp.afirmar((SELECT creado_por_id FROM solicitud WHERE id = pg_temp.id('sol')) = pg_temp.id('prog'), 'T9: creado_por_id = programador');
SELECT pg_temp.afirmar((SELECT folio FROM solicitud WHERE id = pg_temp.id('sol')) ~ '^SOL-[0-9]{4}-0001$', 'T9: primer folio del año');
WITH s AS (INSERT INTO solicitud (num_oficio, proyecto_nuevo_nombre, dependencia_texto, responsable)
           VALUES ('OF/002/2026', 'Otro', 'Dependencia que no existe en el catálogo', 'Pepe') RETURNING id) INSERT INTO ids SELECT 'sol2', id FROM s;
INSERT INTO elemento_solicitado (solicitud_id, tipo, nombre) VALUES (pg_temp.id('sol2'), 'api', 'api_nueva');
SELECT pg_temp.afirmar((SELECT folio FROM solicitud WHERE id = pg_temp.id('sol2')) ~ '-0002$', 'T9: folio consecutivo');

SELECT pg_temp.debe_fallar('DELETE FROM solicitud', 'No se borran registros');
SELECT pg_temp.debe_fallar($$INSERT INTO solicitud (num_oficio, responsable, dependencia_texto) VALUES ('X', 'Y', 'Z')$$, 'ck_solicitud_proyecto');
SELECT pg_temp.debe_fallar($$INSERT INTO solicitud (num_oficio, responsable, proyecto_nuevo_nombre) VALUES ('X', 'Y', 'Z')$$, 'ck_solicitud_dependencia');
SELECT pg_temp.debe_fallar(format($$INSERT INTO solicitud (num_oficio, responsable, proyecto_nuevo_nombre, dependencia_id, area_id) VALUES ('X','Y','Z', %s, %s)$$, pg_temp.id('dep2'), pg_temp.id('area')), 'no pertenece a la dependencia');
SELECT pg_temp.debe_fallar($$INSERT INTO solicitud (num_oficio, responsable, proyecto_nuevo_nombre, dependencia_texto) VALUES ('X','Y','Z','D');
    SET CONSTRAINTS ALL IMMEDIATE$$, 'al menos un servicio solicitado');

SELECT set_config('app.usuario_id', pg_temp.id('dba')::text, true);        -- ahora trabaja el DBA
SELECT pg_temp.debe_fallar(format('UPDATE solicitud SET estado = ''finalizado'' WHERE id = %s', pg_temp.id('sol')), 'Transición no permitida');
SELECT pg_temp.debe_fallar(format('UPDATE solicitud SET estado = ''asignado'' WHERE id = %s', pg_temp.id('sol')), 'ck_solicitud_asignado');
SELECT pg_temp.debe_fallar(format('UPDATE solicitud SET estado = ''asignado'', asignado_a_id = %s WHERE id = %s', pg_temp.id('prog'), pg_temp.id('sol')), 'usuario activo del departamento');
UPDATE solicitud SET estado = 'asignado', asignado_a_id = pg_temp.id('dba') WHERE id = pg_temp.id('sol');
SELECT pg_temp.afirmar((SELECT version FROM solicitud WHERE id = pg_temp.id('sol')) = 2, 'T9: la versión sube en cada actualización');
SELECT pg_temp.debe_fallar(format('UPDATE usuario SET activo = false WHERE id = %s', pg_temp.id('dba')), 'solicitudes vigentes asignadas');
UPDATE solicitud SET estado = 'en_curso' WHERE id = pg_temp.id('sol');

SELECT pg_temp.debe_fallar(format('UPDATE solicitud SET estado = ''finalizado'' WHERE id = %s', pg_temp.id('sol')), 'falta crear el proyecto nuevo');
-- El DBA crea el proyecto nuevo y la base de datos, y los vincula.
WITH p AS (INSERT INTO proyecto (nombre, dependencia_id, solicitud_origen_id) VALUES ('Proyecto Nuevo', pg_temp.id('dep'), pg_temp.id('sol')) RETURNING id) INSERT INTO ids SELECT 'proy_nuevo', id FROM p;
UPDATE solicitud SET proyecto_id = pg_temp.id('proy_nuevo') WHERE id = pg_temp.id('sol');
SELECT pg_temp.debe_fallar(format('UPDATE solicitud SET estado = ''finalizado'' WHERE id = %s', pg_temp.id('sol')), 'faltan servicios por crear');
WITH s AS (INSERT INTO servicio (tipo, nombre, proyecto_id, fecha_vencimiento) VALUES ('base_datos', 'bd_nueva', pg_temp.id('proy_nuevo'), hoy_local() + 60) RETURNING id) INSERT INTO ids SELECT 'bd_nueva', id FROM s;
INSERT INTO base_datos (servicio_id) VALUES (pg_temp.id('bd_nueva'));
SELECT pg_temp.debe_fallar(format($$UPDATE elemento_solicitado SET servicio_id = %s WHERE solicitud_id = %s$$, pg_temp.id('app'), pg_temp.id('sol')), 'es de tipo');   -- tarjeta de BD con una aplicación
UPDATE elemento_solicitado SET servicio_id = pg_temp.id('bd_nueva') WHERE solicitud_id = pg_temp.id('sol');
UPDATE solicitud SET estado = 'finalizado' WHERE id = pg_temp.id('sol');
SELECT pg_temp.afirmar((SELECT cerrada_en IS NOT NULL FROM solicitud WHERE id = pg_temp.id('sol')), 'T9: finalizar fija cerrada_en');
SELECT pg_temp.debe_fallar(format($$UPDATE solicitud SET notas = 'x' WHERE id = %s$$, pg_temp.id('sol')), 'finalizada no se modifica');
UPDATE solicitud SET estado = 'pendiente' WHERE id = pg_temp.id('sol');     -- reabrir
SELECT pg_temp.afirmar((SELECT cerrada_en IS NULL AND asignado_a_id = pg_temp.id('dba') FROM solicitud WHERE id = pg_temp.id('sol')), 'T9: reabrir limpia cerrada_en y conserva al encargado');
UPDATE solicitud SET estado = 'cancelado' WHERE id = pg_temp.id('sol');
SELECT pg_temp.debe_fallar(format($$UPDATE solicitud SET estado = 'en_curso' WHERE id = %s$$, pg_temp.id('sol')), 'cancelada no se modifica');

-- ============================================================================
-- T10. Dependencias y áreas
-- ============================================================================
UPDATE dependencia SET activo = false WHERE id = pg_temp.id('dep');
SELECT pg_temp.afirmar((SELECT activo FROM area WHERE id = pg_temp.id('area')) = false, 'T10: desactivar la dependencia desactiva sus áreas');
SELECT pg_temp.debe_fallar(format('DELETE FROM dependencia WHERE id = %s', pg_temp.id('dep')), 'violates foreign key');

ROLLBACK;
\echo 'TODAS LAS PRUEBAS PASARON'
