'use client';

import { enEspacio } from '@/modules/espacios/useRutaEspacio';

import { programaParam } from '@/lib/programa-activo';
import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconPlus, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { ErroresFichaModal } from '@/components/fichas-plantilla/ErroresFichaModal';
import { urlBorradoresPlantilla } from '@/components/fichas-plantilla/FichasCampoTabs';
import ImagePasteInput from '@/components/fichas-plantilla/ImagePasteInput';
import { useCargarBorradorPlantilla, hhmm } from '@/modules/fichas-plantilla/useCargarBorradorPlantilla';
import { useFotosGuardadas, urlFotoFicha } from '@/modules/monitoreo/useFotosGuardadas';
import { CadenaResultadoModal } from '@/components/fichas-plantilla/CadenaResultadoModal';
import { EstadoConexionBadge, useEstadoConexion } from '@/components/fichas-plantilla/EstadoConexionBadge';
import {
  plantillaFetchCache,
  guardarOfflinePlantilla,
  type FotoDelFormularioPlantilla,
} from '@/modules/fichas-plantilla/plantilla-offline';
import { subirFotosPlantilla } from '@/modules/fichas-plantilla/fotos-plantilla';
import { extraerPdfSonometria, precargarExtractorPdf } from '@/modules/fichas-plantilla/sonometria-pdf';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { useOpcionesCatalogo, CAMPO_SUPERVISOR_RESPONSABLE, CAMPO_RESPONSABLE_REVISION } from '@/modules/catalogos/useOpcionesCatalogo';
import { ComboSap } from '@/components/fichas-plantilla/PersonalSapCampos';
import { CAT_AGENTE } from '@/modules/catalogos/campos-catalogo';

const HEADER_BG = '#37474F';
const BTN_PRIMARY_BG = 'var(--lg-primary)';
const SURFACE_BG = '#f5f5f5';

const inputCls =
  'w-full min-w-0 rounded-lg bg-white border border-[#ccc] px-3 h-10 text-[13px] text-gray-800 outline-none focus:border-project transition-colors placeholder:text-gray-400 disabled:opacity-60';
const selectCls = `${inputCls} appearance-none`;
const textareaCls =
  'w-full min-w-0 rounded-lg bg-white border border-[#ccc] px-3 py-2 text-[13px] text-gray-800 outline-none focus:border-project transition-colors resize-y';
