-- =============================================================================
--  SIGMA — Migración Sprint 2
--  Archivo: 0002_sprint2_hu04_hu15.sql
--  Versión esquema: 1.4 → 1.5
--  Cubre: HU-04, HU-04b, HU-05, HU-08, HU-09, HU-10, HU-11,
--          HU-13, HU-15, HU-44, HU-45, HU-46
--  Fecha: 2026-05-14
-- =============================================================================
-- Orden de ejecución:
--   1. Nuevos ENUMs
--   2. ALTER de ENUMs existentes
--   3. ALTER de tablas existentes
--   4. Nuevas tablas
--   5. Nuevos índices
--   6. Nuevos triggers / funciones
--   7. Nuevos permisos semilla
-- =============================================================================

-- -----------------------------------------------------------------------------
-- PRE-TRANSACCIÓN: ALTER TYPE ADD VALUE debe estar fuera de BEGIN/COMMIT
-- (los valores nuevos de enum no son visibles hasta que se hace COMMIT,
--  y no se pueden usar en la misma transacción donde se crean)
-- -----------------------------------------------------------------------------

-- HU-46: ampliar estado_ausencia con los nuevos pasos del flujo
ALTER TYPE estado_ausencia ADD VALUE IF NOT EXISTS 'aprobado_lider';
ALTER TYPE estado_ausencia ADD VALUE IF NOT EXISTS 'pendiente_rrhh';

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. NUEVOS TIPOS ENUM
-- -----------------------------------------------------------------------------

-- HU-04: estado al devolver un equipo
CREATE TYPE estado_devolucion_equipo AS ENUM (
    'devuelto_operativo',
    'devuelto_con_observaciones'
);

-- HU-08: estado de una habilitación de personal por sede
CREATE TYPE estado_habilitacion AS ENUM (
    'vigente',
    'por_vencer',
    'vencida',
    'sin_documento'
);

-- HU-05 / HU-11: tipo de alerta de vencimiento
CREATE TYPE tipo_alerta_vencimiento AS ENUM (
    '30_dias',
    '15_dias',
    'vencida'
);

-- HU-10 / HU-44 / HU-45 / HU-46: fuente de origen de la ausencia
CREATE TYPE fuente_ausencia AS ENUM (
    'manual',
    'sync_rrhh'
);

-- -----------------------------------------------------------------------------
-- 2. ALTER DE TABLAS EXISTENTES
-- -----------------------------------------------------------------------------

-- ── 3a. proyecto_equipos — HU-04 ─────────────────────────────────────────────
-- Registrar estado de devolución, observaciones y quién cerró la asignación

ALTER TABLE proyecto_equipos
    ADD COLUMN IF NOT EXISTS estado_devolucion       estado_devolucion_equipo,
    ADD COLUMN IF NOT EXISTS observacion_devolucion  VARCHAR(500),
    ADD COLUMN IF NOT EXISTS registrado_devolucion_por UUID
        REFERENCES usuarios(id) ON DELETE SET NULL;

-- Restricción: observacion solo tiene sentido cuando estado = 'devuelto_con_observaciones'
-- Se valida en la capa de servicio (NestJS), no con CHECK para mantener flexibilidad.

COMMENT ON COLUMN proyecto_equipos.estado_devolucion IS
    'HU-04: Estado al devolver el equipo. NULL mientras esté asignado.';
COMMENT ON COLUMN proyecto_equipos.observacion_devolucion IS
    'HU-04: Texto libre (máx 500 chars) solo cuando estado = devuelto_con_observaciones.';
COMMENT ON COLUMN proyecto_equipos.registrado_devolucion_por IS
    'HU-04: Usuario (Soporte Técnico) que registró la devolución.';

-- ── 3b. ausencias — HU-10 / HU-44 / HU-45 / HU-46 ───────────────────────────

