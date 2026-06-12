'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  IconBriefcase,
  IconLoader2,
  IconPlus,
  IconSearch,
} from '@tabler/icons-react';
import { comercialService } from '@/modules/comercial/comercial.service';
import {
  ESTADO_OPORTUNIDAD_COLOR,
  ESTADO_OPORTUNIDAD_LABEL,
  FILTRO_ESTADO_PIPELINE,
  MENSAJE_SIN_COTIZACION,
  MENSAJE_SIN_RESULTADOS_FILTRO,
  TIPOS_SERVICIO_PIPELINE,
  type CapacidadOperativa,
  type EstadoOportunidad,
  type FiltroEstadoPipeline,
  type OportunidadComercial,
} from '@/modules/comercial/pipeline.types';
import { WidgetCapacidadOperativa } from './WidgetCapacidadOperativa';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

interface Cliente {
  id: string;
  razonSocial: string;
}
interface Sede {
  id: string;
  nombre: string;
}

type ModoPanel = 'registrar' | 'consultar';

const inputCls =
  'w-full rounded-lg border border-black/[0.08] dark:border-white/10 px-3 py-2 text-[13px] bg-white dark:bg-[#0e1c2f] focus:outline-none focus:ring-2 focus:ring-[#185FA5]/30';

function extraerPuntos(texto: string): number | undefined {
  const match = texto.match(/(\d+)\s*(?:puntos?|pts?)/i);
  if (!match) return undefined;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function fmtMesAnio() {
  return new Date().toLocaleDateString('es-PE', { month: 'long', year: 'numeric' });
}

function fmtFecha(fecha: string) {
  return new Date(fecha + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function mensajeListaVacia(filtro: FiltroEstadoPipeline, total: number): string {
  if (total === 0) return MENSAJE_SIN_COTIZACION;
  if (filtro === 'todos') return 'No hay oportunidades registradas.';
  return MENSAJE_SIN_RESULTADOS_FILTRO[filtro];
}

export default function PipelineComercialPage() {
  const router = useRouter();
  const [oportunidades, setOportunidades] = useState<OportunidadComercial[]>([]);
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [convertirId, setConvertirId] = useState<string | null>(null);
  const [modoPanel, setModoPanel] = useState<ModoPanel>('registrar');
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstadoPipeline>('en_cotizacion');
  const [seleccionadaId, setSeleccionadaId] = useState<string | null>(null);
  const [consultaCapacidad, setConsultaCapacidad] = useState<CapacidadOperativa | null>(null);
  const [cargandoConsulta, setCargandoConsulta] = useState(false);

  const [nombreCliente, setNombreCliente] = useState('');
  const [tipoServicio, setTipoServicio] = useState<string>(TIPOS_SERVICIO_PIPELINE[0]);
  const [estadoInicial, setEstadoInicial] = useState<EstadoOportunidad>('en_cotizacion');
  const [alcancePreliminar, setAlcancePreliminar] = useState('');
  const [fechaEjecucion, setFechaEjecucion] = useState('');
  const [capacidadRegistro, setCapacidadRegistro] = useState<CapacidadOperativa | null>(null);
  const [cargandoCapacidadRegistro, setCargandoCapacidadRegistro] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const lista = await comercialService.listarPipeline();
      setOportunidades(lista);
    } catch {
      setOportunidades([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const cargarConsulta = useCallback(async (id: string) => {
    setCargandoConsulta(true);
    setConsultaCapacidad(null);
    try {
      const data = await comercialService.obtenerOportunidad(id);
      setConsultaCapacidad(data.capacidad);
    } catch {
      setConsultaCapacidad(null);
    } finally {
      setCargandoConsulta(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void cargar();
    }, 0);
    return () => window.clearTimeout(t);
  }, [cargar]);

  useEffect(() => {
    if (!fechaEjecucion) return;
    let cancelado = false;
    const timer = window.setTimeout(async () => {
      setCargandoCapacidadRegistro(true);
      try {
        const puntos = extraerPuntos(alcancePreliminar);
        const data = await comercialService.consultarCapacidadOperativa(fechaEjecucion, {
          tipoServicio,
          puntosEstimados: puntos,
        });
        if (!cancelado) setCapacidadRegistro(data);
      } catch {
        if (!cancelado) setCapacidadRegistro(null);
      } finally {
        if (!cancelado) setCargandoCapacidadRegistro(false);
      }
    }, 300);
    return () => {
      cancelado = true;
      window.clearTimeout(timer);
    };
  }, [fechaEjecucion, tipoServicio, alcancePreliminar]);

  useEffect(() => {
    if (modoPanel !== 'consultar' || !seleccionadaId) return;
    const t = window.setTimeout(() => {
      void cargarConsulta(seleccionadaId);
    }, 0);
    return () => window.clearTimeout(t);
  }, [modoPanel, seleccionadaId, cargarConsulta]);

  const oportunidadesFiltradas = useMemo(() => {
    if (filtroEstado === 'todos') return oportunidades;
    return oportunidades.filter((o) => o.estado === filtroEstado);
  }, [oportunidades, filtroEstado]);

  const oportunidadSeleccionada = useMemo(
    () => oportunidades.find((o) => o.id === seleccionadaId) ?? null,
    [oportunidades, seleccionadaId],
  );

  const seleccionarOportunidad = (id: string) => {
    setSeleccionadaId(id);
    setModoPanel('consultar');
  };

  const handleGuardar = async () => {
    if (!nombreCliente.trim() || !fechaEjecucion) {
      setError('Complete el nombre del cliente y la fecha estimada de ejecución.');
      return;
    }
    setGuardando(true);
    setError('');
    try {
      const puntos = extraerPuntos(alcancePreliminar);
      await comercialService.crearOportunidad({
        nombreCliente: nombreCliente.trim(),
        tipoServicio,
        alcancePreliminar: alcancePreliminar.trim() || undefined,
        puntosEstimados: puntos,
        fechaEjecucionEstimada: fechaEjecucion,
        estado: estadoInicial,
      });
      setNombreCliente('');
      setAlcancePreliminar('');
      setFechaEjecucion('');
      setEstadoInicial('en_cotizacion');
      setCapacidadRegistro(null);
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la oportunidad.');
    } finally {
      setGuardando(false);
    }
  };

  const handleCambiarEstado = async (id: string, estado: EstadoOportunidad) => {
    try {
      await comercialService.actualizarEstadoOportunidad(id, estado);
      await cargar();
      if (seleccionadaId === id) {
        void cargarConsulta(id);
      }
    } catch {
      /* ignore */
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
        <div>
          <h1 className="text-[18px] font-semibold text-[#0B2341] dark:text-[#8ab4cc]">
            Gestión de Oportunidades (Pipeline)
          </h1>
          <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5 capitalize">
            {fmtMesAnio()}
          </p>
        </div>
        <Link href="/comercial" className="text-[12px] text-[#185FA5] hover:underline">
          Alcance de servicio →
        </Link>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="rounded-2xl border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] p-5 shadow-sm">
          <div className="flex gap-1 mb-4 p-1 rounded-lg bg-gray-100 dark:bg-white/[0.04]">
            <button
              type="button"
              onClick={() => setModoPanel('registrar')}
              className={`flex-1 text-[12px] font-medium py-2 rounded-md transition-colors ${
                modoPanel === 'registrar'
                  ? 'bg-white dark:bg-[#0e1c2f] text-[#185FA5] shadow-sm'
                  : 'text-gray-500'
              }`}
            >
              Registrar proyecto entrante
            </button>
            <button
              type="button"
              onClick={() => setModoPanel('consultar')}
              className={`flex-1 text-[12px] font-medium py-2 rounded-md transition-colors ${
                modoPanel === 'consultar'
                  ? 'bg-white dark:bg-[#0e1c2f] text-[#185FA5] shadow-sm'
                  : 'text-gray-500'
              }`}
            >
              Consultar viabilidad
            </button>
          </div>

          {modoPanel === 'registrar' ? (
            <>
              {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
              <div className="space-y-3">
                <label className="block text-[12px] text-gray-600 dark:text-gray-400">
                  Nombre del cliente
                  <input
                    value={nombreCliente}
                    onChange={(e) => setNombreCliente(e.target.value)}
                    placeholder="Ej. Compañía Minera Miski Mayo"
                    className={`${inputCls} mt-1`}
                  />
                </label>
                <label className="block text-[12px] text-gray-600 dark:text-gray-400">
                  Tipo de servicio
                  <select
                    value={tipoServicio}
                    onChange={(e) => setTipoServicio(e.target.value)}
                    className={`${inputCls} mt-1`}
                  >
                    {TIPOS_SERVICIO_PIPELINE.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-[12px] text-gray-600 dark:text-gray-400">
                  Estado inicial
                  <select
                    value={estadoInicial}
                    onChange={(e) => setEstadoInicial(e.target.value as EstadoOportunidad)}
                    className={`${inputCls} mt-1`}
                  >
                    <option value="en_cotizacion">En cotización</option>
                    <option value="aprobado">Aprobado</option>
                    <option value="rechazado">Rechazado</option>
                  </select>
                </label>
                <label className="block text-[12px] text-gray-600 dark:text-gray-400">
                  Alcance preliminar (puntos estimados)
                  <input
                    value={alcancePreliminar}
                    onChange={(e) => setAlcancePreliminar(e.target.value)}
                    placeholder="Ej. 85 puntos de monitoreo"
                    className={`${inputCls} mt-1`}
                  />
                </label>
                <label className="block text-[12px] text-gray-600 dark:text-gray-400">
                  Fecha estimada de ejecución
                  <input
                    type="date"
                    value={fechaEjecucion}
                    onChange={(e) => {
                      const v = e.target.value;
                      setFechaEjecucion(v);
                      if (!v) setCapacidadRegistro(null);
                    }}
                    className={`${inputCls} mt-1`}
                  />
                </label>
                {fechaEjecucion && (
                  <WidgetCapacidadOperativa
                    capacidad={capacidadRegistro}
                    cargando={cargandoCapacidadRegistro}
                  />
                )}
              </div>
              <button
                type="button"
                disabled={guardando}
                onClick={() => void handleGuardar()}
                className="mt-5 w-full rounded-xl bg-[#185FA5] text-white text-[13px] font-semibold py-3 hover:bg-[#145089] disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {guardando ? (
                  <>
                    <IconLoader2 size={16} className="animate-spin" /> Guardando…
                  </>
                ) : (
                  <>
                    <IconPlus size={16} /> Guardar en Pipeline
                  </>
                )}
              </button>
            </>
          ) : (
            <div className="space-y-4">
              <label className="block text-[12px] text-gray-600 dark:text-gray-400">
                Proyecto entrante
                <select
                  value={seleccionadaId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSeleccionadaId(id || null);
                  }}
                  className={`${inputCls} mt-1`}
                >
                  <option value="">Seleccionar oportunidad…</option>
                  {oportunidades.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.nombreCliente} — {ESTADO_OPORTUNIDAD_LABEL[o.estado]}
                    </option>
                  ))}
                </select>
              </label>

              {!oportunidadSeleccionada ? (
                <div className="text-center py-10 text-gray-500">
                  <IconSearch size={32} className="mx-auto opacity-30 mb-2" />
                  <p className="text-sm">
                    Seleccione una oportunidad del listado o del panel derecho para evaluar su viabilidad operativa.
                  </p>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] p-4 space-y-2 text-[12px]">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-[#0B2341] dark:text-white text-[14px]">
                        {oportunidadSeleccionada.nombreCliente}
                      </p>
                      <span
                        className={`shrink-0 text-[9px] font-bold px-2 py-1 rounded-full ${ESTADO_OPORTUNIDAD_COLOR[oportunidadSeleccionada.estado]}`}
                      >
                        {ESTADO_OPORTUNIDAD_LABEL[oportunidadSeleccionada.estado]}
                      </span>
                    </div>
                    <p>
                      <span className="text-gray-500">Tipo de servicio:</span>{' '}
                      {oportunidadSeleccionada.tipoServicio}
                    </p>
                    <p>
                      <span className="text-gray-500">Fecha estimada:</span>{' '}
                      {fmtFecha(oportunidadSeleccionada.fechaEjecucionEstimada)}
                    </p>
                    {oportunidadSeleccionada.alcancePreliminar && (
                      <p>
                        <span className="text-gray-500">Alcance:</span>{' '}
                        {oportunidadSeleccionada.alcancePreliminar}
                        {oportunidadSeleccionada.puntosEstimados
                          ? ` (${oportunidadSeleccionada.puntosEstimados} pts)`
                          : ''}
                      </p>
                    )}
                  </div>

                  <WidgetCapacidadOperativa
                    capacidad={consultaCapacidad}
                    cargando={cargandoConsulta}
                    titulo="Capacidad operativa para esta oportunidad"
                  />

                  {oportunidadSeleccionada.estado === 'en_cotizacion' && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handleCambiarEstado(oportunidadSeleccionada.id, 'aprobado')
                        }
                        className="text-[11px] px-3 py-1.5 rounded-lg bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                      >
                        Aprobar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCambiarEstado(oportunidadSeleccionada.id, 'rechazado')
                        }
                        className="text-[11px] px-3 py-1.5 rounded-lg bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                      >
                        Rechazar
                      </button>
                    </div>
                  )}

                  {oportunidadSeleccionada.estado === 'aprobado' && !oportunidadSeleccionada.proyectoId && (
                    <button
                      type="button"
                      onClick={() => setConvertirId(oportunidadSeleccionada.id)}
                      className="text-[12px] font-medium text-[#185FA5] hover:underline"
                    >
                      Convertir en proyecto activo →
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </section>

        <aside className="rounded-2xl border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] p-5 shadow-sm flex flex-col min-h-[420px]">
          <h2 className="text-[14px] font-semibold text-[#0B2341] dark:text-white mb-3">
            Pipeline comercial
          </h2>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {FILTRO_ESTADO_PIPELINE.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltroEstado(f.id)}
                className={`text-[10px] font-medium px-2.5 py-1 rounded-full transition-colors ${
                  filtroEstado === f.id
                    ? 'bg-[#185FA5] text-white'
                    : 'bg-gray-100 dark:bg-white/[0.06] text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-white/10'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-2 text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-2 px-1">
            <span>Cliente</span>
            <span>Estado</span>
          </div>

          {loading ? (
            <p className="text-sm text-gray-500 flex items-center gap-2 py-8 justify-center flex-1">
              <IconLoader2 size={16} className="animate-spin" /> Cargando…
            </p>
          ) : oportunidadesFiltradas.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 text-gray-500">
              <IconBriefcase size={36} className="opacity-30 mb-2" />
              <p className="text-sm">{mensajeListaVacia(filtroEstado, oportunidades.length)}</p>
            </div>
          ) : (
            <ul className="space-y-2 flex-1 overflow-y-auto">
              {oportunidadesFiltradas.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => seleccionarOportunidad(o.id)}
                    className={`w-full text-left rounded-xl border p-3 transition-colors ${
                      seleccionadaId === o.id
                        ? 'border-[#185FA5]/40 bg-[#185FA5]/5 dark:bg-[#185FA5]/10'
                        : 'border-black/[0.06] dark:border-white/[0.06] bg-gray-50/50 dark:bg-white/[0.02] hover:border-[#185FA5]/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#0B2341] dark:text-white truncate">
                          {o.nombreCliente}
                        </p>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          {o.tipoServicio.split(' ')[0]}
                          {o.puntosEstimados ? ` | ${o.puntosEstimados} pts` : ''}
                        </p>
                        <p className="text-[10px] text-gray-400 mt-0.5">
                          {fmtFecha(o.fechaEjecucionEstimada)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-[9px] font-bold px-2 py-1 rounded-full ${ESTADO_OPORTUNIDAD_COLOR[o.estado]}`}
                      >
                        {ESTADO_OPORTUNIDAD_LABEL[o.estado]}
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <p className="text-[10px] text-gray-400 mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.06]">
            Clic en una oportunidad para ver datos y capacidad operativa. Los aprobados pueden convertirse en proyecto activo.
          </p>
        </aside>
      </div>

      {convertirId && oportunidades.find((o) => o.id === convertirId) && (
        <ModalConvertir
          oportunidad={oportunidades.find((o) => o.id === convertirId)!}
          onClose={() => setConvertirId(null)}
          onConvertido={(proyectoId) => {
            setConvertirId(null);
            void cargar();
            router.push(`/comercial/${proyectoId}`);
          }}
        />
      )}
    </>
  );
}

function ModalConvertir({
  oportunidad,
  onClose,
  onConvertido,
}: {
  oportunidad: OportunidadComercial;
  onClose: () => void;
  onConvertido: (proyectoId: string) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [clienteId, setClienteId] = useState(oportunidad.clienteId ?? '');
  const [sedeMineraId, setSedeMineraId] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [nombreProyecto, setNombreProyecto] = useState(
    `${oportunidad.tipoServicio} — ${oportunidad.nombreCliente}`,
  );
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => setMounted(true), 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    void Promise.all([
      fetch(`${API}/clientes`, { credentials: 'include' }).then((r) => r.json()),
      fetch(`${API}/sedes-mineras`, { credentials: 'include' }).then((r) => r.json()),
    ]).then(([c, s]) => {
      setClientes(Array.isArray(c) ? c : []);
      setSedes(Array.isArray(s) ? s : []);
    });
  }, []);

  const submit = async () => {
    if (!clienteId || !sedeMineraId || !fechaFin) {
      setApiError('Seleccione cliente, sede y fecha de fin del proyecto.');
      return;
    }
    setSaving(true);
    setApiError('');
    try {
      const res = await comercialService.convertirOportunidad(oportunidad.id, {
        clienteId,
        sedeMineraId,
        fechaFin,
        nombreProyecto: nombreProyecto.trim() || undefined,
      });
      onConvertido(res.proyecto.id);
    } catch (e) {
      setApiError(e instanceof Error ? e.message : 'No se pudo convertir la oportunidad.');
    } finally {
      setSaving(false);
    }
  };

  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0e1c2f] border dark:border-white/10 shadow-xl p-6">
        <h2 className="text-lg font-bold text-[#0B2341] dark:text-white mb-1">
          Convertir en proyecto activo
        </h2>
        <p className="text-[12px] text-gray-500 mb-4">
          {oportunidad.nombreCliente} · inicio {fmtFecha(oportunidad.fechaEjecucionEstimada)}
        </p>
        {apiError && <p className="text-sm text-red-600 mb-3">{apiError}</p>}
        <div className="space-y-3 text-sm">
          <input
            value={nombreProyecto}
            onChange={(e) => setNombreProyecto(e.target.value)}
            placeholder="Nombre del proyecto"
            className={inputCls}
          />
          <select value={clienteId} onChange={(e) => setClienteId(e.target.value)} className={inputCls}>
            <option value="">Cliente *</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.razonSocial}
              </option>
            ))}
          </select>
          <select value={sedeMineraId} onChange={(e) => setSedeMineraId(e.target.value)} className={inputCls}>
            <option value="">Sede minera *</option>
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
          <label className="block text-[12px] text-gray-500">
            Fecha fin del proyecto *
            <input
              type="date"
              value={fechaFin}
              min={oportunidad.fechaEjecucionEstimada}
              onChange={(e) => setFechaFin(e.target.value)}
              className={`${inputCls} mt-1`}
            />
          </label>
        </div>
        <div className="flex justify-end gap-2 mt-6">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border">
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit()}
            className="px-4 py-2 text-sm rounded-lg bg-[#185FA5] text-white disabled:opacity-60"
          >
            {saving ? 'Creando…' : 'Crear proyecto'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