const labelCls = 'block text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-600 mb-1.5';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-xl border border-[#ccc] px-4 h-10 text-[13px] font-medium text-gray-800 hover:bg-gray-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

// ── Catálogos fijos de la especificación (Sonometría) ─────────────────────

/** Modelo y N° de serie del sonómetro que trae precargado el formato oficial. */
const SONOMETRO_POR_DEFECTO = 'SoundTrak LxT1 / 0003964';
/** Opciones de la columna "Respuesta" del formato. */
const RESPUESTA_OPTS = ['Slow', 'Fast', 'Impulse'];
/** Tasa de cambio (dB) según el criterio de exposición. */
const TASA_CAMBIO_OPTS = ['3', '5'];
/** Ponderación de frecuencia del sonómetro. */
const PONDERACION_OPTS = ['A', 'C', 'Z'];
/** Filas de resultados que trae el formato al abrir una ficha nueva. */
const FILAS_RESULTADO_POR_DEFECTO = 3;
/** Máximo de puntos de monitoreo por ficha (rótulo del formato oficial). */
const MAX_PUNTOS_RESULTADO = 40;

// ── Tipos ────────────────────────────────────────────────────────────────

interface ProyectoExcel {
  id: string;
  codigo: string | null;
  nombre: string;
}
interface AgenteApi {
  id: string;
  nombre: string;
}

/** Una fila de "B. Información técnica" (una medición por equipo). */
interface TecnicaRow {
  id: string;
  sonometro: string;
  calibrador: string;
  preCalibracion: string;
  postCalibracion: string;
  respuesta: string;
  tasaCambio: string;
  ponderacion: string;
  horaInicio: string;
  horaFin: string;
}

function nuevaTecnicaRow(): TecnicaRow {
  return {
    id: crypto.randomUUID(),
    sonometro: SONOMETRO_POR_DEFECTO,
    calibrador: '',
    preCalibracion: '',
    postCalibracion: '',
    respuesta: '',
    tasaCambio: '',
    ponderacion: '',
    horaInicio: '',
    horaFin: '',
  };
}

/** Una fila de "C. Resultados de evaluación" (un punto de monitoreo). El PDF y
 *  la foto viven aparte, en la lista de fotos de la ficha, identificados por
 *  `fotoNombre` (ver `subirArchivos`); aquí solo se sostiene el `File` en edición. */
interface ResultadoRow {
  id: string;
  codigoData: string;
  zonaEvaluacion: string;
  tiempoEvaluacion: string;
  lmax: string;
  lmin: string;
  lpico: string;
  leq: string;
  observaciones: string;
  pdf: File | null;
  foto: File | null;
}

function nuevaResultadoRow(): ResultadoRow {
  return {
    id: crypto.randomUUID(),
    codigoData: '',
    zonaEvaluacion: '',
    tiempoEvaluacion: '',
    lmax: '',
    lmin: '',
    lpico: '',
    leq: '',
    observaciones: '',
    pdf: null,
    foto: null,
  };
}

/** `fotoNombre` del PDF / la foto de la fila `idx` (1-indexado para el usuario). */
function nombreArchivoResultado(idx: number, tipo: 'PDF' | 'Foto'): string {
  return `Resultado ${idx + 1} - ${tipo}`;
}

/** Columnas de la tabla de resultados que el reporte del sonómetro puede llenar solo. */
type CampoAutoResultado =
  | 'codigoData'
  | 'zonaEvaluacion'
  | 'tiempoEvaluacion'
  | 'lmax'
  | 'lmin'
  | 'lpico'
  | 'leq';

const CAMPOS_AUTO_RESULTADO: CampoAutoResultado[] = [
  'codigoData',
  'zonaEvaluacion',
  'tiempoEvaluacion',
  'lmax',
  'lmin',
  'lpico',
  'leq',
];

/** Fecha local de hoy en formato YYYY-MM-DD (para precargar "Fecha de monitoreo"). */
function fechaHoyLocal(): string {
  const d = new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

/** Tiempo total en horas (con 2 decimales) entre dos horas HH:MM; '' si no es válido. */
function tiempoTotalHoras(horaInicio: string, horaFin: string): string {
  if (!/^\d{2}:\d{2}$/.test(horaInicio) || !/^\d{2}:\d{2}$/.test(horaFin)) return '';
  const [hi, mi] = horaInicio.split(':').map(Number);
  const [hf, mf] = horaFin.split(':').map(Number);
  const min = hf * 60 + mf - (hi * 60 + mi);
  if (min <= 0) return '';
  return (min / 60).toFixed(2);
}

function numOrUndef(v: string): number | undefined {
  if (v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
}

function Field({
  label,
  required,
  className,
  children,
}: {
  label: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label className={labelCls}>
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      {children}
    </div>
  );
}

/** Columna "SUBIR PDF" de un punto de monitoreo: botón nativo de archivo (solo
 *  PDF) + el PDF ya guardado en el servidor si existe (enlace "Ver PDF"). */
function PdfCell({
  value,
  onChange,
  savedUrl,
  onDeleteSaved,
  eliminandoSaved,
}: {
  value: File | null;
  onChange: (file: File | null) => void;
  savedUrl?: string | null;
  onDeleteSaved?: () => void;
  eliminandoSaved?: boolean;
}) {
  const inputId = useMemo(() => `pdf-${crypto.randomUUID()}`, []);
  return (
    <div className="flex flex-col items-center gap-1">
      <input
        id={inputId}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={(e) => onChange(e.target.files?.[0] ?? null)}
      />
      <label
        htmlFor={inputId}
        className="cursor-pointer inline-flex items-center justify-center rounded border border-[#ccc] bg-white px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-gray-700 hover:bg-gray-100 transition-colors"
      >
        Subir PDF
      </label>
      {value && <span className="max-w-[80px] truncate text-[9px] text-gray-500" title={value.name}>{value.name}</span>}
      {!value && savedUrl && (
        <span className="flex items-center gap-1">
          <a href={savedUrl} target="_blank" rel="noopener noreferrer" className="text-[9px] font-semibold text-[#34a853] underline">
            Ver PDF
          </a>
          {onDeleteSaved && (
            <button type="button" onClick={onDeleteSaved} disabled={eliminandoSaved} title="Eliminar PDF guardado" className="text-red-600 text-[11px] leading-none disabled:opacity-50">
              ×
            </button>
          )}
        </span>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-6 flex flex-col gap-4">
      <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>{title}</h2>
      {children}
    </section>
  );
}

function SonometriaPlantillaExcelContent() {
  // Opciones administrables desde /catalogos. El segundo argumento
  // es la lista que esta pantalla traía fija: se sigue usando mientras el
  // catálogo esté vacío o la petición falle (offline), así el desplegable
  // nunca se queda sin opciones.
  const optsRespuesta = useOpcionesCatalogo(CAT_AGENTE.SONOMETRIA_RESPUESTA, RESPUESTA_OPTS);
  const optsTasaCambio = useOpcionesCatalogo(CAT_AGENTE.SONOMETRIA_TASA_CAMBIO, TASA_CAMBIO_OPTS);
  const optsPonderacion = useOpcionesCatalogo(CAT_AGENTE.SONOMETRIA_PONDERACION, PONDERACION_OPTS);

  const router = useRouter();
  const searchParams = useSearchParams();
  const { online: hayInternet } = useEstadoConexion();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyectoId') ?? '';

  // Condiciones ambientales tomadas en el paso previo a esta ficha (ver
  // components/fichas-plantilla/CondicionesAmbientalesModal.tsx): llegan por query
  // string. Fecha y Supervisor prellenan campos visibles; Temperatura/Presión/
  // Humedad/Clima no tienen campo en este formato, pero viajan igual dentro de
  // datosAgente.condicionesAmbientales para no perderse, y se rehidratan desde
  // ahí al reabrir un borrador.
  const caFecha = searchParams.get('caFecha') ?? '';
  const caSupervisorCeneris = searchParams.get('caSupervisorCeneris') ?? '';
  const [condTemperatura, setCondTemperatura] = useState(() => searchParams.get('caTemperatura') ?? '');
  const [condPresion, setCondPresion] = useState(() => searchParams.get('caPresion') ?? '');
  const [condHumedad, setCondHumedad] = useState(() => searchParams.get('caHumedad') ?? '');
  const [condClima, setCondClima] = useState(() => searchParams.get('caClima') ?? '');

  // Modo revisión de gabinete: la misma pantalla del monitorista, en solo
  // lectura hasta que el revisor pulse EDITAR.
  const modoRevision = searchParams.get('modo') === 'revision';
  // Snapshot histórico (RevisionPanel → Visualizar → Versiones): de solo
  // lectura, ver guard en `guardar` y el banner más abajo.
  // `useCargarBorradorPlantilla` ya intercambió `datosAgente` por el snapshot correcto.
  const versionHistorica = searchParams.get('version');
  // La ventana "Ver versión" (modal Visualizar) carga esta pantalla dentro de
  // un iframe. Ahí REGRESAR navegaría al panel DENTRO de esa ventana —dejando
  // la app anidada dentro de sí misma—, así que se oculta: la salida es el
  // botón "Cerrar" de la propia ventana.
  const incrustado = searchParams.get('incrustado') === '1';
  const versionAutor = searchParams.get('versionAutor');
  const versionFecha = searchParams.get('versionFecha');
  const [editando, setEditando] = useState(false);
  const soloLectura = modoRevision && !editando;

  const [proyecto, setProyecto] = useState<ProyectoExcel | null>(null);
  const [agentes, setAgentes] = useState<AgenteApi[]>([]);
  const [cargando, setCargando] = useState(() => !!proyectoIdParam);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<'borrador' | 'pasar_revision' | 'generar' | 'editar_revision' | 'aprobar' | null>(null);
  const [fichaId, setFichaId] = useState<string | undefined>();
  const [estadoActual, setEstadoActual] = useState<string | null>(null);
  const [modalResultado, setModalResultado] = useState<{ titulo: string; mensaje: string } | null>(null);

  // Encabezado
  // "Responsable de la Evaluación" ya no se escribe a mano: es siempre el
  // monitorista de campo que INICIÓ la cadena, fijo para siempre (pedido del
  // cliente 2026-08-11). Para una ficha nueva es quien la está llenando ahora
  // mismo; para una existente, `useCargarBorrador` la pisa con `creadoPorNombre`.
  const [responsableEvaluacion, setResponsableEvaluacion] = useState('');
  const esFichaNueva = !searchParams.get('ficha_id');
  // Sembrado durante el render (patrón "adjusting state during rendering" de
  // React) para evitar `react-hooks/set-state-in-effect`.
  const [usuarioSeedId, setUsuarioSeedId] = useState<string | null>(null);
  if (esFichaNueva && usuario && usuarioSeedId !== usuario.id) {
    setUsuarioSeedId(usuario.id);
    setResponsableEvaluacion(`${usuario.nombres} ${usuario.apellidos}`.trim());
  }
  const [supervisorResponsable, setSupervisorResponsable] = useState(() => caSupervisorCeneris);
  const supervisoresResponsables = useOpcionesCatalogo(CAMPO_SUPERVISOR_RESPONSABLE);
  // Administrador de Contrato que autoriza la cadena — mismo catálogo
  // compartido que el resto de agentes (ver CAMPO_RESPONSABLE_REVISION).
  const [responsableRevision, setResponsableRevision] = useState('');
  const responsablesRevision = useOpcionesCatalogo(CAMPO_RESPONSABLE_REVISION);

  // A. Datos de la evaluación
  const [areaUbicacion, setAreaUbicacion] = useState('');
  const [comentarios, setComentarios] = useState('');
  const [fechaCampo, setFechaCampo] = useState(() => caFecha || fechaHoyLocal());

  // B. Información técnica — una fila por defecto; se agregan/quitan según el
  // número de sonómetros usados en la evaluación.
  const [tecnicas, setTecnicas] = useState<TecnicaRow[]>(() => [nuevaTecnicaRow()]);

  const setTecnicaCampo = (id: string, key: keyof TecnicaRow, value: string) =>
    setTecnicas((prev) => prev.map((r) => (r.id === id ? { ...r, [key]: value } : r)));

  const agregarTecnica = () => setTecnicas((prev) => [...prev, nuevaTecnicaRow()]);
  const eliminarTecnica = (id: string) =>
    setTecnicas((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));

  // C. Resultados de evaluación — 3 filas por defecto; el generador de lotes de
  // abajo agrega tantas como se indique, hasta un total de 40 puntos.
  const [resultados, setResultados] = useState<ResultadoRow[]>(() =>
    Array.from({ length: FILAS_RESULTADO_POR_DEFECTO }, () => nuevaResultadoRow()),
  );
  const [cantidadLote, setCantidadLote] = useState('');
  const cuposRestantes = MAX_PUNTOS_RESULTADO - resultados.length;

  // Campos que se llenaron solos con el PDF de cada fila, para sombrearlos en
  // verde (mismo criterio visual que Dosimetría). La clave externa es el id de
  // la fila, así cada punto de monitoreo lleva su propio marcado.
  const [autoResultado, setAutoResultado] = useState<
    Record<string, Partial<Record<CampoAutoResultado, boolean>>>
  >({});
  const [pdfCargandoId, setPdfCargandoId] = useState<string | null>(null);
  const [errorPdf, setErrorPdf] = useState<string | null>(null);

  // El extractor local (pdf.js) se baja apenas se abre la pantalla, que es
  // cuando todavía suele haber señal: si se pide recién al subir el PDF, en la
  // mina ya no hay de dónde bajarlo.
  useEffect(() => {
    precargarExtractorPdf();
  }, []);

  const setResultadoCampo = (id: string, key: keyof ResultadoRow, value: string | File | null) => {
    setResultados((prev) => prev.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
    // Corregir a mano un campo deja de ser "autocompletado": pierde el verde.
    setAutoResultado((prev) => {
      if (!prev[id]?.[key as CampoAutoResultado]) return prev;
      return { ...prev, [id]: { ...prev[id], [key]: false } };
    });
  };

  /** Sombreado verde de los campos que llegaron del PDF. */
  const estiloAuto = (id: string, campo: CampoAutoResultado) =>
    autoResultado[id]?.[campo] ? { background: '#e8f5e9', borderColor: '#34a853' } : undefined;

  /**
   * Al subir el PDF del sonómetro en una fila se rellenan, en esa MISMA fila,
   * las columnas de la izquierda: código de data, zona y tiempo de evaluación y
   * los cuatro niveles de ruido. Lo que el reporte no traiga se queda como
   * estaba, en vez de borrar lo que el monitorista ya hubiera escrito.
   */
  const aplicarPdfEnFila = async (id: string, file: File | null) => {
    setResultadoCampo(id, 'pdf', file);
    if (!file) return;
    setPdfCargandoId(id);
    setErrorPdf(null);
    try {
      // Con red lo resuelve el backend; sin red, pdf.js en el navegador.
      const d = await extraerPdfSonometria(file, hayInternet);

      const valores: Partial<Record<CampoAutoResultado, string>> = {};
      const marcados: Partial<Record<CampoAutoResultado, boolean>> = {};
      for (const campo of CAMPOS_AUTO_RESULTADO) {
        const valor = d[campo];
        if (valor == null || valor === '') continue;
        valores[campo] = valor;
        marcados[campo] = true;
      }
      setResultados((prev) => prev.map((r) => (r.id === id ? { ...r, ...valores } : r)));
      setAutoResultado((prev) => ({ ...prev, [id]: { ...prev[id], ...marcados } }));
    } catch (e) {
      setErrorPdf(
        getErrorMessage(e, 'No se pudo leer el PDF. Verifica que sea un reporte de sonómetro Larson Davis LxT.'),
      );
    } finally {
      setPdfCargandoId(null);
    }
  };

  const eliminarResultado = (id: string) =>
    setResultados((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));

  const agregarLote = () => {
    const n = Number(cantidadLote);
    if (!Number.isInteger(n) || n <= 0) return;
    setResultados((prev) => {
      const disponibles = MAX_PUNTOS_RESULTADO - prev.length;
      const aAgregar = Math.min(n, Math.max(0, disponibles));
      if (aAgregar <= 0) return prev;
      return [...prev, ...Array.from({ length: aAgregar }, () => nuevaResultadoRow())];
    });
    setCantidadLote('');
  };

  /** Atajo del botón "+": agrega un solo punto sin pasar por el generador de lotes. */
  const agregarUno = () =>
    setResultados((prev) => (prev.length < MAX_PUNTOS_RESULTADO ? [...prev, nuevaResultadoRow()] : prev));

  const fotosGuardadas = useFotosGuardadas(fichaId);
  const propsArchivoGuardado = (nombre: string) => {
    const foto = fotosGuardadas.porNombre(nombre);
    return {
      savedUrl: foto ? urlFotoFicha(foto.fotoUrl) : null,
      onDeleteSaved: foto ? () => fotosGuardadas.eliminar(foto.id) : undefined,
      eliminandoSaved: fotosGuardadas.eliminandoId === foto?.id,
    };
  };

  useEffect(() => {
    let activo = true;
    if (!proyectoIdParam) {
      return;
    }
    void (async () => {
      try {
        const [proyectos, agentesData] = await Promise.all([
          plantillaFetchCache<ProyectoExcel[]>(`/monitoreo/proyectos?programa=${programaParam()}`),
          plantillaFetchCache<AgenteApi[]>('/monitoreo/agentes'),
        ]);
        if (!activo) return;
        setProyecto(proyectos.find((p) => p.id === proyectoIdParam) ?? null);
        setAgentes(agentesData);
      } catch (e) {
        if (activo) setError(getErrorMessage(e, 'No se pudo cargar el contexto del formulario.'));
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => {
      activo = false;
    };
  }, [proyectoIdParam]);

  // Edición de borrador: rehidrata el formulario y fija `fichaId` para actualizar en vez de duplicar.
  useCargarBorradorPlantilla((f) => {
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    const num = (v: unknown): string => (v == null || v === '' ? '' : String(v));
    const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
    const d = (f.datosAgente ?? {}) as Record<string, unknown>;

    setFichaId(f.id);
    setEstadoActual(typeof f.estado === 'string' ? f.estado : null);
    if (typeof f.fechaCampo === 'string' && f.fechaCampo) setFechaCampo(f.fechaCampo);

    // Área evaluada: se guarda como puestoEvaluado (cadena de área) y también en
    // datosAgente.areaUbicacion; se relee de cualquiera de los dos.
    setAreaUbicacion(str(f.puestoEvaluado) || str(d.areaUbicacion));
    setComentarios(str(f.notasCampo) || str(d.comentarios));
    setResponsableEvaluacion(str(f.creadoPorNombre) || str(d.responsableEvaluacion));
    setSupervisorResponsable(str(d.supervisorResponsable));
    setResponsableRevision(str(d.responsableRevision));

    const filas = Array.isArray(d.informacionTecnica)
      ? (d.informacionTecnica as Record<string, unknown>[])
      : [];
    if (filas.length) {
      setTecnicas(
        filas.map((r) => ({
          ...nuevaTecnicaRow(),
          sonometro: str(r.sonometro) || SONOMETRO_POR_DEFECTO,
          calibrador: str(r.calibrador),
          preCalibracion: num(r.preCalibracion),
          postCalibracion: num(r.postCalibracion),
          respuesta: str(r.respuesta),
          tasaCambio: num(r.tasaCambio),
          ponderacion: str(r.ponderacion),
          horaInicio: hhmm(r.horaInicio as string),
          horaFin: hhmm(r.horaFin as string),
        })),
      );
    }

    const resultadosArr = Array.isArray(d.resultadosEvaluacion)
      ? (d.resultadosEvaluacion as Record<string, unknown>[])
      : [];
    if (resultadosArr.length) {
      setResultados(
        resultadosArr.map((r) => ({
          ...nuevaResultadoRow(),
          codigoData: str(r.codigoData),
          zonaEvaluacion: str(r.zonaEvaluacion),
          tiempoEvaluacion: num(r.tiempoEvaluacion),
          lmax: num(r.lmax),
          lmin: num(r.lmin),
          lpico: num(r.lpico),
          leq: num(r.leq),
          observaciones: str(r.observaciones),
        })),
      );
    }

    const cond = obj(d.condicionesAmbientales);
    setCondTemperatura(num(cond.temperatura));
    setCondPresion(num(cond.presion));
    setCondHumedad(num(cond.humedad));
    setCondClima(str(cond.clima));
  });

  const volver = () => {
    router.push(enEspacio(`/cadenas${proyectoIdParam ? `?proyectoId=${proyectoIdParam}` : ''}`));
  };

  // Inventario único de los archivos del formulario. Lo consumen los dos
  // caminos de guardado —la subida directa y la cola offline— para que una
  // ficha sincronizada después traiga exactamente las mismas etiquetas que una
  // guardada con red.
  //
  // `fotoNombre` identifica de qué fila/tipo salió cada archivo ("Resultado N
  // - PDF|Foto"): la lista de archivos de la ficha es plana, así que sin esa
  // etiqueta no se puede recolocar cada uno en su celda al reabrir el borrador.
  const fotosDelFormulario = (): FotoDelFormularioPlantilla[] =>
    resultados.flatMap((r, idx) => [
      {
        file: r.pdf,
        nombre: nombreArchivoResultado(idx, 'PDF'),
        limpiar: () => setResultadoCampo(r.id, 'pdf', null),
      },
      {
        file: r.foto,
        nombre: nombreArchivoResultado(idx, 'Foto'),
        limpiar: () => setResultadoCampo(r.id, 'foto', null),
      },
    ]);

  // Delegado a `subirFotosPlantilla`: comprime cada foto antes de subirla (una foto
  // de cámara supera el tope del proxy en producción) y, si alguna falla, avisa
  // dejando claro que la CADENA sí se guardó. Ver modules/fichas-plantilla/fotos-plantilla.ts.
  const subirArchivos = (idFicha: string) => subirFotosPlantilla(idFicha, fotosDelFormulario());

  const guardar = async (accion: 'borrador' | 'pasar_revision' | 'generar' | 'editar_revision') => {
    if (versionHistorica) {
      setError('Estás viendo una versión histórica de solo lectura. Cierra esta ventana y entra a la ficha real para guardar cambios.');
      return;
    }
    // Modo offline: fuerza guardar como borrador aunque se haya pulsado "GENERAR REPORTE".
    if (!hayInternet && accion !== 'borrador' && accion !== 'editar_revision') accion = 'borrador';
    if (!proyecto) {
      setError('Falta el proyecto. Vuelva a seleccionarlo.');
      return;
    }
    const agente = agentes.find((a) => a.nombre === 'Sonometría');
    if (!agente) {
      setError('No se encontró el agente "Sonometría". Vuelva a intentarlo.');
      return;
    }

    setError(null);
    setExito(null);
    setGuardando(accion);
    try {
      // La ficha lleva un solo par hora inicio/fin (el DTO lo exige): se toma el
      // de la primera fila técnica con datos.
      const filaConHoras = tecnicas.find((r) => r.horaInicio && r.horaFin) ?? tecnicas[0];

      const datosAgente = {
        areaUbicacion,
        comentarios,
        // Se guardan solo las filas con algún dato para no arrastrar mediciones vacías.
        informacionTecnica: tecnicas
          .filter((r) =>
            (r.sonometro.trim() && r.sonometro.trim() !== SONOMETRO_POR_DEFECTO) ||
            r.calibrador.trim() ||
            r.preCalibracion.trim() ||
            r.postCalibracion.trim() ||
            r.respuesta.trim() ||
            r.tasaCambio.trim() ||
            r.ponderacion.trim() ||
            r.horaInicio.trim() ||
            r.horaFin.trim(),
          )
          .map((r) => ({
            sonometro: r.sonometro,
            calibrador: r.calibrador,
            preCalibracion: r.preCalibracion,
            postCalibracion: r.postCalibracion,
            respuesta: r.respuesta,
            tasaCambio: r.tasaCambio,
            ponderacion: r.ponderacion,
            horaInicio: r.horaInicio,
            horaFin: r.horaFin,
            tiempoTotalHoras: tiempoTotalHoras(r.horaInicio, r.horaFin),
          })),
        // Los `File` (pdf/foto) no se serializan aquí — se suben aparte por
        // `subirArchivos` y se rehidratan por `fotoNombre`. Se guardan solo las
        // filas con algún dato para no arrastrar puntos vacíos.
        resultadosEvaluacion: resultados
          .filter((r) =>
            r.codigoData.trim() ||
            r.zonaEvaluacion.trim() ||
            r.tiempoEvaluacion.trim() ||
            r.lmax.trim() ||
            r.lmin.trim() ||
            r.lpico.trim() ||
            r.leq.trim() ||
            r.observaciones.trim() ||
            r.pdf ||
            r.foto,
          )
          .map((r) => ({
            codigoData: r.codigoData,
            zonaEvaluacion: r.zonaEvaluacion,
            tiempoEvaluacion: r.tiempoEvaluacion,
            lmax: r.lmax,
            lmin: r.lmin,
            lpico: r.lpico,
            leq: r.leq,
            observaciones: r.observaciones,
          })),
        responsableEvaluacion,
        supervisorResponsable,
        responsableRevision,
        // Capturadas en el paso previo "Condiciones ambientales" — sin campo
        // visible en este formato, viajan igual para no perderse (ver
        // useCargarBorrador, donde se rehidratan).
        condicionesAmbientales: {
          temperatura: numOrUndef(condTemperatura),
          presion: numOrUndef(condPresion),
          humedad: numOrUndef(condHumedad),
          clima: condClima,
        },
      };

      const dto = {
        fichaId: fichaId || undefined,
        accion,
        proyectoId: proyecto.id,
        agenteId: agente.id,
        fechaCampo,
        horaInicio: filaConHoras?.horaInicio ?? '',
        horaFin: filaConHoras?.horaFin ?? '',
        // Sonometría por área/ubicación: ocupa el lugar del puesto evaluado.
        puestoEvaluado: areaUbicacion || undefined,
        notasCampo: comentarios || undefined,
        datosAgente,
      };

      // Sin conexión: la ficha queda como borrador en este dispositivo, con sus
      // fotos, y sube sola al volver la red (modules/fichas-plantilla/plantilla-offline.ts).
      if (!hayInternet) {
        const guardado = await guardarOfflinePlantilla({
          fichaId,
          rutaAgente: 'sonometria',
          agente,
          proyecto,
          endpoint: '/monitoreo/fichas/polvo',
          dto,
          fotos: fotosDelFormulario(),
        });
        if (!guardado.ok) {
          setError(guardado.aviso);
          return;
        }
        setFichaId(guardado.idLocal);
        if (guardado.aviso) {
          setError(guardado.aviso);
          return;
        }
        router.push(urlBorradoresPlantilla(proyectoIdParam, guardado.idLocal));
        return;
      }

      const res = await apiFetch<{ fichaId: string }>('/monitoreo/fichas/polvo', {
        method: 'POST',
        body: dto,
      });

      setFichaId(res.fichaId);
      await subirArchivos(res.fichaId);
      fotosGuardadas.recargar();

      if (accion === 'editar_revision') {
        setEditando(false);
        setExito('Correcciones guardadas. Quedaron registradas en el historial de la ficha.');
      } else if (accion === 'pasar_revision') {
        setModalResultado({
          titulo: 'Cadena pasada a revisión',
          mensaje: 'Quedó disponible en "Por completar" para que un monitorista de oficina la termine y genere el reporte.',
        });
      } else if (accion === 'generar') {
        setModalResultado({
          titulo: 'Reporte generado',
          mensaje: 'La cadena fue enviada a revisión de gabinete.',
        });
      } else {
        setExito('Borrador guardado.');
        // Guardado el borrador, el monitorista va directo a "Borradores": ahí ve
        // la ficha que acaba de llenar, resaltada, sin tener que buscarla.
        router.push(urlBorradoresPlantilla(proyectoIdParam, res.fichaId));
      }
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar la ficha.'));
    } finally {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setGuardando(null);
    }
  };

  /** Aprobar cadena desde la propia ficha en modo revisión (reemplaza al viejo
   *  modal aparte "Revisar"): el gabinetista ya está viendo todos los campos y,
   *  si hizo falta, ya los corrigió con EDITAR/GUARDAR CAMBIOS — aprobar es un
   *  paso más del mismo flujo, no una pantalla distinta. */
  const aprobarCadena = async () => {
    if (!fichaId) return;
    if (versionHistorica) {
      setError('Estás viendo una versión histórica de solo lectura. Cierra esta ventana y entra a la ficha real para aprobar.');
      return;
    }
    setGuardando('aprobar');
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/aprobar`, { method: 'PATCH' });
      setModalResultado({ titulo: 'Cadena aprobada', mensaje: 'La cadena quedó aprobada.' });
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo aprobar la ficha.'));
    } finally {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setGuardando(null);
    }
  };

  if (cargando) {
    return (
      <div className="mx-auto w-full max-w-7xl">
        <div className="h-24 rounded-2xl animate-pulse" style={{ background: '#e5e7eb' }} />
      </div>
    );
  }

  if (!proyectoIdParam || !proyecto) {
    return (
      <div className="mx-auto w-full max-w-7xl">
        <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-6 flex flex-col items-start gap-3">
          <p className="text-sm text-gray-800">
            No se encontró el proyecto para esta ficha. Vuelva a seleccionarlo.
          </p>
          <button type="button" onClick={volver} className={btnSecondary}>
            <IconArrowLeft size={16} /> Volver a Fichas de campo
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="w-full min-h-screen flex flex-col" style={{ background: SURFACE_BG, fontFamily: "'Roboto Condensed', 'Arial Narrow', sans-serif" }}>
      <CadenaResultadoModal
        abierto={!!modalResultado}
        titulo={modalResultado?.titulo ?? ''}
        mensaje={modalResultado?.mensaje ?? ''}
        onAceptar={() => {
          setModalResultado(null);
          volver();
        }}
      />
      {/* HEADER FIJO */}
      <header className={`sticky z-50 flex items-center justify-between px-4 py-2 shadow-md ${versionHistorica ? 'top-0' : 'top-[74px]'}`} style={{ background: HEADER_BG }}>
        <div className="flex items-center gap-2">
          <span className="text-lg font-black tracking-tight" style={{ color: 'var(--lg-primary)' }}>
            <span className="inline-flex items-center gap-1">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="12" r="10" stroke="var(--lg-primary)" strokeWidth="2" fill="none"/>
                <path d="M8 12 C8 8, 16 8, 16 12 C16 16, 8 16, 8 12Z" fill="var(--lg-primary)"/>
              </svg>
              Ceneris
            </span>
          </span>
        </div>
        <h1 className="text-white text-sm font-bold uppercase tracking-wider hidden sm:block">
          <span className="material-symbols-outlined text-base align-middle mr-1">volume_up</span>
          Registro de Monitoreo - Sonometría de Ruido
        </h1>
        <div className="flex items-center gap-2">
          {modoRevision && versionHistorica ? null : modoRevision ? (
            <>
              {!editando ? (
                <>
                  <button type="button" onClick={() => { setEditando(true); setExito(null); }}
                    className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                    style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
                    EDITAR
                  </button>
                  {estadoActual !== 'aprobada' && (
                    <button type="button" onClick={() => void aprobarCadena()} disabled={guardando !== null}
                      className="px-3 h-7 rounded text-[11px] font-bold text-black transition-all duration-150 hover:scale-[1.02] disabled:opacity-60"
                      style={{ background: 'var(--lg-primary)', color: 'var(--lg-on-primary)' }}>
                      {guardando === 'aprobar' ? 'APROBANDO...' : 'APROBAR CADENA'}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button type="button" onClick={() => void guardar('editar_revision')} disabled={guardando !== null}
                    className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                    style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
                    {guardando === 'editar_revision' ? 'GUARDANDO...' : 'GUARDAR CAMBIOS'}
                  </button>
                  <button type="button" onClick={() => { setEditando(false); setError(null); }} disabled={guardando !== null}
                    className="px-3 h-7 rounded text-[11px] font-bold text-white/90 border border-white/40 transition-all duration-150 hover:scale-[1.02]">
                    CANCELAR
                  </button>
                </>
              )}
            </>
          ) : estadoActual === 'pendiente_oficina' ? (
            // Cadena ya entregada por campo (ver "Por completar"): el monitorista
            // de oficina solo puede terminarla y generar el reporte final.
            <button type="button" onClick={() => void guardar('generar')} disabled={guardando !== null}
              className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
              style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
              {guardando === 'generar' ? 'GENERANDO...' : 'GENERAR REPORTE'}
            </button>
          ) : (
            <>
              <button type="button" onClick={() => void guardar('borrador')} disabled={guardando !== null}
                className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
                {guardando === 'borrador' ? 'GUARDANDO...' : 'GUARDAR BORRADOR'}
              </button>
              <button type="button" onClick={() => void guardar('pasar_revision')} disabled={guardando !== null}
                className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
                {guardando === 'pasar_revision' ? 'ENVIANDO...' : 'PASAR A REVISIÓN'}
              </button>
            </>
          )}
          <EstadoConexionBadge />
          {!incrustado && (
            <button type="button" onClick={volver}
              className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
              style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
              REGRESAR
            </button>
          )}
        </div>
      </header>

      {/* `fieldset disabled` deshabilita de forma nativa todos los campos en modo
          revisión-solo-lectura, sin tocar input por input. */}
      <fieldset
        disabled={soloLectura}
        className="flex-1 p-4 flex flex-col gap-4 w-full min-w-0 m-0 border-0"
      >
        {versionHistorica && (
          <div className="rounded border border-purple-300 bg-purple-50 px-3 py-2 text-xs text-purple-800">
            Versión histórica de solo lectura{versionAutor ? ` — ${versionAutor}` : ''}
            {versionFecha ? `, ${versionFecha}` : ''}. Para aprobar o editar, cierra esta ventana y entra a la ficha real.
          </div>
        )}
        {modoRevision && !editando && !versionHistorica && (
          <div className="rounded border border-blue-300 bg-blue-50 px-3 py-2 text-xs text-blue-800">
            Estás viendo la cadena tal como la llenó el monitorista. Pulsa <strong>EDITAR</strong> para corregirla antes de aprobarla.
          </div>
        )}
        {modoRevision && editando && (
          <div className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Modo edición: tus correcciones quedarán registradas en el historial de la ficha a tu nombre.
          </div>
        )}
        {/* Errores del guardado: ventana emergente en castellano (ErroresFichaModal). */}
        <ErroresFichaModal mensaje={error} onCerrar={() => setError(null)} />
        {exito && <div className="rounded border border-green-300 bg-green-50 px-3 py-2 text-xs text-green-700">{exito}</div>}

        {/* A. Datos de la evaluación */}
        <Section title="A. Datos de la evaluación">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Área / Ubicación" required>
              <input className={inputCls} value={areaUbicacion} onChange={(e) => setAreaUbicacion(e.target.value)} placeholder="Área o ubicación evaluada" />
            </Field>
            <Field label="Fecha de monitoreo" required>
              <input type="date" className={inputCls} value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} />
            </Field>
            <Field label="Comentarios" className="sm:col-span-2">
              <textarea className={`${textareaCls} min-h-[80px]`} value={comentarios} onChange={(e) => setComentarios(e.target.value)} />
            </Field>
          </div>
        </Section>

        {/* B. Información técnica */}
        <Section title="B. Información técnica">
          <div className="overflow-x-auto">
            <table className="border-collapse text-[12px] text-gray-800" style={{ minWidth: '1500px' }}>
              <thead>
                <tr className="bg-[#37474F] text-white text-[10px] uppercase tracking-wide">
                  <th className="border border-[#ccc] px-2 py-2 min-w-[170px]">Modelo y Nro de serie del sonómetro</th>
                  <th className="border border-[#ccc] px-2 py-2 min-w-[170px]">Modelo y Nro de serie del calibrador</th>
                  <th className="border border-[#ccc] px-2 py-2 min-w-[110px]">Pre calibración dB(A)</th>
                  <th className="border border-[#ccc] px-2 py-2 min-w-[110px]">Post calibración dB(A)</th>
                  <th className="border border-[#ccc] px-2 py-2 min-w-[110px]">Respuesta</th>
                  <th className="border border-[#ccc] px-2 py-2 min-w-[100px]">Tasa de cambio</th>
                  <th className="border border-[#ccc] px-2 py-2 min-w-[100px]">Ponderación</th>
                  <th className="border border-[#ccc] px-2 py-2 min-w-[120px]">Hora de inicio (en horas)</th>
                  <th className="border border-[#ccc] px-2 py-2 min-w-[120px]">Hora de finalización (en horas)</th>
                  <th className="border border-[#ccc] px-2 py-2 min-w-[90px]">Tiempo total Hrs.</th>
                  <th className="border border-[#ccc] px-1 py-2 w-10"></th>
                </tr>
              </thead>
              <tbody>
                {tecnicas.map((r) => (
                  <tr key={r.id} className="align-top">
                    <td className="border border-[#ccc] p-1">
                      <input className={`${inputCls} text-[12px] px-2`} value={r.sonometro} onChange={(e) => setTecnicaCampo(r.id, 'sonometro', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input className={`${inputCls} text-[12px] px-2`} value={r.calibrador} onChange={(e) => setTecnicaCampo(r.id, 'calibrador', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.1" className={`${inputCls} text-[12px] px-2`} value={r.preCalibracion} onChange={(e) => setTecnicaCampo(r.id, 'preCalibracion', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.1" className={`${inputCls} text-[12px] px-2`} value={r.postCalibracion} onChange={(e) => setTecnicaCampo(r.id, 'postCalibracion', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <select className={`${selectCls} text-[12px]`} value={r.respuesta} onChange={(e) => setTecnicaCampo(r.id, 'respuesta', e.target.value)}>
                        <option value="">—</option>
                        {optsRespuesta.map((o) => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <select className={`${selectCls} text-[12px]`} value={r.tasaCambio} onChange={(e) => setTecnicaCampo(r.id, 'tasaCambio', e.target.value)}>
                        <option value="">—</option>
                        {optsTasaCambio.map((o) => (
                          <option key={o} value={o}>{o} dB</option>
                        ))}
                      </select>
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <select className={`${selectCls} text-[12px]`} value={r.ponderacion} onChange={(e) => setTecnicaCampo(r.id, 'ponderacion', e.target.value)}>
                        <option value="">—</option>
                        {optsPonderacion.map((o) => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="time" className={`${inputCls} text-[12px] px-2`} value={r.horaInicio} onChange={(e) => setTecnicaCampo(r.id, 'horaInicio', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="time" className={`${inputCls} text-[12px] px-2`} value={r.horaFin} onChange={(e) => setTecnicaCampo(r.id, 'horaFin', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      {/* Calculado desde las horas de inicio/fin; no editable. */}
                      <input className={`${inputCls} text-[12px] px-2 bg-gray-100`} value={tiempoTotalHoras(r.horaInicio, r.horaFin)} readOnly placeholder="—" />
                    </td>
                    <td className="border border-[#ccc] px-1 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => eliminarTecnica(r.id)}
                        disabled={tecnicas.length <= 1}
                        className="text-gray-400 hover:text-red-500 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        aria-label="Eliminar fila"
                      >
                        <IconTrash size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <button
              type="button"
              onClick={agregarTecnica}
              className="inline-flex items-center gap-1.5 h-9 rounded-xl px-4 text-[12px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
              style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}
            >
              <IconPlus size={15} /> Agregar sonómetro
            </button>
          </div>
        </Section>

        {/* C. Resultados de evaluación */}
        <Section title="C. Resultados de evaluación">
          <p className="text-center text-[12px] font-semibold text-gray-600 uppercase tracking-wide">
            Recuerde que solo pueden ingresarse una cantidad máxima de {MAX_PUNTOS_RESULTADO} puntos
          </p>
          <p className="text-center text-[11px] text-gray-500">
            Al subir el PDF del sonómetro en una fila se completan solas sus columnas de la izquierda
            (código de data, zona y tiempo de evaluación y los cuatro niveles de ruido). Lo que se llene
            así queda <span className="px-1 rounded" style={{ background: '#e8f5e9', border: '1px solid #34a853' }}>sombreado en verde</span>;
            si lo corriges a mano, el sombreado desaparece.
          </p>
          {errorPdf && (
            <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-[12px] text-red-700">
              {errorPdf}
            </div>
          )}

          {/* Generador de lotes: se ingresa una cantidad y ACEPTAR agrega esas
              filas, hasta completar los 40 puntos. El botón "+" al costado es
              el atajo para agregar de un punto a la vez, sin tener que
              escribir "1" y pulsar ACEPTAR. */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#e0e0e0] bg-[#fafafa] px-4 py-3">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Ingrese la cantidad de puntos">
                <input
                  type="number"
                  min={1}
                  max={cuposRestantes > 0 ? cuposRestantes : undefined}
                  className={`${inputCls} w-40`}
                  value={cantidadLote}
                  onChange={(e) => setCantidadLote(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarLote(); } }}
                />
              </Field>
              <button
                type="button"
                onClick={agregarLote}
                disabled={cuposRestantes <= 0}
                className="h-10 rounded-xl px-5 text-[13px] font-bold text-white transition-all duration-150 hover:scale-[1.02] disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}
              >
                ACEPTAR
              </button>
              <button
                type="button"
                onClick={agregarUno}
                disabled={cuposRestantes <= 0}
                title="Agregar un punto"
                aria-label="Agregar un punto"
                className="h-10 w-10 flex items-center justify-center rounded-xl border border-[#ccc] bg-white text-gray-700 transition-all duration-150 hover:scale-[1.05] hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <IconPlus size={18} />
              </button>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="h-1.5 w-28 rounded-full bg-gray-200 overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${(resultados.length / MAX_PUNTOS_RESULTADO) * 100}%`,
                    background: cuposRestantes <= 0 ? '#d32f2f' : BTN_PRIMARY_BG,
                    color: cuposRestantes <= 0 ? '#fff' : 'var(--lg-on-primary)',
                  }}
                />
              </div>
              <span className="text-[11px] font-semibold text-gray-600 whitespace-nowrap">
                {resultados.length} / {MAX_PUNTOS_RESULTADO} puntos
                {cuposRestantes <= 0 && ' · límite alcanzado'}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="border-collapse text-[12px] text-gray-800" style={{ minWidth: '1600px' }}>
              <thead>
                <tr className="bg-[#37474F] text-white text-[10px] uppercase tracking-wide">
                  <th rowSpan={2} className="border border-[#ccc] px-1 py-2 w-10">Item</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[130px]">Código de data</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[150px]">Zona de evaluación</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[100px]">Tiempo de evaluación (Min)</th>
                  <th colSpan={4} className="border border-[#ccc] px-2 py-2">Niveles de Ruido Obtenidos</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[90px]">PDF</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[180px]">Observaciones / Consideraciones</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[150px]">Registro fotográfico</th>
                  <th rowSpan={2} className="border border-[#ccc] px-1 py-2 w-10"></th>
                </tr>
                <tr className="bg-[#37474F] text-white text-[10px] uppercase tracking-wide">
                  <th className="border border-[#ccc] px-1 py-1 min-w-[70px]">Lmax</th>
                  <th className="border border-[#ccc] px-1 py-1 min-w-[70px]">Lmin</th>
                  <th className="border border-[#ccc] px-1 py-1 min-w-[70px]">Lpico</th>
                  <th className="border border-[#ccc] px-1 py-1 min-w-[70px]">Leq</th>
                </tr>
              </thead>
              <tbody>
                {resultados.map((r, idx) => (
                  <tr key={r.id} className="align-top">
                    <td className="border border-[#ccc] px-1 py-2 text-center font-semibold">{idx + 1}</td>
                    <td className="border border-[#ccc] p-1">
                      <input className={`${inputCls} text-[12px] px-2`} style={estiloAuto(r.id, 'codigoData')} value={r.codigoData} onChange={(e) => setResultadoCampo(r.id, 'codigoData', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <textarea className={`${textareaCls} min-h-[64px] text-[12px]`} style={estiloAuto(r.id, 'zonaEvaluacion')} value={r.zonaEvaluacion} onChange={(e) => setResultadoCampo(r.id, 'zonaEvaluacion', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.1" className={`${inputCls} text-[12px] px-2`} style={estiloAuto(r.id, 'tiempoEvaluacion')} value={r.tiempoEvaluacion} onChange={(e) => setResultadoCampo(r.id, 'tiempoEvaluacion', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.1" className={`${inputCls} text-[12px] px-2`} style={estiloAuto(r.id, 'lmax')} value={r.lmax} onChange={(e) => setResultadoCampo(r.id, 'lmax', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.1" className={`${inputCls} text-[12px] px-2`} style={estiloAuto(r.id, 'lmin')} value={r.lmin} onChange={(e) => setResultadoCampo(r.id, 'lmin', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.1" className={`${inputCls} text-[12px] px-2`} style={estiloAuto(r.id, 'lpico')} value={r.lpico} onChange={(e) => setResultadoCampo(r.id, 'lpico', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.1" className={`${inputCls} text-[12px] px-2`} style={estiloAuto(r.id, 'leq')} value={r.leq} onChange={(e) => setResultadoCampo(r.id, 'leq', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <PdfCell
                        value={r.pdf}
                        onChange={(file) => void aplicarPdfEnFila(r.id, file)}
                        {...propsArchivoGuardado(nombreArchivoResultado(idx, 'PDF'))}
                      />
                      {pdfCargandoId === r.id && (
                        <span className="mt-1 block text-center text-[9px] text-gray-500">Leyendo…</span>
                      )}
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <textarea className={`${textareaCls} min-h-[64px] text-[12px]`} value={r.observaciones} onChange={(e) => setResultadoCampo(r.id, 'observaciones', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <ImagePasteInput
                        className={`${inputCls} h-auto py-2 text-[11px]`}
                        value={r.foto}
                        onChange={(e) => setResultadoCampo(r.id, 'foto', e.target.files?.[0] ?? null)}
                        {...propsArchivoGuardado(nombreArchivoResultado(idx, 'Foto'))}
                      />
                    </td>
                    <td className="border border-[#ccc] px-1 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => eliminarResultado(r.id)}
                        disabled={resultados.length <= 1}
                        className="text-gray-400 hover:text-red-500 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        aria-label={`Eliminar punto ${idx + 1}`}
                      >
                        <IconTrash size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        {/* Responsables — al pie de página, igual que en el resto de agentes. */}
        <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-6 flex flex-col gap-4 w-full">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Responsables</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="Responsable de la evaluación (monitorista)" required>
              {/* Fijo al monitorista de campo que inició la cadena — no editable. */}
              <input className={`${inputCls} bg-gray-100`} value={responsableEvaluacion} disabled title="Se fija automáticamente al monitorista de campo que inició la cadena." />
            </Field>
            <Field label="Supervisor responsable" required>
              <ComboSap valor={supervisorResponsable} opciones={supervisoresResponsables} inputCls={inputCls}
                placeholder="Escriba o elija el supervisor responsable" onChange={setSupervisorResponsable} />
            </Field>
            {/* Opciones del catálogo `dosimetria_responsable_revision`, editable
                desde /catalogos. Es el mismo Administrador de Contrato
                para todos los agentes, por eso se reutiliza ese catálogo. */}
            <Field label="Responsable de la revisión">
              <ComboSap valor={responsableRevision} opciones={responsablesRevision} inputCls={inputCls}
                placeholder="Escriba o elija el responsable de la revisión" onChange={setResponsableRevision} />
            </Field>
          </div>
        </section>
      </fieldset>
    </div>
  );
}

export default function SonometriaPlantillaExcelPage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-7xl h-24 rounded-2xl animate-pulse" style={{ background: '#e5e7eb' }} />}>
      <SonometriaPlantillaExcelContent />
    </Suspense>
  );
}
