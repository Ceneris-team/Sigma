'use client';

import { useCallback, useEffect, useMemo, useRef, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  IconArrowLeft,
  IconLoader2,
  IconPhoto,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { useOpcionesCatalogo } from '@/modules/catalogos/useOpcionesCatalogo';
import { CAT_GENERAL } from '@/modules/catalogos/campos-catalogo';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { cachePersonal, cargarCatalogosCampo, type EquipoProyectoCache, fileABase64, getPersonalCached, getRosterProyectoCached, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
import { useGuardadoOfflineConFirmas } from '../components/useGuardadoOfflineConFirmas';
import { useErrorFichaModal } from '../components/ErrorFichaModal';
import { usePreguntaFirmasBorrador } from '../components/usePreguntaFirmasBorrador';
import { EquipoSelector } from '../components/EquipoSelector';
import { NombreTrabajadorBuscador, type DniTrabajadorResult } from '../components/NombreTrabajadorBuscador';
import { CATALOGO_EPP, itemsDeGrupo, resolverLabelsEpp } from '../epp-dinamico.config';
import { useCargarBorrador, hhmm } from '../useCargarBorrador';
import { nuevoId } from '@/lib/uuid';
import { getApiUrl } from '@/lib/api-url';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-project-input/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

interface Proyecto { id: string; codigo: string | null; nombre: string; }
interface Agente { id: string; nombre: string; }
type TareaRow = { hora: string; descripcion: string; ubicacion: string; fuente: string };
const TAREA_VACIA: TareaRow = { hora: '', descripcion: '', ubicacion: '', fuente: '' };

/** Detalle marca/modelo/NRR/uso constante de un protector auditivo seleccionado. */
type DetalleAuditivo = {
  descripcionUso: string;
  marca: string;
  modelo: string;
  nrr: string;
  usoConstante: boolean;
};
const DETALLE_VACIO: DetalleAuditivo = {
  descripcionUso: '',
  marca: '',
  modelo: '',
  nrr: '',
  usoConstante: false,
};
/** Etiqueta del protector para la columna "PROTECTOR AUDITIVO" del PDF. */
const protectorLabel = (valor: string): string =>
  CATALOGO_EPP.oidos.items.find((i) => i.valor === valor)?.label.toUpperCase() ?? 'OREJERAS';

const SECCIONES_DOSIMETRO = new Set([
  'General Information',
  'Results',
  'Statistics',
  'Settings',
  'Time History',
]);

interface PuntoSerieTemporal {
  minuto: number;
  nivel: number;
}

interface DatosDosimetroExtraidos {
  serialNumber?: string;
  respuesta?: 'SLOW' | 'FAST';
  tasaCambio?: string;
  ponderacion?: string;
  lmp?: string;
  periodoEvaluacion?: string;
  estrategiaMuestreo?: string;
  valorMin?: string;
  valorMax?: string;
  valorPico?: string;
  valorTwa?: string;
  twa12DbA?: string;
  lpAeqT?: string;
  dosisPorcentaje?: string;
  serieTemporal: PuntoSerieTemporal[];
}

function horasDesdeDuracion(hhmmss: string): string | undefined {
  const m = hhmmss.match(/^(\d+):(\d+):(\d+)/);
  if (!m) return undefined;
  const horas = Number(m[1]) + Number(m[2]) / 60 + Number(m[3]) / 3600;
  return `${Number(horas.toFixed(1))}h`;
}

/** Quita comas/espacios finales de una línea CSV (algunos exports dejan celdas vacías al final). */
function normalizarLineaDosimetro(l: string): string {
  return l.replace(/[,\s]+$/, '').trim();
}

function horaASegundosDosimetro(hora: string): number | null {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})(?:[.,]\d+)?$/.exec(hora.trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10);
}

/**
 * Parsea el export CSV de un dosímetro (formato 3M/Quest: General Information,
 * Results, Settings, Time History). La sección "Time History" se procesa
 * ubicando las columnas "Time" y "Leq" por nombre en su encabezado (no por
 * posición fija), para tolerar variaciones de columnas entre marcas/modelos,
 * y se promedia a intervalos de 1 minuto para construir la serie temporal.
 */
