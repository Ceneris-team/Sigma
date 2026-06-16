'use client';

import { useCallback, useEffect, useMemo, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  IconArrowLeft,
  IconDeviceFloppy,
  IconLoader2,
  IconX,
} from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { SerieBuscador } from '../components/SerieBuscador';
import { buscarEquipoCacheado, cargarCatalogosCampo, construirFichaOfflinePendiente, type EquipoProyectoCache, guardarFichaPendiente, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';

const ESTADO_CAL_LABEL: Record<string, string> = {
  vigente: 'Vigente',
  por_vencer: 'Por vencer',
  vencida: 'Vencida',
  sin_certificado: 'Sin certificado',
};

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]';

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface Agente {
  id: string;
  nombre: string;
}

interface EquipoSerie {
  id: string;
  numeroSerie: string;
  marca: string | null;
  modelo: string | null;
  tipo: string;
  categoria: string;
  estadoCalibracion: string;
  asignadoAlProyecto?: boolean;
}

interface FilaEvaluacion {
  puesto: string;
  proteccionAuditiva: string;
}

interface FilaFuente {
  fuente: string;
  marca: string;
  modelo: string;
  serie: string;
  puestoExpuesto: string;
  jornada: string;
}

function esSonometro(tipoNombre: string): boolean {
  const n = tipoNombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return n.includes('sonomet') || n.includes('decibel') || n.includes('ruido');
}

function esCalibrador(tipoNombre: string): boolean {
  const n = tipoNombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return n.includes('calibr');
}

function filasEvaluacionVacias(): FilaEvaluacion[] {
  return Array.from({ length: 4 }, () => ({ puesto: '', proteccionAuditiva: '' }));
}

function filasFuenteVacias(): FilaFuente[] {
  return Array.from({ length: 4 }, () => ({
    fuente: '',
    marca: '',
    modelo: '',
    serie: '',
    puestoExpuesto: '',
    jornada: '',
  }));
}

function SonometriaForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [agenteId, setAgenteId] = useState('');
  const [proyectoId, setProyectoId] = useState(proyectoIdParam);
  const [codigoCadena, setCodigoCadena] = useState('');
  const [monitoristaPrefill, setMonitoristaPrefill] = useState('');
  const monitoristaNombre = useMemo(() => {
    if (monitoristaPrefill) return monitoristaPrefill;
    if (usuario) return `${usuario.nombres} ${usuario.apellidos}`.trim();
    return '';
  }, [monitoristaPrefill, usuario]);

  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [fichaId, setFichaId] = useState<string | undefined>();
  const [apiOnline, setApiOnline] = useState(true);
  const [guardadoOffline, setGuardadoOffline] = useState(false);

  const [fechaCampo, setFechaCampo] = useState('');
  const [areaEvaluada, setAreaEvaluada] = useState('');
  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFin, setHoraFin] = useState('17:00');

  const [serieSonometro, setSerieSonometro] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [marcaSonometro, setMarcaSonometro] = useState('');
  const [modeloSonometro, setModeloSonometro] = useState('');
  const [estadoCalSonometro, setEstadoCalSonometro] = useState('');
  const [errorSonometro, setErrorSonometro] = useState('');
  const [buscandoSonometro, setBuscandoSonometro] = useState(false);

  const [serieCalibrador, setSerieCalibrador] = useState('');
  const [calibradorId, setCalibradorId] = useState('');
  const [marcaCalibrador, setMarcaCalibrador] = useState('');
  const [modeloCalibrador, setModeloCalibrador] = useState('');
  const [estadoCalCalibrador, setEstadoCalCalibrador] = useState('');
  const [errorCalibrador, setErrorCalibrador] = useState('');
  const [buscandoCalibrador, setBuscandoCalibrador] = useState(false);

  const [tasaCambio, setTasaCambio] = useState('3');
  const [ponderacion, setPonderacion] = useState('A');
  const [respuesta, setRespuesta] = useState('Slow');
  const [ambiente, setAmbiente] = useState<'cerro' | 'abierto' | 'semi abierto'>('abierto');

  const [precalibracion, setPrecalibracion] = useState('');
  const [postcalibracion, setPostcalibracion] = useState('');
  const [lMax, setLMax] = useState('');
  const [lMin, setLMin] = useState('');
  const [lPico, setLPico] = useState('');
  const [dosis, setDosis] = useState('');
  const [leq, setLeq] = useState('');
  const [twa12, setTwa12] = useState('');

  const [filasEvaluacion, setFilasEvaluacion] = useState<FilaEvaluacion[]>(() => filasEvaluacionVacias());
  const [filasFuente, setFilasFuente] = useState<FilaFuente[]>(() => filasFuenteVacias());
  const [descripcionFuente1, setDescripcionFuente1] = useState('');
  const [descripcionFuente2, setDescripcionFuente2] = useState('');
  const [descripcionFuente3, setDescripcionFuente3] = useState('');
  const [descripcionFuente4, setDescripcionFuente4] = useState('');
  const [descripcionAmbiente, setDescripcionAmbiente] = useState('');
  const [observaciones, setObservaciones] = useState('');

  const tasaPonderacionRespuesta = useMemo(
    () => `${tasaCambio}dB / ${ponderacion} / ${respuesta}`,
    [tasaCambio, ponderacion, respuesta],
  );

  const cargarPrefill = useCallback(async (pid: string) => {
    if (!pid) return;
    try {
      const qs = new URLSearchParams({ proyecto_id: pid });
      const data = await apiFetch<{
        agente: Agente;
        empresa: string;
        fechaCampo: string;
        codigoCadena: string;
        monitorista: { nombre: string } | null;
      }>(`/monitoreo/sonometria/prefill?${qs}`);
      setAgenteId(data.agente.id);
      setCodigoCadena(data.codigoCadena);
      setFechaCampo(data.fechaCampo);
      if (data.monitorista?.nombre) setMonitoristaPrefill(data.monitorista.nombre);
    } catch {
      /* Sin conexión: agenteId ya se resolvió desde el catálogo cacheado. */
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const son = agentes.find((a) => a.nombre === 'Sonometría');
        if (son) setAgenteId(son.id);
        if (proyectoIdParam) {
          if (offline) setProyectoId(proyectoIdParam);
          else await cargarPrefill(proyectoIdParam);
          void precargarRosterProyecto(
            proyectoIdParam,
            () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
            () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${proyectoIdParam}`),
          );
        }
      } catch (e) {
        setError(getErrorMessage(e, 'Error al cargar datos.'));
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill]);

  const limpiarSonometro = useCallback(() => {
    setEquipoId('');
    setMarcaSonometro('');
    setModeloSonometro('');
    setEstadoCalSonometro('');
  }, []);

  const limpiarCalibrador = useCallback(() => {
    setCalibradorId('');
    setMarcaCalibrador('');
    setModeloCalibrador('');
    setEstadoCalCalibrador('');
  }, []);

  const buscarEquipo = useCallback(
    async (serie: string, tipo: 'sonometro' | 'calibrador', proyectoOverride?: string) => {
      const setErr = tipo === 'sonometro' ? setErrorSonometro : setErrorCalibrador;
      const setBuscando = tipo === 'sonometro' ? setBuscandoSonometro : setBuscandoCalibrador;
      const s = serie.trim();
      if (!s) {
        setErr('');
        if (tipo === 'sonometro') limpiarSonometro();
        else limpiarCalibrador();
        return;
      }
      const pid = proyectoOverride ?? proyectoId;
      if (!pid) {
        setErr('Seleccione el proyecto antes de buscar por número de serie.');
        return;
      }
      setBuscando(true);
      setErr('');
      try {
        const eq = await apiFetch<EquipoSerie>(
          `/equipos/serie/${encodeURIComponent(s)}?proyecto_id=${pid}`,
        );
        if (tipo === 'sonometro' && !esSonometro(eq.tipo) && eq.categoria === 'calibrador') {
          setErr('El equipo no es un sonómetro.');
          limpiarSonometro();
          return;
        }
        if (tipo === 'calibrador' && eq.categoria !== 'calibrador' && !esCalibrador(eq.tipo)) {
          setErr('El equipo no es un calibrador.');
          limpiarCalibrador();
          return;
        }
        const avisos: string[] = [];
        if (eq.estadoCalibracion === 'vencida') avisos.push('Calibración vencida.');
        if (eq.estadoCalibracion === 'sin_certificado') avisos.push('Sin certificado vigente.');
        if (eq.asignadoAlProyecto === false) avisos.push('No asignado al proyecto.');
        setErr(avisos.join(' ') || '');
        if (tipo === 'sonometro') {
          setEquipoId(eq.id);
          setMarcaSonometro(eq.marca ?? '');
          setModeloSonometro(eq.modelo ?? '');
          setEstadoCalSonometro(ESTADO_CAL_LABEL[eq.estadoCalibracion] ?? eq.estadoCalibracion);
        } else {
          setCalibradorId(eq.id);
          setMarcaCalibrador(eq.marca ?? '');
          setModeloCalibrador(eq.modelo ?? '');
          setEstadoCalCalibrador(ESTADO_CAL_LABEL[eq.estadoCalibracion] ?? eq.estadoCalibracion);
        }
      } catch (e) {
        const cached = buscarEquipoCacheado(pid, s);
        if (cached) {
          if (tipo === 'sonometro' && !esSonometro(cached.tipoNombre)) {
            setErr('El equipo no es un sonómetro.');
            limpiarSonometro();
          } else if (tipo === 'calibrador' && !esCalibrador(cached.tipoNombre)) {
            setErr('El equipo no es un calibrador.');
            limpiarCalibrador();
          } else {
            const avisos: string[] = [];
            if (cached.estadoCalibracion === 'vencida') avisos.push('Calibración vencida.');
            if (cached.estadoCalibracion === 'sin_certificado') avisos.push('Sin certificado de calibración vigente.');
            setErr(avisos.join(' ') || '');
            if (tipo === 'sonometro') {
              setEquipoId(cached.id);
              setMarcaSonometro(cached.marca ?? '');
              setModeloSonometro(cached.modelo ?? '');
              setEstadoCalSonometro(ESTADO_CAL_LABEL[cached.estadoCalibracion] ?? cached.estadoCalibracion);
            } else {
              setCalibradorId(cached.id);
              setMarcaCalibrador(cached.marca ?? '');
              setModeloCalibrador(cached.modelo ?? '');
              setEstadoCalCalibrador(ESTADO_CAL_LABEL[cached.estadoCalibracion] ?? cached.estadoCalibracion);
            }
          }
        } else {
          setErr(getErrorMessage(e, 'Equipo no encontrado.'));
          if (tipo === 'sonometro') limpiarSonometro();
          else limpiarCalibrador();
        }
      } finally {
        setBuscando(false);
      }
    },
    [proyectoId, limpiarSonometro, limpiarCalibrador],
  );

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  const actualizarFilaEvaluacion = (idx: number, campo: keyof FilaEvaluacion, valor: string) => {
    setFilasEvaluacion((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const actualizarFilaFuente = (idx: number, campo: keyof FilaFuente, valor: string) => {
    setFilasFuente((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const buildPayload = (accion: 'borrador' | 'firmas') => ({
    accion,
    fichaId,
    codigoCadena,
    proyectoId,
    equipoId,
    calibradorEquipoId: calibradorId || undefined,
    agenteId,
    fechaCampo,
    horaInicio,
    horaFin,
    puntoMonitoreo: areaEvaluada.trim() || undefined,
    valorMin: lMin ? Number(lMin) : undefined,
    valorMax: lMax ? Number(lMax) : undefined,
    valorPico: lPico ? Number(lPico) : undefined,
    valorTwa: twa12 ? Number(twa12) : undefined,
    notasCampo: observaciones || undefined,
    datosAgente: {
      empresa: EMPRESA_DEFAULT,
      monitorista: monitoristaNombre,
      areaEvaluada: areaEvaluada.trim() || undefined,
      tasaCambio: Number(tasaCambio) || 3,
      ponderacion,
      respuesta,
      tasaPonderacionRespuesta,
      ambiente,
      precalibracion: precalibracion || undefined,
      postcalibracion: postcalibracion || undefined,
      dosis: dosis || undefined,
      leq: leq || undefined,
      twa12: twa12 || undefined,
      filasEvaluacion: filasEvaluacion.map((f) => ({
        puesto: f.puesto.trim() || '—',
        proteccionAuditiva: f.proteccionAuditiva.trim() || '—',
      })),
      filasFuente: filasFuente.map((f) => ({
        fuente: f.fuente.trim() || '—',
        marca: f.marca.trim() || '—',
        modelo: f.modelo.trim() || '—',
        serie: f.serie.trim() || '—',
        puestoExpuesto: f.puestoExpuesto.trim() || '—',
        jornada: f.jornada.trim() || '—',
      })),
      descripcionFuente1: descripcionFuente1 || undefined,
      descripcionFuente2: descripcionFuente2 || undefined,
      descripcionFuente3: descripcionFuente3 || undefined,
      descripcionFuente4: descripcionFuente4 || undefined,
      descripcionAmbiente: descripcionAmbiente || undefined,
      observaciones: observaciones || undefined,
      serieSonometro,
      serieCalibrador,
    },
  });

  const validarAntesDeGuardar = (accion: 'borrador' | 'firmas'): string | null => {
    if (!proyectoId) return 'Seleccione un proyecto.';
    if (!agenteId) return 'No se pudo cargar el agente Sonometría. Recargue la página.';
    if (!fechaCampo) return 'Indique la fecha de campo.';
    if (!equipoId) return 'Registre el sonómetro por número de serie.';
    if (horaFin <= horaInicio) return 'La hora de fin debe ser posterior a la de inicio.';
    if (accion === 'firmas' && !areaEvaluada.trim()) {
      return 'El área evaluada es obligatoria.';
    }
    return null;
  };

  const guardar = async (accion: 'borrador' | 'firmas') => {
    const validacion = validarAntesDeGuardar(accion);
    if (validacion) {
      setError(validacion);
      return;
    }
    setError('');

    if (!apiOnline) {
      if (!areaEvaluada.trim()) {
        setError('El área evaluada es obligatoria para guardar sin conexión.');
        return;
      }
      guardarFichaPendiente(construirFichaOfflinePendiente(buildPayload(accion)));
      setGuardadoOffline(true);
      setTimeout(() => setGuardadoOffline(false), 8000);
      return;
    }

    setGuardando(true);
    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string; siguientePaso: string }>(
        '/monitoreo/fichas/sonometria',
        { method: 'POST', body: buildPayload(accion) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
    } catch (e) {
      setError(getErrorMessage(e, 'Error al guardar.'));
    } finally {
      setGuardando(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20 text-gray-400">
        <IconLoader2 className="animate-spin mr-2" size={18} /> Cargando formulario...
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <Link href="/campo" className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600">
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      <div className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              Sonometría de Ruido
            </h1>
            <p className="text-[12px] text-gray-500 mt-1">
              Código de evaluación:{' '}
              <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">Formulario GLO-PY-PR-01-F-02</p>
          </div>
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
        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.06] space-y-3">
          <div>
            <label className="text-[10.5px] font-semibold uppercase tracking-wide text-gray-500 block mb-1">
              Proyecto
            </label>
            <select
              value={proyectoId}
              onChange={(e) => {
                const nextId = e.target.value;
                setProyectoId(nextId);
                if (nextId) void cargarPrefill(nextId);
                else setCodigoCadena('');
                if (nextId && serieSonometro.trim()) void buscarEquipo(serieSonometro, 'sonometro', nextId);
                if (nextId && serieCalibrador.trim()) void buscarEquipo(serieCalibrador, 'calibrador', nextId);
                if (nextId) {
                  void precargarRosterProyecto(
                    nextId,
                    () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${nextId}`),
                    () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${nextId}`),
                  );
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
          </div>
          {proyectoId ? (
            <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede" soloLectura />
          ) : (
            <p className="text-[11px] text-gray-400">Seleccione un proyecto para ver la sede asignada.</p>
          )}
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Monitorista</label>
            <input readOnly value={monitoristaNombre} className={inputReadonly} />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-[12px] text-red-600">{error}</div>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Datos generales</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">Empresa</label>
            <input readOnly value={EMPRESA_DEFAULT} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Fecha de campo</label>
            <input
              type="date"
              value={fechaCampo}
              onChange={(e) => setFechaCampo(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Área evaluada *</label>
            <input
              value={areaEvaluada}
              onChange={(e) => setAreaEvaluada(e.target.value)}
              placeholder="Ej. Taller de mantenimiento"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipos</h2>
        {!proyectoId && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 rounded-lg px-3 py-2">
            Seleccione el proyecto arriba antes de buscar equipos por serie.
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SerieBuscador
            titulo="Sonómetro — N° serie"
            requerido
            serie={serieSonometro}
            marca={marcaSonometro}
            modelo={modeloSonometro}
            estadoCal={estadoCalSonometro}
            validando={buscandoSonometro}
            error={errorSonometro}
            onSerieChange={(v) => {
              setSerieSonometro(v);
              setErrorSonometro('');
              limpiarSonometro();
            }}
            proyectoId={proyectoId}
            filtroTipo="sonom"
            onSerieSelect={(s) => void buscarEquipo(s, 'sonometro')}
            onBlur={() => {
              if (serieSonometro.trim()) void buscarEquipo(serieSonometro, 'sonometro');
            }}
          />
          <SerieBuscador
            titulo="Calibrador — N° serie"
            serie={serieCalibrador}
            marca={marcaCalibrador}
            modelo={modeloCalibrador}
            estadoCal={estadoCalCalibrador}
            validando={buscandoCalibrador}
            error={errorCalibrador}
            onSerieChange={(v) => {
              setSerieCalibrador(v);
              setErrorCalibrador('');
              limpiarCalibrador();
            }}
            proyectoId={proyectoId}
            filtroTipo="calibr"
            onSerieSelect={(s) => void buscarEquipo(s, 'calibrador')}
            onBlur={() => {
              if (serieCalibrador.trim()) void buscarEquipo(serieCalibrador, 'calibrador');
            }}
          />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Criterios técnicos</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Tasa de cambio (dB)</label>
            <input
              type="number"
              step="0.1"
              value={tasaCambio}
              onChange={(e) => setTasaCambio(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Ponderación</label>
            <select value={ponderacion} onChange={(e) => setPonderacion(e.target.value)} className={inputCls}>
              <option value="A">A</option>
              <option value="C">C</option>
              <option value="Z">Z</option>
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Respuesta</label>
            <select value={respuesta} onChange={(e) => setRespuesta(e.target.value)} className={inputCls}>
              <option value="Slow">Slow</option>
              <option value="Fast">Fast</option>
              <option value="Impulse">Impulse</option>
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Combinado</label>
            <input readOnly value={tasaPonderacionRespuesta} className={inputReadonly} />
          </div>
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Ambiente</label>
          <select value={ambiente} onChange={(e) => setAmbiente(e.target.value as typeof ambiente)} className={inputCls}>
            <option value="cerro">Cerro</option>
            <option value="abierto">Abierto</option>
            <option value="semi abierto">Semi abierto</option>
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora inicio</label>
            <input
              type="time"
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Hora fin</label>
            <input
              type="time"
              value={horaFin}
              onChange={(e) => setHoraFin(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Resultados</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Pre-calibración dB(A)</label>
            <input
              type="number"
              step="0.1"
              value={precalibracion}
              onChange={(e) => setPrecalibracion(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Post-calibración dB(A)</label>
            <input
              type="number"
              step="0.1"
              value={postcalibracion}
              onChange={(e) => setPostcalibracion(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">L máx dB(A)</label>
            <input type="number" step="0.1" value={lMax} onChange={(e) => setLMax(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">L mín dB(A)</label>
            <input type="number" step="0.1" value={lMin} onChange={(e) => setLMin(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">L pico dB(A)</label>
            <input type="number" step="0.1" value={lPico} onChange={(e) => setLPico(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">DOSIS (%)</label>
            <input type="number" step="0.1" value={dosis} onChange={(e) => setDosis(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Leq dB(A)</label>
            <input type="number" step="0.1" value={leq} onChange={(e) => setLeq(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">TWA(12) dB(A)</label>
            <input type="number" step="0.1" value={twa12} onChange={(e) => setTwa12(e.target.value)} className={inputCls} />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Puestos que laboran dentro del área evaluada
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                <th className="p-2 border border-black/[0.08] w-10">N°</th>
                <th className="p-2 border border-black/[0.08]">Puesto</th>
                <th className="p-2 border border-black/[0.08]">Protección auditiva (detallar)</th>
              </tr>
            </thead>
            <tbody>
              {filasEvaluacion.map((fila, idx) => (
                <tr key={idx}>
                  <td className="p-2 border border-black/[0.08] text-center font-semibold">
                    {String(idx + 1).padStart(2, '0')}
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.puesto}
                      onChange={(e) => actualizarFilaEvaluacion(idx, 'puesto', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.proteccionAuditiva}
                      onChange={(e) => actualizarFilaEvaluacion(idx, 'proteccionAuditiva', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Fuentes de ruido</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                <th className="p-2 border border-black/[0.08] w-10">N°</th>
                <th className="p-2 border border-black/[0.08]">Fuente(s) de ruido</th>
                <th className="p-2 border border-black/[0.08]">Marca</th>
                <th className="p-2 border border-black/[0.08]">Modelo</th>
                <th className="p-2 border border-black/[0.08]">Serie</th>
                <th className="p-2 border border-black/[0.08]">Puesto expuesto</th>
                <th className="p-2 border border-black/[0.08]">Jornada</th>
              </tr>
            </thead>
            <tbody>
              {filasFuente.map((fila, idx) => (
                <tr key={idx}>
                  <td className="p-2 border border-black/[0.08] text-center font-semibold">
                    {String(idx + 1).padStart(2, '0')}
                  </td>
                  {(['fuente', 'marca', 'modelo', 'serie', 'puestoExpuesto', 'jornada'] as const).map((campo) => (
                    <td key={campo} className="p-1 border border-black/[0.08]">
                      <input
                        value={fila[campo]}
                        onChange={(e) => actualizarFilaFuente(idx, campo, e.target.value)}
                        className={inputCls}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-3 pt-2 border-t border-black/[0.06] dark:border-white/[0.06]">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Descripción fuente 1</label>
            <textarea
              value={descripcionFuente1}
              onChange={(e) => setDescripcionFuente1(e.target.value)}
              rows={2}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Descripción fuente 2</label>
            <textarea
              value={descripcionFuente2}
              onChange={(e) => setDescripcionFuente2(e.target.value)}
              rows={2}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Descripción fuente 3</label>
            <textarea
              value={descripcionFuente3}
              onChange={(e) => setDescripcionFuente3(e.target.value)}
              rows={2}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Descripción fuente 4</label>
            <textarea
              value={descripcionFuente4}
              onChange={(e) => setDescripcionFuente4(e.target.value)}
              rows={2}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Observaciones</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción del ambiente</label>
          <textarea
            value={descripcionAmbiente}
            onChange={(e) => setDescripcionAmbiente(e.target.value)}
            rows={3}
            className={inputCls}
          />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Observaciones</label>
          <textarea
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            rows={2}
            className={inputCls}
          />
        </div>
        <p className="text-[10px] text-gray-400">
          Tras guardar, capture las firmas (monitorista y SOMA). La{' '}
          <strong>FICHA DE CAMPO PDF</strong> se descarga en{' '}
          <Link href="/informes" className="text-[#185FA5] hover:underline">Informes</Link> → Sonometría → Fichas de campo PDF.
        </p>
      </section>

      {guardadoOffline && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
          <p className="font-bold mb-1">✓ Ficha guardada localmente</p>
          <p className="text-xs text-green-600 dark:text-green-500">
            Se sincronizará automáticamente cuando haya conexión. Luego complete las firmas en{' '}
            <Link href="/campo/firmas-pendientes" className="underline font-semibold">
              Firmas pendientes
            </Link>
            .
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pb-8">
        <button
          type="button"
          onClick={() => router.push('/campo')}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] text-gray-500 border border-black/[0.08] cursor-pointer"
        >
          <IconX size={14} /> Cancelar
        </button>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar('borrador')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] border disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : <IconDeviceFloppy size={14} />}
            Guardar borrador
          </button>
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar('firmas')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
            Guardar y capturar firmas
          </button>
        </div>
      </div>
    </div>
  );
}

export default function SonometriaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <SonometriaForm />
    </Suspense>
  );
}