ALTER TABLE ausencias
    -- HU-44 / HU-46: quién solicitó y quién validó en cada paso
    ADD COLUMN IF NOT EXISTS solicitado_por   UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS validado_lider_por UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS validado_lider_en  TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS aprobado_rrhh_por  UUID REFERENCES usuarios(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS aprobado_rrhh_en   TIMESTAMPTZ,
    -- HU-46: motivo obligatorio al rechazar
    ADD COLUMN IF NOT EXISTS motivo_rechazo     TEXT,
    -- HU-45: documento de respaldo (certificado médico, captura, foto)
    ADD COLUMN IF NOT EXISTS documento_respaldo_url    VARCHAR(500),
    ADD COLUMN IF NOT EXISTS documento_respaldo_nombre VARCHAR(255),
    -- HU-10: distinguir si vino de sync con la app de RRHH o ingreso manual
    ADD COLUMN IF NOT EXISTS fuente             fuente_ausencia NOT NULL DEFAULT 'manual';

-- La columna aprobado_por existente en v1.4 se mantiene por compatibilidad
-- (usarla para el paso final de RRHH hasta que se migre el frontend)

COMMENT ON COLUMN ausencias.solicitado_por IS
    'HU-46: Trabajador que inició la solicitud desde la app móvil.';
COMMENT ON COLUMN ausencias.validado_lider_por IS
    'HU-46: Líder de Proyecto que dio validación técnica (paso 2).';
COMMENT ON COLUMN ausencias.aprobado_rrhh_por IS
    'HU-46: Personal de RRHH que dio aprobación administrativa (paso 3).';
COMMENT ON COLUMN ausencias.motivo_rechazo IS
    'HU-46: Obligatorio cuando estado = rechazada. Notificado al trabajador.';
COMMENT ON COLUMN ausencias.documento_respaldo_url IS
    'HU-45: URL del certificado médico, captura u otro respaldo de ausencia por salud.';
COMMENT ON COLUMN ausencias.fuente IS
    'HU-10: Origen del registro — manual (Líder) o sync_rrhh (app móvil de RRHH).';

-- ── 3c. personal — HU-44 ─────────────────────────────────────────────────────
-- Saldo de días de vacaciones disponibles en el año

ALTER TABLE personal
    ADD COLUMN IF NOT EXISTS saldo_vacaciones NUMERIC(5,1) NOT NULL DEFAULT 0;

COMMENT ON COLUMN personal.saldo_vacaciones IS
    'HU-44: Días de vacaciones disponibles en el año. Actualizable por RRHH.';

-- -----------------------------------------------------------------------------
-- 4. NUEVAS TABLAS
-- -----------------------------------------------------------------------------

-- ── 4.01 tipos_habilitacion — HU-08 ──────────────────────────────────────────
-- Catálogo de documentos/habilitaciones requeridos por cada sede minera

CREATE TABLE tipos_habilitacion (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    sede_minera_id  UUID         NOT NULL REFERENCES sedes_mineras(id) ON DELETE CASCADE,
    nombre          VARCHAR(200) NOT NULL,
    descripcion     TEXT,
    dias_validez    SMALLINT,           -- NULL = no vence (ej. inducción única)
    obligatorio     BOOLEAN      NOT NULL DEFAULT TRUE,
    activo          BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (sede_minera_id, nombre)
);

COMMENT ON TABLE tipos_habilitacion IS
    'HU-08: Catálogo de documentos/habilitaciones requeridos por cada sede minera.';

-- ── 4.02 personal_habilitaciones — HU-08 ─────────────────────────────────────
-- Registro de habilitaciones de cada persona por sede, con historial

CREATE TABLE personal_habilitaciones (
    id                   UUID                 PRIMARY KEY DEFAULT gen_random_uuid(),
    personal_id          UUID                 NOT NULL REFERENCES personal(id) ON DELETE CASCADE,
    tipo_habilitacion_id UUID                 NOT NULL REFERENCES tipos_habilitacion(id) ON DELETE CASCADE,
    fecha_emision        DATE                 NOT NULL,
    fecha_vencimiento    DATE,               -- NULL si no vence
    estado               estado_habilitacion  NOT NULL DEFAULT 'sin_documento',
    archivo_pdf_url      VARCHAR(500),
    archivo_pdf_nombre   VARCHAR(255),
    vigente              BOOLEAN              NOT NULL DEFAULT TRUE,
    registrado_por       UUID                 REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at           TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    updated_at           TIMESTAMPTZ          NOT NULL DEFAULT NOW(),
    CHECK (fecha_vencimiento IS NULL OR fecha_vencimiento >= fecha_emision)
);

COMMENT ON TABLE personal_habilitaciones IS
    'HU-08: Habilitaciones vigentes e historial por persona/sede. Un registro por versión de documento.';

-- ── 4.03 jornadas_campo — HU-09 ──────────────────────────────────────────────
-- Días de campo trabajados por monitorista, base para calcular descanso acumulado

CREATE TABLE jornadas_campo (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    personal_id     UUID         NOT NULL REFERENCES personal(id) ON DELETE CASCADE,
    proyecto_id     UUID         NOT NULL REFERENCES proyectos(id) ON DELETE CASCADE,
    fecha           DATE         NOT NULL,
    horas_jornada   SMALLINT     NOT NULL DEFAULT 12
                    CHECK (horas_jornada IN (8, 10, 12)),
    genera_descanso BOOLEAN      NOT NULL DEFAULT TRUE,
                    -- FALSE para días de traslado o gabinete
    registrado_por  UUID         REFERENCES usuarios(id) ON DELETE SET NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (personal_id, fecha)  -- un monitorista no puede tener 2 jornadas el mismo día
);

COMMENT ON TABLE jornadas_campo IS
    'HU-09: Días de campo por monitorista. El trigger fn_acumular_descanso actualiza personal.dias_descanso_acumulados.';

-- ── 4.04 ajustes_descanso — HU-09 ────────────────────────────────────────────
-- Ajustes manuales al saldo de descanso acumulado, con auditoría obligatoria

CREATE TABLE ajustes_descanso (
    id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    personal_id     UUID         NOT NULL REFERENCES personal(id) ON DELETE CASCADE,
    dias_ajuste     NUMERIC(5,1) NOT NULL,   -- positivo = añade, negativo = descuenta
    motivo          TEXT         NOT NULL,   -- obligatorio
    registrado_por  UUID         NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE ajustes_descanso IS
    'HU-09: Ajustes manuales al saldo de descanso. Cada registro es inmutable (evidencia de auditoría).';

-- ── 4.05 alertas_vencimiento — HU-05 / HU-11 ─────────────────────────────────
-- Registro de alertas enviadas para evitar duplicados en el mismo período

CREATE TABLE alertas_vencimiento (
    id              UUID                    PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo_entidad    VARCHAR(30)             NOT NULL
                    CHECK (tipo_entidad IN ('equipo_calibracion', 'personal_emo', 'personal_habilitacion')),
    entidad_id      UUID                    NOT NULL,   -- id del equipo o del personal
    tipo_alerta     tipo_alerta_vencimiento NOT NULL,
    enviada_en      TIMESTAMPTZ             NOT NULL DEFAULT NOW(),
    email_destino   VARCHAR(150)            NOT NULL,
    leida           BOOLEAN                 NOT NULL DEFAULT FALSE,
    leida_en        TIMESTAMPTZ
);

COMMENT ON TABLE alertas_vencimiento IS
    'HU-05 / HU-11: Log de alertas enviadas por vencimiento de calibración o EMO. Previene duplicados.';

-- -----------------------------------------------------------------------------
-- 5. NUEVOS ÍNDICES
-- -----------------------------------------------------------------------------

-- proyecto_equipos: búsqueda de devoluciones con observaciones (HU-04b)
CREATE INDEX IF NOT EXISTS idx_proy_eq_devolucion
    ON proyecto_equipos (equipo_id, fecha_devolucion)
    WHERE fecha_devolucion IS NOT NULL;

-- personal_habilitaciones: vigentes por persona (HU-08)
CREATE INDEX IF NOT EXISTS idx_hab_personal_vigente
    ON personal_habilitaciones (personal_id, vigente)
    WHERE vigente = TRUE;

-- personal_habilitaciones: por sede (a través de tipo_habilitacion)
CREATE INDEX IF NOT EXISTS idx_hab_tipo
    ON personal_habilitaciones (tipo_habilitacion_id, estado);

-- jornadas_campo: días de campo por proyecto y personal (HU-09)
CREATE INDEX IF NOT EXISTS idx_jornadas_proyecto
    ON jornadas_campo (proyecto_id, personal_id, fecha);

CREATE INDEX IF NOT EXISTS idx_jornadas_personal
    ON jornadas_campo (personal_id, fecha DESC)
    WHERE genera_descanso = TRUE;

-- ausencias: flujo de aprobación pendiente (HU-46)
CREATE INDEX IF NOT EXISTS idx_ausencias_estado
    ON ausencias (estado, personal_id)
    WHERE estado IN ('pendiente', 'aprobado_lider', 'pendiente_rrhh');

-- alertas: no reenviar la misma alerta en el mismo día (HU-05 / HU-11)
-- NOTA: DATE_TRUNC sobre TIMESTAMPTZ no es IMMUTABLE, no se puede usar en índice.
-- La unicidad diaria se valida en la capa de servicio (NestJS) antes de insertar.

-- alertas: pendientes de lectura (HU-05 / HU-11)
CREATE INDEX IF NOT EXISTS idx_alertas_no_leidas
    ON alertas_vencimiento (tipo_entidad, leida)
    WHERE leida = FALSE;

-- tipos_habilitacion: catálogo activo por sede
CREATE INDEX IF NOT EXISTS idx_tipos_hab_sede
    ON tipos_habilitacion (sede_minera_id)
    WHERE activo = TRUE;

-- -----------------------------------------------------------------------------
-- 6. NUEVAS FUNCIONES Y TRIGGERS
-- -----------------------------------------------------------------------------

-- ── Trigger: updated_at para nuevas tablas ────────────────────────────────────
DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'tipos_habilitacion', 'personal_habilitaciones'
    ] LOOP
        EXECUTE format(
            'CREATE TRIGGER trg_%s_updated_at
             BEFORE UPDATE ON %I
             FOR EACH ROW EXECUTE FUNCTION fn_set_updated_at();', t, t
        );
    END LOOP;
END;
$$;

-- ── Trigger: calcular estado_habilitacion automáticamente — HU-08 ─────────────
CREATE OR REPLACE FUNCTION fn_calcular_estado_habilitacion()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.fecha_vencimiento IS NULL THEN
        NEW.estado = 'vigente'::estado_habilitacion;
    ELSE
        NEW.estado = CASE
            WHEN NEW.fecha_vencimiento < CURRENT_DATE
                THEN 'vencida'::estado_habilitacion
            WHEN NEW.fecha_vencimiento <= CURRENT_DATE + INTERVAL '15 days'
                THEN 'por_vencer'::estado_habilitacion
            ELSE 'vigente'::estado_habilitacion
        END;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_calcular_estado_habilitacion
BEFORE INSERT OR UPDATE OF fecha_vencimiento ON personal_habilitaciones
FOR EACH ROW EXECUTE FUNCTION fn_calcular_estado_habilitacion();

-- ── Trigger: un solo documento vigente por persona/tipo — HU-08 ───────────────
CREATE OR REPLACE FUNCTION fn_habilitacion_unica_vigente()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.vigente = TRUE THEN
        UPDATE personal_habilitaciones
        SET    vigente = FALSE, updated_at = NOW()
        WHERE  personal_id          = NEW.personal_id
          AND  tipo_habilitacion_id = NEW.tipo_habilitacion_id
          AND  id                  <> NEW.id
          AND  vigente              = TRUE;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_habilitacion_unica_vigente
AFTER INSERT OR UPDATE OF vigente ON personal_habilitaciones
FOR EACH ROW WHEN (NEW.vigente = TRUE)
EXECUTE FUNCTION fn_habilitacion_unica_vigente();

-- ── Trigger: acumular días de descanso al registrar jornada — HU-09 ───────────
CREATE OR REPLACE FUNCTION fn_acumular_descanso()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' AND NEW.genera_descanso = TRUE THEN
        UPDATE personal
        SET    dias_descanso_acumulados = dias_descanso_acumulados + 0.5,
               updated_at              = NOW()
        WHERE  id = NEW.personal_id;

    ELSIF TG_OP = 'DELETE' AND OLD.genera_descanso = TRUE THEN
        UPDATE personal
        SET    dias_descanso_acumulados = GREATEST(0, dias_descanso_acumulados - 0.5),
               updated_at              = NOW()
        WHERE  id = OLD.personal_id;

    ELSIF TG_OP = 'UPDATE' THEN
        -- Si cambia genera_descanso de TRUE a FALSE: descontar
        IF OLD.genera_descanso = TRUE AND NEW.genera_descanso = FALSE THEN
            UPDATE personal
            SET    dias_descanso_acumulados = GREATEST(0, dias_descanso_acumulados - 0.5),
                   updated_at              = NOW()
            WHERE  id = NEW.personal_id;
        -- Si cambia de FALSE a TRUE: sumar
        ELSIF OLD.genera_descanso = FALSE AND NEW.genera_descanso = TRUE THEN
            UPDATE personal
            SET    dias_descanso_acumulados = dias_descanso_acumulados + 0.5,
                   updated_at              = NOW()
            WHERE  id = NEW.personal_id;
        END IF;
    END IF;

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_acumular_descanso
AFTER INSERT OR UPDATE OF genera_descanso OR DELETE ON jornadas_campo
FOR EACH ROW EXECUTE FUNCTION fn_acumular_descanso();

-- ── Trigger: aplicar ajuste manual de descanso — HU-09 ───────────────────────
CREATE OR REPLACE FUNCTION fn_aplicar_ajuste_descanso()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    UPDATE personal
    SET    dias_descanso_acumulados = GREATEST(0, dias_descanso_acumulados + NEW.dias_ajuste),
           updated_at              = NOW()
    WHERE  id = NEW.personal_id;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_aplicar_ajuste_descanso
AFTER INSERT ON ajustes_descanso
FOR EACH ROW EXECUTE FUNCTION fn_aplicar_ajuste_descanso();

-- Proteger ajustes_descanso como append-only (auditoría inmutable)
CREATE OR REPLACE FUNCTION fn_proteger_ajustes_descanso()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'ajustes_descanso es inmutable. No se permiten UPDATE ni DELETE.';
END;
$$;

CREATE TRIGGER trg_proteger_ajustes_descanso
BEFORE UPDATE OR DELETE ON ajustes_descanso
FOR EACH ROW EXECUTE FUNCTION fn_proteger_ajustes_descanso();

-- -----------------------------------------------------------------------------
-- 7. NUEVOS PERMISOS SEMILLA
-- -----------------------------------------------------------------------------

-- Permisos nuevos para habilitaciones, jornadas y flujo de aprobación
INSERT INTO permisos (modulo, accion, descripcion)
VALUES
    ('habilitaciones', 'ver',      'Ver habilitaciones del personal por sede'),
    ('habilitaciones', 'gestionar','Cargar y actualizar documentos de habilitación'),
    ('jornadas',       'ver',      'Ver jornadas de campo registradas'),
    ('jornadas',       'registrar','Registrar jornadas de campo del personal'),
    ('jornadas',       'ajustar',  'Realizar ajustes manuales de días de descanso'),
    ('ausencias',      'flujo_validar', 'Validar solicitudes de ausencia como Líder (paso 2)'),
    ('ausencias',      'flujo_aprobar', 'Aprobar solicitudes de ausencia como RRHH (paso 3)')
ON CONFLICT (modulo, accion) DO NOTHING;

-- Asignar nuevos permisos a roles correspondientes
-- Líder de Proyecto
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id FROM roles r JOIN permisos p
ON (p.modulo, p.accion) IN (
    ('habilitaciones','ver'),
    ('jornadas','ver'), ('jornadas','registrar'), ('jornadas','ajustar'),
    ('ausencias','flujo_validar')
)
WHERE r.nombre = 'lider_proyecto'
ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- Soporte Técnico
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id FROM roles r JOIN permisos p
ON (p.modulo, p.accion) IN (
    ('habilitaciones','ver'), ('habilitaciones','gestionar'),
    ('jornadas','ver')
)
WHERE r.nombre = 'soporte_tecnico'
ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- Solo Lectura (agregar 'ver' de módulos nuevos)
INSERT INTO roles_permisos (rol_id, permiso_id)
SELECT r.id, p.id FROM roles r JOIN permisos p
ON (p.modulo, p.accion) IN (
    ('habilitaciones','ver'), ('jornadas','ver')
)
WHERE r.nombre = 'solo_lectura'
ON CONFLICT (rol_id, permiso_id) DO NOTHING;

-- =============================================================================
-- FIN MIGRACIÓN 0002
-- Cambios aplicados:
--   ENUMs nuevos:       4  (estado_devolucion_equipo, estado_habilitacion,
--                           tipo_alerta_vencimiento, fuente_ausencia)
--   ENUMs extendidos:   1  (estado_ausencia: +aprobado_lider, +pendiente_rrhh)
--   Tablas nuevas:      4  (tipos_habilitacion, personal_habilitaciones,
--                           jornadas_campo, ajustes_descanso, alertas_vencimiento)
--   ALTER TABLE:        3  (proyecto_equipos, ausencias, personal)
--   Índices nuevos:     7
--   Triggers nuevos:    5
--   Permisos nuevos:    7
-- =============================================================================

COMMIT;