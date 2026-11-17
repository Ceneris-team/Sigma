'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { EquipoSelector } from './EquipoSelector';
import { SignaturePad } from './SignaturePad';
import { AgregarFilasLote } from './AgregarFilasLote';
import { getApiUrl } from '@/lib/api-url';
import { cargarCatalogosCampo, type EquipoProyectoCache, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
import { useGuardadoOfflineConFirmas } from './useGuardadoOfflineConFirmas';
import { useErrorFichaModal } from './ErrorFichaModal';
import { usePreguntaFirmasBorrador } from './usePreguntaFirmasBorrador';
import { useCargarBorrador, hhmm } from '../useCargarBorrador';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

function urlUpload(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http') || path.startsWith('data:')) return path;
  return `${getApiUrl()}${path}`;
}

const inputCls =
  'w-full px-2 py-1.5 rounded-lg text-[11px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100 placeholder:text-gray-600 dark:placeholder:text-gray-400';
const textareaCls = `${inputCls} min-h-[64px] resize-y`;

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface Agente {
  id: string;
  nombre: string;
}

interface ResultadoRow {
  numero: string;
  max: string;
  min: string;
  avg: string;
  puntoReferencial: string;
  observaciones: string;
}

interface PuestoRow {
  puesto: string;
  actividades: string;
}

interface TipoLuminariaRow {
  key: string;
  label: string;
  seleccionado: boolean;
  observaciones: string;
  cantidad: string;
  especificar: string;
}


export function IluminacionCampoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';
  const editandoBorrador = !!searchParams.get('ficha_id');

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false); // guard síncrono anti doble-envío (evita fichas duplicadas)
  const { mostrarErrorValidacion, mostrarError, cerrarError, modalError } = useErrorFichaModal();
  const [fichaId, setFichaId] = useState<string | undefined>();
  const [apiOnline, setApiOnline] = useState(true);
  const [guardadoOffline, setGuardadoOffline] = useState(false);
  const { preguntarFirmasBorrador, modalFirmasBorrador } = usePreguntaFirmasBorrador();
  const { iniciarGuardadoOffline, modalOffline } = useGuardadoOfflineConFirmas();

  const [fechaCampo, setFechaCampo] = useState('');
  const [area, setArea] = useState('');
  const [zonaEvaluacion, setZonaEvaluacion] = useState('');
  const [horaInicio, setHoraInicio] = useState('07:00');
  const [horaFin, setHoraFin] = useState('19:00');

  const [equipoId, setEquipoId] = useState('');
  const [errorLux, setErrorLux] = useState('');

  const [resultados, setResultados] = useState<ResultadoRow[]>([]);
  const [puestosArea, setPuestosArea] = useState<PuestoRow[]>([]);
  const [tiposLuminaria, setTiposLuminaria] = useState<TipoLuminariaRow[]>([]);
  const [pared, setPared] = useState('');
  const [ventana, setVentana] = useState('');
  const [puerta, setPuerta] = useState('');
  const [obsAmbiente, setObsAmbiente] = useState('');
  const [graficoReferencialImagen, setGraficoReferencialImagen] = useState<string | null>(null);
  const [graficoReferencialUrl, setGraficoReferencialUrl] = useState<string | null>(null);

  const monitoristaNombre = useMemo(() => {
    if (usuario) return `${usuario.nombres} ${usuario.apellidos}`.trim();
    return '';
  }, [usuario]);

  const cargarPrefill = useCallback(async (pid: string) => {
    if (!pid) return;
    try {
      const data = await apiFetch<{
        agente: { id: string };
        fechaCampo: string;
        codigoCadena: string;
        catalogo: { tiposLuminaria: Array<{ key: string; label: string }> };
        datosPorDefecto: {
          area: string;
          zonaEvaluacion: string;
          horaMonitoreoInicio: string;
          horaMonitoreoFin: string;
          resultados: ResultadoRow[];
          puestosArea: PuestoRow[];
          tiposLuminaria: TipoLuminariaRow[];
          descripcionAmbiente: { pared: string; ventana: string; puerta: string; observaciones: string };
          graficoReferencialUrl: string | null;
        };
      }>(`/monitoreo/iluminacion/prefill?proyecto_id=${pid}`);

      setAgenteId(data.agente.id);
      setCodigoCadena(data.codigoCadena);
      setFechaCampo(data.fechaCampo);
      setArea(data.datosPorDefecto.area);
      setZonaEvaluacion(data.datosPorDefecto.zonaEvaluacion);
      setHoraInicio(data.datosPorDefecto.horaMonitoreoInicio);
      setHoraFin(data.datosPorDefecto.horaMonitoreoFin);
      setResultados(data.datosPorDefecto.resultados);
      setPuestosArea(data.datosPorDefecto.puestosArea);
      setTiposLuminaria(
        data.datosPorDefecto.tiposLuminaria.map((t) => ({
          ...t,
          label: data.catalogo.tiposLuminaria.find((c) => c.key === t.key)?.label ?? t.key,
        })),
      );
      setPared(data.datosPorDefecto.descripcionAmbiente.pared);
      setVentana(data.datosPorDefecto.descripcionAmbiente.ventana);
      setPuerta(data.datosPorDefecto.descripcionAmbiente.puerta);
      setObsAmbiente(data.datosPorDefecto.descripcionAmbiente.observaciones);
      setGraficoReferencialUrl(data.datosPorDefecto.graficoReferencialUrl);
      setGraficoReferencialImagen(null);
    } catch {
      /* Sin conexión: el agente ya se resolvió desde el catálogo cacheado. */
    }
  }, []);

  const eliminarFilaResultado = (idx: number) => {
    setResultados((prev) =>
      prev.filter((_, i) => i !== idx).map((r, i) => ({ ...r, numero: String(i + 1).padStart(2, '0') })),
    );
  };

  const agregarFilasResultados = (cantidad: number) => {
    setResultados((prev) => [
      ...prev,
      ...Array.from({ length: cantidad }, (_, i) => ({
        numero: String(prev.length + i + 1).padStart(2, '0'),
        max: '',
        min: '',
        avg: '',
        puntoReferencial: '',
        observaciones: '',
      })),
    ]);
  };

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const ilum = agentes.find((a) => a.nombre === 'Iluminación');
        if (ilum) setAgenteId(ilum.id);
        if (proyectoIdParam) {
          // Al editar un borrador, `useCargarBorrador` rehidrata la ficha.
          if (offline || editandoBorrador) setProyectoId(proyectoIdParam);
          else await cargarPrefill(proyectoIdParam);
          void precargarRosterProyecto(
            proyectoIdParam,
            () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
            () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${proyectoIdParam}`),
          );
        }
      } catch (e) {
        mostrarError(getErrorMessage(e, 'Error al cargar datos.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill, editandoBorrador]);

  // Edición de borrador: rehidrata el formulario y fija `fichaId` para actualizar.
  useCargarBorrador((f) => {
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
    const d = f.datosAgente ?? {};
    setFichaId(f.id);
    if (f.codigoCadena) setCodigoCadena(f.codigoCadena);
    if (f.fechaCampo) setFechaCampo(f.fechaCampo);
    setHoraInicio(hhmm(f.horaInicio) || '07:00');
    setHoraFin(hhmm(f.horaFin) || '19:00');
    setEquipoId(f.equipoId ?? '');
    setArea(str(d.area));
    setZonaEvaluacion(str(d.zonaEvaluacion) || (f.puntoMonitoreo ?? ''));
    if (Array.isArray(d.resultados)) setResultados(d.resultados as ResultadoRow[]);
    if (Array.isArray(d.puestosArea)) setPuestosArea(d.puestosArea as PuestoRow[]);
    if (Array.isArray(d.tiposLuminaria)) setTiposLuminaria(d.tiposLuminaria as TipoLuminariaRow[]);
    const da = obj(d.descripcionAmbiente);
    setPared(str(da.pared));
    setVentana(str(da.ventana));
    setPuerta(str(da.puerta));
    setObsAmbiente(str(da.observaciones));
    if (str(d.graficoReferencialUrl)) setGraficoReferencialUrl(str(d.graficoReferencialUrl));
  });


  const buildPayload = (accion: 'borrador' | 'firmas') => ({
    accion,
    fichaId,
    codigoCadena,
    proyectoId,
    equipoId: equipoId || undefined,
    agenteId,
    fechaCampo,
    horaInicio,
    horaFin,
    puntoMonitoreo: zonaEvaluacion || undefined,
    valorMin: resultados.map((r) => parseFloat(r.min)).find((n) => !Number.isNaN(n)),
    valorMax: resultados.map((r) => parseFloat(r.max)).find((n) => !Number.isNaN(n)),
    valorTwa: (() => {
      const avgs = resultados.map((r) => parseFloat(r.avg)).filter((n) => !Number.isNaN(n));
      return avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : undefined;
    })(),
    datosAgente: {
      area,
      zonaEvaluacion,
      resultados,
      puestosArea,
      tiposLuminaria,
      descripcionAmbiente: { pared, ventana, puerta, observaciones: obsAmbiente },
      graficoReferencialImagen: graficoReferencialImagen,
      graficoReferencialUrl: graficoReferencialUrl ?? undefined,
      monitorista: monitoristaNombre || undefined,
    },
  });

  const guardar = async (accion: 'borrador' | 'firmas') => {
    if (!proyectoId) {
      mostrarErrorValidacion('Seleccione un proyecto.');
      return;
    }
    if (!agenteId) {
      mostrarErrorValidacion('No se pudo cargar el agente.');
      return;
    }
    if (accion === 'firmas' && !equipoId) {
      mostrarErrorValidacion('Registre el luxómetro por número de serie.');
      return;
    }
    if (accion === 'firmas' && !area.trim()) {
      mostrarErrorValidacion('El área es obligatoria.');
      return;
    }
    if (accion === 'firmas' && !zonaEvaluacion.trim()) {
      mostrarErrorValidacion('La zona de evaluación es obligatoria.');
      return;
    }
    cerrarError();
    if (guardandoRef.current) return; // ya hay un guardado en curso
    guardandoRef.current = true;
    setGuardando(true);

    if (!apiOnline) {
      if (!equipoId) {
        mostrarErrorValidacion('Registre el luxómetro por número de serie antes de guardar sin conexión.');
        setGuardando(false); guardandoRef.current = false;
        return;
      }
      if (!area.trim() && !zonaEvaluacion.trim()) {
        mostrarErrorValidacion('Indique el área o la zona de evaluación antes de guardar sin conexión.');
        setGuardando(false); guardandoRef.current = false;
        return;
      }
      setGuardadoOffline(true);
      setGuardando(false); guardandoRef.current = false;
      iniciarGuardadoOffline(
        {
          ...buildPayload(accion),
          // El DTO de iluminación es estricto y no admite `areaEvaluado` (400 al
          // sincronizar); el área ya viaja en datosAgente. `puntoMonitoreo` sí
          // existe y es lo que se muestra en "Sincronización Offline".
          puntoMonitoreo: zonaEvaluacion || area || undefined,
        },
        '/monitoreo/fichas/iluminacion',
      );
      return;
    }

    try {
      const res = await apiFetch<{
        fichaId: string;
        codigoCadena: string;
        graficoReferencialUrl?: string | null;
      }>('/monitoreo/fichas/iluminacion', { method: 'POST', body: buildPayload(accion) });
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      if (res.graficoReferencialUrl !== undefined) {
        setGraficoReferencialUrl(res.graficoReferencialUrl);
        setGraficoReferencialImagen(null);
      }
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
      else preguntarFirmasBorrador(res.fichaId);
    } catch (e) {
      mostrarError(getErrorMessage(e, 'Error al guardar.'));
    } finally {
      setGuardando(false); guardandoRef.current = false;
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-600 dark:text-gray-300">Cargando ficha de iluminación...</div>;
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <Link href="/campo" className="flex items-center gap-1 text-[12px] text-gray-600 dark:text-gray-300 hover:text-gray-900">
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      <div className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">Iluminación</h1>
          <span
            className={`text-[10px] font-medium px-2.5 py-1 rounded-full shrink-0 ${
              apiOnline
                ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                : 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400'
            }`}
          >
            ● {apiOnline ? 'En línea' : 'Sin conexión — guardado local'}
          </span>
        </div>
        <p className="text-[12px] text-gray-700 dark:text-gray-300">
          Código: <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
          <span className="ml-3 text-[10px]">GLO-PY-PR-01-F-08</span>
        </p>
        <select
          value={proyectoId}
          onChange={(e) => {
            const id = e.target.value;
            setProyectoId(id);
            if (id) {
              void cargarPrefill(id);
              void precargarRosterProyecto(
                id,
                () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${id}`),
                () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${id}`),
              );
            } else {
              setCodigoCadena('');
            }
          }}
          className={inputCls}
        >
          <option value="">Seleccionar proyecto...</option>
          {proyectos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.codigo} — {p.nombre}
            </option>
          ))}
        </select>
        {proyectoId ? <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede" soloLectura /> : null}
      </div>

      {modalError}

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-700 dark:text-gray-300">Datos generales</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <label className="block">
            <span className="text-[10px] text-gray-700 dark:text-gray-300 uppercase">Fecha</span>
            <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className="text-[10px] text-gray-700 dark:text-gray-300 uppercase">Hora inicio</span>
            <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className="text-[10px] text-gray-700 dark:text-gray-300 uppercase">Hora fin</span>
            <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)} className={inputCls} />
          </label>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[10px] text-gray-700 dark:text-gray-300 uppercase">Área</span>
            <input value={area} onChange={(e) => setArea(e.target.value)} className={inputCls} />
          </label>
          <label className="block">
            <span className="text-[10px] text-gray-700 dark:text-gray-300 uppercase">Zona de evaluación</span>
            <input value={zonaEvaluacion} onChange={(e) => setZonaEvaluacion(e.target.value)} className={inputCls} />
          </label>
        </div>
        <EquipoSelector
          titulo="Luxómetro"
          requerido
          proyectoId={proyectoId}
          filtroTipo="lux"
          value={equipoId}
          error={errorLux}
          onChange={(eq) => {
            setEquipoId(eq?.id ?? '');
            setErrorLux('');
          }}
        />
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-700 dark:text-gray-300">Resultados de evaluación</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[10px] border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-700 dark:text-gray-300">
                <th className="p-2 border w-10">N°</th>
                <th className="p-2 border w-16">MAX</th>
                <th className="p-2 border w-16">MIN</th>
                <th className="p-2 border w-16">A.V.G.</th>
                <th className="p-2 border">Puntos referenciales de monitoreo</th>
                <th className="p-2 border w-32">Observaciones</th>
                <th className="p-2 border w-8"></th>
              </tr>
            </thead>
            <tbody>
              {resultados.map((row, idx) => (
                <tr key={row.numero}>
                  <td className="p-2 border text-center font-mono">{row.numero}</td>
                  {(['max', 'min', 'avg', 'puntoReferencial', 'observaciones'] as const).map((campo) => (
                    <td key={campo} className="p-1 border">
                      <input
                        value={row[campo]}
                        onChange={(e) => {
                          const next = [...resultados];
                          next[idx] = { ...next[idx], [campo]: e.target.value };
                          setResultados(next);
                        }}
                        className={inputCls}
                      />
                    </td>
                  ))}
                  <td className="p-1 border text-center">
                    <button
                      type="button"
                      onClick={() => eliminarFilaResultado(idx)}
                      className="text-red-400 hover:text-red-600 dark:text-red-500 dark:hover:text-red-400 transition-colors"
                      title="Eliminar fila"
                    >
                      <IconTrash size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AgregarFilasLote onAgregar={agregarFilasResultados} etiqueta="puntos de medición" />
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-700 dark:text-gray-300">Puestos y actividades</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-[10px] border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-[#0a1828]/60 text-[9px] uppercase text-gray-700 dark:text-gray-300">
                <th className="p-2 border">Puestos dentro del área o zona evaluada</th>
                <th className="p-2 border">Actividades que desarrollan</th>
              </tr>
            </thead>
            <tbody>
              {puestosArea.map((row, idx) => (
                <tr key={idx}>
                  <td className="p-1 border">
                    <input
                      value={row.puesto}
                      onChange={(e) => {
                        const next = [...puestosArea];
                        next[idx] = { ...next[idx], puesto: e.target.value };
                        setPuestosArea(next);
                      }}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border">
                    <input
                      value={row.actividades}
                      onChange={(e) => {
                        const next = [...puestosArea];
                        next[idx] = { ...next[idx], actividades: e.target.value };
                        setPuestosArea(next);
                      }}
                      className={inputCls}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border rounded-xl p-5 grid md:grid-cols-2 gap-5">
        <div className="space-y-2">
          <h2 className="text-[13px] font-semibold uppercase text-gray-700 dark:text-gray-300">Tipo de luminaria</h2>
          {tiposLuminaria.map((t, idx) => (
            <div key={t.key} className="border rounded-lg p-2 space-y-1">
              <label className="flex items-center gap-2 text-[10px] font-medium cursor-pointer text-gray-800 dark:text-gray-100">
                <input
                  type="checkbox"
                  checked={t.seleccionado}
                  onChange={(e) => {
                    const next = [...tiposLuminaria];
                    next[idx] = { ...next[idx], seleccionado: e.target.checked };
                    setTiposLuminaria(next);
                  }}
                />
                {t.label}
              </label>
              {t.key === 'otros' && (
                <input
                  placeholder="Especificar otros"
                  value={t.especificar}
                  onChange={(e) => {
                    const next = [...tiposLuminaria];
                    next[idx] = { ...next[idx], especificar: e.target.value };
                    setTiposLuminaria(next);
                  }}
                  className={inputCls}
                />
              )}
              <div className="grid grid-cols-2 gap-2">
                <input
                  placeholder="Observaciones"
                  value={t.observaciones}
                  onChange={(e) => {
                    const next = [...tiposLuminaria];
                    next[idx] = { ...next[idx], observaciones: e.target.value };
                    setTiposLuminaria(next);
                  }}
                  className={inputCls}
                />
                <input
                  placeholder="Cantidad"
                  value={t.cantidad}
                  onChange={(e) => {
                    const next = [...tiposLuminaria];
                    next[idx] = { ...next[idx], cantidad: e.target.value };
                    setTiposLuminaria(next);
                  }}
                  className={inputCls}
                />
              </div>
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <h2 className="text-[13px] font-semibold uppercase text-gray-700 dark:text-gray-300">Descripción del ambiente o zona</h2>
          <label className="block text-[10px] text-gray-700 dark:text-gray-300">
            Descripción pared
            <input value={pared} onChange={(e) => setPared(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          <label className="block text-[10px] text-gray-700 dark:text-gray-300">
            Descripción ventana
            <input value={ventana} onChange={(e) => setVentana(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          <label className="block text-[10px] text-gray-700 dark:text-gray-300">
            Descripción puerta
            <input value={puerta} onChange={(e) => setPuerta(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          <label className="block text-[10px] text-gray-700 dark:text-gray-300">
            Observaciones
            <textarea value={obsAmbiente} onChange={(e) => setObsAmbiente(e.target.value)} className={`${textareaCls} mt-1`} />
          </label>
        </div>
      </section>

      <SignaturePad
        label="Gráfico referencial del monitoreo"
        icon={null}
        heightClass="h-[27rem]"
        lineWidth={1.5}
        placeholder="Dibuje el croquis del área y los puntos de medición (1, 2, 3…)"
        clearLabel="Limpiar dibujo"
        value={graficoReferencialImagen ?? urlUpload(graficoReferencialUrl)}
        onChange={(v) => {
          setGraficoReferencialImagen(v);
          if (v?.startsWith('data:')) setGraficoReferencialUrl(null);
          else if (v === null) setGraficoReferencialUrl(null);
        }}
      />

      {modalOffline}
      {modalFirmasBorrador}

      {guardadoOffline && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
          <p className="font-bold mb-1">✓ Ficha guardada localmente</p>
          <p className="text-xs text-green-600 dark:text-green-500">
            Se sincronizará automáticamente cuando haya conexión. También puede sincronizarla desde{' '}
            <Link href={enEspacio('/campo/sincronizacion')} className="underline font-semibold">
              Sincronización Offline
            </Link>
            .
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-3 justify-end pb-8">
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('borrador')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-[12px] border border-[#185FA5] text-[#185FA5] hover:bg-[#185FA5]/5 disabled:opacity-50"
        >
          Guardar borrador
        </button>
        <button
          type="button"
          disabled={guardando}
          onClick={() => void guardar('firmas')}
          className="flex items-center gap-2 px-4 py-2 rounded-lg text-[12px] bg-[#185FA5] text-white hover:bg-[#134a84] disabled:opacity-50"
        >
          Guardar y firmar
        </button>
      </div>
    </div>
  );
}
