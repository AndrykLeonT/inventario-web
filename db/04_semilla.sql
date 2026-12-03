-- 04_semilla.sql
-- Datos mínimos: primer administrador y valores iniciales de los catálogos (10-fuentes-de-datos.md).
-- Sin Estado operativo, Ambiente ni Migración de BD (D-86, D-32); Tipo de componente sin
-- "Base de Datos" ni "API / Microservicio" (D-89). Los valores se ajustan después desde Catálogos.
-- Ejecutar una sola vez, después de 03_roles.sql.  psql -d inventario -v ON_ERROR_STOP=1 -f 04_semilla.sql
--
-- Dependencias, áreas y forti NO se siembran: son datos reales del departamento (se cargan con Importar).

BEGIN;

-- El primer administrador es el id 1 y se firma a sí mismo.
-- La contraseña NO es válida: la define el script de recuperación del acceso (HT-18).
SELECT set_config('app.usuario_id', '1', true);

INSERT INTO usuario (nombre_completo, usuario, contrasena_hash, rol, debe_cambiar_contrasena)
VALUES ('Administrador inicial', 'admin', '!sin-contrasena-definir-con-HT-18', 'administrador', true)
ON CONFLICT DO NOTHING;

-- Lo sembrado queda en el historial como importación.
SELECT set_config('app.accion', 'importar', true);
SELECT set_config('app.nota', 'Semilla inicial de catálogos', true);

INSERT INTO tipo_componente (nombre) VALUES
    ('Frontend'), ('Backend'), ('Fullstack'), ('Servicio en Segundo Plano'), ('N/A')
ON CONFLICT DO NOTHING;

INSERT INTO despliegue (nombre) VALUES
    ('Contenedores (Docker/K8s)'), ('Standalone (VM/Físico)'), ('Serverless'), ('PaaS')
ON CONFLICT DO NOTHING;

INSERT INTO arquitectura (nombre) VALUES
    ('Cliente-Servidor (2 capas)'), ('Multicapa (3-tier)'), ('Microservicios'), ('Monolítica'),
    ('Event-Driven'), ('Serverless'), ('N/A')
ON CONFLICT DO NOTHING;

INSERT INTO criticidad (nombre) VALUES
    ('Crítica (Tier 1)'), ('Alta (Tier 2)'), ('Media (Tier 3)'), ('Baja (Tier 4)')
ON CONFLICT DO NOTHING;

INSERT INTO sistema_operativo (nombre) VALUES
    ('Ubuntu 16.04.6 LTS'), ('Ubuntu 20.04.6 LTS'), ('Ubuntu 22.04.6 LTS'),
    ('Windows Server Std 2003'), ('Windows Server Std 2012'),
    ('CentOS 6.2'), ('CentOS 6.5'), ('CentOS 7.0'), ('CentOS 7.9')
ON CONFLICT DO NOTHING;

INSERT INTO version_docker  (nombre) VALUES ('20.10.18'), ('N/A') ON CONFLICT DO NOTHING;
INSERT INTO version_compose (nombre) VALUES ('2.11.0'),   ('N/A') ON CONFLICT DO NOTHING;

INSERT INTO estado_respaldo (nombre) VALUES ('Sí'), ('No'), ('Próximo a respaldar') ON CONFLICT DO NOTHING;

INSERT INTO tipo_asignacion_ip (nombre) VALUES
    ('Servidor virtual'), ('Host físico'), ('Usuario'), ('Impresora'), ('Otro')
ON CONFLICT DO NOTHING;

-- Valores de ejemplo (D-81); el departamento los ajusta.
INSERT INTO estilo_api (nombre) VALUES ('REST'), ('SOAP'), ('GraphQL'), ('gRPC') ON CONFLICT DO NOTHING;

COMMIT;
