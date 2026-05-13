-- =============================================================================
--  SIGMA — Plataforma de Gestión Operativa San Martín
--  Proyecto: SM-PLAT-2026-001
--  Base de datos: PostgreSQL 15+
--  Versión esquema: 1.4
--  Generado: 2026-05-06
-- =============================================================================
-- Orden de ejecución:
--   1. Extensiones
--   2. ENUMs
--   3. Tablas (respetando dependencias FK)
--   4. Índices
--   5. Triggers y funciones
--   6. Datos semilla (roles, permisos, asignaciones)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. EXTENSIONES
-- -----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "pgcrypto";   -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS "unaccent";   -- búsquedas sin tildes

-- -----------------------------------------------------------------------------
-- 2. TIPOS ENUM
-- -----------------------------------------------------------------------------

CREATE TYPE rol_firmante          AS ENUM ('trabajador_evaluado', 'soma', 'monitorista');
CREATE TYPE disponibilidad_personal AS ENUM ('disponible', 'asignado', 'gabinete', 'descanso', 'vacaciones', 'ausente', 'inactivo');
CREATE TYPE estado_aptitud        AS ENUM ('apto', 'apto_con_restricciones', 'no_apto');
CREATE TYPE estado_ausencia       AS ENUM ('pendiente', 'aprobada', 'rechazada');
CREATE TYPE estado_calibracion    AS ENUM ('vigente', 'por_vencer', 'vencida', 'sin_certificado');
CREATE TYPE estado_emo            AS ENUM ('vigente', 'por_vencer', 'vencido');
CREATE TYPE estado_ficha          AS ENUM ('borrador', 'completa', 'sincronizada', 'con_incidencia');
CREATE TYPE estado_informe        AS ENUM ('borrador', 'en_revision', 'aprobado');
CREATE TYPE estado_operatividad   AS ENUM ('operativo', 'inoperativo', 'en_mantenimiento', 'pendiente_revision');
CREATE TYPE estado_proyecto       AS ENUM ('en_planificacion', 'activo', 'reprogramado', 'completado', 'cerrado');
CREATE TYPE estado_sync           AS ENUM ('pendiente', 'procesado', 'error', 'descartado');
CREATE TYPE fuente_emo            AS ENUM ('manual', 'sistema_externo');
CREATE TYPE tipo_ausencia         AS ENUM ('permiso', 'enfermedad', 'vacaciones', 'emergencia');
CREATE TYPE tipo_bloque_cronograma AS ENUM ('traslado', 'induccion', 'campo', 'gabinete');
CREATE TYPE tipo_cambio_proyecto  AS ENUM ('edicion_basica', 'reprogramacion');
CREATE TYPE tipo_dia_cronograma   AS ENUM ('campo', 'traslado', 'induccion', 'gabinete', 'descanso');
CREATE TYPE tipo_informe          AS ENUM ('tecnico_campo', 'reporte_mensual');
CREATE TYPE ubicacion_equipo      AS ENUM ('en_oficina', 'asignado_proyecto', 'en_mantenimiento', 'extraviado');

-- -----------------------------------------------------------------------------
-- 3. TABLAS
-- -----------------------------------------------------------------------------

