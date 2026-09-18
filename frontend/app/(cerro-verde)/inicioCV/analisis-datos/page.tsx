'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconAlertTriangle,
  IconChartHistogram,
  IconCircleCheck,
  IconClipboardList,
  IconFlask,
  IconRefresh,
  IconUsers,
} from '@tabler/icons-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getErrorMessage } from '@/lib/api';
import { obtenerAnalisisDatos, type AnalisisDatos, type ConteoPorClave } from '@/modules/monitoreo/analisis-datos.api';
import { useEsEntornoDemo } from '@/modules/espacios/useEntornoDemo';
import { useTheme } from '@/modules/theme/ThemeContext';
import { CvEsqueleto, CvError, CvPanelHero, CvVacio } from '@/components/cerro-verde/CvPanelUi';

/**
 * Colores de las gráficas por tema. Serie única = azul (slot 1 de la paleta
 * validada); "aprobadas" es un estado, así que va con el verde de estatus y
 * siempre con su etiqueta. Validado en ambos fondos (#ffffff y #192121) con
 * el validador de la paleta antes de elegirlos: no cambiar a ojo.
 */
const COLORES = {
  light: { serie: '#2a78d6', aprobadas: '#0ca30c', grid: '#e5e7eb', eje: '#898781', ink: '#111827' },
  dark: { serie: '#3987e5', aprobadas: '#0ca30c', grid: '#2c3435', eje: '#8fa3a3', ink: '#dce4e4' },
};

const ESTADO_LABEL: Record<string, string> = {
  borrador: 'Borrador',
  completa: 'Completa',
  sincronizada: 'Sincronizada',
  pendiente_oficina: 'Pendiente oficina',
  con_incidencia: 'Con incidencia',
  observado: 'Observada',
  aprobada: 'Aprobada',
  anulado: 'Anulada',
};

const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function fmtMes(mes: string): string {
  const [anio, m] = mes.split('-');
  const idx = Number(m) - 1;
  return `${MESES_CORTOS[idx] ?? m} ${anio.slice(2)}`;
}

function fmtFecha(fecha: string | null): string {
  if (!fecha) return '—';
  const d = new Date(`${fecha}T12:00:00`);
  return Number.isNaN(d.getTime())
    ? fecha
    : d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
}

function porcentaje(parte: number, total: number): string {
  return total === 0 ? '—' : `${Math.round((parte / total) * 100)}%`;
}

/** Los primeros `n` tal cual; el resto se pliega en "Otras" para no
 *  multiplicar barras ilegibles. */
function plegar(items: ConteoPorClave[], n: number, etiquetaResto = 'Otras'): ConteoPorClave[] {
  if (items.length <= n) return items;
  const resto = items.slice(n).reduce((acc, i) => acc + i.total, 0);
  return [...items.slice(0, n), { clave: etiquetaResto, total: resto }];
}

/** Acorta etiquetas largas del eje de categorías sin perder el texto completo (va en el tooltip). */
function acortar(texto: string, max = 22): string {
  return texto.length > max ? `${texto.slice(0, max - 1)}…` : texto;
}

interface TooltipProps {
  active?: boolean;
  label?: string | number;
  payload?: Array<{ name?: string; value?: number | string; color?: string; payload?: Record<string, unknown> }>;
}

