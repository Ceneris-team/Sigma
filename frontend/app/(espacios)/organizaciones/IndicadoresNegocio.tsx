'use client';

// HU-46 (SIG-596): MRR, churn y tenants activos del panel de Ceneris.
// Tres cifras de cabecera y la evolución de los últimos meses en una tabla:
// con seis filas se lee mejor que una curva. Las definiciones están en
// backend/src/modules/organizaciones/organizaciones-indicadores.logic.ts.
import styles from './IndicadoresNegocio.module.css';
import { useEffect, useState } from 'react';
import { getErrorMessage } from '@/lib/api';
import {
  etiquetaMes,
  etiquetaPlan,
  fetchIndicadores,
  formatoDinero,
  formatoPorcentaje,
  type Churn,
  type Indicadores,
} from '@/modules/organizaciones/api';

interface Props {
  /** Cambia tras cada operación del panel, para volver a pedir los indicadores. */
  version: number;
}

function Tarjeta({ titulo, valor, detalle }: { titulo: string; valor: string; detalle: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-2xl border border-white/20 p-5 text-[#f6f8fc] [overflow-wrap:anywhere]">
      <p className="w-fit rounded-2xl border border-white/20 bg-[#041922e8] px-3 py-1.5 text-[13px] font-semibold">
        {titulo}
      </p>
      <p className="mt-6 text-4xl font-bold tracking-tight tabular-nums">{valor}</p>
      <div className="mt-3 border-t border-white/20 pt-3 text-[13px] leading-5 text-[#dce7f5]">{detalle}</div>
    </div>
  );
}

function detalleChurn(c: Churn): string {
  if (c.base === 0) return 'sin organizaciones activas al inicio';
  return `${c.bajas} de ${c.base} ${c.base === 1 ? 'organización' : 'organizaciones'}`;
}

export function IndicadoresNegocio({ version }: Props) {
  const [datos, setDatos] = useState<Indicadores | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    fetchIndicadores(6)
      .then((r) => {
        if (!vigente) return;
        setDatos(r);
        setError(null);
      })
      .catch((err: unknown) => {
        if (vigente) setError(getErrorMessage(err, 'No se pudieron cargar los indicadores.'));
      });
    return () => {
      vigente = false;
    };
  }, [version]);

  if (error) {
    return (
      <p role="alert" className="mb-6 text-sm text-[var(--lg-error)]">
        {error}
      </p>
    );
  }
  if (!datos) {
    return <p className="mb-6 text-sm text-[var(--lg-on-surface-variant)]">Cargando indicadores…</p>;
  }

  const { actual, moneda } = datos;
  const cerrado = datos.serie.length > 1 ? datos.serie[datos.serie.length - 2] : null;
  const mrr = (v: number | null) => (v === null ? '—' : formatoDinero(v, moneda));

  return (
    <section aria-labelledby="titulo-indicadores" className="mb-8">
      <h2 id="titulo-indicadores" className="sr-only">
        Indicadores del negocio
      </h2>

      <div className={styles.indicadores}>
        <Tarjeta
          titulo="Organizaciones activas"
          valor={String(actual.tenantsActivos)}
          detalle="Reales, activas y sin suspensión"
        />
        <Tarjeta
          titulo="Ingreso mensual recurrente (MRR)"
          valor={mrr(actual.mrr)}
          detalle={
            datos.configuracionInvalida ? (
              <span className="text-[#ffb4ac]">PRECIOS_PLANES_MENSUALES no es válido en el servidor.</span>
            ) : !datos.preciosConfigurados ? (
              'Faltan los precios de los planes en el servidor.'
            ) : datos.planesSinPrecio.length > 0 ? (
              <span className="text-[#ffb4ac]">
                No suma {datos.planesSinPrecio.map(etiquetaPlan).join(', ')}: plan sin precio.
              </span>
            ) : (
              `Ingreso mensual recurrente, en ${moneda}`
            )
          }
        />
        <Tarjeta
          titulo={cerrado ? `Tasa de bajas de ${etiquetaMes(cerrado.mes)}` : 'Tasa de bajas'}
          valor={formatoPorcentaje(actual.churnUltimoMesCerrado.tasa)}
          detalle={
            <>
              {detalleChurn(actual.churnUltimoMesCerrado)}
              <br />
              <span className="font-semibold text-[#ffca60]">Mes en curso:</span> {formatoPorcentaje(actual.churnMesActual.tasa)} ({detalleChurn(actual.churnMesActual)})
            </>
          }
        />
      </div>

      <details className="mt-4">
        <summary className="cursor-pointer py-2 text-sm font-medium text-[var(--lg-primary)]">
          Evolución de los últimos {datos.serie.length} meses
        </summary>
        <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--lg-outline-variant)]">
          <table className="w-full text-sm">
            <caption className="px-4 pt-3 text-left text-xs uppercase tracking-wider text-[var(--lg-on-surface-variant)]">
              Últimos {datos.serie.length} meses
            </caption>
            <thead>
              <tr className="text-left text-xs text-[var(--lg-on-surface-variant)] border-b border-[var(--lg-outline-variant)]">
                <th scope="col" className="px-4 py-2 font-medium">Mes</th>
                <th scope="col" className="px-4 py-2 font-medium text-right">Activos al cierre</th>
                <th scope="col" className="px-4 py-2 font-medium text-right">Altas</th>
                <th scope="col" className="px-4 py-2 font-medium text-right">Bajas</th>
                <th scope="col" className="px-4 py-2 font-medium text-right">Churn</th>
                <th scope="col" className="px-4 py-2 font-medium text-right">MRR al cierre</th>
              </tr>
            </thead>
            <tbody>
              {[...datos.serie].reverse().map((p) => (
                <tr key={p.mes} className="border-b border-[var(--lg-outline-variant)]/50 last:border-0">
                  <th scope="row" className="px-4 py-2 text-left font-normal">
                    {etiquetaMes(p.mes)}
                    {p.enCurso && <span className="ml-2 text-xs text-[var(--lg-on-surface-variant)]">en curso</span>}
                  </th>
                  <td className="px-4 py-2 text-right tabular-nums">{p.tenantsActivos}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{p.altas}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{p.churn.bajas}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{formatoPorcentaje(p.churn.tasa)}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{mrr(p.mrr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {datos.historiaDesde && (
          <p className="mt-2 text-xs text-[var(--lg-on-surface-variant)]">
            El historial se registra desde el{' '}
            {new Date(datos.historiaDesde).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' })}
            . Antes de esa fecha cada organización se cuenta en el estado y plan que tenía ese día, así que las bajas
            anteriores no aparecen. El MRR de meses pasados usa los precios de hoy.
          </p>
        )}
      </details>
    </section>
  );
}
