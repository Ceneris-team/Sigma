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
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ProyectoSedeHeaderBar } from '@/components/cronograma/ProyectoSedeHeaderBar';
import { EquipoSelector } from '../components/EquipoSelector';
import { cargarCatalogosCampo, type EquipoProyectoCache, fileABase64, precargarRosterProyecto, type RosterPersonalProyecto, subscribeConnectivity } from '../campo-offline';
import { useGuardadoOfflineConFirmas } from '../components/useGuardadoOfflineConFirmas';
import { useErrorFichaModal } from '../components/ErrorFichaModal';
import { usePreguntaFirmasBorrador } from '../components/usePreguntaFirmasBorrador';
import { parsearCsvSonometria, type PercentilLn } from '../sonometria-data.parser';
import { parsearXlsxSonometria, type PuntoSerieTemporal, type PuntoEstadistica } from '../sonometria-xlsx.parser';
import { useCargarBorrador, hhmm } from '../useCargarBorrador';
import { nuevoId } from '@/lib/uuid';
import { getApiUrl } from '@/lib/api-url';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const inputCls =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input text-gray-900 dark:text-gray-100';
const inputReadonly =
  'w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.06] dark:border-white/[0.06] bg-gray-50 dark:bg-project-input/60 text-gray-700 dark:text-gray-300 outline-none cursor-default';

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


interface FilaEvaluacion {
  puesto: string;
  proteccionAuditiva: string;
}

interface FilaFuente {
  fuente: string;
  /** Horario de operación de la fuente de exposición (inicio, HH:MM 24h). */
  horaInicio: string;
  /** Horario de operación de la fuente de exposición (fin, HH:MM 24h). */
  horaFin: string;
  marca: string;
  modelo: string;
  serie: string;
  puestoExpuesto: string;
  jornada: string;
}


function filasEvaluacionVacias(): FilaEvaluacion[] {
  return Array.from({ length: 4 }, () => ({ puesto: '', proteccionAuditiva: '' }));
}