/** Tooltip único para todas las gráficas: rótulo + una fila por serie. */
function CvTooltip({ active, payload, label, titulo }: TooltipProps & { titulo?: (l: string) => string }) {
  if (!active || !payload || payload.length === 0) return null;
  const rotulo = titulo ? titulo(String(label ?? '')) : String(label ?? '');
  return (
    <div className="rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container-high)] px-3 py-2 shadow-lg">
      <p className="text-[10px] uppercase tracking-wide text-[var(--lg-on-surface-variant)]">{rotulo}</p>
      {payload.map((p) => (
        <p key={p.name} className="mt-0.5 flex items-center gap-2 text-[13px] text-[var(--lg-on-surface)]">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="text-[var(--lg-on-surface-variant)]">{p.name}</span>
          <span className="ml-auto font-semibold tabular-nums">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

function Tarjeta({ titulo, children, alto = 280 }: { titulo: string; children: React.ReactNode; alto?: number }) {
  return (
    <section className="rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] p-5">
      <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
        {titulo}
      </h3>
      <div style={{ height: alto }}>{children}</div>
    </section>
  );
}

function Kpi({
  icon,
  etiqueta,
  valor,
  detalle,
}: {
  icon: React.ReactNode;
  etiqueta: string;
  valor: number | string;
  detalle?: string;
}) {
  return (
    <div className="rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] p-4">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--lg-on-surface-variant)]">
        <span className="text-[rgb(255,225,108)]">{icon}</span>
        {etiqueta}
      </div>
      <p className="mt-2 text-[28px] font-bold leading-none text-[var(--lg-on-surface)]">{valor}</p>
      {detalle && <p className="mt-1.5 text-[12px] text-[var(--lg-on-surface-variant)]">{detalle}</p>}
    </div>
  );
}

/** Gráfica de barras horizontales de una sola serie ("total" por categoría). */
function BarrasHorizontales({
  datos,
  color,
  colores,
  nombreSerie,
}: {
  datos: ConteoPorClave[];
  color: string;
  colores: (typeof COLORES)['light'];
  nombreSerie: string;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={datos} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke={colores.grid} strokeDasharray="3 3" />
        <XAxis type="number" allowDecimals={false} tick={{ fill: colores.eje, fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis
          type="category"
          dataKey="clave"
          width={150}
          tick={{ fill: colores.ink, fontSize: 11 }}
          tickFormatter={(v: string) => acortar(v)}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip cursor={{ fill: 'rgba(255,225,108,0.08)' }} content={<CvTooltip />} />
        <Bar dataKey="total" name={nombreSerie} fill={color} radius={[0, 4, 4, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export default function AnalisisDatosPage() {
  const esDemo = useEsEntornoDemo();
  const { theme } = useTheme();
  const colores = COLORES[theme];

  const [datos, setDatos] = useState<AnalisisDatos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const traer = useCallback(
    () =>
      obtenerAnalisisDatos()
        .then((d) => {
          setDatos(d);
          setError(null);
        })
        .catch((e) => setError(getErrorMessage(e, 'No se pudo cargar el análisis de datos.')))
        .finally(() => setCargando(false)),
    [],
  );

  useEffect(() => {
    void traer();
  }, [traer]);

  const recargar = () => {
    setCargando(true);
    void traer();
  };

  const porMes = useMemo(
    () => (datos?.porMes ?? []).map((m) => ({ ...m, etiqueta: fmtMes(m.mes) })),
    [datos],
  );
  const porEstado = useMemo(
    () => (datos?.porEstado ?? []).map((e) => ({ clave: ESTADO_LABEL[e.clave] ?? e.clave, total: e.total })),
    [datos],
  );
  const porAgente = useMemo(
    () => (datos?.porAgente ?? []).map((a) => ({ clave: a.agente, total: a.total })),
    [datos],
  );
  const porSuperintendencia = useMemo(() => plegar(datos?.porSuperintendencia ?? [], 8), [datos]);
  const porMonitorista = useMemo(() => plegar(datos?.porMonitorista ?? [], 8, 'Otros'), [datos]);

  const t = datos?.totales;
  const sinDatos = !!datos && datos.totales.cadenas === 0;

  return (
    <div className="flex flex-col gap-6">
      <CvPanelHero
        icon={<IconChartHistogram size={28} />}
        titulo="Análisis de datos"
        descripcion={
          datos && !sinDatos
            ? `${t!.cadenas} cadenas registradas entre ${fmtFecha(datos.rango.desde)} y ${fmtFecha(datos.rango.hasta)}.`
            : 'Totales y gráficas de las cadenas de custodia de este espacio.'
        }
        acciones={
          <button
            type="button"
            onClick={recargar}
            disabled={cargando}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--lg-overlay-border)] px-3 py-2 text-sm text-[var(--lg-on-surface-variant)] transition-colors hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)] disabled:opacity-50"
          >
            <IconRefresh size={16} className={cargando ? 'animate-spin' : ''} />
            Actualizar
          </button>
        }
      />

      {esDemo && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-[13px] text-amber-700 dark:text-amber-200">
          <IconFlask size={16} />
          Este módulo analiza únicamente las cadenas creadas dentro de este entorno demo.
        </div>
      )}

      {error && <CvError>{error}</CvError>}

      {cargando && !datos && <CvEsqueleto filas={3} alto="h-28" />}

      {sinDatos && (
        <CvVacio>
          Todavía no hay cadenas en este espacio. Registra fichas de campo desde <strong>Cadenas</strong> y aquí
          aparecerán los totales y las gráficas.
        </CvVacio>
      )}

      {datos && t && !sinDatos && (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
            <Kpi icon={<IconClipboardList size={16} />} etiqueta="Cadenas" valor={t.cadenas} detalle={`${t.proyectos} proyecto${t.proyectos === 1 ? '' : 's'}`} />
            <Kpi
              icon={<IconCircleCheck size={16} />}
              etiqueta="Aprobadas"
              valor={t.aprobadas}
              detalle={`${porcentaje(t.aprobadas, t.cadenas)} del total`}
            />
            <Kpi
              icon={<IconClipboardList size={16} />}
              etiqueta="En revisión"
              valor={t.enRevision}
              detalle={`${t.observadas} observada${t.observadas === 1 ? '' : 's'} · ${t.borradores} borrador${t.borradores === 1 ? '' : 'es'}`}
            />
            <Kpi
              icon={<IconAlertTriangle size={16} />}
              etiqueta="Excedencias"
              valor={t.excedencias}
              detalle="Cadenas que superan el límite permisible"
            />
            <Kpi
              icon={<IconUsers size={16} />}
              etiqueta="Trabajadores"
              valor={t.trabajadores}
              detalle={`${t.agentes} agente${t.agentes === 1 ? '' : 's'} evaluado${t.agentes === 1 ? '' : 's'}`}
            />
          </div>

          {/* Evolución mensual */}
          <Tarjeta titulo="Cadenas por mes de campo">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={porMes} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={colores.grid} strokeDasharray="3 3" />
                <XAxis dataKey="etiqueta" tick={{ fill: colores.eje, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fill: colores.eje, fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ stroke: colores.eje, strokeDasharray: '3 3' }} content={<CvTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12, color: colores.ink }} iconType="circle" iconSize={8} />
                <Line type="monotone" dataKey="total" name="Registradas" stroke={colores.serie} strokeWidth={2} dot={{ r: 4, strokeWidth: 0, fill: colores.serie }} activeDot={{ r: 6 }} />
                <Line type="monotone" dataKey="aprobadas" name="Aprobadas" stroke={colores.aprobadas} strokeWidth={2} dot={{ r: 4, strokeWidth: 0, fill: colores.aprobadas }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>
          </Tarjeta>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Tarjeta titulo="Cadenas por agente" alto={Math.max(240, 28 * porAgente.length + 40)}>
              <BarrasHorizontales datos={porAgente} color={colores.serie} colores={colores} nombreSerie="Cadenas" />
            </Tarjeta>

            <Tarjeta titulo="Cadenas por estado" alto={Math.max(240, 28 * porEstado.length + 40)}>
              <BarrasHorizontales datos={porEstado} color={colores.serie} colores={colores} nombreSerie="Cadenas" />
            </Tarjeta>

            <Tarjeta titulo="Cadenas por superintendencia" alto={Math.max(240, 28 * porSuperintendencia.length + 40)}>
              {porSuperintendencia.length === 0 ? (
                <CvVacio>Ninguna cadena tiene superintendencia registrada.</CvVacio>
              ) : (
                <BarrasHorizontales datos={porSuperintendencia} color={colores.serie} colores={colores} nombreSerie="Cadenas" />
              )}
            </Tarjeta>

            <Tarjeta titulo="Cadenas por monitorista" alto={Math.max(240, 28 * porMonitorista.length + 40)}>
              {porMonitorista.length === 0 ? (
                <CvVacio>Ninguna cadena tiene monitorista registrado.</CvVacio>
              ) : (
                <BarrasHorizontales datos={porMonitorista} color={colores.serie} colores={colores} nombreSerie="Cadenas" />
              )}
            </Tarjeta>
          </div>

          {/* Detalle por agente (vista tabla de las gráficas) */}
          <section className="rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] p-5">
            <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
              Detalle por agente
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
                    <th className="pb-2 pr-4 font-semibold">Agente</th>
                    <th className="pb-2 pr-4 text-right font-semibold">Cadenas</th>
                    <th className="pb-2 pr-4 text-right font-semibold">Aprobadas</th>
                    <th className="pb-2 pr-4 text-right font-semibold">% aprobadas</th>
                    <th className="pb-2 text-right font-semibold">Excedencias</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.porAgente.map((a) => (
                    <tr key={a.agente} className="border-t border-[var(--lg-overlay-border)] text-[var(--lg-on-surface)]">
                      <td className="py-2 pr-4">{a.agente}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{a.total}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{a.aprobadas}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{porcentaje(a.aprobadas, a.total)}</td>
                      <td className="py-2 text-right tabular-nums">
                        {a.excedencias > 0 ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300">
                            <IconAlertTriangle size={13} />
                            {a.excedencias}
                          </span>
                        ) : (
                          '0'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
