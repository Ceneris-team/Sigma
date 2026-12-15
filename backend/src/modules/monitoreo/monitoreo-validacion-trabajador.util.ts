import { BadRequestException, NotFoundException } from '@nestjs/common';
import { and, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { ausencias } from '../../db/schema/personal';
import { programas, proyectoPersonal, proyectos } from '../../db/schema/proyectos';
import { proyectoUsaPlantillaExcel } from '../../common/preset-programa';
import {
  filtroPersonalCompartidoCampo,
  proyectoDePersonalCompartido,
  usarPersonalDelEspacioEnCampo,
} from './personal-compartido-campo.util';

const ESTADOS_AUSENCIA_BLOQUEO = [
  'pendiente',
  'aprobado_lider',
  'pendiente_rrhh',
  'aprobada',
] as const;

export interface TrabajadorFichaCampoValidado {
  personalId: string;
  dni: string;
  nombres: string;
  apellidos: string;
  nombreCompleto: string;
}

export function normalizarDniTrabajador(dni: string): string {
  const normalizado = dni.trim();
  if (!/^\d{1,8}$/.test(normalizado)) {
    throw new BadRequestException(
      'El DNI debe ser numérico y tener como máximo 8 dígitos',
    );
  }
  return normalizado;
}

function etiquetaAusencia(tipo: string, motivo: string | null, estado: string): string {
  const label =
    tipo === 'vacaciones'
      ? 'Vacaciones'
      : tipo === 'permiso'
        ? 'Permiso'
        : tipo === 'enfermedad'
          ? 'Enfermedad'
          : tipo === 'emergencia'
            ? 'Emergencia'
            : 'Ausencia';
  const estadoLabel =
    estado === 'pendiente'
      ? 'pendiente'
      : estado === 'pendiente_rrhh'
        ? 'pendiente RRHH'
        : estado === 'aprobado_lider'
          ? 'aprobado por líder'
          : 'aprobada';
  const motivoTxt = motivo?.trim() ? `: ${motivo.trim()}` : '';
  return `${label}${motivoTxt} (${estadoLabel})`;
}

export async function obtenerAusenciaBloqueoEnFecha(
  db: PostgresJsDatabase<typeof schema>,
  personalId: string,
  fechaCampo: string,
): Promise<string | null> {
  const [row] = await db
    .select({
      tipo: ausencias.tipo,
      motivo: ausencias.motivo,
      estado: ausencias.estado,
    })
    .from(ausencias)
    .where(
      and(
        eq(ausencias.personalId, personalId),
        inArray(ausencias.estado, [...ESTADOS_AUSENCIA_BLOQUEO]),
        lte(ausencias.fechaInicio, fechaCampo),
        gte(ausencias.fechaFin, fechaCampo),
      ),
    )
    .limit(1);

  if (!row) return null;
  return etiquetaAusencia(row.tipo, row.motivo, row.estado);
}

export async function filtrarPersonalIdsSinAusenciaEnFecha(
  db: PostgresJsDatabase<typeof schema>,
  personalIds: string[],
  fechaCampo: string,
): Promise<Set<string>> {
  if (personalIds.length === 0) return new Set();

  const bloqueados = await db
    .select({ personalId: ausencias.personalId })
    .from(ausencias)
    .where(
      and(
        inArray(ausencias.personalId, personalIds),
        inArray(ausencias.estado, [...ESTADOS_AUSENCIA_BLOQUEO]),
        lte(ausencias.fechaInicio, fechaCampo),
        gte(ausencias.fechaFin, fechaCampo),
      ),
    );

  const bloqueadosSet = new Set(bloqueados.map((r) => r.personalId));
  return new Set(personalIds.filter((id) => !bloqueadosSet.has(id)));
}

export async function validarTrabajadorEvaluadoParaFichaCampo(
  db: PostgresJsDatabase<typeof schema>,
  params: {
    proyectoId: string;
    personalId?: string | null;
    dniEvaluado?: string | null;
    fechaCampo: string;
  },
): Promise<TrabajadorFichaCampoValidado> {
  const { proyectoId, fechaCampo } = params;
  if (!proyectoId?.trim()) {
    throw new BadRequestException('Seleccione un proyecto.');
  }
  if (!fechaCampo?.trim()) {
    throw new BadRequestException('La fecha de campo es obligatoria.');
  }

  const personalId = params.personalId?.trim() || null;
  let dniNorm: string | null = null;

  if (params.dniEvaluado?.trim()) {
    dniNorm = normalizarDniTrabajador(params.dniEvaluado);
  }

  if (!personalId && !dniNorm) {
    throw new BadRequestException(
      'Debe indicar el trabajador evaluado (DNI o personal asignado al proyecto).',
    );
  }

  const personalDelEspacio = usarPersonalDelEspacioEnCampo();
  if (personalDelEspacio) await proyectoDePersonalCompartido(db, proyectoId);
  const condiciones = [
    filtroPersonalCompartidoCampo() ?? eq(personal.activo, true),
  ];
  if (personalId) {
    condiciones.push(eq(personal.id, personalId));
  } else if (dniNorm) {
    condiciones.push(eq(personal.dni, dniNorm));
  }

  const [persona] = await db
    .select({
      id: personal.id,
      dni: personal.dni,
      nombres: personal.nombres,
      apellidos: personal.apellidos,
    })
    .from(personal)
    .where(and(...condiciones))
    .limit(1);

  if (!persona) {
    throw new NotFoundException('Trabajador no encontrado o inactivo.');
  }

  const personalIdValidado = persona.id;

  // SM comparte su padrón entre proyectos. Otros espacios conservan su regla de preset.
  const usaPlantillaExcel =
    personalDelEspacio || (await proyectoUsaPlantillaExcel(db, proyectoId));

  if (!usaPlantillaExcel) {
    const [asignacion] = await db
      .select({ id: proyectoPersonal.id })
      .from(proyectoPersonal)
      .where(
        and(
          eq(proyectoPersonal.proyectoId, proyectoId),
          eq(proyectoPersonal.personalId, personalIdValidado),
          isNull(proyectoPersonal.fechaDesasignacion),
        ),
      )
      .limit(1);

    if (!asignacion) {
      throw new BadRequestException(
        'El trabajador no está asignado al proyecto seleccionado.',
      );
    }
  }

  const ausencia = await obtenerAusenciaBloqueoEnFecha(
    db,
    personalIdValidado,
    fechaCampo,
  );
  if (ausencia) {
    throw new BadRequestException(
      `No se puede registrar la ficha: el trabajador tiene ${ausencia} en la fecha de campo.`,
    );
  }

  const nombreCompleto = `${persona.nombres} ${persona.apellidos}`.trim();
  return {
    personalId: personalIdValidado,
    dni: persona.dni,
    nombres: persona.nombres,
    apellidos: persona.apellidos,
    nombreCompleto,
  };
}

export async function validarTrabajadorEvaluadoSiPresente(
  db: PostgresJsDatabase<typeof schema>,
  params: {
    proyectoId: string;
    personalId?: string | null;
    dniEvaluado?: string | null;
    fechaCampo: string;
    omitir?: boolean;
  },
): Promise<TrabajadorFichaCampoValidado | null> {
  if (params.omitir) return null;
  if (!params.personalId?.trim() && !params.dniEvaluado?.trim()) {
    return null;
  }
  return validarTrabajadorEvaluadoParaFichaCampo(db, params);
}
