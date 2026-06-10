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
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';

const ESTADO_CAL_LABEL: Record<string, string> = {
  vigente: 'Vigente',
  por_vencer: 'Por vencer',
  vencida: 'Vencida',
  sin_certificado: 'Sin certificado',
};

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

interface Proyecto { id: string; codigo: string | null; nombre: string; }
interface Agente { id: string; nombre: string; }
interface PersonalResult {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  nombreCompleto?: string;
  puestoReal?: string | null;
  area?: string | null;
}

const DNI_MAX_DIGITOS = 8;

interface EquipoCatalogo {
  id: string;
  numeroSerie: string;
  marca: string | null;
  modelo: string | null;
  tipoNombre: string;
  estadoCalibracion: string;
}

function categoriaEquipo(tipoNombre: string): 'dosimetro' | 'calibrador' | 'otro' {
  const n = tipoNombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (n.includes('dosimet')) return 'dosimetro';
  if (n.includes('calibr')) return 'calibrador';
  return 'otro';
}

interface SerieBuscadorProps {
  titulo: string;
  requerido?: boolean;
  serie: string;
  marca: string;
  modelo: string;
  estadoCal: string;
  listaAbierta: boolean;
  sugerencias: EquipoCatalogo[];
  cargandoLista: boolean;
  validando: boolean;
  error: string;
  onSerieChange: (v: string) => void;
  onFocus: () => void;
  onBlur: () => void;
  onSeleccionar: (serie: string) => void;
}