function filasFuenteVacias(): FilaFuente[] {
  return Array.from({ length: 4 }, () => ({
    fuente: '',
    horaInicio: '',
    horaFin: '',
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
  const [areaEvaluada, setAreaEvaluada] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');

  const [serieSonometro, setSerieSonometro] = useState('');
  const [equipoId, setEquipoId] = useState('');
  const [errorSonometro, setErrorSonometro] = useState('');

  const [serieCalibrador, setSerieCalibrador] = useState('');
  const [calibradorId, setCalibradorId] = useState('');
  const [errorCalibrador, setErrorCalibrador] = useState('');

  const [tasaCambio, setTasaCambio] = useState('');
  const [ponderacion, setPonderacion] = useState('');
  const [respuesta, setRespuesta] = useState('');
  const [ambiente, setAmbiente] = useState<'cerro' | 'abierto' | 'semi abierto' | ''>('');

  const [precalibracion, setPrecalibracion] = useState('');
  const [postcalibracion, setPostcalibracion] = useState('');
  const [lMax, setLMax] = useState('');
  const [lMin, setLMin] = useState('');
  const [lPico, setLPico] = useState('');
  const [dosis, setDosis] = useState('');
  const [leq, setLeq] = useState('');
  const [twa12, setTwa12] = useState('');

  const [archivoSonometriaNombre, setArchivoSonometriaNombre] = useState('');
  const [cargandoArchivoSonometria, setCargandoArchivoSonometria] = useState(false);
  const [errorArchivoSonometria, setErrorArchivoSonometria] = useState('');

  const [serieTemporal, setSerieTemporal] = useState<PuntoSerieTemporal[]>([]);
  const [estadisticas, setEstadisticas] = useState<PuntoEstadistica[]>([]);
  const [percentiles, setPercentiles] = useState<PercentilLn[]>([]);
  const [incluirGraficaPdf, setIncluirGraficaPdf] = useState(false);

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
        monitorista: { nombre: string } | null;
      }>(`/monitoreo/sonometria/prefill?${qs}`);
      setAgenteId(data.agente.id);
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
    const num = (v: unknown): string => (v == null || v === '' ? '' : String(v));
    const limpio = (v: unknown): string => {
      const s = str(v);
      return s === '—' || s === '---' ? '' : s;
    };
    const d = f.datosAgente ?? {};
    setFichaId(f.id);
    if (f.codigoCadena) setCodigoCadena(f.codigoCadena);
    if (f.fechaCampo) setFechaCampo(f.fechaCampo);
    setHoraInicio(hhmm(f.horaInicio));
    setHoraFin(hhmm(f.horaFin));
    setEquipoId(f.equipoId ?? '');
    setCalibradorId(str(d.calibradorEquipoId));
    setAreaEvaluada(f.puntoMonitoreo ?? str(d.areaEvaluada));
    setLMin(num(f.valorMin));
    setLMax(num(f.valorMax));
    setLPico(num(f.valorPico));
    setTwa12(f.valorTwa != null ? num(f.valorTwa) : num(d.twa12));
    setObservaciones(str(d.observaciones) || (f.notasCampo ?? ''));
    if (str(d.monitorista)) setMonitoristaPrefill(str(d.monitorista));
    setTasaCambio(num(d.tasaCambio));
    setPonderacion(str(d.ponderacion));
    setRespuesta(str(d.respuesta));
    if (d.ambiente === 'cerro' || d.ambiente === 'abierto' || d.ambiente === 'semi abierto') setAmbiente(d.ambiente);
    setPrecalibracion(num(d.precalibracion));
    setPostcalibracion(num(d.postcalibracion));
    setDosis(num(d.dosis));
    setLeq(num(d.leq));
    setDescripcionFuente1(str(d.descripcionFuente1));
    setDescripcionFuente2(str(d.descripcionFuente2));
    setDescripcionFuente3(str(d.descripcionFuente3));
    setDescripcionFuente4(str(d.descripcionFuente4));
    setDescripcionAmbiente(str(d.descripcionAmbiente));
    setSerieSonometro(str(d.serieSonometro));
    setSerieCalibrador(str(d.serieCalibrador));
    if (Array.isArray(d.serieTemporal)) setSerieTemporal(d.serieTemporal as PuntoSerieTemporal[]);
    if (Array.isArray(d.estadisticas)) setEstadisticas(d.estadisticas as PuntoEstadistica[]);
    if (Array.isArray(d.percentiles)) setPercentiles(d.percentiles as PercentilLn[]);
    if (typeof d.incluirGraficaPdf === 'boolean') setIncluirGraficaPdf(d.incluirGraficaPdf);

    const fe = Array.isArray(d.filasEvaluacion) ? (d.filasEvaluacion as Array<Record<string, unknown>>) : [];
    if (fe.length) {
      const base = filasEvaluacionVacias();
      fe.forEach((r, i) => {
        if (i < base.length) base[i] = { puesto: limpio(r.puesto), proteccionAuditiva: limpio(r.proteccionAuditiva) };
      });
      setFilasEvaluacion(base);
    }
    const ff = Array.isArray(d.filasFuente) ? (d.filasFuente as Array<Record<string, unknown>>) : [];
    if (ff.length) {
      const base = filasFuenteVacias();
      ff.forEach((r, i) => {
        if (i < base.length) base[i] = {
          fuente: limpio(r.fuente), horaInicio: limpio(r.horaInicio), horaFin: limpio(r.horaFin),
          marca: limpio(r.marca), modelo: limpio(r.modelo),
          serie: limpio(r.serie), puestoExpuesto: limpio(r.puestoExpuesto), jornada: limpio(r.jornada),
        };
      });
      setFilasFuente(base);
    }
  });

  const limpiarEquipos = useCallback(() => {
    setEquipoId('');
    setSerieSonometro('');
    setCalibradorId('');
    setSerieCalibrador('');
    setErrorSonometro('');
    setErrorCalibrador('');
  }, []);

  useEffect(() => subscribeConnectivity(setApiOnline), []);

  const actualizarFilaEvaluacion = (idx: number, campo: keyof FilaEvaluacion, valor: string) => {
    setFilasEvaluacion((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const actualizarFilaFuente = (idx: number, campo: keyof FilaFuente, valor: string) => {
    setFilasFuente((prev) => prev.map((row, i) => (i === idx ? { ...row, [campo]: valor } : row)));
  };

  const cargarDatosEquipoSonometria = async (file: File) => {
    setErrorArchivoSonometria('');
    setCargandoArchivoSonometria(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (ext === 'xlsx' || ext === 'xls') {
        const buf = await file.arrayBuffer();
        const datos = parsearXlsxSonometria(buf);
        if (datos.leq !== null) setLeq(String(datos.leq));
        if (datos.lMax !== null) setLMax(String(datos.lMax));
        if (datos.lMin !== null) setLMin(String(datos.lMin));
        if (datos.lPico !== null) setLPico(String(datos.lPico));
        if (datos.dosis !== null) setDosis(String(datos.dosis));
        if (datos.twa !== null) setTwa12(String(datos.twa));
        if (datos.horaInicio) setHoraInicio(datos.horaInicio);
        if (datos.horaFin) setHoraFin(datos.horaFin);
        if (datos.tasaCambio) setTasaCambio(datos.tasaCambio);
        if (datos.ponderacion) setPonderacion(datos.ponderacion);
        if (datos.respuesta) setRespuesta(datos.respuesta);
        setSerieTemporal(datos.serieTemporal);
        setEstadisticas(datos.estadisticas);
        setPercentiles(datos.percentiles);
      } else {
        const contenido = await file.text();
        const datos = parsearCsvSonometria(contenido);
        if (datos.leq !== null) setLeq(String(datos.leq));
        if (datos.lMax !== null) setLMax(String(datos.lMax));
        if (datos.lMin !== null) setLMin(String(datos.lMin));
        if (datos.lPico !== null) setLPico(String(datos.lPico));
        if (datos.dosis !== null) setDosis(String(datos.dosis));
        if (datos.twa !== null) setTwa12(String(datos.twa));
        if (datos.horaInicio) setHoraInicio(datos.horaInicio);
        if (datos.horaFin) setHoraFin(datos.horaFin);
        setSerieTemporal([]);
        setEstadisticas([]);
        setPercentiles(datos.percentiles);
      }
      setArchivoSonometriaNombre(file.name);
    } catch (e) {
      setErrorArchivoSonometria(e instanceof Error ? e.message : 'No se pudo leer el archivo.');
    } finally {
      setCargandoArchivoSonometria(false);
    }
  };

  const buildPayload = (accion: 'borrador' | 'firmas') => ({
    accion,
    fichaId: fichaIdRef.current,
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
        horaInicio: f.horaInicio.trim() || '—',
        horaFin: f.horaFin.trim() || '—',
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
      serieTemporal: serieTemporal.length > 0 ? serieTemporal : undefined,
      estadisticas: estadisticas.length > 0 ? estadisticas : undefined,
      percentiles: percentiles.length > 0 ? percentiles : undefined,
      incluirGraficaPdf,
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

  const guardar = async (accion: 'borrador' | 'firmas') => {
    const validacion = validarAntesDeGuardar(accion);
    if (validacion) {
      mostrarErrorValidacion(validacion);
      return;
    }
    cerrarError();
    if (guardandoRef.current) return; // ya hay un guardado en curso
    guardandoRef.current = true;
    setGuardando(true);

    if (!apiOnline) {
      if (!areaEvaluada.trim()) {
        mostrarErrorValidacion('El área evaluada es obligatoria para guardar sin conexión.');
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
      iniciarGuardadoOffline(buildPayload(accion), '/monitoreo/fichas/sonometria', fotos);
      return;
    }

    try {
      const res = await apiFetch<{ fichaId: string; codigoCadena: string; siguientePaso: string }>(
        '/monitoreo/fichas/sonometria',
        { method: 'POST', body: buildPayload(accion) },
      );
      setFichaId(res.fichaId);
      setCodigoCadena(res.codigoCadena);
      if (imagenesLocalesRef.current.length > 0) {
        subirImagenesPendientes(res.fichaId).catch(() => { /* se maneja en errorBlaze */ });
      }
      if (accion === 'firmas') router.push(`/campo/firmas/${res.fichaId}`);
      else preguntarFirmasBorrador(res.fichaId);
    } catch (e) {
      mostrarError(getErrorMessage(e, 'Error al guardar.'));
    } finally {
      setGuardando(false); guardandoRef.current = false;
    }
  };

  const curvaDistribucion = useMemo(() => {
    if (estadisticas.length === 0) return [];
    const sorted = [...estadisticas].sort((a, b) => a.nivel - b.nivel);
    return sorted.map((s) => ({ nivel: s.nivel, frecuencia: s.conteo }));
  }, [estadisticas]);

  const modaNivel = useMemo(() => {
    if (estadisticas.length === 0) return null;
    const maxConteo = Math.max(...estadisticas.map((e) => e.conteo));
    const moda = estadisticas.find((e) => e.conteo === maxConteo);
    return moda?.nivel ?? null;
  }, [estadisticas]);

  const barrasResumen = useMemo(() => {
    const items: { nombre: string; valor: number }[] = [];
    if (lMin) items.push({ nombre: 'Mín', valor: Number(lMin) });
    if (lMax) items.push({ nombre: 'Máx', valor: Number(lMax) });
    if (lPico) items.push({ nombre: 'Pico', valor: Number(lPico) });
    if (twa12) items.push({ nombre: 'TWA', valor: Number(twa12) });
    return items.filter((i) => Number.isFinite(i.valor));
  }, [lMin, lMax, lPico, twa12]);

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

      <div className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-project-label">
              Sonometría de Ruido
            </h1>
            <p className="text-[12px] text-gray-500 mt-1">
              Código de evaluación:{' '}
              <span className="font-mono font-semibold text-project">{codigoCadena || 'se asigna al guardar'}</span>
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
                limpiarEquipos();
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

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-3">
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

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Equipos</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <EquipoSelector
            titulo="Sonómetro"
            requerido
            proyectoId={proyectoId}
            filtroTipo="sonom"
            value={equipoId}
            error={errorSonometro}
            onChange={(eq) => {
              setEquipoId(eq?.id ?? '');
              setSerieSonometro(eq?.numeroSerie ?? '');
              setErrorSonometro('');
            }}
          />
          <EquipoSelector
            titulo="Calibrador"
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

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Criterios técnicos</h2>
        <div className="rounded-lg border border-dashed border-project/40 bg-project/5 p-3 space-y-2">
          <label className="text-[10.5px] font-semibold text-gray-600 dark:text-gray-300 block">
            Cargar datos de equipo (CSV / XLSX del sonómetro)
          </label>
          <input
            type="file"
            accept=".csv,.txt,.xlsx,.xls"
            disabled={cargandoArchivoSonometria}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void cargarDatosEquipoSonometria(file);
              e.target.value = '';
            }}
            className="block w-full text-[11px] text-gray-600 dark:text-gray-300"
          />
          {cargandoArchivoSonometria && <p className="text-[10px] text-gray-400">Leyendo archivo…</p>}
          {archivoSonometriaNombre && !errorArchivoSonometria && (
            <p className="text-[10px] text-green-600">
              ✓ Datos cargados desde {archivoSonometriaNombre}. Leq, L máx, L mín, L pico, DOSIS,
              TWA(12) y horario se completaron automáticamente; puede ajustarlos si lo necesita.
            </p>
          )}
          {errorArchivoSonometria && <p className="text-[10px] text-red-600">{errorArchivoSonometria}</p>}
        </div>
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
              <option value="">Seleccionar...</option>
              <option value="A">A</option>
              <option value="C">C</option>
              <option value="Z">Z</option>
            </select>
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 block mb-1">Respuesta</label>
            <select value={respuesta} onChange={(e) => setRespuesta(e.target.value)} className={inputCls}>
              <option value="">Seleccionar...</option>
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
            <option value="">Seleccionar...</option>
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

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-3">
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

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">
          Puestos que laboran dentro del área evaluada
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-project-input/60">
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

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-3">
        <h2 className="text-[13px] font-semibold uppercase text-gray-500">Fuentes de ruido</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[11px] border-collapse">
            <thead>
              <tr className="text-[10px] uppercase text-gray-500 bg-gray-50 dark:bg-project-input/60">
                <th className="p-2 border border-black/[0.08] w-10">N°</th>
                <th className="p-2 border border-black/[0.08]">Fuentes</th>
                <th className="p-2 border border-black/[0.08] w-24" colSpan={2}>Horario de operación</th>
                <th className="p-2 border border-black/[0.08]">Marca</th>
                <th className="p-2 border border-black/[0.08]">Modelo</th>
                <th className="p-2 border border-black/[0.08]">Serie</th>
                <th className="p-2 border border-black/[0.08]">Puesto expuesto</th>
                <th className="p-2 border border-black/[0.08]">Jornada</th>
              </tr>
              <tr className="text-[9px] uppercase text-gray-400 bg-gray-50 dark:bg-project-input/60">
                <th className="border border-black/[0.08]"></th>
                <th className="border border-black/[0.08]"></th>
                <th className="p-1 border border-black/[0.08]">Hora inicio</th>
                <th className="p-1 border border-black/[0.08]">Hora fin</th>
                <th className="border border-black/[0.08]"></th>
                <th className="border border-black/[0.08]"></th>
                <th className="border border-black/[0.08]"></th>
                <th className="border border-black/[0.08]"></th>
                <th className="border border-black/[0.08]"></th>
              </tr>
            </thead>
            <tbody>
              {filasFuente.map((fila, idx) => (
                <tr key={idx}>
                  <td className="p-2 border border-black/[0.08] text-center font-semibold">
                    {String(idx + 1).padStart(2, '0')}
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      value={fila.fuente}
                      onChange={(e) => actualizarFilaFuente(idx, 'fuente', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      type="time"
                      value={fila.horaInicio}
                      onChange={(e) => actualizarFilaFuente(idx, 'horaInicio', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                  <td className="p-1 border border-black/[0.08]">
                    <input
                      type="time"
                      value={fila.horaFin}
                      onChange={(e) => actualizarFilaFuente(idx, 'horaFin', e.target.value)}
                      className={inputCls}
                    />
                  </td>
                  {(['marca', 'modelo', 'serie', 'puestoExpuesto', 'jornada'] as const).map((campo) => (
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

      <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-3">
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
          <Link href="/informes" className="text-project hover:underline">Informes</Link> → Sonometría → Fichas de campo PDF.
        </p>
      </section>

      {(serieTemporal.length > 0 || barrasResumen.length > 0 || percentiles.length > 0 || curvaDistribucion.length > 0) && (
        <section className="bg-white dark:bg-project-panel border border-black/[0.07] rounded-xl p-5 space-y-5">
          <h2 className="text-[13px] font-semibold uppercase text-gray-500">Análisis gráfico</h2>
          <p className="text-[11px] text-gray-500">
            Generado automáticamente a partir del archivo del sonómetro recién cargado.
          </p>

          {percentiles.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Perfil estadístico Ln
              </p>
              <div className="h-56 bg-[#0e1c2f] rounded-lg p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={percentiles}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e2d40" />
                    <XAxis dataKey="percentil" tick={{ fontSize: 10, fill: '#94a3b8' }} label={{ value: '% del tiempo excedido', position: 'insideBottomRight', fontSize: 9, fill: '#94a3b8' }} stroke="#1e2d40" />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} unit=" dB(A)" width={60} stroke="#1e2d40" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0e1c2f', border: '1px solid #1e2d40', borderRadius: 6, fontSize: 11 }}
                      labelStyle={{ color: '#94a3b8' }}
                      formatter={(v) => [`${v} dB(A)`, 'Nivel']}
                      labelFormatter={(p) => `L${p} (excedido ${p}% del tiempo)`}
                    />
                    <Line type="monotone" dataKey="nivel" stroke="#22d3ee" strokeWidth={2} dot={percentiles.length <= 10} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {serieTemporal.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Evolución temporal
              </p>
              <div className="h-56 bg-[#0e1c2f] rounded-lg p-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={serieTemporal}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e2d40" />
                    <XAxis dataKey="minuto" tick={{ fontSize: 10, fill: '#94a3b8' }} label={{ value: 'min', position: 'insideBottomRight', fontSize: 10, fill: '#94a3b8' }} stroke="#1e2d40" />
                    <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} unit=" dB(A)" width={60} stroke="#1e2d40" />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0e1c2f', border: '1px solid #1e2d40', borderRadius: 6, fontSize: 11 }}
                      labelStyle={{ color: '#94a3b8' }}
                      formatter={(v) => [`${v} dB(A)`, 'Nivel']}
                      labelFormatter={(m) => `Minuto ${m}`}
                    />
                    <Line type="monotone" dataKey="nivel" stroke="#22d3ee" strokeWidth={2} dot={false} />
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
                    <Tooltip formatter={(v) => `${v} dB(A)`} />
                    <Bar dataKey="valor" fill="var(--lg-primary)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {curvaDistribucion.length > 0 && (
            <div>
              <p className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">
                Distribución de valores
              </p>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={curvaDistribucion}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="nivel" tick={{ fontSize: 10 }} label={{ value: 'Nivel (dB(A))', position: 'insideBottomRight', offset: -5, fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} width={50} label={{ value: 'Frecuencia', angle: -90, position: 'insideLeft', fontSize: 10 }} />
                    <Tooltip
                      formatter={(v) => [`${v} eventos`, 'Frecuencia']}
                      labelFormatter={(n) => typeof n === 'number' && Number.isFinite(n) ? `${n.toFixed(1)} dB(A)` : '—'}
                      contentStyle={{ backgroundColor: '#f3f4f6', border: '1px solid #d1d5db', borderRadius: 6, fontSize: 11 }}
                    />
                    <Area type="monotone" dataKey="frecuencia" fill="#22d3ee" stroke="#06b6d4" strokeWidth={2} dot={false} isAnimationActive={false} />
                    {twa12 && <ReferenceLine x={Number(twa12)} stroke="#ef4444" strokeWidth={2} label={{ value: `TWA ${twa12}`, position: 'top', fill: '#ef4444', fontSize: 10 }} />}
                    {modaNivel !== null && <ReferenceLine x={modaNivel} stroke="#3b82f6" strokeWidth={2} label={{ value: `Moda ${modaNivel.toFixed(1)}`, position: 'top', fill: '#3b82f6', fontSize: 10 }} />}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {(serieTemporal.length > 0 || percentiles.length > 0) && (
            <label className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300 cursor-pointer w-fit">
              <input
                type="checkbox"
                checked={incluirGraficaPdf}
                onChange={(e) => setIncluirGraficaPdf(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-gray-300"
              />
              Incluir gráfico en el PDF exportado
            </label>
          )}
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
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-project text-project text-[12px] font-medium hover:bg-project/5 disabled:opacity-50 cursor-pointer"
          >
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
            Guardar borrador
          </button>
          <button
            type="button"
            disabled={guardando}
            onClick={() => void guardar('firmas')}
            className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-project text-on-project text-[12px] font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {guardando ? <IconLoader2 size={14} className="animate-spin" /> : null}
            Guardar y firmar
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