function parsearCsvDosimetro(contenido: string): DatosDosimetroExtraidos {
  const lineas = contenido
    .split(/\r?\n/)
    .map(normalizarLineaDosimetro)
    .filter((l) => l.length > 0);

  let seccion = '';
  const datos: DatosDosimetroExtraidos = { serieTemporal: [] };

  let idxTime = -1;
  let idxLeq = -1;
  let horaBase: number | null = null;
  const lecturasPorMinuto = new Map<number, number[]>();

  for (const linea of lineas) {
    const cols = linea.split(',').map((c) => c.trim());
    if (SECCIONES_DOSIMETRO.has(cols[0])) {
      seccion = cols[0];
      idxTime = -1;
      idxLeq = -1;
      continue;
    }

    if (seccion === 'Time History') {
      const colsLower = cols.map((c) => c.toLowerCase());
      if (idxTime < 0 && colsLower.includes('time') && colsLower.includes('leq')) {
        idxTime = colsLower.indexOf('time');
        idxLeq = colsLower.indexOf('leq');
        continue;
      }
      if (idxTime >= 0 && idxLeq >= 0 && cols.length > Math.max(idxTime, idxLeq)) {
        const hora = cols[idxTime];
        const leq = Number(cols[idxLeq].replace(',', '.'));
        if (!hora || !Number.isFinite(leq)) continue;

        const segs = horaASegundosDosimetro(hora);
        if (segs === null) continue;
        if (horaBase === null) horaBase = segs;

        let delta = segs - horaBase;
        if (delta < 0) delta += 24 * 3600;
        const minuto = Math.floor(delta / 60);

        const arr = lecturasPorMinuto.get(minuto);
        if (arr) arr.push(leq);
        else lecturasPorMinuto.set(minuto, [leq]);
      }
      continue;
    }

    const key = cols[0];
    const valores = cols.slice(1).filter((v) => v !== '');
    if (!key || valores.length === 0) continue;

    if (seccion === 'General Information') {
      if (key === 'Serial Number') datos.serialNumber = valores[0];
      else if (key === 'Run Time') {
        const horas = horasDesdeDuracion(valores[0]);
        if (horas) {
          datos.periodoEvaluacion = horas;
          datos.estrategiaMuestreo = horas;
        }
      }
    } else if (seccion === 'Results') {
      if (key === 'Dose') datos.dosisPorcentaje = valores[0];
      else if (key === 'Leq') datos.lpAeqT = valores[0];
      else if (key === 'TWA') datos.valorTwa = valores[0];
      else if (key === 'TWA (12)') datos.twa12DbA = valores[0];
      else if (key === 'Lmax') datos.valorMax = valores[0];
      else if (key === 'LPeak') datos.valorPico = valores[0];
      else if (key === 'Lmin') datos.valorMin = valores[0];
    } else if (seccion === 'Settings') {
      if (key === 'Exch. Rate') datos.tasaCambio = valores[0];
      else if (key === 'Criterion') datos.lmp = valores[0];
      else if (key === 'RMS Weight') {
        const m = valores[0].match(/^([A-Za-z])/);
        if (m) datos.ponderacion = m[1].toUpperCase();
      } else if (key === 'Detector') {
        const v = valores[0].toUpperCase();
        if (v === 'SLOW' || v === 'FAST') datos.respuesta = v;
      }
    }
  }

  for (const [minuto, valores] of [...lecturasPorMinuto.entries()].sort((a, b) => a[0] - b[0])) {
    const promedio = valores.reduce((s, v) => s + v, 0) / valores.length;
    datos.serieTemporal.push({ minuto, nivel: Math.round(promedio * 10) / 10 });
  }

  if (
    datos.serialNumber === undefined &&
    datos.valorMin === undefined &&
    datos.valorMax === undefined &&
    datos.valorTwa === undefined &&
    datos.serieTemporal.length === 0
  ) {
    throw new Error('No se reconocieron datos de dosímetro en el archivo (verifique el formato CSV).');
  }

  return datos;
}