function SerieBuscador({
  titulo,
  requerido,
  serie,
  marca,
  modelo,
  estadoCal,
  listaAbierta,
  sugerencias,
  cargandoLista,
  validando,
  error,
  onSerieChange,
  onFocus,
  onBlur,
  onSeleccionar,
}: SerieBuscadorProps) {
  return (
    <div className="space-y-1.5">
      <label className="text-[10.5px] text-gray-500 block">
        {titulo}{requerido && ' *'}
      </label>
      <div className="relative">
        <input
          value={serie}
          onChange={(e) => onSerieChange(e.target.value)}
          onFocus={onFocus}
          onBlur={onBlur}
          placeholder="Escriba y seleccione de la lista"
          className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]"
        />
        {(validando || cargandoLista) && (
          <IconLoader2 size={14} className="absolute right-2 top-2.5 animate-spin text-gray-400" />
        )}
      </div>
      {listaAbierta && serie.trim() && (
        <div className="rounded-lg border border-black/[0.08] dark:border-white/[0.08] overflow-hidden bg-white dark:bg-[#0a1828]">
          <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 bg-gray-50 dark:bg-[#0e1c2f]">
            Series encontradas ({sugerencias.length})
          </p>
          <ul className="max-h-32 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.05]">
            {cargandoLista ? (
              <li className="px-3 py-2 text-[11px] text-gray-500">Buscando…</li>
            ) : sugerencias.length === 0 ? (
              <li className="px-3 py-2 text-[11px] text-gray-500">Sin coincidencias</li>
            ) : (
              sugerencias.map((eq) => (
                <li key={eq.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSeleccionar(eq.numeroSerie);
                    }}
                    className="w-full text-left px-3 py-2 text-[12px] hover:bg-blue-50 dark:hover:bg-blue-900/20"
                  >
                    <span className="font-mono font-semibold text-[#185FA5]">{eq.numeroSerie}</span>
                    <span className="ml-2 text-gray-500 dark:text-gray-400">
                      {[eq.marca, eq.modelo].filter(Boolean).join(' ')}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
      {error && (
        <p className={`text-[10px] ${error.includes('Seleccione') ? 'text-amber-600' : 'text-red-500'}`}>
          {error}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 pt-1">
        <div>
          <label className="text-[10px] text-gray-400 block mb-0.5">Marca</label>
          <input type="text" readOnly value={marca} placeholder="—" className={inputReadonly} />
        </div>
        <div>
          <label className="text-[10px] text-gray-400 block mb-0.5">Modelo</label>
          <input type="text" readOnly value={modelo} placeholder="—" className={inputReadonly} />
        </div>
        <div className="col-span-2">
          <label className="text-[10px] text-gray-400 block mb-0.5">Estado de calibración</label>
          <input type="text" readOnly value={estadoCal} placeholder="—" className={inputReadonly} />
        </div>
      </div>
    </div>
  );
}

interface EquipoSerie {
  id: string;
  numeroSerie: string;
  marca: string | null;
  modelo: string | null;
  categoria: string;
  estadoCalibracion: string;
  asignadoAlProyecto?: boolean;
  certificadoVigente: { numeroCertificado: string } | null;
}

function DosimetriaForm() {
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

  const [fechaCampo, setFechaCampo] = useState('');
  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFin, setHoraFin] = useState('17:00');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [dniListaAbierta, setDniListaAbierta] = useState(false);
  const [sugerenciasDni, setSugerenciasDni] = useState<PersonalResult[]>([]);
  const [cargandoSugerenciasDni, setCargandoSugerenciasDni] = useState(false);
  const [buscandoTrabajador, setBuscandoTrabajador] = useState(false);
  const [errorDni, setErrorDni] = useState('');

  const [serieDosimetro, setSerieDosimetro] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [marcaDosimetro, setMarcaDosimetro] = useState('');
  const [modeloDosimetro, setModeloDosimetro] = useState('');
  const [estadoCalDosimetro, setEstadoCalDosimetro] = useState('');
  const [errorDosimetro, setErrorDosimetro] = useState('');
  const [buscandoDosimetro, setBuscandoDosimetro] = useState(false);
  const [serieDosimetroListaAbierta, setSerieDosimetroListaAbierta] = useState(false);
  const [sugerenciasDosimetro, setSugerenciasDosimetro] = useState<EquipoCatalogo[]>([]);
  const [cargandoSugerenciasDosimetro, setCargandoSugerenciasDosimetro] = useState(false);

  const [serieCalibrador, setSerieCalibrador] = useState('');
  const [calibradorId, setCalibradorId] = useState('');
  const [marcaCalibrador, setMarcaCalibrador] = useState('');
  const [modeloCalibrador, setModeloCalibrador] = useState('');
  const [estadoCalCalibrador, setEstadoCalCalibrador] = useState('');
  const [errorCalibrador, setErrorCalibrador] = useState('');
  const [buscandoCalibrador, setBuscandoCalibrador] = useState(false);
  const [serieCalibradorListaAbierta, setSerieCalibradorListaAbierta] = useState(false);
  const [sugerenciasCalibrador, setSugerenciasCalibrador] = useState<EquipoCatalogo[]>([]);
  const [cargandoSugerenciasCalibrador, setCargandoSugerenciasCalibrador] = useState(false);

  const [respuesta, setRespuesta] = useState<'SLOW' | 'FAST'>('SLOW');
  const [tasaCambio, setTasaCambio] = useState('1');
  const [ponderacion, setPonderacion] = useState('A');
  const [precalibracionDb, setPrecalibracionDb] = useState('');
  const [postcalibracionDb, setPostcalibracionDb] = useState('');
  const [periodoEvaluacion, setPeriodoEvaluacion] = useState('');
  const [estrategiaMuestreo, setEstrategiaMuestreo] = useState('');
  const [lmp, setLmp] = useState('85');

  const [valorMin, setValorMin] = useState('');
  const [valorMax, setValorMax] = useState('');
  const [valorPico, setValorPico] = useState('');
  const [valorTwa, setValorTwa] = useState('');
  const [dosisPorcentaje, setDosisPorcentaje] = useState('');
  const [twa12DbA, setTwa12DbA] = useState('');
  const [lpAeqT, setLpAeqT] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [actividades, setActividades] = useState('');
  const [fuentesRuido, setFuentesRuido] = useState('');
  const [descripcionAmbiente, setDescripcionAmbiente] = useState('');
  const [puestosLaboresConjuntas, setPuestosLaboresConjuntas] = useState('');
  const [informacionAdicional, setInformacionAdicional] = useState('');
  const [protDescripcion, setProtDescripcion] = useState('');
  const [protOrejeras, setProtOrejeras] = useState(false);
  const [protTapones, setProtTapones] = useState(false);
  const [protMarca, setProtMarca] = useState('');
  const [protModelo, setProtModelo] = useState('');
  const [protNrr, setProtNrr] = useState('');
  const [protUsoConstante, setProtUsoConstante] = useState(false);

  const cargarPrefill = useCallback(async (pid: string, dniVal?: string) => {
    if (!pid) return;
    const qs = new URLSearchParams({ proyecto_id: pid });
    if (dniVal?.trim()) qs.set('dni', dniVal.trim());
    const data = await apiFetch<{
      agente: Agente;
      proyecto: Proyecto;
      sede: { nombre: string };
      fechaCampo: string;
      codigoCadena: string;
      monitorista: { nombre: string } | null;
      trabajador: {
        personalId: string;
        dni: string;
        nombre: string;
        puesto: string | null;
        area: string | null;
      } | null;
    }>(`/monitoreo/dosimetria/prefill?${qs}`);
    setAgenteId(data.agente.id);
    setCodigoCadena(data.codigoCadena);
    setFechaCampo(data.fechaCampo);
    if (data.monitorista?.nombre) {
      setMonitoristaPrefill(data.monitorista.nombre);
    }
    if (data.trabajador) {
      setPersonalId(data.trabajador.personalId);
      setDni(data.trabajador.dni);
      setNombre(data.trabajador.nombre);
      setPuesto(data.trabajador.puesto ?? '');
      setArea(data.trabajador.area ?? '');
      setErrorDni('');
    } else if (dniVal?.trim()) {
      setPersonalId('');
      setNombre('');
      setPuesto('');
      setArea('');
      setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
    }
  }, []);

  const limpiarTrabajador = useCallback(() => {
    setPersonalId('');
    setNombre('');
    setPuesto('');
    setArea('');
    setErrorDni('');
  }, []);

  const buscarTrabajador = useCallback(async (dniVal?: string) => {
    const d = (dniVal ?? dni).trim();
    if (!d) {
      limpiarTrabajador();
      return;
    }
    setBuscandoTrabajador(true);
    setErrorDni('');
    try {
      if (!proyectoId) {
        setErrorDni('Seleccione el proyecto antes de buscar al trabajador.');
        return;
      }
      await cargarPrefill(proyectoId, d);
      setDniListaAbierta(false);
    } catch {
      limpiarTrabajador();
      setDni(d);
      setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
    } finally {
      setBuscandoTrabajador(false);
    }
  }, [dni, proyectoId, cargarPrefill, limpiarTrabajador]);

  const seleccionarDni = useCallback(
    (dniSel: string) => {
      setDni(dniSel);
      setDniListaAbierta(false);
      void buscarTrabajador(dniSel);
    },
    [buscarTrabajador],
  );

  useEffect(() => {
    if (!dniListaAbierta || !dni.trim() || !proyectoId) {
      if (!proyectoId) queueMicrotask(() => setSugerenciasDni([]));
      return;
    }
    const q = dni.trim();
    const timer = window.setTimeout(() => {
      setCargandoSugerenciasDni(true);
      const qs = new URLSearchParams({ q, proyecto_id: proyectoId });
      void apiFetch<PersonalResult[]>(`/monitoreo/personal/buscar?${qs}`)
        .then(setSugerenciasDni)
        .catch(() => setSugerenciasDni([]))
        .finally(() => setCargandoSugerenciasDni(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [dni, dniListaAbierta, proyectoId]);

  useEffect(() => {
    void (async () => {
      try {
        const [proys, agentes] = await Promise.all([
          apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          apiFetch<Agente[]>('/monitoreo/agentes'),
        ]);
        setProyectos(proys);
        const dos = agentes.find((a) => a.nombre === 'Dosimetría');
        if (dos) setAgenteId(dos.id);
        if (proyectoIdParam) await cargarPrefill(proyectoIdParam);
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Error al cargar datos.');
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill]);

  const limpiarDosimetro = useCallback(() => {
    setEquipoId('');
    setMarcaDosimetro('');
    setModeloDosimetro('');
    setEstadoCalDosimetro('');
  }, []);

  const limpiarCalibrador = useCallback(() => {
    setCalibradorId('');
    setMarcaCalibrador('');
    setModeloCalibrador('');
    setEstadoCalCalibrador('');
  }, []);

  const buscarEquipo = useCallback(async (
    serie: string,
    tipo: 'dosimetro' | 'calibrador',
    proyectoOverride?: string,
  ) => {
    const setErr = tipo === 'dosimetro' ? setErrorDosimetro : setErrorCalibrador;
    const setBuscando = tipo === 'dosimetro' ? setBuscandoDosimetro : setBuscandoCalibrador;
    const s = serie.trim();
    if (!s) {
      setErr('');
      if (tipo === 'dosimetro') limpiarDosimetro();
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
      if (tipo === 'dosimetro' && eq.categoria !== 'dosimetro') {
        setErr('El equipo no es un dosímetro.');
        limpiarDosimetro();
        return;
      }
      if (tipo === 'calibrador' && eq.categoria !== 'calibrador') {
        setErr('El equipo no es un calibrador.');
        limpiarCalibrador();
        return;
      }
      const avisos: string[] = [];
      if (eq.estadoCalibracion === 'vencida') avisos.push('Calibración vencida.');
      if (eq.estadoCalibracion === 'sin_certificado') avisos.push('Sin certificado de calibración vigente.');
      if (eq.asignadoAlProyecto === false) avisos.push('No asignado al proyecto.');
      setErr(avisos.join(' ') || '');
      if (tipo === 'dosimetro') {
        setEquipoId(eq.id);
        setMarcaDosimetro(eq.marca ?? '');
        setModeloDosimetro(eq.modelo ?? '');
        setEstadoCalDosimetro(ESTADO_CAL_LABEL[eq.estadoCalibracion] ?? eq.estadoCalibracion);
      } else {
        setCalibradorId(eq.id);
        setMarcaCalibrador(eq.marca ?? '');
        setModeloCalibrador(eq.modelo ?? '');
        setEstadoCalCalibrador(ESTADO_CAL_LABEL[eq.estadoCalibracion] ?? eq.estadoCalibracion);
      }
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Equipo no encontrado.');
      if (tipo === 'dosimetro') limpiarDosimetro();
      else limpiarCalibrador();
    } finally {
      setBuscando(false);
    }
  }, [proyectoId, limpiarDosimetro, limpiarCalibrador]);

  const cargarSugerenciasSerie = useCallback(
    async (q: string, tipo: 'dosimetro' | 'calibrador') => {
      const setLista = tipo === 'dosimetro' ? setSugerenciasDosimetro : setSugerenciasCalibrador;
      const setCargando = tipo === 'dosimetro' ? setCargandoSugerenciasDosimetro : setCargandoSugerenciasCalibrador;
      if (!q.trim()) {
        setLista([]);
        return;
      }
      setCargando(true);
      try {
        const rows = await apiFetch<EquipoCatalogo[]>(
          `/monitoreo/equipos?q=${encodeURIComponent(q.trim())}`,
        );
        setLista(rows.filter((r) => categoriaEquipo(r.tipoNombre) === tipo).slice(0, 20));
      } catch {
        setLista([]);
      } finally {
        setCargando(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!serieDosimetroListaAbierta || !serieDosimetro.trim()) return;
    const q = serieDosimetro.trim();
    const timer = window.setTimeout(() => {
      void cargarSugerenciasSerie(q, 'dosimetro');
    }, 250);
    return () => window.clearTimeout(timer);
  }, [serieDosimetro, serieDosimetroListaAbierta, cargarSugerenciasSerie]);

  useEffect(() => {
    if (!serieCalibradorListaAbierta || !serieCalibrador.trim()) return;
    const q = serieCalibrador.trim();
    const timer = window.setTimeout(() => {
      void cargarSugerenciasSerie(q, 'calibrador');
    }, 250);
    return () => window.clearTimeout(timer);
  }, [serieCalibrador, serieCalibradorListaAbierta, cargarSugerenciasSerie]);

  const seleccionarSerieDosimetro = useCallback(
    (s: string) => {
      setSerieDosimetro(s);
      setSerieDosimetroListaAbierta(false);
      void buscarEquipo(s, 'dosimetro');
    },
    [buscarEquipo],
  );

  const seleccionarSerieCalibrador = useCallback(
    (s: string) => {
      setSerieCalibrador(s);
      setSerieCalibradorListaAbierta(false);
      void buscarEquipo(s, 'calibrador');
    },
    [buscarEquipo],
  );

  const buildPayload = (accion: 'borrador' | 'generar') => ({
    accion,
    fichaId,
    codigoCadena,
    proyectoId,
    personalId: personalId || undefined,
    equipoId,
    calibradorEquipoId: calibradorId || undefined,
    agenteId,
    fechaCampo,
    horaInicio,
    horaFin,
    dniEvaluado: dni,
    nombreEvaluado: nombre,
    puestoEvaluado: puesto,
    areaEvaluado: area,
    valorMin: valorMin ? Number(valorMin) : undefined,
    valorMax: valorMax ? Number(valorMax) : undefined,
    valorPico: valorPico ? Number(valorPico) : undefined,
    valorTwa: valorTwa ? Number(valorTwa) : undefined,
    limitePermisible: lmp ? Number(lmp) : undefined,
    notasCampo: descripcionAmbiente || undefined,
    datosAgente: {
      respuesta,
      tasaCambio: Number(tasaCambio) || 1,
      ponderacion,
      precalibracionDb: precalibracionDb ? Number(precalibracionDb) : undefined,
      postcalibracionDb: postcalibracionDb ? Number(postcalibracionDb) : undefined,
      periodoEvaluacion,
      estrategiaMuestreo,
      lmp: lmp ? Number(lmp) : undefined,
      dosisPorcentaje: dosisPorcentaje ? Number(dosisPorcentaje) : undefined,
      twa12DbA: twa12DbA ? Number(twa12DbA) : undefined,
      lpAeqT: lpAeqT ? Number(lpAeqT) : undefined,
      actividadesMedicion: actividades,
      fuentesRuido,
      ubicacion: ubicacion || undefined,
      descripcionAmbiente: descripcionAmbiente || undefined,
      puestosLaboresConjuntas: puestosLaboresConjuntas || undefined,
      informacionAdicional: informacionAdicional || undefined,
      proteccionAuditiva: {
        descripcionUso: protDescripcion || undefined,
        orejeras: protOrejeras,
        tapones: protTapones,
        marca: protMarca || undefined,
        modelo: protModelo || undefined,
        nrr: protNrr ? Number(protNrr) : undefined,
        usoConstante: protUsoConstante,
      },
      monitorista: monitoristaNombre,
      serieDosimetro,
      serieCalibrador,
    },
  });

  const guardar = async (accion: 'borrador' | 'generar') => {
    setError('');
    setGuardando(true);
    try {
      const res = await apiFetch<{
        fichaId: string;
        codigoCadena: string;
        cadena?: { id: string; archivoPdfUrl?: string };
        siguientePaso: string;
      }>('/monitoreo/fichas/dosimetria', {
        method: 'POST',
        body: buildPayload(accion),
      });
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      if (accion === 'generar') {
        router.push(`/campo/firmas/${res.fichaId}`);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al guardar.');
    } finally {
      setGuardando(false);
    }
  };

  const cancelar = () => {
    if (window.confirm('¿Descartar los cambios de esta ficha de Dosimetría?')) {
      router.push('/campo');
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
        <div>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Dosimetría de Ruido
          </h1>
          <p className="text-[12px] text-gray-500 mt-1">
            Cadena de custodia:{' '}
            <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
          </p>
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
                if (!nextId) {
                  setCodigoCadena('');
                } else {
                  void cargarPrefill(nextId, dni);
                }
                if (nextId && serieDosimetro.trim()) {
                  void buscarEquipo(serieDosimetro, 'dosimetro', nextId);
                }
                if (nextId && serieCalibrador.trim()) {
                  void buscarEquipo(serieCalibrador, 'calibrador', nextId);
                }
              }}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]"
            >
              <option value="">Seleccionar proyecto...</option>
              {proyectos.map((p) => (
                <option key={p.id} value={p.id}>{p.codigo} — {p.nombre}</option>
              ))}
            </select>
          </div>
          {proyectoId ? (
            <ProyectoSedeHeaderBar proyectoId={proyectoId} label="Sede San Martín" soloLectura />
          ) : (
            <p className="text-[11px] text-gray-400 dark:text-[#3d5a72]">
              Seleccione un proyecto para ver la sede asignada al proyecto.
            </p>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-[12px] text-red-600">{error}</div>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Trabajador</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Fecha de campo</label>
            <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">DNI trabajador</label>
            {!proyectoId && (
              <p className="text-[10px] text-amber-600 dark:text-amber-400 mb-1">
                Seleccione el proyecto para buscar trabajadores asignados a ese proyecto.
              </p>
            )}
            <div className="relative">
              <input
                value={dni}
                disabled={!proyectoId}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, '').slice(0, DNI_MAX_DIGITOS);
                  setDni(val);
                  setDniListaAbierta(true);
                  setErrorDni('');
                  if (!val) {
                    limpiarTrabajador();
                    setSugerenciasDni([]);
                  }
                }}
                onFocus={() => setDniListaAbierta(true)}
                onBlur={() => {
                  window.setTimeout(() => setDniListaAbierta(false), 200);
                  if (dni.trim().length >= 1 && !personalId) {
                    void buscarTrabajador();
                  }
                }}
                placeholder="Escriba y seleccione de la lista"
                maxLength={DNI_MAX_DIGITOS}
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]"
              />
              {(buscandoTrabajador || cargandoSugerenciasDni) && (
                <IconLoader2 size={14} className="absolute right-2 top-2.5 animate-spin text-gray-400" />
              )}
            </div>
            {errorDni && <p className="text-[10px] text-red-500 mt-1">{errorDni}</p>}
            {dniListaAbierta && dni.trim() && (
              <div className="mt-2 rounded-lg border border-black/[0.08] dark:border-white/[0.08] overflow-hidden bg-white dark:bg-[#0a1828]">
                <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 bg-gray-50 dark:bg-[#0e1c2f]">
                  DNIs encontrados ({sugerenciasDni.length})
                </p>
                <ul className="max-h-36 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.05]">
                  {cargandoSugerenciasDni ? (
                    <li className="px-3 py-2 text-[11px] text-gray-500">Buscando…</li>
                  ) : sugerenciasDni.length === 0 ? (
                    <li className="px-3 py-2 text-[11px] text-gray-500">Sin coincidencias</li>
                  ) : (
                    sugerenciasDni.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            seleccionarDni(p.dni);
                          }}
                          className="w-full text-left px-3 py-2 text-[12px] hover:bg-blue-50 dark:hover:bg-blue-900/20"
                        >
                          <span className="font-mono font-semibold text-[#185FA5]">{p.dni}</span>
                          <span className="ml-2 text-gray-600 dark:text-gray-400">
                            {p.nombreCompleto ?? `${p.nombres} ${p.apellidos}`}
                          </span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Nombre</label>
            <input
              type="text"
              readOnly
              value={nombre}
              placeholder="Se autocompleta con el DNI"
              className={inputReadonly}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Puesto</label>
            <input
              type="text"
              readOnly
              value={puesto}
              placeholder="Se autocompleta con el DNI"
              className={inputReadonly}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Área</label>
            <input
              type="text"
              readOnly
              value={area}
              placeholder="Se autocompleta con el DNI"
              className={inputReadonly}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Monitorista</label>
            <input value={monitoristaNombre} readOnly
              placeholder="Se autocompleta al cargar el formulario"
              className={inputReadonly}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="text-[10.5px] text-gray-500 block mb-1">Zona donde labora</label>
            <input value={ubicacion} onChange={(e) => setUbicacion(e.target.value)}
              placeholder="Ej. Tajo Atocongo"
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">Hora inicio</label>
              <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
            </div>
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">Hora fin</label>
              <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipos</h2>
        {!proyectoId && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 rounded-lg px-3 py-2">
            Seleccione el proyecto arriba antes de buscar equipos por serie.
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <SerieBuscador
            titulo="Dosímetro — N° de serie"
            requerido
            serie={serieDosimetro}
            marca={marcaDosimetro}
            modelo={modeloDosimetro}
            estadoCal={estadoCalDosimetro}
            listaAbierta={serieDosimetroListaAbierta}
            sugerencias={sugerenciasDosimetro}
            cargandoLista={cargandoSugerenciasDosimetro}
            validando={buscandoDosimetro}
            error={errorDosimetro}
            onSerieChange={(v) => {
              setSerieDosimetro(v);
              setSerieDosimetroListaAbierta(true);
              setErrorDosimetro('');
              limpiarDosimetro();
              if (!v.trim()) setSugerenciasDosimetro([]);
            }}
            onFocus={() => setSerieDosimetroListaAbierta(true)}
            onBlur={() => {
              window.setTimeout(() => setSerieDosimetroListaAbierta(false), 200);
              if (serieDosimetro.trim() && !equipoId) {
                void buscarEquipo(serieDosimetro, 'dosimetro');
              }
            }}
            onSeleccionar={seleccionarSerieDosimetro}
          />
          <SerieBuscador
            titulo="Calibrador — N° de serie"
            requerido
            serie={serieCalibrador}
            marca={marcaCalibrador}
            modelo={modeloCalibrador}
            estadoCal={estadoCalCalibrador}
            listaAbierta={serieCalibradorListaAbierta}
            sugerencias={sugerenciasCalibrador}
            cargandoLista={cargandoSugerenciasCalibrador}
            validando={buscandoCalibrador}
            error={errorCalibrador}
            onSerieChange={(v) => {
              setSerieCalibrador(v);
              setSerieCalibradorListaAbierta(true);
              setErrorCalibrador('');
              limpiarCalibrador();
              if (!v.trim()) setSugerenciasCalibrador([]);
            }}
            onFocus={() => setSerieCalibradorListaAbierta(true)}
            onBlur={() => {
              window.setTimeout(() => setSerieCalibradorListaAbierta(false), 200);
              if (serieCalibrador.trim() && !calibradorId) {
                void buscarEquipo(serieCalibrador, 'calibrador');
              }
            }}
            onSeleccionar={seleccionarSerieCalibrador}
          />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Criterios técnicos</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Respuesta</label>
            <select value={respuesta} onChange={(e) => setRespuesta(e.target.value as 'SLOW' | 'FAST')}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]">
              <option value="SLOW">SLOW</option>
              <option value="FAST">FAST</option>
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Tasa de cambio</label>
            <input type="number" step="0.1" value={tasaCambio} onChange={(e) => setTasaCambio(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Ponderación</label>
            <select value={ponderacion} onChange={(e) => setPonderacion(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]">
              <option value="A">A</option>
              <option value="C">C</option>
              <option value="Z">Z</option>
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Pre-calibración dB(A)</label>
            <input type="number" step="0.1" value={precalibracionDb} onChange={(e) => setPrecalibracionDb(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Post-calibración dB(A)</label>
            <input type="number" step="0.1" value={postcalibracionDb} onChange={(e) => setPostcalibracionDb(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">LMP dB(A)</label>
            <input type="number" step="0.1" value={lmp} onChange={(e) => setLmp(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Período de evaluación</label>
          <input value={periodoEvaluacion} onChange={(e) => setPeriodoEvaluacion(e.target.value)}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Estrategia de muestreo</label>
          <input value={estrategiaMuestreo} onChange={(e) => setEstrategiaMuestreo(e.target.value)}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Resultados</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {[
            ['L mín', valorMin, setValorMin],
            ['L máx', valorMax, setValorMax],
            ['L pico', valorPico, setValorPico],
            ['TWA dB(A)', valorTwa, setValorTwa],
            ['LpAeqT', lpAeqT, setLpAeqT],
            ['DOSIS (%)', dosisPorcentaje, setDosisPorcentaje],
            ['TWA(12) dB(A)', twa12DbA, setTwa12DbA],
          ].map(([label, val, set]) => (
            <div key={label as string}>
              <label className="text-[10.5px] text-gray-500 block mb-1">{label as string}</label>
              <input type="number" step="0.1" value={val as string}
                onChange={(e) => (set as (v: string) => void)(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
            </div>
          ))}
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Tareas monitoreadas (tabla PDF)</label>
          <textarea value={actividades} onChange={(e) => setActividades(e.target.value)} rows={3}
            placeholder="Una tarea por línea. Formato: HORA | Descripción | Ubicación | Fuente de ruido"
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Fuentes de ruido (alternativo)</label>
          <textarea value={fuentesRuido} onChange={(e) => setFuentesRuido(e.target.value)} rows={2}
            placeholder="Opcional si no usa el formato con | en tareas"
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Protección auditiva</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción de uso (frecuencia de cambio)</label>
          <input value={protDescripcion} onChange={(e) => setProtDescripcion(e.target.value)}
            placeholder="Ej. Uso de orejeras, cambio 2-3 años aprox."
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <div className="flex flex-wrap gap-4 text-[12px]">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={protOrejeras} onChange={(e) => setProtOrejeras(e.target.checked)} />
            Orejeras
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={protTapones} onChange={(e) => setProtTapones(e.target.checked)} />
            Tapones
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={protUsoConstante} onChange={(e) => setProtUsoConstante(e.target.checked)} />
            Uso constante
          </label>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Marca</label>
            <input value={protMarca} onChange={(e) => setProtMarca(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Modelo</label>
            <input value={protModelo} onChange={(e) => setProtModelo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">NRR (dB)</label>
            <input type="number" step="0.1" value={protNrr} onChange={(e) => setProtNrr(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Página 2 — Observaciones</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción del ambiente / observaciones</label>
          <textarea value={descripcionAmbiente} onChange={(e) => setDescripcionAmbiente(e.target.value)} rows={3}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Puestos de labores conjuntas</label>
          <textarea value={puestosLaboresConjuntas} onChange={(e) => setPuestosLaboresConjuntas(e.target.value)} rows={2}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Información adicional</label>
          <textarea value={informacionAdicional} onChange={(e) => setInformacionAdicional(e.target.value)} rows={2}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828]" />
        </div>
        <p className="text-[10px] text-gray-400">
          Tras generar el reporte, completa las firmas del trabajador y SOMA. Carga el archivo del dosímetro en{' '}
          <Link href="/campo/carga-data" className="text-[#185FA5] hover:underline">Carga de data</Link>.
          La <strong>FICHA DE CAMPO (PDF)</strong> se descarga en{' '}
          <Link href="/informes" className="text-[#185FA5] hover:underline">Informes</Link> → botón{' '}
          <strong>Fichas de campo PDF</strong> en la tarjeta Dosimetría.
        </p>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 pb-8">
        <button type="button" onClick={cancelar}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] text-gray-500 border border-black/[0.08] hover:bg-gray-50">
          <IconX size={14} /> Cancelar
        </button>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={guardando || !proyectoId || !equipoId}
            onClick={() => void guardar('borrador')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] border border-black/[0.08] disabled:opacity-50">
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : <IconDeviceFloppy size={14} />}
            Guardar borrador
          </button>
          <button type="button" disabled={guardando || !proyectoId || !equipoId || !dni || !nombre}
            onClick={() => void guardar('generar')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium disabled:opacity-50">
            {guardando && <IconLoader2 size={14} className="animate-spin" />}
            Guardar y generar reporte
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DosimetriaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <DosimetriaForm />
    </Suspense>
  );
}