-- ── 3.01 ROLES ────────────────────────────────────────────────────────────────
CREATE TABLE roles (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre      VARCHAR(50) NOT NULL UNIQUE,
    etiqueta    VARCHAR(100) NOT NULL,
    descripcion TEXT,
    activo      BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 3.02 PERMISOS ─────────────────────────────────────────────────────────────
CREATE TABLE permisos (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    modulo      VARCHAR(80) NOT NULL,
    accion      VARCHAR(80) NOT NULL,
    descripcion TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (modulo, accion)
);

-- ── 3.03 ROLES_PERMISOS ───────────────────────────────────────────────────────
CREATE TABLE roles_permisos (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    rol_id      UUID        NOT NULL REFERENCES roles(id)    ON DELETE CASCADE,
    permiso_id  UUID        NOT NULL REFERENCES permisos(id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (rol_id, permiso_id)
);

-- ── 3.04 USUARIOS ─────────────────────────────────────────────────────────────
CREATE TABLE usuarios (
    id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    rol_id              UUID         NOT NULL REFERENCES roles(id),
    -- personal_id se añade con ALTER después de crear la tabla personal
    nombres             VARCHAR(100) NOT NULL,
    apellidos           VARCHAR(100) NOT NULL,
    email               VARCHAR(150) NOT NULL UNIQUE,
    password_hash       VARCHAR(255) NOT NULL,
    activo              BOOLEAN      NOT NULL DEFAULT TRUE,
    ultimo_acceso       TIMESTAMPTZ,
    intentos_fallidos   SMALLINT     NOT NULL DEFAULT 0,
    bloqueado_hasta     TIMESTAMPTZ,
    token_reset         VARCHAR(255),
    token_reset_expira  TIMESTAMPTZ,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 3.05 SESIONES ─────────────────────────────────────────────────────────────
CREATE TABLE sesiones (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id  UUID         NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    token_hash  VARCHAR(255) NOT NULL UNIQUE,
    ip_origen   VARCHAR(45),
    user_agent  TEXT,
    activa      BOOLEAN      NOT NULL DEFAULT TRUE,
    expira_en   TIMESTAMPTZ  NOT NULL,
    creada_en   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    cerrada_en  TIMESTAMPTZ
);

-- ── 3.06 AUDITORIA_ACCIONES ───────────────────────────────────────────────────
CREATE TABLE auditoria_acciones (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id      UUID         REFERENCES usuarios(id) ON DELETE SET NULL,
    accion          VARCHAR(100) NOT NULL,
    tabla_afectada  VARCHAR(100),
    registro_id     UUID,
    datos_antes     JSONB,
    datos_despues   JSONB,
    ip_origen       VARCHAR(45),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 3.07 PERSONAL ─────────────────────────────────────────────────────────────
CREATE TABLE personal (
    id                       UUID                    PRIMARY KEY DEFAULT gen_random_uuid(),
    -- usuario_id invertido: ahora usuarios.personal_id apunta aquí
    dni                      VARCHAR(15)             NOT NULL UNIQUE,
    nombres                  VARCHAR(100)            NOT NULL,
    apellidos                VARCHAR(100)            NOT NULL,
    cargo                    VARCHAR(100),
    sede_id                  UUID                    REFERENCES sedes_mineras(id),
    disponibilidad           disponibilidad_personal NOT NULL DEFAULT 'disponible',
    dias_descanso_acumulados NUMERIC(5,1)            NOT NULL DEFAULT 0,
    fecha_retorno_estimada   DATE,
    activo                   BOOLEAN                 NOT NULL DEFAULT TRUE,
    created_at               TIMESTAMPTZ             NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMPTZ             NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_personal_disponibilidad ON personal(disponibilidad) WHERE activo = TRUE;
CREATE INDEX idx_personal_sede ON personal(sede_id);

-- Añadir FK en usuarios → personal (circular, se resuelve con ALTER)
ALTER TABLE usuarios
    ADD COLUMN personal_id UUID UNIQUE REFERENCES personal(id) ON DELETE SET NULL;

-- ── 3.08 PERSONAL_HISTORIAL_DISPONIBILIDAD ────────────────────────────────────
CREATE TABLE personal_historial_disponibilidad (
    id                       UUID                    PRIMARY KEY DEFAULT gen_random_uuid(),
    personal_id              UUID                    NOT NULL REFERENCES personal(id) ON DELETE CASCADE,
    disponibilidad_anterior  disponibilidad_personal,
    disponibilidad_nueva     disponibilidad_personal NOT NULL,
    motivo                   TEXT,
    registrado_por           UUID                    REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at               TIMESTAMPTZ             NOT NULL DEFAULT NOW()
);

-- ── 3.09 EMOS_SYNC_LOG ────────────────────────────────────────────────────────
CREATE TABLE emos_sync_log (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    mecanismo         VARCHAR(50),
    iniciado_en       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    finalizado_en     TIMESTAMPTZ,
    total_recibidos   INT         NOT NULL DEFAULT 0,
    total_procesados  INT         NOT NULL DEFAULT 0,
    total_errores     INT         NOT NULL DEFAULT 0,
    total_descartados INT         NOT NULL DEFAULT 0,
    observaciones     TEXT,
    ejecutado_por     UUID        REFERENCES usuarios(id) ON DELETE SET NULL
);

-- ── 3.10 EMOS_STAGING ─────────────────────────────────────────────────────────
CREATE TABLE emos_staging (
    id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    ref_externa_id      VARCHAR(100) NOT NULL,
    dni_personal        VARCHAR(15)  NOT NULL,
    fecha_emision       DATE,
    fecha_vencimiento   DATE,
    estado_aptitud_raw  VARCHAR(50),
    restricciones_raw   TEXT,
    datos_clinicos_json JSONB,       -- NUNCA sale de staging
    estado_sync         estado_sync  NOT NULL DEFAULT 'pendiente',
    error_mensaje       TEXT,
    procesado_en        TIMESTAMPTZ,
    sync_log_id         UUID         REFERENCES emos_sync_log(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 3.11 EMOS ─────────────────────────────────────────────────────────────────
CREATE TABLE emos (
    id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    personal_id     UUID          NOT NULL REFERENCES personal(id) ON DELETE CASCADE,
    fecha_emision   DATE          NOT NULL,
    fecha_vencimiento DATE         NOT NULL,
    estado_aptitud  estado_aptitud NOT NULL,
    restricciones   TEXT,
    estado_emo      estado_emo    NOT NULL DEFAULT 'vigente',
    vigente         BOOLEAN       NOT NULL DEFAULT TRUE,
    fuente_origen   fuente_emo    NOT NULL DEFAULT 'manual',
    ref_externa_id  VARCHAR(100),
    staging_id      UUID          REFERENCES emos_staging(id) ON DELETE SET NULL,
    registrado_por  UUID          REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ── 3.12 AUSENCIAS ────────────────────────────────────────────────────────────
CREATE TABLE ausencias (
    id          UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    personal_id UUID            NOT NULL REFERENCES personal(id) ON DELETE CASCADE,
    tipo        tipo_ausencia   NOT NULL,
    fecha_inicio DATE           NOT NULL,
    fecha_fin    DATE           NOT NULL,
    motivo       TEXT,
    estado       estado_ausencia NOT NULL DEFAULT 'pendiente',
    aprobado_por UUID           REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at   TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    CHECK (fecha_fin >= fecha_inicio)
);

-- ── 3.13 TIPOS_EQUIPO ─────────────────────────────────────────────────────────
CREATE TABLE tipos_equipo (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre      VARCHAR(100) NOT NULL UNIQUE,
    descripcion TEXT,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 3.14 SEDES_MINERAS ────────────────────────────────────────────────────────
CREATE TABLE sedes_mineras (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre          VARCHAR(200) NOT NULL UNIQUE,
    ubicacion       VARCHAR(300),
    dias_traslado   SMALLINT     NOT NULL DEFAULT 0,
    dias_induccion  SMALLINT     NOT NULL DEFAULT 0,
    activa          BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 3.15 CLIENTES ─────────────────────────────────────────────────────────────
CREATE TABLE clientes (
    id           UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    razon_social VARCHAR(300) NOT NULL,
    ruc          VARCHAR(20)  UNIQUE,
    contacto     VARCHAR(150),
    email        VARCHAR(150),
    telefono     VARCHAR(30),
    activo       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 3.16 PROYECTOS ────────────────────────────────────────────────────────────
CREATE TABLE proyectos (
    id                  UUID            PRIMARY KEY DEFAULT gen_random_uuid(),
    codigo              VARCHAR(50)     UNIQUE,
    nombre              VARCHAR(300)    NOT NULL,
    cliente_id          UUID            NOT NULL REFERENCES clientes(id),
    sede_minera_id      UUID            NOT NULL REFERENCES sedes_mineras(id),
    tipo_servicio       VARCHAR(150),
    fecha_inicio        DATE            NOT NULL,
    fecha_fin           DATE            NOT NULL,
    estado              estado_proyecto NOT NULL DEFAULT 'en_planificacion',
    sustento_doc_url    VARCHAR(500),
    sustento_doc_nombre VARCHAR(255),
    alerta_facturacion  BOOLEAN         NOT NULL DEFAULT FALSE,
    creado_por          UUID            REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    CHECK (fecha_fin >= fecha_inicio)
);

-- ── 3.17 EQUIPOS ──────────────────────────────────────────────────────────────
CREATE TABLE equipos (
    id                      UUID                 PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo_equipo_id          UUID                 NOT NULL REFERENCES tipos_equipo(id),
    numero_serie            VARCHAR(100)         NOT NULL UNIQUE,
    nombre_modelo           VARCHAR(150),
    marca                   VARCHAR(100),
    estado_calibracion      estado_calibracion   NOT NULL DEFAULT 'sin_certificado',
    fecha_proxima_calibracion DATE,
    estado_operatividad     estado_operatividad  NOT NULL DEFAULT 'operativo',
    ubicacion               ubicacion_equipo     NOT NULL DEFAULT 'en_oficina',
    proyecto_asignado_id    UUID                 REFERENCES proyectos(id) ON DELETE SET NULL,
    fecha_retorno_estimada  DATE,
    activo                  BOOLEAN              NOT NULL DEFAULT TRUE,
    created_at              TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ          NOT NULL DEFAULT NOW()
);

-- ── 3.18 CERTIFICADOS_CALIBRACION ────────────────────────────────────────────
CREATE TABLE certificados_calibracion (
    id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    equipo_id         UUID         NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    numero_certificado VARCHAR(100) NOT NULL,
    laboratorio       VARCHAR(200) NOT NULL,
    fecha_emision     DATE         NOT NULL,
    fecha_vencimiento DATE         NOT NULL,
    archivo_pdf_url   VARCHAR(500) NOT NULL,
    archivo_pdf_nombre VARCHAR(255),
    vigente           BOOLEAN      NOT NULL DEFAULT TRUE,
    subido_por        UUID         REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CHECK (fecha_vencimiento >= fecha_emision)
);

-- ── 3.19 EQUIPOS_HISTORIAL_ESTADO ────────────────────────────────────────────
CREATE TABLE equipos_historial_estado (
    id                   UUID                PRIMARY KEY DEFAULT gen_random_uuid(),
    equipo_id            UUID                NOT NULL REFERENCES equipos(id) ON DELETE CASCADE,
    operatividad_anterior estado_operatividad,
    operatividad_nueva   estado_operatividad NOT NULL,
    ubicacion_anterior   ubicacion_equipo,
    ubicacion_nueva      ubicacion_equipo    NOT NULL,
    motivo               TEXT,
    registrado_por       UUID                REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ         NOT NULL DEFAULT NOW()
);

-- ── 3.20 AGENTES_MONITOREO ────────────────────────────────────────────────────
CREATE TABLE agentes_monitoreo (
    id                  UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre              VARCHAR(150)   NOT NULL UNIQUE,
    descripcion         TEXT,
    meta_puntos_por_dia NUMERIC(5,2)   NOT NULL DEFAULT 5,
    activo              BOOLEAN        NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

-- ── 3.21 PROYECTO_PERSONAL ────────────────────────────────────────────────────
CREATE TABLE proyecto_personal (
    id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    proyecto_id       UUID        NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
    personal_id       UUID        NOT NULL REFERENCES personal(id)  ON DELETE CASCADE,
    rol_en_proyecto   VARCHAR(100),
    fecha_asignacion  DATE        NOT NULL,
    fecha_desasignacion DATE,
    asignado_por      UUID        REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 3.22 PROYECTO_EQUIPOS ─────────────────────────────────────────────────────
CREATE TABLE proyecto_equipos (
    id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    proyecto_id      UUID        NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
    equipo_id        UUID        NOT NULL REFERENCES equipos(id)   ON DELETE CASCADE,
    fecha_asignacion DATE        NOT NULL,
    fecha_devolucion DATE,
    asignado_por     UUID        REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── 3.23 CRONOGRAMA_BLOQUES ───────────────────────────────────────────────────
CREATE TABLE cronograma_bloques (
    id           UUID                    PRIMARY KEY DEFAULT gen_random_uuid(),
    proyecto_id  UUID                    NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
    tipo_bloque  tipo_bloque_cronograma  NOT NULL,
    fecha_inicio DATE                    NOT NULL,
    fecha_fin    DATE                    NOT NULL,
    orden        SMALLINT                NOT NULL,
    notas        TEXT,
    created_at   TIMESTAMPTZ             NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ             NOT NULL DEFAULT NOW(),
    CHECK (fecha_fin >= fecha_inicio)
);

-- ── 3.24 CRONOGRAMA_DIAS ──────────────────────────────────────────────────────
CREATE TABLE cronograma_dias (
    id             UUID                  PRIMARY KEY DEFAULT gen_random_uuid(),
    proyecto_id    UUID                  NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
    fecha          DATE                  NOT NULL,
    tipo_dia       tipo_dia_cronograma   NOT NULL,
    notas          TEXT,
    registrado_por UUID                  REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ           NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ           NOT NULL DEFAULT NOW(),
    UNIQUE (proyecto_id, fecha, tipo_dia)
);

-- ── 3.25 PROYECTO_METAS_MONITOREO ─────────────────────────────────────────────
CREATE TABLE proyecto_metas_monitoreo (
    id                    UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    proyecto_id           UUID           NOT NULL REFERENCES proyectos(id)       ON DELETE CASCADE,
    agente_id             UUID           NOT NULL REFERENCES agentes_monitoreo(id),
    puntos_requeridos     SMALLINT       NOT NULL CHECK (puntos_requeridos >= 0),
    meta_puntos_por_dia   NUMERIC(5,2),
    dias_campo_estimados  NUMERIC(6,2),
    created_at            TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    UNIQUE (proyecto_id, agente_id)
);

-- ── 3.26 PROYECTOS_HISTORIAL ──────────────────────────────────────────────────
CREATE TABLE proyectos_historial (
    id                    UUID               PRIMARY KEY DEFAULT gen_random_uuid(),
    proyecto_id           UUID               NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
    tipo_cambio           tipo_cambio_proyecto NOT NULL,
    campo_modificado      VARCHAR(100),
    valor_anterior        TEXT,
    valor_nuevo           TEXT,
    motivo                TEXT,
    estado_anterior       VARCHAR(50),
    estado_nuevo          VARCHAR(50),
    fecha_inicio_anterior DATE,
    fecha_fin_anterior    DATE,
    registrado_por        UUID               REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at            TIMESTAMPTZ        NOT NULL DEFAULT NOW()
);

-- ── 3.27 FICHAS_MONITOREO ─────────────────────────────────────────────────────
CREATE TABLE fichas_monitoreo (
    id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    proyecto_id      UUID          NOT NULL REFERENCES proyectos(id)        ON DELETE CASCADE,
    personal_id      UUID          NOT NULL REFERENCES personal(id),
    equipo_id        UUID          NOT NULL REFERENCES equipos(id),
    agente_id        UUID          NOT NULL REFERENCES agentes_monitoreo(id),
    fecha_campo      DATE          NOT NULL,
    hora_inicio      TIME          NOT NULL,
    hora_fin         TIME          NOT NULL,
    dni_evaluado     VARCHAR(15)   NOT NULL,
    nombre_evaluado  VARCHAR(200)  NOT NULL,
    puesto_evaluado  VARCHAR(150),
    area_evaluado    VARCHAR(150),
    valor_min        NUMERIC(10,4),
    valor_max        NUMERIC(10,4),
    valor_pico       NUMERIC(10,4),
    valor_twa        NUMERIC(10,4),
    unidad           VARCHAR(30)   NOT NULL,
    limite_permisible NUMERIC(10,4),
    supera_limite    BOOLEAN       NOT NULL DEFAULT FALSE,
    punto_monitoreo  VARCHAR(200),
    estado           estado_ficha  NOT NULL DEFAULT 'borrador',
    pendiente_offline BOOLEAN      NOT NULL DEFAULT FALSE,
    notas_campo      TEXT,
    creado_por       UUID          REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    CHECK (hora_fin > hora_inicio)
);

-- ── 3.28 FICHA_ARCHIVOS_EQUIPO ────────────────────────────────────────────────
CREATE TABLE ficha_archivos_equipo (
    id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    ficha_id            UUID         NOT NULL REFERENCES fichas_monitoreo(id) ON DELETE CASCADE,
    equipo_id           UUID         NOT NULL REFERENCES equipos(id),
    archivo_url         VARCHAR(500) NOT NULL,
    archivo_nombre      VARCHAR(255) NOT NULL,
    formato             VARCHAR(50),
    extraccion_ok       BOOLEAN      NOT NULL DEFAULT FALSE,
    valor_min_extraido  NUMERIC(10,4),
    valor_max_extraido  NUMERIC(10,4),
    valor_twa_extraido  NUMERIC(10,4),
    grafica_url         VARCHAR(500),
    alerta_limite       BOOLEAN      NOT NULL DEFAULT FALSE,
    error_extraccion    TEXT,
    subido_por          UUID         REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 3.29 FICHA_FOTOS ──────────────────────────────────────────────────────────
CREATE TABLE ficha_fotos (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    ficha_id        UUID         NOT NULL REFERENCES fichas_monitoreo(id) ON DELETE CASCADE,
    proyecto_id     UUID         NOT NULL REFERENCES proyectos(id),
    fecha_campo     DATE         NOT NULL,
    foto_url        VARCHAR(500) NOT NULL,
    foto_nombre     VARCHAR(255),
    orden           SMALLINT     NOT NULL DEFAULT 1,
    incluir_informe BOOLEAN      NOT NULL DEFAULT TRUE,
    subido_por      UUID         REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 3.30 FICHA_FIRMAS ─────────────────────────────────────────────────────────
CREATE TABLE ficha_firmas (
    id               UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
    ficha_id         UUID          NOT NULL REFERENCES fichas_monitoreo(id) ON DELETE CASCADE,
    rol_firmante     rol_firmante  NOT NULL,
    nombre_firmante  VARCHAR(200),
    dni_firmante     VARCHAR(15),
    firma_imagen_url VARCHAR(500),
    estado_firma     VARCHAR(20)   NOT NULL DEFAULT 'capturada'
                     CHECK (estado_firma IN ('capturada','pendiente')),
    firmado_en       TIMESTAMPTZ,
    created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    UNIQUE (ficha_id, rol_firmante)
);

-- ── 3.31 INFORMES ─────────────────────────────────────────────────────────────
CREATE TABLE informes (
    id             UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
    proyecto_id    UUID           NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
    tipo_informe   tipo_informe   NOT NULL,
    titulo         VARCHAR(300)   NOT NULL,
    periodo_inicio DATE,
    periodo_fin    DATE,
    estado         estado_informe NOT NULL DEFAULT 'borrador',
    version_actual SMALLINT       NOT NULL DEFAULT 1,
    aprobado_por   UUID           REFERENCES usuarios(id) ON DELETE SET NULL,
    aprobado_en    TIMESTAMPTZ,
    generado_por   UUID           REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at     TIMESTAMPTZ    NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

-- ── 3.32 INFORME_VERSIONES ────────────────────────────────────────────────────
CREATE TABLE informe_versiones (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    informe_id      UUID         NOT NULL REFERENCES informes(id) ON DELETE CASCADE,
    numero_version  SMALLINT     NOT NULL,
    archivo_url     VARCHAR(500) NOT NULL,
    archivo_nombre  VARCHAR(255) NOT NULL,
    formato         VARCHAR(10)  NOT NULL DEFAULT 'pdf'
                    CHECK (formato IN ('pdf','docx')),
    estado          VARCHAR(20)  NOT NULL DEFAULT 'borrador'
                    CHECK (estado IN ('borrador','aprobado')),
    notas_revision  TEXT,
    generado_por    UUID         REFERENCES usuarios(id) ON DELETE SET NULL,
    aprobado_por    UUID         REFERENCES usuarios(id) ON DELETE SET NULL,
    aprobado_en     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (informe_id, numero_version)
);

-- -----------------------------------------------------------------------------
-- 4. ÍNDICES
-- -----------------------------------------------------------------------------

-- Usuarios y sesiones
CREATE INDEX idx_usuarios_rol           ON usuarios(rol_id);
CREATE INDEX idx_usuarios_personal      ON usuarios(personal_id);
CREATE INDEX idx_sesiones_usuario       ON sesiones(usuario_id, activa);
CREATE INDEX idx_sesiones_expira        ON sesiones(expira_en) WHERE activa = TRUE;
CREATE INDEX idx_auditoria_usuario      ON auditoria_acciones(usuario_id, created_at DESC);
CREATE INDEX idx_auditoria_tabla        ON auditoria_acciones(tabla_afectada, registro_id);

-- Personal y EMOs
CREATE INDEX idx_personal_disponibilidad ON personal(disponibilidad) WHERE activo = TRUE;
CREATE INDEX idx_emos_personal          ON emos(personal_id, vigente);
CREATE INDEX idx_emos_vencimiento       ON emos(fecha_vencimiento) WHERE estado_emo != 'vencido';
CREATE INDEX idx_ausencias_personal     ON ausencias(personal_id, fecha_inicio, fecha_fin);
CREATE INDEX idx_emos_staging_estado    ON emos_staging(estado_sync) WHERE estado_sync = 'pendiente';

-- Equipos y calibraciones
CREATE INDEX idx_equipos_estado         ON equipos(estado_operatividad, estado_calibracion) WHERE activo = TRUE;
CREATE INDEX idx_equipos_proyecto       ON equipos(proyecto_asignado_id) WHERE proyecto_asignado_id IS NOT NULL;
CREATE INDEX idx_calibracion_equipo     ON certificados_calibracion(equipo_id, vigente);
CREATE INDEX idx_calibracion_vencimiento ON certificados_calibracion(fecha_vencimiento) WHERE vigente = TRUE;

-- Proyectos y cronograma
CREATE INDEX idx_proyectos_estado       ON proyectos(estado) WHERE estado NOT IN ('completado','cerrado');
CREATE INDEX idx_proyectos_fechas       ON proyectos(fecha_inicio, fecha_fin);
CREATE INDEX idx_cronograma_dias_proy   ON cronograma_dias(proyecto_id, tipo_dia, fecha);
CREATE INDEX idx_proy_personal_activo   ON proyecto_personal(proyecto_id, personal_id)
                                        WHERE fecha_desasignacion IS NULL;
CREATE INDEX idx_proy_equipos_activo    ON proyecto_equipos(proyecto_id, equipo_id)
                                        WHERE fecha_devolucion IS NULL;

-- Fichas e informes
CREATE INDEX idx_fichas_proyecto_fecha  ON fichas_monitoreo(proyecto_id, fecha_campo, agente_id);
CREATE INDEX idx_fichas_personal        ON fichas_monitoreo(personal_id, fecha_campo);
CREATE INDEX idx_fichas_offline         ON fichas_monitoreo(pendiente_offline) WHERE pendiente_offline = TRUE;
CREATE INDEX idx_informes_proyecto      ON informes(proyecto_id, tipo_informe, estado);

-- -----------------------------------------------------------------------------
-- 5. FUNCIONES Y TRIGGERS
-- -----------------------------------------------------------------------------

-- ── Función genérica: actualizar updated_at ───────────────────────────────────
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- Aplicar a todas las tablas con updated_at
DO $$
DECLARE
    t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'usuarios','personal','ausencias','equipos','certificados_calibracion',
        'sedes_mineras','clientes','proyectos','cronograma_bloques','cronograma_dias',
        'proyecto_metas_monitoreo','proyecto_personal','proyecto_equipos',
        'fichas_monitoreo','informes','emos'
    ] LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%s_updated_at
             BEFORE UPDATE ON %I
             FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();', t, t
        );
    END LOOP;
END;
$$;

-- ── Trigger: un solo EMO vigente por persona ───────────────────────────────────
CREATE OR REPLACE FUNCTION fn_emo_unico_vigente()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.vigente = TRUE THEN
        UPDATE emos
        SET    vigente = FALSE, updated_at = NOW()
        WHERE  personal_id = NEW.personal_id
          AND  id <> NEW.id
          AND  vigente = TRUE;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_emo_unico_vigente
AFTER INSERT OR UPDATE OF vigente ON emos
FOR EACH ROW WHEN (NEW.vigente = TRUE)
EXECUTE FUNCTION fn_emo_unico_vigente();

-- ── Trigger: calcular estado_emo automáticamente ──────────────────────────────
CREATE OR REPLACE FUNCTION fn_calcular_estado_emo()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.estado_emo = CASE
        WHEN NEW.fecha_vencimiento < CURRENT_DATE              THEN 'vencido'::estado_emo
        WHEN NEW.fecha_vencimiento <= CURRENT_DATE + INTERVAL '30 days' THEN 'por_vencer'::estado_emo
        ELSE 'vigente'::estado_emo
    END;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_calcular_estado_emo
BEFORE INSERT OR UPDATE OF fecha_vencimiento ON emos
FOR EACH ROW EXECUTE FUNCTION fn_calcular_estado_emo();

-- ── Trigger: actualizar estado_calibracion en equipos ─────────────────────────
CREATE OR REPLACE FUNCTION fn_sync_calibracion_equipo()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    -- Desactivar certificados anteriores
    IF NEW.vigente = TRUE THEN
        UPDATE certificados_calibracion
        SET    vigente = FALSE, updated_at = NOW()
        WHERE  equipo_id = NEW.equipo_id
          AND  id <> NEW.id
          AND  vigente = TRUE;
    END IF;

    -- Actualizar estado en equipos
    UPDATE equipos
    SET
        estado_calibracion = CASE
            WHEN NEW.fecha_vencimiento < CURRENT_DATE              THEN 'vencida'::estado_calibracion
            WHEN NEW.fecha_vencimiento <= CURRENT_DATE + INTERVAL '30 days' THEN 'por_vencer'::estado_calibracion
            ELSE 'vigente'::estado_calibracion
        END,
        fecha_proxima_calibracion = NEW.fecha_vencimiento,
        updated_at = NOW()
    WHERE id = NEW.equipo_id;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_calibracion_equipo
AFTER INSERT OR UPDATE ON certificados_calibracion
FOR EACH ROW WHEN (NEW.vigente = TRUE)
EXECUTE FUNCTION fn_sync_calibracion_equipo();

-- ── Trigger: ubicación del equipo al asignarlo a proyecto ─────────────────────
CREATE OR REPLACE FUNCTION fn_sync_ubicacion_equipo()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.fecha_devolucion IS NULL) THEN
        UPDATE equipos
        SET    ubicacion             = 'asignado_proyecto',
               proyecto_asignado_id = NEW.proyecto_id,
               updated_at           = NOW()
        WHERE  id = NEW.equipo_id;
    ELSIF TG_OP = 'UPDATE' AND NEW.fecha_devolucion IS NOT NULL THEN
        UPDATE equipos
        SET    ubicacion             = 'en_oficina',
               proyecto_asignado_id = NULL,
               updated_at           = NOW()
        WHERE  id = NEW.equipo_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_ubicacion_equipo
AFTER INSERT OR UPDATE OF fecha_devolucion ON proyecto_equipos
FOR EACH ROW EXECUTE FUNCTION fn_sync_ubicacion_equipo();

-- ── Trigger: disponibilidad del personal al asignarlo/desasignarlo ─────────────
CREATE OR REPLACE FUNCTION fn_sync_disponibilidad_personal()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.fecha_desasignacion IS NULL) THEN
        UPDATE personal
        SET    disponibilidad = 'asignado', updated_at = NOW()
        WHERE  id = NEW.personal_id;
    ELSIF TG_OP = 'UPDATE' AND NEW.fecha_desasignacion IS NOT NULL THEN
        UPDATE personal
        SET    disponibilidad = 'disponible', updated_at = NOW()
        WHERE  id = NEW.personal_id
          AND  NOT EXISTS (
              SELECT 1 FROM proyecto_personal
              WHERE  personal_id = NEW.personal_id
                AND  id <> NEW.id
                AND  fecha_desasignacion IS NULL
          );
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_sync_disponibilidad_personal
AFTER INSERT OR UPDATE OF fecha_desasignacion ON proyecto_personal
FOR EACH ROW EXECUTE FUNCTION fn_sync_disponibilidad_personal();

-- ── Trigger: alerta facturación en proyectos ──────────────────────────────────
CREATE OR REPLACE FUNCTION fn_alerta_facturacion()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    -- Alerta si fecha_fin supera el 7 de diciembre del mismo año
    NEW.alerta_facturacion = NEW.fecha_fin > (DATE_TRUNC('year', NEW.fecha_fin) + INTERVAL '11 months 6 days')::DATE;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_alerta_facturacion
BEFORE INSERT OR UPDATE OF fecha_fin ON proyectos
FOR EACH ROW EXECUTE FUNCTION fn_alerta_facturacion();

-- ── Trigger: calcular dias_campo_estimados en metas ───────────────────────────
CREATE OR REPLACE FUNCTION fn_calcular_dias_campo()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    meta NUMERIC(5,2);
BEGIN
    meta = COALESCE(NEW.meta_puntos_por_dia, (
        SELECT meta_puntos_por_dia FROM agentes_monitoreo WHERE id = NEW.agente_id
    ));
    IF meta > 0 THEN
        NEW.dias_campo_estimados = ROUND(NEW.puntos_requeridos::NUMERIC / meta, 2);
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_calcular_dias_campo
BEFORE INSERT OR UPDATE OF puntos_requeridos, meta_puntos_por_dia ON proyecto_metas_monitoreo
FOR EACH ROW EXECUTE FUNCTION fn_calcular_dias_campo();

-- ── Trigger: seguridad — bloqueo por intentos fallidos ───────────────────────
CREATE OR REPLACE FUNCTION fn_bloqueo_login_fallido()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    -- Si supera 5 intentos fallidos, bloquear por 30 minutos
    IF NEW.intentos_fallidos >= 5 AND OLD.intentos_fallidos < 5 THEN
        NEW.bloqueado_hasta = NOW() + INTERVAL '30 minutes';
    END IF;
    -- Limpiar bloqueo si se resetea el contador
    IF NEW.intentos_fallidos = 0 THEN
        NEW.bloqueado_hasta = NULL;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_bloqueo_login_fallido
BEFORE UPDATE OF intentos_fallidos ON usuarios
FOR EACH ROW EXECUTE FUNCTION fn_bloqueo_login_fallido();

-- ── Trigger: auditoria_acciones — protección APPEND-ONLY ─────────────────────
CREATE OR REPLACE FUNCTION fn_proteger_auditoria()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'La tabla auditoria_acciones es inmutable. No se permiten UPDATE ni DELETE.';
END;
$$;

CREATE TRIGGER trg_proteger_auditoria
BEFORE UPDATE OR DELETE ON auditoria_acciones
FOR EACH ROW EXECUTE FUNCTION fn_proteger_auditoria();

-- -----------------------------------------------------------------------------
-- 6. DATOS SEMILLA
-- -----------------------------------------------------------------------------

-- ── 6.01 Roles del sistema ────────────────────────────────────────────────────
INSERT INTO roles (id, nombre, etiqueta, descripcion) VALUES
  (gen_random_uuid(), 'administrador',    'Administrador',       'Acceso total al sistema. Gestión de usuarios, roles y configuración.'),
  (gen_random_uuid(), 'lider_proyecto',   'Líder de Proyecto',   'Gestión de proyectos, cronograma, asignación de recursos y aprobación de informes.'),
  (gen_random_uuid(), 'monitorista',      'Monitorista de Campo','Completar fichas digitales, adjuntar fotos y firmas en campo.'),
  (gen_random_uuid(), 'gabinete',         'Analista de Gabinete','Generación y validación de informes técnicos. Lectura de fichas de campo.'),
  (gen_random_uuid(), 'soporte_tecnico',  'Soporte Técnico',     'Carga y gestión de certificados de calibración de equipos.'),
  (gen_random_uuid(), 'solo_lectura',     'Solo Lectura',        'Visualización de información sin capacidad de escritura.');

-- ── 6.02 Permisos del sistema ─────────────────────────────────────────────────
INSERT INTO permisos (modulo, accion, descripcion) VALUES
  -- Usuarios
  ('usuarios',     'ver',          'Ver listado y detalle de usuarios'),
  ('usuarios',     'crear',        'Crear nuevos usuarios'),
  ('usuarios',     'editar',       'Editar datos de usuarios existentes'),
  ('usuarios',     'desactivar',   'Activar o desactivar cuentas de usuario'),
  ('roles',        'gestionar',    'Crear, editar y asignar roles y permisos'),
  -- Personal y EMOs
  ('personal',     'ver',          'Ver listado y perfil del personal'),
  ('personal',     'crear',        'Registrar nuevo personal'),
  ('personal',     'editar',       'Editar datos del personal'),
  ('emos',         'ver',          'Ver EMOs y aptitud del personal'),
  ('emos',         'sincronizar',  'Ejecutar sincronización con sistema externo de EMOs'),
  ('ausencias',    'ver',          'Ver ausencias y permisos del personal'),
  ('ausencias',    'registrar',    'Registrar ausencias y permisos'),
  ('ausencias',    'aprobar',      'Aprobar o rechazar ausencias y permisos'),
  -- Equipos
  ('equipos',      'ver',          'Ver estado y ubicación de equipos'),
  ('equipos',      'crear',        'Registrar nuevos equipos'),
  ('equipos',      'editar',       'Editar información de equipos'),
  ('equipos',      'calibracion_cargar', 'Cargar certificados de calibración'),
  -- Proyectos y cronograma
  ('proyectos',    'ver',          'Ver cronograma y detalle de proyectos'),
  ('proyectos',    'crear',        'Crear nuevos proyectos en el cronograma'),
  ('proyectos',    'editar',       'Editar información y fechas de proyectos'),
  ('proyectos',    'asignar_recursos', 'Asignar equipos y personal a proyectos'),
  ('proyectos',    'reprogramar',  'Cambiar estado y reprogramar fechas de proyectos'),
  ('cronograma',   'registrar_dias','Registrar días de campo, traslado, inducción, gabinete y descanso'),
  -- Campo e informes
  ('campo',        'fichas_completar', 'Completar fichas digitales de monitoreo en campo'),
  ('campo',        'fichas_ver',   'Ver fichas digitales completadas'),
  ('campo',        'fotos_adjuntar','Adjuntar fotografías a fichas de monitoreo'),
  ('campo',        'firmas_capturar','Capturar firmas digitales en fichas'),
  ('campo',        'data_cargar',  'Cargar archivos de data descargada del equipo'),
  ('informes',     'ver',          'Ver informes y reportes generados'),
  ('informes',     'generar',      'Generar informes técnicos y reportes mensuales'),
  ('informes',     'aprobar',      'Validar y aprobar informes para entrega al cliente'),
  ('informes',     'exportar',     'Descargar informes en PDF o Excel');

-- ── 6.03 Asignación de permisos a roles ──────────────────────────────────────
-- Administrador: todos los permisos
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id
FROM roles r CROSS JOIN permisos p
WHERE r.nombre = 'administrador';

-- Líder de Proyecto
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id FROM roles r JOIN permisos p
ON (p.modulo, p.accion) IN (
    ('personal','ver'),('emos','ver'),('ausencias','ver'),('ausencias','aprobar'),
    ('equipos','ver'),
    ('proyectos','ver'),('proyectos','crear'),('proyectos','editar'),
    ('proyectos','asignar_recursos'),('proyectos','reprogramar'),
    ('cronograma','registrar_dias'),
    ('campo','fichas_ver'),
    ('informes','ver'),('informes','generar'),('informes','aprobar'),('informes','exportar')
)
WHERE r.nombre = 'lider_proyecto';

-- Monitorista
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id FROM roles r JOIN permisos p
ON (p.modulo, p.accion) IN (
    ('proyectos','ver'),
    ('equipos','ver'),
    ('campo','fichas_completar'),('campo','fichas_ver'),
    ('campo','fotos_adjuntar'),('campo','firmas_capturar'),('campo','data_cargar')
)
WHERE r.nombre = 'monitorista';

-- Analista de Gabinete
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id FROM roles r JOIN permisos p
ON (p.modulo, p.accion) IN (
    ('personal','ver'),('emos','ver'),
    ('proyectos','ver'),
    ('equipos','ver'),
    ('campo','fichas_ver'),
    ('informes','ver'),('informes','generar'),('informes','exportar')
)
WHERE r.nombre = 'gabinete';

-- Soporte Técnico
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id FROM roles r JOIN permisos p
ON (p.modulo, p.accion) IN (
    ('equipos','ver'),('equipos','crear'),('equipos','editar'),('equipos','calibracion_cargar'),
    ('proyectos','ver')
)
WHERE r.nombre = 'soporte_tecnico';

-- Solo Lectura
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id FROM roles r JOIN permisos p
ON p.accion = 'ver'
WHERE r.nombre = 'solo_lectura';

-- ── 6.04 Agentes de monitoreo (17 agentes de higiene ocupacional) ─────────────
INSERT INTO agentes_monitoreo (nombre, meta_puntos_por_dia) VALUES
  ('Ruido Ocupacional',              5),
  ('Ruido de Impacto',               5),
  ('Vibración Cuerpo Completo',      4),
  ('Vibración Mano-Brazo',           4),
  ('Polvo Respirable (Sílice)',      5),
  ('Polvo Inhalable Total',          5),
  ('Humos Metálicos',                4),
  ('Gases y Vapores',                4),
  ('Iluminación',                    6),
  ('Temperatura (WBGT)',             5),
  ('Radiación UV Natural',           5),
  ('Radiación UV Artificial',        5),
  ('Radiación Infrarroja',           4),
  ('Campos Electromagnéticos',       4),
  ('Agentes Biológicos',             3),
  ('Ergonomía - Carga Física',       3),
  ('Estrés Térmico por Calor',       4);

-- ── 6.05 Usuario administrador inicial ───────────────────────────────────────
-- IMPORTANTE: cambiar password_hash antes de producción
-- Hash de ejemplo: 'Admin.Sigma2026!' con bcrypt cost=12
INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash)
SELECT r.id,
       'Administrador',
       'Sistema',
       'admin@sigma.ceneris.pe',
       '$2b$12$PLACEHOLDER_CHANGE_BEFORE_PRODUCTION_HASH_HERE_XXXXX'
FROM roles r WHERE r.nombre = 'administrador';

-- =============================================================================
--  FIN DEL ESQUEMA SIGMA v1.4
--  Tablas totales: 32
--  ENUMs: 17
--  Triggers: 11
--  Índices: 20
-- =============================================================================
