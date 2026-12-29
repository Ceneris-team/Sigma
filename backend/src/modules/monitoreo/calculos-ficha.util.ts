import { BadRequestException, NotFoundException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../db/schema';
import { programaIdParaNuevo } from '../../common/programa-contexto';
import {
  compilarCalculos,
  validarFormulas,
} from '../agentes/calculos/motor-calculos';

interface FichaParaCalculo {
  fichaId?: string;
  agenteId: string;
  proyectoId: string;
  datosAgente: Record<string, unknown>;
}

function registro(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

/** Adaptación explícita de los campos de los formularios existentes. Nunca interpreta unidades. */
export function entradasCalculoFicha(datos: Record<string, unknown>) {
  const adaptados = { ...datos };
  const aeq = registro(datos.aeq);
  const coef = registro(datos.coeficienteFrecuencia);
  const coefAnterior = registro(coef.serie1);
  for (const eje of ['X', 'Y', 'Z']) {
    adaptados[`aeqEje${eje}`] ??= aeq[`eje${eje}`];
    adaptados[`coefEje${eje}`] ??=
      coef[`eje${eje}`] ?? coefAnterior[`eje${eje}`];
  }
  for (const campo of ['flujoPre', 'flujoPost']) {
    const flujo = registro(datos[campo]);
    const lecturas = ['f1', 'f2', 'f3']
      .map((k) => flujo[k])
      .filter(
        (v) =>
          v !== undefined && v !== null && v !== '' && v !== '—' && v !== '-',
      );
    if (
      lecturas.length &&
      lecturas.every(
        (v) =>
          typeof v === 'number' ||
          (typeof v === 'string' && /^\d+(?:[.,]\d+)?$/.test(v.trim())),
      )
    ) {
      const numeros = lecturas.map((v) => Number(String(v).replace(',', '.')));
      // Misma precisión de los promedios actuales del formulario químico.
      adaptados[campo] = Number(
        (numeros.reduce((a, b) => a + b, 0) / numeros.length).toFixed(3),
      );
    } else if (!lecturas.length && typeof datos[campo] === 'object') {
      // Borrador sin lecturas: el cálculo queda pendiente, no es un dato inválido.
      delete adaptados[campo];
    }
  }
  const aliases: Record<string, string[]> = {
    nivelEquivalente: ['lpAeqT'],
    tiempoExposicionHoras: [
      'tiempoExposicion',
      'periodoEvaluacion',
      'tiempoExpDiaria',
      'tiempoUsoDia',
    ],
    aceleracionX: ['aeqEjeX'],
    aceleracionY: ['aeqEjeY'],
    aceleracionZ: ['aeqEjeZ'],
    tiempoMuestreoMin: ['tiempoMuestreo'],
  };
  for (const [destino, opciones] of Object.entries(aliases)) {
    if (adaptados[destino] !== undefined) continue;
    const fuente = opciones.find(
      (k) =>
        adaptados[k] !== undefined &&
        adaptados[k] !== null &&
        adaptados[k] !== '',
    );
    if (fuente) adaptados[destino] = adaptados[fuente];
  }
  return adaptados;
}

/**
 * Las ediciones usan el snapshot de la ficha. Para altas, el trigger de HU-26
 * vuelve a comprobar agenteVersionId: una publicación concurrente rechaza el
 * INSERT en vez de guardar resultados de una definición distinta.
 */
export async function prepararCalculosFicha(
  db: PostgresJsDatabase<typeof schema>,
  dto: FichaParaCalculo,
): Promise<{ datosAgente: Record<string, unknown>; agenteVersionId: string }> {
  const tenant = programaIdParaNuevo();
  const [fila] = dto.fichaId
    ? await db.execute(sql`SELECT agente_definicion AS definicion, agente_version_id AS id
        FROM fichas_monitoreo WHERE id=${dto.fichaId} AND tenant_id=${tenant}
        AND agente_id=${dto.agenteId} AND proyecto_id=${dto.proyectoId}`)
    : await db.execute(sql`SELECT v.definicion, v.id FROM agente_definicion_versiones v
        JOIN agentes_monitoreo a ON a.id=v.agente_id AND a.tenant_id=v.tenant_id
        WHERE v.agente_id=${dto.agenteId} AND v.tenant_id=${tenant} AND v.programa_id=${tenant}
        AND EXISTS(SELECT 1 FROM proyectos p WHERE p.id=${dto.proyectoId} AND p.programa_id=${tenant})
        ORDER BY v.version DESC LIMIT 1`);
  if (
    !fila ||
    typeof fila.id !== 'string' ||
    !fila.definicion ||
    typeof fila.definicion !== 'object'
  ) {
    throw new NotFoundException(
      'Ficha o definición de agente no encontrada en este espacio.',
    );
  }
  const definicion = fila.definicion as Record<string, unknown>;
  const datosAgente = { ...dto.datosAgente };
  delete datosAgente.calculosVersionados;
  // No atribuir fórmulas nuevas a fichas históricas que nunca las registraron.
  if (!Object.hasOwn(definicion, 'calculos'))
    return { datosAgente, agenteVersionId: fila.id };
  try {
    const formulas = validarFormulas(definicion.calculos);
    const entradas = entradasCalculoFicha(datosAgente);
    for (const campo of new Set(
      formulas.flatMap((f) => Object.keys(f.variables)),
    )) {
      const v = entradas[campo];
      if (
        typeof v === 'string' &&
        /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i.test(v.trim())
      ) {
        entradas[campo] = Number(v);
      }
    }
    const calculado = compilarCalculos(formulas).evaluar(entradas);
    for (const f of formulas) {
      delete datosAgente[f.destino];
      if (Object.hasOwn(calculado.resultados, f.destino))
        datosAgente[f.destino] = calculado.resultados[f.destino].valor;
    }
    if (Object.keys(registro(datosAgente.aeq)).length) {
      const aeq8 = { ...registro(datosAgente.aeq8) };
      for (const eje of ['X', 'Y', 'Z']) {
        const destino = `aeq8Eje${eje}`;
        if (formulas.some((f) => f.destino === destino)) {
          delete aeq8[`eje${eje}`];
          if (Object.hasOwn(calculado.resultados, destino))
            aeq8[`eje${eje}`] = calculado.resultados[destino].valor;
        }
      }
      datosAgente.aeq8 = aeq8;
    }
    datosAgente.calculosVersionados = {
      motor: 'declarativo-v1',
      agenteVersionId: fila.id,
      resultados: calculado.resultados,
      pendientes: calculado.pendientes,
    };
    return { datosAgente, agenteVersionId: fila.id };
  } catch (error) {
    throw new BadRequestException(
      error instanceof Error
        ? error.message
        : 'No se pudieron calcular los resultados de la ficha.',
    );
  }
}