function DosimetriaForm() {
  const opcionesNrr = useOpcionesCatalogo(CAT_GENERAL.NRR);
  const actividades = useOpcionesCatalogo(CAT_GENERAL.ACTIVIDAD);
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
  const guardandoRef = useRef(false); // guard síncrono anti doble-envío (evita fichas duplicadas)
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
  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFin, setHoraFin] = useState('17:00');
  const [dni, setDni] = useState('');
  const [nombre, setNombre] = useState('');
  const [puesto, setPuesto] = useState('');
  const [area, setArea] = useState('');
  const [personalId, setPersonalId] = useState('');
  const [errorDni, setErrorDni] = useState('');

  const [serieDosimetro, setSerieDosimetro] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [errorDosimetro, setErrorDosimetro] = useState('');

  const [serieCalibrador, setSerieCalibrador] = useState('');
  const [calibradorId, setCalibradorId] = useState('');
  const [errorCalibrador, setErrorCalibrador] = useState('');

  const [respuesta, setRespuesta] = useState<'' | 'SLOW' | 'FAST'>('');
  const [tasaCambio, setTasaCambio] = useState('');
  const [ponderacion, setPonderacion] = useState('');
  const [precalibracionDb, setPrecalibracionDb] = useState('');
  const [postcalibracionDb, setPostcalibracionDb] = useState('');
  const [periodoEvaluacion, setPeriodoEvaluacion] = useState('');
  const [estrategiaMuestreo, setEstrategiaMuestreo] = useState('');
  const [lmp, setLmp] = useState('');

  const [valorMin, setValorMin] = useState('');
  const [valorMax, setValorMax] = useState('');
  const [valorPico, setValorPico] = useState('');
  const [valorTwa, setValorTwa] = useState('');
  const [dosisPorcentaje, setDosisPorcentaje] = useState('');
  const [twa12DbA, setTwa12DbA] = useState('');
  const [lpAeqT, setLpAeqT] = useState('');
  const [errorArchivoEquipo, setErrorArchivoEquipo] = useState('');
  const [mensajeArchivoEquipo, setMensajeArchivoEquipo] = useState('');
  const [serieTemporal, setSerieTemporal] = useState<PuntoSerieTemporal[]>([]);
  const [incluirGraficaPdf, setIncluirGraficaPdf] = useState(false);
  const [ubicacion, setUbicacion] = useState('');
  const [tareasRows, setTareasRows] = useState<TareaRow[]>(() =>
    Array.from({ length: 8 }, () => ({ ...TAREA_VACIA }))
  );
  const setTareaField = useCallback((i: number, field: keyof TareaRow, val: string) => {
    setTareasRows((prev) => prev.map((row, idx) => (idx === i ? { ...row, [field]: val } : row)));
  }, []);
  const [descripcionAmbiente, setDescripcionAmbiente] = useState('');
  const [puestosLaboresConjuntas, setPuestosLaboresConjuntas] = useState('');
  const [informacionAdicional, setInformacionAdicional] = useState('');
  // EPP auditiva (catálogo "Protección para oídos", multi-selección + "Otros").
  // Cada protector marcado abre su propio contenedor de marca/modelo/NRR/uso constante.
  const [oidosSel, setOidosSel] = useState<string[]>([]);
  const [oidosOtrosOn, setOidosOtrosOn] = useState(false);
  const [oidosOtrosTexto, setOidosOtrosTexto] = useState('');
  const [detallesAuditivos, setDetallesAuditivos] = useState<Record<string, DetalleAuditivo>>({});

  const toggleOido = (valor: string, marcado: boolean) => {
    setOidosSel((prev) => (marcado ? [...prev, valor] : prev.filter((v) => v !== valor)));
  };
  const setDetalle = (keyId: string, campo: keyof DetalleAuditivo, val: string | boolean) => {
    setDetallesAuditivos((prev) => ({
      ...prev,
      [keyId]: { ...(prev[keyId] ?? DETALLE_VACIO), [campo]: val },
    }));
  };
  const inputDetalleCls =
    'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100';
  const renderDetalleAuditivo = (keyId: string) => {
    const det = detallesAuditivos[keyId] ?? DETALLE_VACIO;
    return (
      <div className="pl-3 border-l-2 border-project/30 space-y-3 pt-2 mt-2">
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción de uso (frecuencia de cambio)</label>
          <input value={det.descripcionUso} onChange={(e) => setDetalle(keyId, 'descripcionUso', e.target.value)}
            placeholder="Ej. Cambio cada 6 meses" className={inputDetalleCls} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Marca</label>
            <input value={det.marca} onChange={(e) => setDetalle(keyId, 'marca', e.target.value)} className={inputDetalleCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Modelo</label>
            <input value={det.modelo} onChange={(e) => setDetalle(keyId, 'modelo', e.target.value)} className={inputDetalleCls} />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">NRR (dB)</label>
            <input type="number" list="dsm-nrr" step="0.1" value={det.nrr} onChange={(e) => setDetalle(keyId, 'nrr', e.target.value)} className={inputDetalleCls} />
          </div>
          <label className="flex items-center gap-2 text-[12px] self-end pb-2">
            <input type="checkbox" checked={det.usoConstante} onChange={(e) => setDetalle(keyId, 'usoConstante', e.target.checked)} />
            Uso constante
          </label>
        </div>
      </div>
    );
  };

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
      proyectoId: proyectoId,
    });
  }, [proyectoId]);

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  useEffect(() => {
    void (async () => {
      try {
        const { proyectos: proys, agentes, offline } = await cargarCatalogosCampo<Proyecto, Agente>(
          () => apiFetch<Proyecto[]>('/monitoreo/proyectos'),
          () => apiFetch<Agente[]>('/monitoreo/agentes'),
        );
        setProyectos(proys);
        const dos = agentes.find((a) => a.nombre === 'Dosimetría');
        if (dos) setAgenteId(dos.id);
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
        mostrarError(e instanceof Error ? e.message : 'Error al cargar datos.');
      } finally {
        setLoading(false);
      }
    })();
  }, [proyectoIdParam, cargarPrefill, editandoBorrador]);

  // Edición de borrador: rehidrata el formulario y fija `fichaId` para actualizar.
  useCargarBorrador((f) => {
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    const num = (v: unknown): string => (v == null || v === '' ? '' : String(v));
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
    setValorMin(num(f.valorMin));
    setValorMax(num(f.valorMax));
    setValorPico(num(f.valorPico));
    setValorTwa(num(f.valorTwa));
    setLmp(f.limitePermisible != null ? num(f.limitePermisible) : num(d.lmp));
    setUbicacion(str(d.ubicacion));
    if (d.respuesta === 'SLOW' || d.respuesta === 'FAST') setRespuesta(d.respuesta);
    setTasaCambio(num(d.tasaCambio));
    setPonderacion(str(d.ponderacion));
    setPrecalibracionDb(num(d.precalibracionDb));
    setPostcalibracionDb(num(d.postcalibracionDb));
    setPeriodoEvaluacion(str(d.periodoEvaluacion));
    setEstrategiaMuestreo(str(d.estrategiaMuestreo));
    setDosisPorcentaje(num(d.dosisPorcentaje));
    setTwa12DbA(num(d.twa12DbA));
    setLpAeqT(num(d.lpAeqT));
    setDescripcionAmbiente(str(d.descripcionAmbiente) || (f.notasCampo ?? ''));
    setPuestosLaboresConjuntas(str(d.puestosLaboresConjuntas));
    setInformacionAdicional(str(d.informacionAdicional));
    if (str(d.monitorista)) setMonitoristaPrefill(str(d.monitorista));
    setSerieDosimetro(str(d.serieDosimetro));
    setSerieCalibrador(str(d.serieCalibrador));
    if (Array.isArray(d.serieTemporal)) setSerieTemporal(d.serieTemporal as PuntoSerieTemporal[]);
    if (typeof d.incluirGraficaPdf === 'boolean') setIncluirGraficaPdf(d.incluirGraficaPdf);

    const ts = Array.isArray(d.tareasMonitoreo) ? (d.tareasMonitoreo as Array<Record<string, unknown>>) : [];
    if (ts.length) {
      const base = Array.from({ length: 8 }, () => ({ ...TAREA_VACIA }));
      ts.forEach((t, i) => {
        if (i < base.length) base[i] = { hora: str(t.hora), descripcion: str(t.descripcion), ubicacion: str(t.ubicacion), fuente: str(t.fuente) };
      });
      setTareasRows(base);
    }

    const pa = obj(d.proteccionAuditiva);
    const detalleDe = (o: Record<string, unknown>): DetalleAuditivo => ({
      descripcionUso: str(o.descripcionUso),
      marca: str(o.marca),
      modelo: str(o.modelo),
      nrr: num(o.nrr),
      usoConstante: o.usoConstante === true,
    });
    if (Array.isArray(pa.items)) {
      // Formato nuevo: una entrada por protector, cada una con su propio detalle.
      const sel: string[] = [];
      const detalles: Record<string, DetalleAuditivo> = {};
      let otrosOn = false;
      let otrosTxt = '';
      (pa.items as Array<Record<string, unknown>>).forEach((it) => {
        const tipo = str(it.tipo);
        if (tipo === 'otros') {
          otrosOn = true;
          otrosTxt = str(it.otrosDetalle);
          detalles.otros = detalleDe(it);
          return;
        }
        const cat =
          str(it.catalogo) || (tipo === 'tapon' ? 'tapones_auditivo_cordon' : 'orejera_vincha_peltor');
        sel.push(cat);
        detalles[cat] = detalleDe(it);
      });
      setOidosSel(sel);
      setOidosOtrosOn(otrosOn);
      setOidosOtrosTexto(otrosTxt);
      setDetallesAuditivos(detalles);
    } else {
      // Formato heredado: selección única en `epp.seleccion.oidos` + detalle compartido.
      const oidosLegacy = itemsDeGrupo(obj(obj(d.epp).seleccion).oidos);
      const prot = Object.keys(obj(pa.orejeras)).length ? obj(pa.orejeras) : obj(pa.tapones);
      const det = detalleDe(prot);
      const detalles: Record<string, DetalleAuditivo> = {};
      oidosLegacy.forEach((v) => { detalles[v] = det; });
      setOidosSel(oidosLegacy);
      setDetallesAuditivos(detalles);
    }
  });

  const limpiarEquipos = useCallback(() => {
    setEquipoId('');
    setSerieDosimetro('');
    setCalibradorId('');
    setSerieCalibrador('');
    setErrorDosimetro('');
    setErrorCalibrador('');
  }, []);

  const cargarArchivoEquipo = (file: File | undefined | null) => {
    if (!file) return;
    setErrorArchivoEquipo('');
    setMensajeArchivoEquipo('');
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      try {
        const datos = parsearCsvDosimetro(reader.result);
        // Validación de N° de serie deshabilitada temporalmente: aún no se
        // cuenta con equipos de prueba cuyo serial coincida exactamente con
        // el dosímetro seleccionado. Se deja la comparación lista (solo como
        // aviso informativo, sin bloquear la carga) para reactivarla cuando
        // se tenga la data real del equipo.
        const avisoSerieNoCoincide =
          datos.serialNumber && serieDosimetro && datos.serialNumber !== serieDosimetro
            ? `Aviso: el N° de serie del archivo (${datos.serialNumber}) no coincide con el dosímetro seleccionado (${serieDosimetro}). Se cargaron los datos igualmente.`
            : '';
        if (datos.respuesta) setRespuesta(datos.respuesta);
        if (datos.tasaCambio) setTasaCambio(datos.tasaCambio);
        if (datos.ponderacion) setPonderacion(datos.ponderacion);
        if (datos.lmp) setLmp(datos.lmp);
        if (datos.periodoEvaluacion) setPeriodoEvaluacion(datos.periodoEvaluacion);
        if (datos.estrategiaMuestreo) setEstrategiaMuestreo(datos.estrategiaMuestreo);
        if (datos.valorMin) setValorMin(datos.valorMin);
        if (datos.valorMax) setValorMax(datos.valorMax);
        if (datos.valorPico) setValorPico(datos.valorPico);
        if (datos.valorTwa) setValorTwa(datos.valorTwa);
        if (datos.twa12DbA) setTwa12DbA(datos.twa12DbA);
        if (datos.lpAeqT) setLpAeqT(datos.lpAeqT);
        if (datos.dosisPorcentaje) setDosisPorcentaje(datos.dosisPorcentaje);
        setSerieTemporal(datos.serieTemporal);
        setMensajeArchivoEquipo(
          avisoSerieNoCoincide ||
            (datos.serieTemporal.length > 1
              ? 'Datos del dosímetro cargados, incluyendo el gráfico de evolución temporal. Revise los campos antes de guardar.'
              : 'Datos del dosímetro cargados. Revise los campos antes de guardar.'),
        );
      } catch (e) {
        setErrorArchivoEquipo(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
      }
    };
    reader.readAsText(file);
  };

  // Arma una fila de protección auditiva por cada protector marcado (+ "Otros"),
  // cada una con su propio detalle marca/modelo/NRR/uso constante.
  const buildAuditivaItems = () => {
    const items: Array<Record<string, unknown>> = [];
    const filaDe = (keyId: string, extra: Record<string, unknown>) => {
      const det = detallesAuditivos[keyId] ?? DETALLE_VACIO;
      return {
        ...extra,
        descripcionUso: det.descripcionUso || undefined,
        marca: det.marca || undefined,
        modelo: det.modelo || undefined,
        nrr: det.nrr ? Number(det.nrr) : undefined,
        usoConstante: det.usoConstante,
      };
    };
    for (const v of oidosSel) {
      items.push(
        filaDe(v, {
          tipo: v === 'tapones_auditivo_cordon' ? 'tapon' : 'orejera',
          protector: protectorLabel(v),
          catalogo: v,
        }),
      );
    }
    if (oidosOtrosOn) {
      items.push(
        filaDe('otros', { tipo: 'otros', protector: 'OTROS', otrosDetalle: oidosOtrosTexto || undefined }),
      );
    }
    return items;
  };

  const buildPayload = (accion: 'borrador' | 'generar') => ({
    accion,
    fichaId: fichaIdRef.current,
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
      tareasMonitoreo: tareasRows
        .map((r, i) => ({ numero: i + 1, hora: r.hora, descripcion: r.descripcion, ubicacion: r.ubicacion, fuente: r.fuente }))
        .filter((r) => r.hora || r.descripcion || r.fuente || r.ubicacion),
      ubicacion: ubicacion || undefined,
      descripcionAmbiente: descripcionAmbiente || undefined,
      puestosLaboresConjuntas: puestosLaboresConjuntas || undefined,
      informacionAdicional: informacionAdicional || undefined,
      // EPP dinámico (catálogo "Protección para oídos", multi-selección + "Otros").
      epp: {
        seleccion: { oidos: oidosSel },
        otros: { oidos: oidosOtrosOn ? oidosOtrosTexto || undefined : undefined },
        labels: resolverLabelsEpp(
          { oidos: oidosSel },
          { oidos: oidosOtrosOn ? oidosOtrosTexto : '' },
        ),
      },
      // Una fila por protector marcado, cada una con su propio detalle. `items` es
      // el formato nuevo; el PDF lo usa directamente para dibujar N filas.
      proteccionAuditiva: {
        cuenta: oidosSel.length > 0 || oidosOtrosOn,
        items: buildAuditivaItems(),
      },
      monitorista: monitoristaNombre,
      serieDosimetro,
      serieCalibrador,
      serieTemporal: serieTemporal.length > 0 ? serieTemporal : undefined,
      incluirGraficaPdf,
    },
  });

  // --- Prueba de evidencia de software de Blaze ---
  const API_URL = getApiUrl();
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

  const guardar = async (accion: 'borrador' | 'generar') => {
    cerrarError();
    if (guardandoRef.current) return; // ya hay un guardado en curso
    guardandoRef.current = true;
    setGuardando(true);

    if (!apiOnline) {
      if (!dni.trim()) {
        mostrarErrorValidacion('Ingrese el DNI del trabajador antes de guardar sin conexión.');
        setGuardando(false); guardandoRef.current = false;
        return;
      }
      const fotos = await Promise.all(
        imagenesLocalesRef.current.map(async (img) => ({
          nombre: img.file.name,
          base64: await fileABase64(img.file),
        })),
      );
      setGuardadoOffline(true);
      setGuardando(false); guardandoRef.current = false;
      iniciarGuardadoOffline(buildPayload(accion), '/monitoreo/fichas/dosimetria', fotos);
      return;
    }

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
      if (imagenesLocalesRef.current.length > 0) {
        subirImagenesPendientes(res.fichaId).catch(() => { /* se maneja en errorBlaze */ });
      }
      if (accion === 'generar') {
        router.push(`/campo/firmas/${res.fichaId}`);
      } else {
        preguntarFirmasBorrador(res.fichaId);
      }
    } catch (e) {
      mostrarError(e instanceof Error ? e.message : 'Error al guardar.');
    } finally {
      setGuardando(false); guardandoRef.current = false;
    }
  };

  const cancelar = () => {
    if (window.confirm('¿Descartar los cambios de esta ficha de Dosimetría?')) {
      router.push('/campo');
    }
  };

  const histogramaAgrupado = useMemo(() => {
    if (serieTemporal.length === 0) return [];
    const niveles = serieTemporal.map((p) => p.nivel);
    const min = Math.min(...niveles);
    const max = Math.max(...niveles);
    if (max === min) return [{ rango: min.toFixed(1), cantidad: niveles.length }];
    const buckets = 8;
    const ancho = (max - min) / buckets;
    const conteos = new Array(buckets).fill(0);
    niveles.forEach((n) => {
      const idx = Math.min(buckets - 1, Math.floor((n - min) / ancho));
      conteos[idx] += 1;
    });
    return conteos.map((cantidad: number, i: number) => ({
      rango: `${(min + i * ancho).toFixed(1)}–${(min + (i + 1) * ancho).toFixed(1)}`,
      cantidad,
    }));
  }, [serieTemporal]);

  const barrasResumen = useMemo(() => {
    const items: { nombre: string; valor: number }[] = [];
    if (valorMin) items.push({ nombre: 'Mín', valor: Number(valorMin) });
    if (valorMax) items.push({ nombre: 'Máx', valor: Number(valorMax) });
    if (valorPico) items.push({ nombre: 'Pico', valor: Number(valorPico) });
    if (valorTwa) items.push({ nombre: 'TWA', valor: Number(valorTwa) });
    if (lmp) items.push({ nombre: 'Límite', valor: Number(lmp) });
    return items.filter((i) => Number.isFinite(i.valor));
  }, [valorMin, valorMax, valorPico, valorTwa, lmp]);

  if (loading) {
    return (
      <div className="flex justify-center py-20 text-gray-400">
        <IconLoader2 className="animate-spin mr-2" size={18} /> Cargando formulario...
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <datalist id="dsm-nrr">{opcionesNrr.map((nrr) => <option key={nrr} value={nrr.replace(',', '.')} />)}</datalist>
      <datalist id="dsm-actividades">{actividades.map((actividad) => <option key={actividad} value={actividad} />)}</datalist>
      <Link href="/campo" className="flex items-center gap-1 text-[12px] text-gray-400 hover:text-gray-600">
        <IconArrowLeft size={13} /> Fichas de campo
      </Link>

      <div className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-project-label">
              Dosimetría de Ruido
            </h1>
            <p className="text-[12px] text-gray-500 mt-1">
              Cadena de custodia:{' '}
              {codigoCadena ? (
                <span className="font-mono font-semibold text-project">{codigoCadena}</span>
              ) : (
                <span className="italic">se asignará al guardar</span>
              )}
            </p>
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
                if (!nextId) {
                  setCodigoCadena('');
                } else {
                  void cargarPrefill(nextId, dni);
                }
                limpiarEquipos();
                if (nextId) {
                  void precargarRosterProyecto(
                    nextId,
                    () => apiFetch<RosterPersonalProyecto[]>(`/monitoreo/personal-proyecto?proyecto_id=${nextId}`),
                    () => apiFetch<EquipoProyectoCache[]>(`/monitoreo/equipos?proyecto_id=${nextId}`),
                  );
                }
              }}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100"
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
            <p className="text-[11px] text-gray-400 dark:text-project-muted">
              Seleccione un proyecto para ver la sede asignada al proyecto.
            </p>
          )}
        </div>
      </div>

      {modalError}

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Trabajador</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Fecha de campo</label>
            <input type="date" value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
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
            <input
              type="text"
              readOnly
              value={dni}
              placeholder="Se autocompleta al seleccionar trabajador"
              className={inputReadonly}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Puesto</label>
            <input
              type="text"
              readOnly
              value={puesto}
              placeholder="Se autocompleta al seleccionar trabajador"
              className={inputReadonly}
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Área</label>
            <input
              type="text"
              readOnly
              value={area}
              placeholder="Se autocompleta al seleccionar trabajador"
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
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">Hora inicio</label>
              <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
            </div>
            <div>
              <label className="text-[10.5px] text-gray-500 block mb-1">Hora fin</label>
              <input type="time" value={horaFin} onChange={(e) => setHoraFin(e.target.value)}
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipos</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <EquipoSelector
            titulo="Dosímetro"
            requerido
            proyectoId={proyectoId}
            filtroTipo="dosimet"
            value={equipoId}
            error={errorDosimetro}
            onChange={(eq) => {
              setEquipoId(eq?.id ?? '');
              setSerieDosimetro(eq?.numeroSerie ?? '');
              setErrorDosimetro('');
            }}
          />
          <EquipoSelector
            titulo="Calibrador"
            requerido
            proyectoId={proyectoId}
            filtroTipo="calibr"
            value={calibradorId}
            error={errorCalibrador}
            onChange={(eq) => {
              setCalibradorId(eq?.id ?? '');
              setSerieCalibrador(eq?.numeroSerie ?? '');
              setErrorCalibrador('');
            }}
          />
        </div>
      </section>

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Criterios técnicos</h2>
        <div className="rounded-lg border border-dashed border-project/40 bg-project/5 p-3 space-y-2">
          <label className="text-[10.5px] font-semibold text-gray-600 dark:text-gray-300 block">
            Cargar datos de equipo (CSV del datalogger de dosimetría)
          </label>
          <input
            type="file"
            accept=".csv,.txt"
            onChange={(e) => {
              cargarArchivoEquipo(e.target.files?.[0]);
              e.target.value = '';
            }}
            className="block w-full text-[11px] text-gray-600 dark:text-gray-300"
          />
          {errorArchivoEquipo && (
            <p className="text-[10px] text-red-600 dark:text-red-400">{errorArchivoEquipo}</p>
          )}
          {mensajeArchivoEquipo && (
            <p className="text-[10px] text-green-600 dark:text-green-400">{mensajeArchivoEquipo}</p>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Respuesta</label>
            <select value={respuesta} onChange={(e) => setRespuesta(e.target.value as '' | 'SLOW' | 'FAST')}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100">
              <option value="">— Seleccionar —</option>
              <option value="SLOW">SLOW</option>
              <option value="FAST">FAST</option>
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Tasa de cambio</label>
            <input type="number" step="0.1" value={tasaCambio} onChange={(e) => setTasaCambio(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Ponderación</label>
            <select value={ponderacion} onChange={(e) => setPonderacion(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100">
              <option value="">— Seleccionar —</option>
              <option value="A">A</option>
              <option value="C">C</option>
              <option value="Z">Z</option>
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Pre-calibración dB(A)</label>
            <input type="number" step="0.1" value={precalibracionDb} onChange={(e) => setPrecalibracionDb(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Post-calibración dB(A)</label>
            <input type="number" step="0.1" value={postcalibracionDb} onChange={(e) => setPostcalibracionDb(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">LMP dB(A)</label>
            <input type="number" step="0.1" value={lmp} onChange={(e) => setLmp(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
          </div>
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Horas de exposición</label>
          <input value={periodoEvaluacion} onChange={(e) => setPeriodoEvaluacion(e.target.value)}
            placeholder="Ej. 12h"
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Tiempo de evaluación</label>
          <input value={estrategiaMuestreo} onChange={(e) => setEstrategiaMuestreo(e.target.value)}
            placeholder="Ej. 2h"
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
        </div>
      </section>

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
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
                className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
            </div>
          ))}
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-2">Descripción de tareas durante la medición</label>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-gray-100 dark:bg-project-input">
                  {['N°', 'Hora', 'Descripción de tarea', 'Ubicación', 'Fuente'].map((h) => (
                    <th key={h} className="px-2 py-1.5 text-left font-semibold text-gray-600 dark:text-gray-400 border border-black/[0.1] dark:border-white/[0.08] whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tareasRows.map((row, i) => (
                  <tr key={i}>
                    <td className="px-2 py-1 border border-black/[0.1] dark:border-white/[0.08] text-center text-gray-500 w-8">{i + 1}</td>
                    <td className="border border-black/[0.1] dark:border-white/[0.08] p-0">
                      <input type="time" value={row.hora} onChange={(e) => setTareaField(i, 'hora', e.target.value)}
                        className="w-full px-2 py-1 text-[11px] bg-transparent outline-none text-gray-900 dark:text-gray-100" />
                    </td>
                    <td className="border border-black/[0.1] dark:border-white/[0.08] p-0">
                      <input list="dsm-actividades" value={row.descripcion} onChange={(e) => setTareaField(i, 'descripcion', e.target.value)}
                        className="w-full px-2 py-1 text-[11px] bg-transparent outline-none min-w-[160px] text-gray-900 dark:text-gray-100" />
                    </td>
                    <td className="border border-black/[0.1] dark:border-white/[0.08] p-0">
                      <input value={row.ubicacion} onChange={(e) => setTareaField(i, 'ubicacion', e.target.value)}
                        className="w-full px-2 py-1 text-[11px] bg-transparent outline-none min-w-[120px] text-gray-900 dark:text-gray-100" />
                    </td>
                    <td className="border border-black/[0.1] dark:border-white/[0.08] p-0">
                      <input value={row.fuente} onChange={(e) => setTareaField(i, 'fuente', e.target.value)}
                        className="w-full px-2 py-1 text-[11px] bg-transparent outline-none min-w-[120px] text-gray-900 dark:text-gray-100" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-4">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Descripción del equipo de protección
        </h2>

        <div>
          <label className="text-[10.5px] text-gray-500 block mb-2">
            {CATALOGO_EPP.oidos.titulo} — marque los que correspondan
          </label>
          <div className="space-y-3">
            {CATALOGO_EPP.oidos.items.map((item) => {
              const marcado = oidosSel.includes(item.valor);
              return (
                <div key={item.valor} className="rounded-lg border border-black/[0.06] dark:border-white/[0.06] p-3">
                  <label className="flex items-center gap-2 text-[12px] text-gray-800 dark:text-gray-100 font-medium">
                    <input type="checkbox" checked={marcado}
                      onChange={(e) => toggleOido(item.valor, e.target.checked)} />
                    {item.label}
                  </label>
                  {marcado && renderDetalleAuditivo(item.valor)}
                </div>
              );
            })}

            <div className="rounded-lg border border-black/[0.06] dark:border-white/[0.06] p-3">
              <label className="flex items-center gap-2 text-[12px] text-gray-800 dark:text-gray-100 font-medium">
                <input type="checkbox" checked={oidosOtrosOn}
                  onChange={(e) => setOidosOtrosOn(e.target.checked)} />
                Otros
              </label>
              {oidosOtrosOn && (
                <div className="space-y-3 mt-2">
                  <div>
                    <label className="text-[10.5px] text-gray-500 block mb-1">Especifique el protector</label>
                    <input value={oidosOtrosTexto} onChange={(e) => setOidosOtrosTexto(e.target.value)}
                      placeholder="Ej. Tapón moldeable" className={inputDetalleCls} />
                  </div>
                  {renderDetalleAuditivo('otros')}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Página 2 — Observaciones</h2>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Descripción del ambiente / observaciones</label>
          <textarea value={descripcionAmbiente} onChange={(e) => setDescripcionAmbiente(e.target.value)} rows={3}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Puestos de labores conjuntas</label>
          <textarea value={puestosLaboresConjuntas} onChange={(e) => setPuestosLaboresConjuntas(e.target.value)} rows={2}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
        </div>
        <div>
          <label className="text-[10.5px] text-gray-500 block mb-1">Información adicional</label>
          <textarea value={informacionAdicional} onChange={(e) => setInformacionAdicional(e.target.value)} rows={2}
            className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100" />
        </div>
        <p className="text-[10px] text-gray-400">
          Tras generar el reporte, completa las firmas del trabajador y SOMA. Carga el archivo del dosímetro en{' '}
          <Link href="/campo/carga-data" className="text-project hover:underline">Carga de data</Link>.
          La <strong>FICHA DE CAMPO (PDF)</strong> se descarga en{' '}
          <Link href="/informes" className="text-project hover:underline">Informes</Link> → botón{' '}
          <strong>Fichas de campo PDF</strong> en la tarjeta Dosimetría.
        </p>
      </section>

      {serieTemporal.length > 0 && (
        <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-5">
          <h2 className="text-[13px] font-semibold uppercase text-gray-500">Análisis gráfico</h2>
          <p className="text-[11px] text-gray-500">
            Generado a partir del archivo del dosímetro recién cargado. Marque la casilla si desea
            que este gráfico se incluya también en el PDF exportado.
          </p>

          <div>
            <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
              Evolución temporal
            </p>
            <div className="relative h-56 rounded-lg overflow-hidden" style={{ backgroundColor: '#0e1c2f' }}>
              <span className="absolute top-1.5 right-3 text-[9px] font-semibold text-[#94a3b8] z-10">
                dB(A)
              </span>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={serieTemporal} margin={{ top: 18, right: 14, left: 0, bottom: 4 }}>
                  <CartesianGrid stroke="#1e2d40" vertical={false} />
                  <XAxis
                    dataKey="minuto"
                    tick={{ fontSize: 9, fill: '#94a3b8' }}
                    tickFormatter={(m) => `${m}min`}
                    stroke="#1e2d40"
                  />
                  <YAxis tick={{ fontSize: 9, fill: '#94a3b8' }} width={36} stroke="#1e2d40" />
                  <Tooltip
                    formatter={(v) => `${v} dB(A)`}
                    labelFormatter={(m) => `Minuto ${m}`}
                    contentStyle={{ backgroundColor: '#0e1c2f', border: '1px solid #1e2d40', fontSize: 11 }}
                    labelStyle={{ color: '#94a3b8' }}
                    itemStyle={{ color: '#22d3ee' }}
                  />
                  <Line type="linear" dataKey="nivel" stroke="#22d3ee" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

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
                    <Tooltip formatter={(v) => `${v} dB(A)`} />
                    <Bar dataKey="valor" fill="var(--lg-primary)" radius={[4, 4, 0, 0]} />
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

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Prueba de evidencia de software de Blaze</h2>
        <p className="text-[11px] text-gray-500">
          Adjunte una o varias imágenes o capturas relacionadas con esta ficha. Se
          incluirán en el PDF exportado. Las imágenes se subirán al servidor
          automáticamente al guardar la ficha.
        </p>
        <div className="rounded-lg border border-dashed border-project/40 bg-project/5 p-3 space-y-2">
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
                className="relative group rounded-lg border border-black/[0.08] dark:border-white/10 overflow-hidden bg-gray-50 dark:bg-project-input/60"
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
                className="relative group rounded-lg border-2 border-dashed border-amber-400 overflow-hidden bg-gray-50 dark:bg-project-input/60"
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
            <Link href={enEspacio('/campo/sincronizacion')} className="underline font-semibold">
              Sincronización Offline
            </Link>
            .
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pb-8">
        <button type="button" onClick={cancelar}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-[12px] text-gray-500 border border-black/[0.08] hover:bg-gray-50">
          <IconX size={14} /> Cancelar
        </button>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={guardando}
            onClick={() => void guardar('borrador')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-project text-project text-[12px] font-medium hover:bg-project/5 disabled:opacity-50">
            {guardando && <IconLoader2 size={14} className="animate-spin" />}
            Guardar borrador
          </button>
          <button type="button" disabled={guardando || !proyectoId || !equipoId || !dni || !nombre}
            onClick={() => void guardar('generar')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-project text-on-project text-[12px] font-medium disabled:opacity-50">
            {guardando && <IconLoader2 size={14} className="animate-spin" />}
            Guardar y firmar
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
