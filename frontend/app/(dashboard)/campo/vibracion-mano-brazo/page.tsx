'use client';

import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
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
import {
  IconArrowLeft,
  IconLoader2,
  IconPhoto,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { notificarFichaRegistrada } from '@/modules/espacios/notificar-ficha';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { EquipoSelector } from '../components/EquipoSelector';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from '../components/NombreTrabajadorBuscador';
import { EppDinamico, eppInicial } from '../components/EppDinamico';
import {
  normalizarOtrosEpp,
  normalizarSeleccionEpp,
  resolverLabelsEpp,
  type EppFichaValor,
} from '../epp-dinamico.config';
import { buscarEquipoCacheado, cachePersonal, cargarCatalogosCampo, type EquipoProyectoCache, fileABase64, getPersonalCached, getRosterProyectoCached, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
import { useGuardadoOfflineConFirmas } from '../components/useGuardadoOfflineConFirmas';
import { useErrorFichaModal } from '../components/ErrorFichaModal';
import { usePreguntaFirmasBorrador } from '../components/usePreguntaFirmasBorrador';
import { parsearCsvVibracionManoBrazo } from '../vibracion-mano-brazo-data.parser';
import {
  parsearXlsxVibracionManoBrazo,
  type PuntoCalibracionVibracion,
  type PuntoPerfilMagnitud,
  type PuntoSerieTemporalVibracion,
} from '../vibracion-mano-brazo-xlsx.parser';
import { useCargarBorrador, hhmm } from '../useCargarBorrador';
import { nuevoId } from '@/lib/uuid';

interface EquipoPorSerieResultado {
  id: string;
  numeroSerie: string;
  marca: string | null;
  modelo: string | null;
  tipo: string;
  estadoCalibracion: string;
}

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-[#0a1828] text-gray-900 dark:text-gray-100';
const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-[#0a1828]/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

const EMPRESA_DEFAULT = 'San Martin Contratistas Generales';
const MAX_FILAS = 3;

interface Proyecto {
  id: string;
  codigo: string | null;
  nombre: string;
}

interface Agente {
  id: string;
  nombre: string;
}


interface FilaTarea {
  horaInicio: string;
  horaFin: string;
  descripcion: string;
  ubicacion: string;
}

interface FilaResultado {
  aeqx: string;
  aeqy: string;
  aeqz: string;
  aeqt: string;
  epp: string;
}

interface EquipoVibracion {
  equipo: string;
  marca: string;
  modelo: string;
  codigo: string;
  fechaFabricacion: string;
  fechaFuncionamiento: string;
  frecMantenimiento: string;
  fechaUltMantenimiento: string;
}

function filasTareaVacias(): FilaTarea[] {
  return Array.from({ length: MAX_FILAS }, () => ({
    horaInicio: '',
    horaFin: '',
    descripcion: '',
    ubicacion: '',
  }));
}

function SiNoOpciones({
  groupName,
  valor,
  onChange,
  disabled,
}: {
  groupName: string;
  valor: boolean | null;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 text-[11px] text-black dark:text-gray-100">
      <label className="flex items-center gap-1 cursor-pointer">
        <input
          type="radio"
          className="accent-black dark:accent-white"
          name={groupName}
          checked={valor === true}
          onChange={() => onChange(true)}
          disabled={disabled}
        />
        Sí, registrar
      </label>
      <label className="flex items-center gap-1 cursor-pointer">
        <input
          type="radio"
          className="accent-black dark:accent-white"
          name={groupName}
          checked={valor === false}
          onChange={() => onChange(false)}
          disabled={disabled}
        />
        No aplica
      </label>
    </div>
  );
}

function clampFechaAnio4(v: string): string {
  if (!v) return v;
  const m = v.match(/^(-?)(\d+)-(\d{2})-(\d{2})$/);
  if (!m) return v;
  const [, sign, y, mo, d] = m;
  if (y.length <= 4) return v;
  return `${sign}${y.slice(-4)}-${mo}-${d}`;
}

function filasResultadoVacias(): FilaResultado[] {
  return Array.from({ length: MAX_FILAS }, () => ({
    aeqx: '',
    aeqy: '',
    aeqz: '',
    aeqt: '',
    epp: '',
  }));
}

function equipoVibracionVacio(): EquipoVibracion {
  return {
    equipo: '',
    marca: '',
    modelo: '',
    codigo: '',
    fechaFabricacion: '',
    fechaFuncionamiento: '',
    frecMantenimiento: '',
    fechaUltMantenimiento: '',
  };
}

function VibracionManoBrazoForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyecto_id') ?? '';
  const editandoBorrador = !!searchParams.get('ficha_id');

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
  // Guard síncrono contra doble envío: `guardando` (estado) se actualiza en el
  // siguiente render, dejando una ventana en la que un segundo click crea otra
  // ficha. El ref bloquea la reentrada al instante.
  const guardandoRef = useRef(false);
  const { mostrarErrorValidacion, mostrarError, cerrarError, modalError } = useErrorFichaModal();
  const [fichaId, _setFichaId] = useState<string | undefined>();
  const fichaIdRef = useRef<string | undefined>(undefined);
  const setFichaId = (id: string | undefined) => {
    fichaIdRef.current = id;
    _setFichaId(id);
  };
  const [apiOnline, setApiOnline] = useState(true);
  const [guardadoOffline, setGuardadoOffline] = useState(false);
  const { preguntarFirmasBorrador, modalFirmasBorrador } = usePreguntaFirmasBorrador();
  const { iniciarGuardadoOffline, modalOffline } = useGuardadoOfflineConFirmas();

  const [fechaCampo, setFechaCampo] = useState('');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [zonaLabora, setZonaLabora] = useState('');
  const [jornadaLaboral, setJornadaLaboral] = useState('');
  const [horarioTrabajo, setHorarioTrabajo] = useState('');
  const [errorDni, setErrorDni] = useState('');

  const [serieVibrometro, setSerieVibrometro] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [errorVibrometro, setErrorVibrometro] = useState('');

  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFin, setHoraFin] = useState('17:00');
  const [tipoAdaptador, setTipoAdaptador] = useState('');
  const [coefX, setCoefX] = useState('');
  const [coefY, setCoefY] = useState('');
  const [coefZ, setCoefZ] = useState('');
  const [factorKX, setFactorKX] = useState('');
  const [factorKY, setFactorKY] = useState('');
  const [factorKZ, setFactorKZ] = useState('');
  const [tiempoExpCont, setTiempoExpCont] = useState('');
  const [tiempoExpDiaria, setTiempoExpDiaria] = useState('');

  const [filasTareas, setFilasTareas] = useState<FilaTarea[]>(() => filasTareaVacias());
  const [filasResultados, setFilasResultados] = useState<FilaResultado[]>(() => filasResultadoVacias());
  const [descripcionCiclos, setDescripcionCiclos] = useState('');
  const [equipoVibracion, setEquipoVibracion] = useState<EquipoVibracion>(() => equipoVibracionVacio());
  const [aplicaCodigo, setAplicaCodigo] = useState<boolean | null>(null);
  const [aplicaFechaFabricacion, setAplicaFechaFabricacion] = useState<boolean | null>(null);
  const [aplicaFechaFuncionamiento, setAplicaFechaFuncionamiento] = useState<boolean | null>(null);
  const [aplicaFechaUltMantenimiento, setAplicaFechaUltMantenimiento] = useState<boolean | null>(null);
  const [descripcionAmbiente, setDescripcionAmbiente] = useState('');
  const [observaciones, setObservaciones] = useState('');
  // EPP dinámico (catálogo, grupo "manos" para Vibración Mano Brazo).
  const [epp, setEpp] = useState<EppFichaValor | null>(() =>
    eppInicial('Vibración Mano Brazo', 'trabajador'),
  );

  const [archivoHvmNombre, setArchivoHvmNombre] = useState('');
  const [cargandoArchivoHvm, setCargandoArchivoHvm] = useState(false);
  const [errorArchivoHvm, setErrorArchivoHvm] = useState('');
  const [serieTemporal, setSerieTemporal] = useState<PuntoSerieTemporalVibracion[]>([]);
  const [perfilMagnitudes, setPerfilMagnitudes] = useState<PuntoPerfilMagnitud[]>([]);
  const [calibracionEquipo, setCalibracionEquipo] = useState<PuntoCalibracionVibracion[]>([]);
  const [incluirGraficaPdf, setIncluirGraficaPdf] = useState(false);
  const [mostrarEjeX, setMostrarEjeX] = useState(false);
  const [mostrarEjeY, setMostrarEjeY] = useState(false);
  const [mostrarEjeZ, setMostrarEjeZ] = useState(false);

  // --- Prueba de evidencia de software de Blaze ---
  const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
  interface ImagenLocal { id: string; file: File; previewUrl: string }
  interface FotoServidor { id: string; fotoUrl: string; fotoNombre: string | null; orden: number; createdAt: string }
  const [imagenesLocales, setImagenesLocales] = useState<ImagenLocal[]>([]);
  const [fotosServidor, setFotosServidor] = useState<FotoServidor[]>([]);
  const [subiendoBlaze, setSubiendoBlaze] = useState(false);
  const [errorBlaze, setErrorBlaze] = useState('');
  const imagenesLocalesRef = useRef<ImagenLocal[]>([]);

  const urlFoto = (path: string | null | undefined) => {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    return `${API_URL}${path}`;
  };

  const agregarImagenesBlaze = (files: FileList) => {
    const nuevas: ImagenLocal[] = Array.from(files).map((file) => ({
      id: nuevoId(),
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setImagenesLocales((prev) => {
      const next = [...prev, ...nuevas];
      imagenesLocalesRef.current = next;
      return next;
    });
  };

  const eliminarImagenLocal = (id: string) => {
    setImagenesLocales((prev) => {
      const img = prev.find((i) => i.id === id);
      if (img) URL.revokeObjectURL(img.previewUrl);
      const next = prev.filter((i) => i.id !== id);
      imagenesLocalesRef.current = next;
      return next;
    });
  };

  const eliminarFotoServidor = async (fotoId: string) => {
    if (!fichaId) return;
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos/${fotoId}`, { method: 'DELETE' });
      setFotosServidor((prev) => prev.filter((f) => f.id !== fotoId));
    } catch (e) {
      setErrorBlaze(getErrorMessage(e, 'No se pudo eliminar la imagen.'));
    }
  };

  const subirImagenesPendientes = async (id: string) => {
    const pendientes = imagenesLocalesRef.current;
    if (pendientes.length === 0) return;
    for (const img of pendientes) {
      const form = new FormData();
      form.append('foto', img.file);
      await apiFetch(`/monitoreo/fichas/${id}/fotos`, {
        method: 'POST',
        body: form,
        isFormData: true,
      });
      URL.revokeObjectURL(img.previewUrl);
    }
    setImagenesLocales([]);
    imagenesLocalesRef.current = [];
    const lista = await apiFetch<FotoServidor[]>(`/monitoreo/fichas/${id}/fotos`);
    setFotosServidor(lista);
  };

  useEffect(() => {
    if (!fichaId) return;
    void (async () => {
      try {
        const lista = await apiFetch<FotoServidor[]>(`/monitoreo/fichas/${fichaId}/fotos`);
        setFotosServidor(lista);
      } catch { /* ignore */ }
      if (imagenesLocalesRef.current.length > 0) {
        setSubiendoBlaze(true);
        try {
          await subirImagenesPendientes(fichaId);
        } catch (e) {
          setErrorBlaze(getErrorMessage(e, 'Error al subir imágenes pendientes.'));
        } finally {
          setSubiendoBlaze(false);
        }
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fichaId]);

  const horarioTrabajoCalculado = useMemo(
    () => `${horaInicio} - ${horaFin}`,
    [horaInicio, horaFin],
  );

  const limpiarTrabajador = useCallback(() => {
    setPersonalId('');
    setNombre('');
    setPuesto('');
    setArea('');
    setErrorDni('');
  }, []);

  const cargarPrefill = useCallback(async (pid: string, dniVal?: string) => {
    if (!pid) return;
    const qs = new URLSearchParams({ proyecto_id: pid });
    if (dniVal?.trim()) qs.set('dni', dniVal.trim());
    try {
      const data = await apiFetch<{
        agente: Agente;
        empresa: string;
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
      }>(`/monitoreo/vibracion-mano-brazo/prefill?${qs}`);
      setAgenteId(data.agente.id);
      setCodigoCadena(data.codigoCadena);
      setFechaCampo(data.fechaCampo);
      if (data.monitorista?.nombre) setMonitoristaPrefill(data.monitorista.nombre);
      if (data.trabajador) {
        setPersonalId(data.trabajador.personalId);
        setDni(data.trabajador.dni);
        setNombre(data.trabajador.nombre);
        setPuesto(data.trabajador.puesto ?? '');
        setArea(data.trabajador.area ?? '');
        setErrorDni('');
        cachePersonal({
          id: data.trabajador.personalId,
          dni: data.trabajador.dni,
          nombres: data.trabajador.nombre,
          apellidos: '',
          cargo: data.trabajador.puesto,
          nombreCompleto: data.trabajador.nombre,
          puestoReal: data.trabajador.puesto,
          area: data.trabajador.area,
          proyectoId: pid,
        });
      } else if (dniVal?.trim()) {
        setPersonalId('');
        setNombre('');
        setPuesto('');
        setArea('');
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      }
    } catch {
      if (!dniVal?.trim()) return;
      const cached = getPersonalCached(dniVal.trim());
      if (cached && cached.proyectoId === pid) {
        setPersonalId(cached.id);
        setDni(cached.dni);
        setNombre(cached.nombreCompleto ?? `${cached.nombres} ${cached.apellidos}`.trim());
        setPuesto(cached.puestoReal ?? cached.cargo ?? '');
        setArea(cached.area ?? '');
        setErrorDni('');
      } else {
        limpiarTrabajador();
        setErrorDni('Trabajador no encontrado o no asignado al proyecto.');
      }
    }
  }, [limpiarTrabajador]);

  const seleccionarTrabajador = useCallback((trabajador: DniTrabajadorResult) => {
    setPersonalId(trabajador.id);
    setDni(trabajador.dni);
    setNombre(`${trabajador.apellidos} ${trabajador.nombres}`.trim());
    setPuesto(trabajador.cargo ?? '');
    setArea(trabajador.area ?? '');
    setErrorDni('');
    cachePersonal({
      id: trabajador.id,
      dni: trabajador.dni,
      nombres: trabajador.nombres,
      apellidos: trabajador.apellidos,
      cargo: trabajador.cargo,
      nombreCompleto: `${trabajador.apellidos} ${trabajador.nombres}`.trim(),
      puestoReal: trabajador.cargo,
      area: trabajador.area,
      proyectoId,
    });
  }, [proyectoId]);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const vmb = agentes.find((a) => a.nombre === 'Vibración Mano Brazo');
        if (vmb) setAgenteId(vmb.id);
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
    const limpio = (v: unknown): string => {
      const s = str(v);
      return s === '—' || s === '---' || s === 'NO APLICA' ? '' : s;
    };
    const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
    const d = f.datosAgente ?? {};
    setFichaId(f.id);
    if (f.codigoCadena) setCodigoCadena(f.codigoCadena);
    if (f.fechaCampo) setFechaCampo(f.fechaCampo);
    setHoraInicio(hhmm(f.horaInicio) || '08:00');
    setHoraFin(hhmm(f.horaFin) || '17:00');
    setDni(f.dniEvaluado ?? '');
    setNombre(f.nombreEvaluado ?? '');
    setPuesto(f.puestoEvaluado ?? '');
    setArea(f.areaEvaluado ?? '');
    setPersonalId(f.personalId ?? '');
    setEquipoId(f.equipoId ?? '');
    setObservaciones(str(d.observaciones) || (f.notasCampo ?? ''));
    if (str(d.monitorista)) setMonitoristaPrefill(str(d.monitorista));
    setZonaLabora(str(d.zonaLabora));
    setJornadaLaboral(str(d.jornadaLaboral));
    setHorarioTrabajo(str(d.horarioTrabajo));
    setTipoAdaptador(str(d.tipoAdaptador));
    const cf = obj(d.coefFrecuencia);
    setCoefX(str(cf.x)); setCoefY(str(cf.y)); setCoefZ(str(cf.z));
    const fk = obj(d.factorK);
    setFactorKX(str(fk.x)); setFactorKY(str(fk.y)); setFactorKZ(str(fk.z));
    setTiempoExpCont(str(d.tiempoExpCont));
    setTiempoExpDiaria(str(d.tiempoExpDiaria));
    setDescripcionCiclos(str(d.descripcionCiclos));
    setDescripcionAmbiente(str(d.descripcionAmbiente));
    setSerieVibrometro(str(d.serieVibrometro));
    if (Array.isArray(d.serieTemporal)) setSerieTemporal(d.serieTemporal as PuntoSerieTemporalVibracion[]);
    if (Array.isArray(d.calibracionEquipo)) setCalibracionEquipo(d.calibracionEquipo as PuntoCalibracionVibracion[]);
    if (typeof d.incluirGraficaPdf === 'boolean') setIncluirGraficaPdf(d.incluirGraficaPdf);

    const ts = Array.isArray(d.filasTareas) ? (d.filasTareas as Array<Record<string, unknown>>) : [];
    if (ts.length) {
      const base = filasTareaVacias();
      ts.forEach((t, i) => {
        if (i < base.length) base[i] = { horaInicio: limpio(t.horaInicio), horaFin: limpio(t.horaFin), descripcion: limpio(t.descripcion), ubicacion: limpio(t.ubicacion) };
      });
      setFilasTareas(base);
    }
    const rs = Array.isArray(d.filasResultados) ? (d.filasResultados as Array<Record<string, unknown>>) : [];
    if (rs.length) {
      const base = filasResultadoVacias();
      rs.forEach((r, i) => {
        if (i < base.length) base[i] = { aeqx: limpio(r.aeqx), aeqy: limpio(r.aeqy), aeqz: limpio(r.aeqz), aeqt: limpio(r.aeqt), epp: limpio(r.epp) };
      });
      setFilasResultados(base);
    }

    const ev = obj(d.equipoVibracion);
    setEquipoVibracion({
      equipo: str(ev.equipo),
      marca: str(ev.marca),
      modelo: str(ev.modelo),
      codigo: limpio(ev.codigo),
      fechaFabricacion: limpio(ev.fechaFabricacion),
      fechaFuncionamiento: limpio(ev.fechaFuncionamiento),
      frecMantenimiento: str(ev.frecMantenimiento),
      fechaUltMantenimiento: limpio(ev.fechaUltMantenimiento),
    });
    const aplica = (aplicaVal: unknown, valor: unknown): boolean | null => {
      if (typeof aplicaVal === 'boolean') return aplicaVal;
      if (str(valor) === 'NO APLICA') return false;
      if (str(valor)) return true;
      return null;
    };
    setAplicaCodigo(aplica(ev.codigoAplica, ev.codigo));
    setAplicaFechaFabricacion(aplica(ev.fechaFabricacionAplica, ev.fechaFabricacion));
    setAplicaFechaFuncionamiento(aplica(ev.fechaFuncionamientoAplica, ev.fechaFuncionamiento));
    setAplicaFechaUltMantenimiento(aplica(ev.fechaUltMantenimientoAplica, ev.fechaUltMantenimiento));

    const eppGuardado = d.epp as { seleccion?: unknown; otros?: unknown } | undefined;
    if (eppGuardado?.seleccion && typeof eppGuardado.seleccion === 'object') {
      setEpp({
        seleccion: normalizarSeleccionEpp(eppGuardado.seleccion),
        otros: normalizarOtrosEpp(eppGuardado.otros),
      });
    }
  });


  useEffect(() => subscribeConnectivity(setApiOnline), []);

  const actualizarFilaTarea = (idx: number, campo: keyof FilaTarea, valor: string) => {
    setFilasTareas((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const actualizarFilaResultado = (idx: number, campo: keyof FilaResultado, valor: string) => {
    setFilasResultados((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const actualizarEquipoVibracion = (campo: keyof EquipoVibracion, valor: string) => {
    setEquipoVibracion((prev) => ({ ...prev, [campo]: valor }));
  };

  // Si el archivo trae el N° de serie del vibrómetro (HVM Información
  // General) y aún no se seleccionó un equipo en el formulario, se busca y
  // selecciona automáticamente entre los equipos asignados al proyecto
  // (mismo lookup que usa la búsqueda manual por serie en Campo). No
  // sobreescribe una selección manual ya hecha por el usuario.
  const intentarAutoSeleccionarEquipo = async (numeroSerie: string) => {
    if (!proyectoId || equipoId) return;
    const serie = numeroSerie.trim();
    if (!serie) return;
    try {
      const eq = await apiFetch<EquipoPorSerieResultado>(
        `/equipos/serie/${encodeURIComponent(serie)}?proyecto_id=${encodeURIComponent(proyectoId)}`,
      );
      setEquipoId(eq.id);
      setSerieVibrometro(eq.numeroSerie);
      setErrorVibrometro('');
    } catch {
      const cached = buscarEquipoCacheado(proyectoId, serie);
      if (cached) {
        setEquipoId(cached.id);
        setSerieVibrometro(cached.numeroSerie);
        setErrorVibrometro('');
      }
    }
  };

  const cargarDatosEquipoHvm = async (file: File) => {
    setErrorArchivoHvm('');
    setCargandoArchivoHvm(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      let datos: {
        horaInicio: string | null;
        horaFin?: string | null;
        coefX: number | null;
        coefY: number | null;
        coefZ: number | null;
        aeqX: number | null;
        aeqY: number | null;
        aeqZ: number | null;
        aeqT: number | null;
      };
      if (ext === 'xlsx' || ext === 'xls') {
        const buf = await file.arrayBuffer();
        const datosXlsx = parsearXlsxVibracionManoBrazo(buf);
        datos = datosXlsx;
        if (datosXlsx.horaFin) setHoraFin(datosXlsx.horaFin);
        setSerieTemporal(datosXlsx.serieTemporal);
        setPerfilMagnitudes(datosXlsx.perfilMagnitudes);
        setCalibracionEquipo(datosXlsx.calibracion);
        if (datosXlsx.numeroSerieEquipo) {
          await intentarAutoSeleccionarEquipo(datosXlsx.numeroSerieEquipo);
        }
      } else {
        const contenido = await file.text();
        datos = parsearCsvVibracionManoBrazo(contenido);
        setSerieTemporal([]);
        setPerfilMagnitudes([]);
        setCalibracionEquipo([]);
      }
      if (datos.horaInicio) setHoraInicio(datos.horaInicio);
      if (datos.coefX !== null) setCoefX(String(datos.coefX));
      if (datos.coefY !== null) setCoefY(String(datos.coefY));
      if (datos.coefZ !== null) setCoefZ(String(datos.coefZ));
      if (datos.aeqX !== null || datos.aeqY !== null || datos.aeqZ !== null || datos.aeqT !== null) {
        setFilasResultados((prev) => {
          const next = [...prev];
          next[0] = {
            ...next[0],
            aeqx: datos.aeqX !== null ? String(datos.aeqX) : next[0].aeqx,
            aeqy: datos.aeqY !== null ? String(datos.aeqY) : next[0].aeqy,
            aeqz: datos.aeqZ !== null ? String(datos.aeqZ) : next[0].aeqz,
            aeqt: datos.aeqT !== null ? String(datos.aeqT) : next[0].aeqt,
          };
          return next;
        });
      }
      setArchivoHvmNombre(file.name);
    } catch (e) {
      setErrorArchivoHvm(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
    } finally {
      setCargandoArchivoHvm(false);
    }
  };

  const perfilMagnitudesMs2 = useMemo(
    () => perfilMagnitudes.filter((p) => p.unidad === 'm/s²'),
    [perfilMagnitudes],
  );

  // El backend solo genera/guarda la gráfica del PDF cuando recibe una serie
  // con 2+ puntos. Si el archivo no trae serie minuto a minuto, se reusa la
  // misma serie que se le muestra al usuario en el "Perfil de magnitudes"
  // (índice de la métrica como eje, Sum/x/y/z como valores) para que el
  // gráfico que ve en pantalla sea el mismo que se incluye en el PDF.
  const serieTemporalParaPdf = useMemo(() => {
    if (serieTemporal.length >= 2) return serieTemporal;
    if (perfilMagnitudesMs2.length >= 2) {
      return perfilMagnitudesMs2.map((p, i) => ({
        minuto: i,
        sum: p.sum ?? 0,
        x: p.x,
        y: p.y,
        z: p.z,
        etiqueta: p.metrica,
      }));
    }
    return [];
  }, [serieTemporal, perfilMagnitudesMs2]);

  const histogramaAgrupado = useMemo(() => {
    if (serieTemporal.length === 0) return [];
    const niveles = serieTemporal.map((p) => p.sum);
    const min = Math.min(...niveles);
    const max = Math.max(...niveles);
    if (max === min) return [{ rango: min.toFixed(2), cantidad: niveles.length }];
    const buckets = 8;
    const ancho = (max - min) / buckets;
    const conteos = new Array(buckets).fill(0);
    for (const n of niveles) {
      const idx = Math.min(buckets - 1, Math.floor((n - min) / ancho));
      conteos[idx] += 1;
    }
    return conteos.map((cantidad: number, i: number) => ({
      rango: `${(min + i * ancho).toFixed(2)}–${(min + (i + 1) * ancho).toFixed(2)}`,
      cantidad,
    }));
  }, [serieTemporal]);

  const barrasResumen = useMemo(() => {
    const r = filasResultados[0];
    if (!r) return [];
    const items: { nombre: string; valor: number }[] = [];
    if (r.aeqx) items.push({ nombre: 'Aeq X', valor: Number(r.aeqx) });
    if (r.aeqy) items.push({ nombre: 'Aeq Y', valor: Number(r.aeqy) });
    if (r.aeqz) items.push({ nombre: 'Aeq Z', valor: Number(r.aeqz) });
    if (r.aeqt) items.push({ nombre: 'Aeq T', valor: Number(r.aeqt) });
    return items.filter((i) => Number.isFinite(i.valor));
  }, [filasResultados]);

  const tieneEjesXyz = useMemo(
    () => serieTemporal.some((p) => p.x !== null || p.y !== null || p.z !== null),
    [serieTemporal],
  );

  const duracionMedicionMin = useMemo(() => {
    const [hi, mi] = horaInicio.split(':').map(Number);
    const [hf, mf] = horaFin.split(':').map(Number);
    if ([hi, mi, hf, mf].some((n) => !Number.isFinite(n))) return null;
    const total = (hf * 60 + mf) - (hi * 60 + mi);
    return total > 0 ? total : null;
  }, [horaInicio, horaFin]);

  const buildPayload = (accion: 'borrador' | 'firmas') => ({
    accion,
    fichaId: fichaIdRef.current,
    codigoCadena,
    proyectoId,
    personalId: personalId || undefined,
    equipoId,
    agenteId,
    fechaCampo,
    horaInicio,
    horaFin,
    dniEvaluado: dni,
    nombreEvaluado: nombre,
    puestoEvaluado: puesto,
    areaEvaluado: area,
    notasCampo: observaciones || undefined,
    datosAgente: {
      empresa: EMPRESA_DEFAULT,
      monitorista: monitoristaNombre,
      zonaLabora: zonaLabora.trim() || undefined,
      jornadaLaboral: jornadaLaboral.trim() || undefined,
      horarioTrabajo: (horarioTrabajo.trim() || horarioTrabajoCalculado) || undefined,
      tipoAdaptador: tipoAdaptador.trim() || undefined,
      coefFrecuencia: {
        x: coefX.trim() || undefined,
        y: coefY.trim() || undefined,
        z: coefZ.trim() || undefined,
      },
      factorK: {
        x: factorKX.trim() || undefined,
        y: factorKY.trim() || undefined,
        z: factorKZ.trim() || undefined,
      },
      tiempoExpCont: tiempoExpCont.trim() || undefined,
      tiempoExpDiaria: tiempoExpDiaria.trim() || undefined,
      filasTareas: filasTareas.map((f) => {
        const hi = f.horaInicio.trim();
        const hf = f.horaFin.trim();
        return {
          horaInicio: hi || '—',
          horaFin: hf || '—',
          hora: hi && hf ? `${hi} - ${hf}` : hi || hf || '—',
          descripcion: f.descripcion.trim() || '—',
          ubicacion: f.ubicacion.trim() || '—',
        };
      }),
      filasResultados: filasResultados.map((f) => ({
        aeqx: f.aeqx.trim() || '—',
        aeqy: f.aeqy.trim() || '—',
        aeqz: f.aeqz.trim() || '—',
        aeqt: f.aeqt.trim() || '—',
        epp: f.epp.trim() || '—',
      })),
      descripcionCiclos: descripcionCiclos.trim() || undefined,
      equipoVibracion: {
        equipo: equipoVibracion.equipo.trim() || undefined,
        marca: equipoVibracion.marca.trim() || undefined,
        modelo: equipoVibracion.modelo.trim() || undefined,
        codigo:
          aplicaCodigo === false
            ? 'NO APLICA'
            : equipoVibracion.codigo.trim() || undefined,
        codigoAplica: aplicaCodigo ?? undefined,
        fechaFabricacion:
          aplicaFechaFabricacion === false
            ? 'NO APLICA'
            : equipoVibracion.fechaFabricacion.trim() || undefined,
        fechaFabricacionAplica: aplicaFechaFabricacion ?? undefined,
        fechaFuncionamiento:
          aplicaFechaFuncionamiento === false
            ? 'NO APLICA'
            : equipoVibracion.fechaFuncionamiento.trim() || undefined,
        fechaFuncionamientoAplica: aplicaFechaFuncionamiento ?? undefined,
        frecMantenimiento: equipoVibracion.frecMantenimiento.trim() || undefined,
        fechaUltMantenimiento:
          aplicaFechaUltMantenimiento === false
            ? 'NO APLICA'
            : equipoVibracion.fechaUltMantenimiento.trim() || undefined,
        fechaUltMantenimientoAplica: aplicaFechaUltMantenimiento ?? undefined,
      },
      descripcionAmbiente: descripcionAmbiente.trim() || undefined,
      observaciones: observaciones.trim() || undefined,
      // EPP dinámico (catálogo, selección única por grupo).
      epp: epp
        ? { seleccion: epp.seleccion, otros: epp.otros, labels: resolverLabelsEpp(epp.seleccion, epp.otros) }
        : undefined,
      serieVibrometro,
      serieTemporal: serieTemporalParaPdf.length > 0 ? serieTemporalParaPdf : undefined,
      incluirGraficaPdf,
      calibracionEquipo: calibracionEquipo.length > 0 ? calibracionEquipo : undefined,
    },
  });

  const validarAntesDeGuardar = (accion: 'borrador' | 'firmas'): string | null => {
    if (!proyectoId) return 'Seleccione un proyecto.';
    if (!agenteId) return 'No se pudo cargar el agente Vibración Mano Brazo. Recargue la página.';
    if (!fechaCampo) return 'Indique la fecha de campo.';
    if (!equipoId) return 'Registre el vibrómetro por número de serie.';
    if (horaFin <= horaInicio) return 'La hora de fin debe ser posterior a la de inicio.';
    if (accion === 'firmas') {
      if (!dni.trim()) return 'Ingrese el DNI del trabajador.';
      if (!nombre.trim()) return 'Busque y seleccione un trabajador válido por DNI.';
    }
    return null;
  };

  const guardar = async (accion: 'borrador' | 'firmas') => {
    const validacion = validarAntesDeGuardar(accion);
    if (validacion) {
      mostrarErrorValidacion(validacion);
      return;
    }
    if (guardandoRef.current) return; // ya hay un guardado en curso
    guardandoRef.current = true;
    cerrarError();
    setGuardando(true);

    if (!apiOnline) {
      if (!dni.trim()) {
        mostrarErrorValidacion('Ingrese el DNI del trabajador antes de guardar sin conexión.');
        setGuardando(false);
        guardandoRef.current = false;
        return;
      }
      const fotos = await Promise.all(
        imagenesLocalesRef.current.map(async (img) => ({
          nombre: img.file.name,
          base64: await fileABase64(img.file),
        })),
      );
      setGuardadoOffline(true);
      setGuardando(false);
      guardandoRef.current = false;
      iniciarGuardadoOffline(buildPayload(accion), '/monitoreo/fichas/vibracion-mano-brazo', fotos);
      return;
    }

    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string; siguientePaso: string }>(
        '/monitoreo/fichas/vibracion-mano-brazo',
        { method: 'POST', body: buildPayload(accion) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      void notificarFichaRegistrada('Vibración Mano-Brazo');
      if (imagenesLocalesRef.current.length > 0) {
        subirImagenesPendientes(res.fichaId).catch(() => { /* se maneja en errorBlaze */ });
      }
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
      else preguntarFirmasBorrador(res.fichaId);
    } catch (e) {
      mostrarError(getErrorMessage(e, 'Error al guardar.'));
    } finally {
      setGuardando(false);
      guardandoRef.current = false;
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
              Vibración Mano Brazo
            </h1>
            <p className="text-[12px] text-gray-500 mt-1">
              Código de evaluación:{' '}
              <span className="font-mono font-semibold text-[#185FA5]">{codigoCadena || '—'}</span>
            </p>
            <p className="text-[10px] text-gray-400 mt-0.5">Formulario GLO-PY-PR-01-F-03</p>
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
                if (nextId) void cargarPrefill(nextId, dni);
                else setCodigoCadena('');
                if (!nextId) { setEquipoId(''); setSerieVibrometro(''); }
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

      {modalError}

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
          <div className="sm:col-span-2">
            <NombreTrabajadorBuscador
              proyectoId={proyectoId}
              nombre={nombre}
              onNombreChange={setNombre}
              onSeleccionar={seleccionarTrabajador}
              onLimpiar={limpiarTrabajador}
              errorNombre={errorDni}
              roster={getRosterProyectoCached(proyectoId)}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">DNI</label>
            <input readOnly value={dni} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Puesto</label>
            <input readOnly value={puesto} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Área a la que pertenece (rol)</label>
            <input readOnly value={area} className={inputReadonly} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Zona donde labora</label>
            <input
              value={zonaLabora}
              onChange={(e) => setZonaLabora(e.target.value)}
              placeholder="Ej. Taller de mantenimiento"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Jornada laboral</label>
            <input
              value={jornadaLaboral}
              onChange={(e) => setJornadaLaboral(e.target.value)}
              placeholder="Ej. 12 horas"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Horario de trabajo</label>
            <input
              value={horarioTrabajo}
              onChange={(e) => setHorarioTrabajo(e.target.value)}
              placeholder={horarioTrabajoCalculado}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipo</h2>
        <EquipoSelector
          titulo="Vibrómetro"
          requerido
          proyectoId={proyectoId}
          filtroTipo="vibr"
          value={equipoId}
          error={errorVibrometro}
          onChange={(eq) => {
            setEquipoId(eq?.id ?? '');
            setSerieVibrometro(eq?.numeroSerie ?? '');
            setErrorVibrometro('');
          }}
        />
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Parámetros de medición</h2>
        <div className="rounded-lg border border-dashed border-[#185FA5]/40 bg-[#185FA5]/5 p-3 space-y-2">
          <label className="text-[10.5px] font-semibold text-gray-600 dark:text-gray-300 block">
            Cargar datos de equipo (CSV/XLSX del medidor HVM)
          </label>
          <input
            type="file"
            accept=".csv,.txt,.xlsx,.xls"
            disabled={cargandoArchivoHvm}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void cargarDatosEquipoHvm(file);
              e.target.value = '';
            }}
            className="block w-full text-[11px] text-gray-600 dark:text-gray-300"
          />
          {cargandoArchivoHvm && <p className="text-[10px] text-gray-400">Leyendo archivo…</p>}
          {archivoHvmNombre && !errorArchivoHvm && (
            <p className="text-[10px] text-green-600">
              ✓ Datos cargados desde {archivoHvmNombre}. Se completaron automáticamente la hora
              inicio, coeficientes de frecuencia y la primera fila de resultados (Aeq X/Y/Z/T);
              puede ajustarlos si lo necesita.
              {serieTemporal.length > 0 && ' Se generó el análisis gráfico a partir del archivo.'}
              {serieVibrometro && ' Se detectó y seleccionó el vibrómetro por N° de serie.'}
            </p>
          )}
          {errorArchivoHvm && <p className="text-[10px] text-red-600">{errorArchivoHvm}</p>}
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
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Tipo de adaptador</label>
          <input
            value={tipoAdaptador}
            onChange={(e) => setTipoAdaptador(e.target.value)}
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Coef. frecuencia X</label>
            <input value={coefX} onChange={(e) => setCoefX(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Coef. frecuencia Y</label>
            <input value={coefY} onChange={(e) => setCoefY(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Coef. frecuencia Z</label>
            <input value={coefZ} onChange={(e) => setCoefZ(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Factor K X</label>
            <input value={factorKX} onChange={(e) => setFactorKX(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Factor K Y</label>
            <input value={factorKY} onChange={(e) => setFactorKY(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Factor K Z</label>
            <input value={factorKZ} onChange={(e) => setFactorKZ(e.target.value)} className={inputCls} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Tiempo exp. continua</label>
            <input
              value={tiempoExpCont}
              onChange={(e) => setTiempoExpCont(e.target.value)}
              placeholder="Ej. 4 h"
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Tiempo exp. diaria</label>
            <input
              value={tiempoExpDiaria}
              onChange={(e) => setTiempoExpDiaria(e.target.value)}
              placeholder="Ej. 8 h"
              className={inputCls}
            />
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Tareas del puesto monitoreado</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                <th className="p-2 border border-black/[0.08] w-10">N°</th>
                <th className="p-2 border border-black/[0.08] w-28">Hora inicio</th>
                <th className="p-2 border border-black/[0.08] w-28">Hora fin</th>
                <th className="p-2 border border-black/[0.08]">Descripción</th>
                <th className="p-2 border border-black/[0.08] w-36">Ubicación</th>
              </tr>
            </thead>
            <tbody>
              {filasTareas.map((fila, idx) => (
                <tr key={idx}>
                  <td className="p-2 border border-black/[0.08] text-center font-semibold">
                    {String(idx + 1).padStart(2, '0')}
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      type="time"
                      value={fila.horaInicio}
                      onChange={(e) => actualizarFilaTarea(idx, 'horaInicio', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      type="time"
                      value={fila.horaFin}
                      onChange={(e) => actualizarFilaTarea(idx, 'horaFin', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.descripcion}
                      onChange={(e) => actualizarFilaTarea(idx, 'descripcion', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.ubicacion}
                      onChange={(e) => actualizarFilaTarea(idx, 'ubicacion', e.target.value)}
                      placeholder="Ubicación de la tarea"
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
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Resultados de medición</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-[#0a1828]/60">
                <th className="p-2 border border-black/[0.08] w-10">N°</th>
                <th className="p-2 border border-black/[0.08]">Aeq X (m/s²)</th>
                <th className="p-2 border border-black/[0.08]">Aeq Y (m/s²)</th>
                <th className="p-2 border border-black/[0.08]">Aeq Z (m/s²)</th>
                <th className="p-2 border border-black/[0.08]">Aeq T (m/s²)</th>
                <th className="p-2 border border-black/[0.08]">EPP</th>
              </tr>
            </thead>
            <tbody>
              {filasResultados.map((fila, idx) => (
                <tr key={idx}>
                  <td className="p-2 border border-black/[0.08] text-center font-semibold">
                    {String(idx + 1).padStart(2, '0')}
                  </td>
                  {(['aeqx', 'aeqy', 'aeqz', 'aeqt', 'epp'] as const).map((campo) => (
                    <td key={campo} className="p-1 border border-black/[0.08]">
                      <input
                        value={fila[campo]}
                        onChange={(e) => actualizarFilaResultado(idx, campo, e.target.value)}
                        className={inputCls}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Ciclos de trabajo</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción de ciclos de trabajo</label>
          <textarea
            value={descripcionCiclos}
            onChange={(e) => setDescripcionCiclos(e.target.value)}
            rows={3}
            className={inputCls}
          />
        </div>
      </section>

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipo fuente de vibración</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Equipo</label>
            <input
              value={equipoVibracion.equipo}
              onChange={(e) => actualizarEquipoVibracion('equipo', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Marca</label>
            <input
              value={equipoVibracion.marca}
              onChange={(e) => actualizarEquipoVibracion('marca', e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Modelo</label>
            <input
              value={equipoVibracion.modelo}
              onChange={(e) => actualizarEquipoVibracion('modelo', e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-[10.5px] text-gray-500 block">Código</label>
            <SiNoOpciones
              groupName="aplica-codigo"
              valor={aplicaCodigo}
              onChange={(v) => {
                setAplicaCodigo(v);
                if (!v) actualizarEquipoVibracion('codigo', '');
              }}
            />
            <input
              value={equipoVibracion.codigo}
              onChange={(e) => actualizarEquipoVibracion('codigo', e.target.value)}
              disabled={aplicaCodigo === false}
              placeholder={aplicaCodigo === false ? 'NO APLICA' : 'Código del equipo'}
              className={aplicaCodigo === false ? inputReadonly : inputCls}
            />
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-[10.5px] text-gray-500 block">Fecha de fabricación</label>
            <SiNoOpciones
              groupName="aplica-fecha-fab"
              valor={aplicaFechaFabricacion}
              onChange={(v) => {
                setAplicaFechaFabricacion(v);
                if (!v) actualizarEquipoVibracion('fechaFabricacion', '');
              }}
            />
            <input
              type="date"
              min="1900-01-01"
              max="9999-12-31"
              value={equipoVibracion.fechaFabricacion}
              onChange={(e) => actualizarEquipoVibracion('fechaFabricacion', clampFechaAnio4(e.target.value))}
              disabled={aplicaFechaFabricacion === false}
              className={aplicaFechaFabricacion === false ? inputReadonly : inputCls}
            />
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-[10.5px] text-gray-500 block">Fecha de funcionamiento</label>
            <SiNoOpciones
              groupName="aplica-fecha-func"
              valor={aplicaFechaFuncionamiento}
              onChange={(v) => {
                setAplicaFechaFuncionamiento(v);
                if (!v) actualizarEquipoVibracion('fechaFuncionamiento', '');
              }}
            />
            <input
              type="date"
              min="1900-01-01"
              max="9999-12-31"
              value={equipoVibracion.fechaFuncionamiento}
              onChange={(e) => actualizarEquipoVibracion('fechaFuncionamiento', clampFechaAnio4(e.target.value))}
              disabled={aplicaFechaFuncionamiento === false}
              className={aplicaFechaFuncionamiento === false ? inputReadonly : inputCls}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Frecuencia de mantenimiento</label>
            <input
              value={equipoVibracion.frecMantenimiento}
              onChange={(e) => actualizarEquipoVibracion('frecMantenimiento', e.target.value)}
              placeholder="Ej. Mensual"
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <label className="text-[10.5px] text-gray-500 block">Fecha último mantenimiento</label>
            <SiNoOpciones
              groupName="aplica-fecha-mant"
              valor={aplicaFechaUltMantenimiento}
              onChange={(v) => {
                setAplicaFechaUltMantenimiento(v);
                if (!v) actualizarEquipoVibracion('fechaUltMantenimiento', '');
              }}
            />
            <input
              type="date"
              min="1900-01-01"
              max="9999-12-31"
              value={equipoVibracion.fechaUltMantenimiento}
              onChange={(e) => actualizarEquipoVibracion('fechaUltMantenimiento', clampFechaAnio4(e.target.value))}
              disabled={aplicaFechaUltMantenimiento === false}
              className={aplicaFechaUltMantenimiento === false ? inputReadonly : inputCls}
            />
          </div>
        </div>
      </section>

      <EppDinamico
        agenteNombre="Vibración Mano Brazo"
        vinculacionEfectiva="trabajador"
        valor={epp}
        onChange={setEpp}
      />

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
          Tras guardar, capture las firmas (colaborador, monitorista y SOMA). La{' '}
          <strong>FICHA DE CAMPO PDF</strong> se descarga en{' '}
          <Link href="/informes" className="text-[#185FA5] hover:underline">Informes</Link> → Vibración Mano Brazo → Fichas de campo PDF.
        </p>
      </section>

      {(serieTemporal.length > 0 || perfilMagnitudesMs2.length > 0) && (
        <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-5">
          <h2 className="text-[13px] font-semibold uppercase text-gray-500">Análisis gráfico</h2>

          {serieTemporal.length >= 2 ? (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Evolución temporal
              </p>
              {tieneEjesXyz && (
                <div className="flex flex-wrap gap-3 mb-2 text-[10.5px] text-gray-600 dark:text-gray-300">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={mostrarEjeX} onChange={(e) => setMostrarEjeX(e.target.checked)} />
                    Comparar eje X
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={mostrarEjeY} onChange={(e) => setMostrarEjeY(e.target.checked)} />
                    Comparar eje Y
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={mostrarEjeZ} onChange={(e) => setMostrarEjeZ(e.target.checked)} />
                    Comparar eje Z
                  </label>
                </div>
              )}
              <div className="h-[350px]">
                <ResponsiveContainer width="100%" height={350}>
                  <LineChart data={serieTemporal}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="minuto"
                      type="number"
                      domain={['dataMin', 'dataMax']}
                      tick={{ fontSize: 10 }}
                      label={{ value: 'min', position: 'insideBottom' }}
                    />
                    <YAxis
                      tick={{ fontSize: 10 }}
                      label={{ value: 'm/s²', angle: -90, position: 'insideLeft' }}
                      width={60}
                    />
                    <Tooltip formatter={(v) => `${v} m/s²`} labelFormatter={(m) => `Minuto ${m}`} />
                    <Legend />
                    {mostrarEjeX && (
                      <Line type="monotone" dataKey="x" name="x" stroke="#e74c3c" strokeWidth={1.3} dot={false} connectNulls />
                    )}
                    {mostrarEjeY && (
                      <Line type="monotone" dataKey="y" name="y" stroke="#2ecc71" strokeWidth={1.3} dot={false} connectNulls />
                    )}
                    {mostrarEjeZ && (
                      <Line type="monotone" dataKey="z" name="z" stroke="#f39c12" strokeWidth={1.3} dot={false} connectNulls />
                    )}
                    <Line
                      type="monotone"
                      dataKey="sum"
                      name="Sum"
                      stroke="#185FA5"
                      strokeWidth={2.6}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : perfilMagnitudesMs2.length > 0 ? (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Perfil de magnitudes por eje
              </p>
              <p className="text-[10px] text-amber-600 mb-1">
                El archivo no exportó la serie minuto a minuto (&quot;Historia del tiempo&quot; trae
                un solo registro). En su lugar se grafican las magnitudes en m/s² calculadas por el
                equipo (aRMS, MTVV, aPEAK, aMIN, A(1), A(2), A(4), A(8)) para cada eje.
              </p>
              <div className="h-[350px]">
                <ResponsiveContainer width="100%" height={350}>
                  <LineChart data={perfilMagnitudesMs2}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="metrica"
                      tick={{ fontSize: 10 }}
                      label={{ value: 'magnitud', position: 'insideBottom' }}
                    />
                    <YAxis
                      tick={{ fontSize: 10 }}
                      label={{ value: 'm/s²', angle: -90, position: 'insideLeft' }}
                      width={60}
                    />
                    <Tooltip formatter={(v) => `${v} m/s²`} />
                    <Legend />
                    <Line type="monotone" dataKey="x" name="x" stroke="#e74c3c" strokeWidth={1.3} dot connectNulls />
                    <Line type="monotone" dataKey="y" name="y" stroke="#2ecc71" strokeWidth={1.3} dot connectNulls />
                    <Line type="monotone" dataKey="z" name="z" stroke="#f39c12" strokeWidth={1.3} dot connectNulls />
                    <Line type="monotone" dataKey="sum" name="Sum" stroke="#185FA5" strokeWidth={2.6} dot connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Evolución temporal
              </p>
              <p className="text-[10px] text-amber-600 mb-1">
                El archivo solo registra un punto en &quot;Historia del tiempo&quot; (no exportó la
                serie minuto a minuto); se muestra ubicado dentro de la ventana completa de la
                medición.
              </p>
              <div className="h-[350px]">
                <ResponsiveContainer width="100%" height={350}>
                  <LineChart data={serieTemporal}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="minuto"
                      type="number"
                      domain={[0, duracionMedicionMin ?? 'auto']}
                      tick={{ fontSize: 10 }}
                      label={{ value: 'min', position: 'insideBottom' }}
                    />
                    <YAxis
                      tick={{ fontSize: 10 }}
                      label={{ value: 'm/s²', angle: -90, position: 'insideLeft' }}
                      width={60}
                    />
                    <Tooltip formatter={(v) => `${v} m/s²`} labelFormatter={(m) => `Minuto ${m}`} />
                    <Legend />
                    <Line type="monotone" dataKey="sum" name="Sum" stroke="#185FA5" strokeWidth={2.6} dot isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {barrasResumen.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Resumen vs. límite permisible
              </p>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barrasResumen}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="nombre" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} width={50} />
                    <Tooltip formatter={(v) => `${v} m/s²`} />
                    <Bar dataKey="valor" fill="#185FA5" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {histogramaAgrupado.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Distribución de valores
              </p>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={histogramaAgrupado}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="rango" tick={{ fontSize: 9 }} />
                    <YAxis tick={{ fontSize: 10 }} width={40} allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="cantidad" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300 cursor-pointer w-fit">
            <input
              type="checkbox"
              checked={incluirGraficaPdf}
              onChange={(e) => setIncluirGraficaPdf(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-gray-300"
            />
            Incluir gráfico de evolución temporal en el PDF exportado
          </label>
        </section>
      )}

      <section className="bg-white dark:bg-[#0e1c2f] border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Prueba de evidencia de software de Blaze</h2>
        <p className="text-[11px] text-gray-500">
          Adjunte una o varias imágenes o capturas relacionadas con esta ficha. Se
          incluirán en el PDF exportado. Las imágenes se subirán al servidor
          automáticamente al guardar la ficha.
        </p>
        <div className="rounded-lg border border-dashed border-[#185FA5]/40 bg-[#185FA5]/5 p-3 space-y-2">
          <label className="text-[10.5px] font-semibold text-gray-600 dark:text-gray-300 block">
            Subir imagen(es)
          </label>
          <input
            type="file"
            accept="image/png,image/jpeg"
            multiple
            disabled={subiendoBlaze}
            onChange={(e) => {
              const files = e.target.files;
              if (files && files.length > 0) agregarImagenesBlaze(files);
              e.target.value = '';
            }}
            className="block w-full text-[11px] text-gray-600 dark:text-gray-300 disabled:opacity-50"
          />
          {subiendoBlaze && (
            <p className="text-[10px] text-gray-400">Subiendo imagen(es) al servidor…</p>
          )}
          {errorBlaze && <p className="text-[10px] text-red-600">{errorBlaze}</p>}
        </div>
        {(imagenesLocales.length > 0 || fotosServidor.length > 0) && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
            {fotosServidor.map((foto) => (
              <div
                key={foto.id}
                className="relative group rounded-lg border border-black/[0.08] dark:border-white/10 overflow-hidden bg-gray-50 dark:bg-[#0a1828]/60"
              >
                <a href={urlFoto(foto.fotoUrl)} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urlFoto(foto.fotoUrl)} alt={foto.fotoNombre ?? 'Evidencia'} className="w-full h-28 object-cover" />
                </a>
                <button
                  type="button"
                  onClick={() => void eliminarFotoServidor(foto.id)}
                  className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Eliminar"
                >
                  <IconTrash size={13} />
                </button>
              </div>
            ))}
            {imagenesLocales.map((img) => (
              <div
                key={img.id}
                className="relative group rounded-lg border-2 border-dashed border-amber-400 overflow-hidden bg-gray-50 dark:bg-[#0a1828]/60"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.previewUrl} alt={img.file.name} className="w-full h-28 object-cover" />
                <span className="absolute bottom-0 left-0 right-0 bg-amber-500/80 text-white text-[9px] text-center py-0.5">
                  Pendiente de subir
                </span>
                <button
                  type="button"
                  onClick={() => eliminarImagenLocal(img.id)}
                  className="absolute top-1 right-1 p-1 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Quitar"
                >
                  <IconTrash size={13} />
                </button>
              </div>
            ))}
          </div>
        )}
        {imagenesLocales.length === 0 && fotosServidor.length === 0 && !subiendoBlaze && (
          <p className="text-[10px] text-gray-400 flex items-center gap-1">
            <IconPhoto size={13} /> Aún no se adjuntó evidencia.
          </p>
        )}
      </section>

      {modalOffline}
      {modalFirmasBorrador}

      {guardadoOffline && (
        <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 rounded-xl p-4 text-sm text-green-700 dark:text-green-400">
          <p className="font-bold mb-1">✓ Ficha guardada localmente</p>
          <p className="text-xs text-green-600 dark:text-green-500">
            Se sincronizará automáticamente cuando haya conexión. También puede sincronizarla desde{' '}
            <Link href="/campo/sincronizacion" className="underline font-semibold">
              Sincronización Offline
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
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#185FA5] text-[#185FA5] text-[12px] font-medium hover:bg-[#185FA5]/5 disabled:opacity-50 cursor-pointer"
          >
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
            Guardar borrador
          </button>
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar('firmas')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
            Guardar y firmar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function VibracionManoBrazoPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">Cargando...</div>}>
      <VibracionManoBrazoForm />
    </Suspense>
  );
}
