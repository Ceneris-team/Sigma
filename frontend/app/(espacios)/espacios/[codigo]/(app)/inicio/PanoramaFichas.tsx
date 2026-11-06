'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  IconAlertTriangle,
  IconArrowRight,
  IconChartBar,
  IconChartDonut,
  IconCircleCheck,
  IconClipboardList,
  IconClockHour4,
} from '@tabler/icons-react';
import { ApiError } from '@/lib/api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { obtenerResumenFichas, type ResumenFichas } from '@/modules/monitoreo/fichas-resumen.api';
import {
  BarrasConteo,
  COLOR,
  CurvaAcumulada,
  DonaEstados,
  Esqueleto,
  Indicador,
  Tarjeta,
  useColoresGrafico,
  type Segmento,
} from './PanoramaProyecto';

const POR_REVISAR = ['completa', 'sincronizada', 'con_incidencia', 'pendiente_oficina'];
const ALTO_MINIMO = 168;

/**
 * Resumen de las fichas para los espacios que trabajan por cadenas. No usa las
 * evaluaciones programadas de Informes: esta familia no las registra.
 */
export function PanoramaFichas() {
  const colores = useColoresGrafico();
  const [resumen, setResumen] = useState<ResumenFichas | null>(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    obtenerResumenFichas()
      .then((res) => {
        if (!cancelado) setResumen(res);
      })
      .catch((e) => {
        if (cancelado) return;
        if (e instanceof ApiError && e.status === 403) setSinPermiso(true);
        else setError(e instanceof Error ? e.message : 'Error inesperado');
      })
      .finally(() => {
        if (!cancelado) setLoading(false);
      });
    return () => {
      cancelado = true;
    };
  }, []);

  const cuenta = (...estados: string[]) =>
    resumen?.porEstado.filter((e) => estados.includes(e.estado)).reduce((acc, e) => acc + e.cantidad, 0) ?? 0;
  const aprobadas = cuenta('aprobada');
  const porRevisar = cuenta(...POR_REVISAR);
  const borradores = cuenta('borrador');
  const observadas = cuenta('observado');
  const total = aprobadas + porRevisar + borradores + observadas;

  const puntos = useMemo(
    () =>
      (resumen?.porFecha ?? []).reduce<{ fecha: string; acumulado: number }[]>(
        (acc, p) => [...acc, { fecha: p.fecha, acumulado: (acc.at(-1)?.acumulado ?? 0) + p.cantidad }],
        [],
      ),
    [resumen],
  );

  if (sinPermiso) return null;

  const segmentos: Segmento[] = [
    { nombre: 'Aprobadas', valor: aprobadas, color: COLOR.aprobado },
    { nombre: 'Por revisar', valor: porRevisar, color: colores.serie },
    { nombre: 'Observadas', valor: observadas, color: COLOR.observado },
    { nombre: 'En borrador', valor: borradores, color: colores.neutro },
  ];

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-0.5">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400 dark:text-[#3d5a72]">
          Fichas de campo
        </h2>
        <Link
          href={enEspacio('/cadenas')}
          className="flex items-center gap-1 text-[11px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:gap-1.5 transition-all"
        >
          Ver cadenas <IconArrowRight size={11} />
        </Link>
      </div>

      {loading ? (
        <Esqueleto />
      ) : error ? (
        <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/20 px-4 py-4 text-[12px] text-red-700 dark:text-red-400">
          {error}
        </div>
      ) : total === 0 || !resumen ? (
        <div className="rounded-2xl border border-dashed border-black/[0.12] dark:border-white/[0.1] px-5 py-8 text-center text-[12.5px] text-gray-500 dark:text-[#5b7a8e]">
          Aún no hay fichas registradas. Cuando el equipo registre la primera, aquí verás su avance por estado y por agente.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Indicador etiqueta="Fichas registradas" valor={total} icono={<IconClipboardList size={18} />} />
            <Indicador etiqueta="Por revisar" valor={porRevisar} icono={<IconClockHour4 size={18} />} />
            <Indicador etiqueta="Observadas" valor={observadas} icono={<IconAlertTriangle size={18} />} />
            <Indicador etiqueta="Aprobadas" valor={aprobadas} icono={<IconCircleCheck size={18} />} />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Tarjeta
              titulo="Fichas por agente"
              subtitulo={resumen.porAgente.length > 8 ? `Los 8 con más fichas de ${resumen.porAgente.length}` : 'De mayor a menor'}
              icono={<IconChartBar size={16} />}
              className="h-full"
            >
              <BarrasConteo
                filas={resumen.porAgente.map((a) => ({ nombre: a.agente, valor: a.cantidad }))}
                unidad="fichas"
                altoMinimo={ALTO_MINIMO}
              />
            </Tarjeta>
            <Tarjeta titulo="Estado de las fichas" subtitulo="Sin contar las anuladas" icono={<IconChartDonut size={16} />} className="h-full">
              <DonaEstados segmentos={segmentos} total={total} unidad="fichas" />
            </Tarjeta>
          </div>
          <CurvaAcumulada
            titulo="Fichas en el tiempo"
            subtitulo="Acumulado por fecha de campo"
            puntos={puntos}
            detalle="fichas acum."
            idRelleno="relleno-fichas"
          />
        </div>
      )}
    </section>
  );
}
