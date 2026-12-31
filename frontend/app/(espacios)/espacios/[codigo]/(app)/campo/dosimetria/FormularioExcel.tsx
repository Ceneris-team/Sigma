'use client';

import { enEspacio } from '@/modules/espacios/useRutaEspacio';

import { programaParam } from '@/lib/programa-activo';
import { useCallback, useEffect, useMemo, useRef, useState, Suspense, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconArrowLeft, IconPlus, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { ErroresFichaModal } from '@/components/fichas-plantilla/ErroresFichaModal';
import { urlBorradoresPlantilla } from '@/components/fichas-plantilla/FichasCampoTabs';
import ImagePasteInput from '@/components/fichas-plantilla/ImagePasteInput';
import { nuevoId } from '@/lib/uuid';
import { useCargarBorradorPlantilla, hhmm } from '@/modules/fichas-plantilla/useCargarBorradorPlantilla';
import { useFotosGuardadas, urlFotoFicha } from '@/modules/monitoreo/useFotosGuardadas';
import { SuperintendenciaSap } from '@/components/fichas-plantilla/SuperintendenciaSap';
import {
  ColaboradorBuscador,
  ComboSap,
  normalizarBusqueda,
  useCatalogosSap,
  useRosterDelPuesto,
  type RosterPersonalExcel,
} from '@/components/fichas-plantilla/PersonalSapCampos';
import { CadenaResultadoModal } from '@/components/fichas-plantilla/CadenaResultadoModal';
import { EstadoConexionBadge, useEstadoConexion } from '@/components/fichas-plantilla/EstadoConexionBadge';
import {
  plantillaFetchCache,
  guardarOfflinePlantilla,
  type FotoDelFormularioPlantilla,
} from '@/modules/fichas-plantilla/plantilla-offline';
import { subirFotosPlantilla } from '@/modules/fichas-plantilla/fotos-plantilla';
import { extraerPdfDosimetria, precargarExtractorPdf } from '@/modules/fichas-plantilla/dosimetria-pdf';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { listarTodosCatalogos } from '@/modules/catalogos/api';
import {
  BloqueEstadoEquipo,
  ESTADO_EQUIPO_VACIO,
  type EstadoEquipoFila,
} from '@/components/fichas-plantilla/BloqueEstadoEquipo';

const HEADER_BG = '#37474F';
const BTN_PRIMARY_BG = 'var(--lg-primary)';
const SURFACE_BG = '#f5f5f5';

const inputCls =
  'w-full min-w-0 rounded-lg bg-white border border-[#ccc] px-3.5 h-11 text-[14px] text-gray-800 outline-none focus:border-project transition-colors placeholder:text-gray-400 disabled:opacity-60';
const selectCls = `${inputCls} appearance-none`;
const textareaCls =
  'w-full min-w-0 rounded-lg bg-white border border-[#ccc] px-3.5 py-2.5 text-[14px] text-gray-800 outline-none focus:border-project transition-colors resize-y';
const timeInputCls =
  'w-full min-w-0 rounded-lg bg-white border border-[#ccc] px-2 h-11 text-[14px] text-gray-800 outline-none focus:border-project transition-colors disabled:opacity-60';
const fileCls =
  'w-full min-w-0 rounded-lg bg-white border border-dashed border-[#999] px-3.5 py-2.5 text-[13px] text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#f0f0f0] file:px-3.5 file:py-2 file:text-[13px] file:font-medium file:text-gray-700';
const labelCls = 'block text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-600 mb-2';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-xl border border-[#ccc] px-4 h-11 text-[14px] font-medium text-gray-800 hover:bg-gray-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

// ── Catálogos administrables ────────────────────────────────────────────────
// Jornada, régimen, EPP, orejeras/tapones, calibrador, periodo, estatus,
// estrategia, fuentes de ruido, estado de equipo, supervisor responsable y
// responsable de revisión ahora viven en BD (tabla catalogo_opciones) y son
// editables desde /catalogos. Ver el estado `catalogos` más abajo.
// Las etiquetas fijas y el tipo de fila viven en BloqueEstadoEquipo, que comparten
// los 7 agentes CV con este bloque.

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
interface TareaRow {
  hora: string;
  descripcion: string;
  ubicacion: string;
  fuente: string;
}
interface FuenteRuidoRow {
  fuente: string;
  comentario: string;
}
interface FotoDinamica {
  id: string;
  file: File | null;
  previewUrl: string | null;
  descripcion: string;
}
type CamposAutocompletables =
  | 'modeloDosimetro'
  | 'numeroSerieDosimetro'
  | 'tasaCambio'
  | 'precalibracionDb'
  | 'postcalibracionDb'
  | 'lmp'
  | 'horaInicio'
  | 'horaFin'
  | 'valorMax'
  | 'valorPico'
  | 'lpAeqT'
  | 'dosisPorcentaje'
  | 'valorTwa'
  | 'twa12DbA';

const TAREA_VACIA: TareaRow = { hora: '', descripcion: '', ubicacion: '', fuente: '' };
const FUENTE_RUIDO_VACIA: FuenteRuidoRow = { fuente: '', comentario: '' };
/** `fotoNombre` de los campos de foto fijos (ver `subirFotos`) — el resto de
 *  fotos guardadas son las del bloque dinámico "ambiente de trabajo". */
const NOMBRES_FOTO_FIJOS = new Set([
  'Fotografía 1',
  'Fotografía 2',
  'Gráfico histórico de ruido',
  'Foto de precalibración',
  'Foto de post calibración',
]);

function nuevaFotoDinamica(): FotoDinamica {
  return { id: nuevoId(), file: null, previewUrl: null, descripcion: '' };
}

/** Fecha local de hoy en formato YYYY-MM-DD (para precargar "Fecha de monitoreo"). */
function fechaHoyLocal(): string {
  const d = new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

/** Convierte el data URL (base64) del gráfico extraído del PDF en un File utilizable por los inputs de foto. */
async function dataUrlAFile(dataUrl: string, nombre: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], nombre, { type: blob.type || 'image/png' });
}

function calcularTiempoTotalMin(horaInicio: string, horaFin: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(horaInicio) || !/^\d{2}:\d{2}$/.test(horaFin)) return null;
  const [hi, mi] = horaInicio.split(':').map(Number);
  const [hf, mf] = horaFin.split(':').map(Number);
  const total = hf * 60 + mf - (hi * 60 + mi);
  return total > 0 ? total : null;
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

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-8 flex flex-col gap-5 w-full">
      <div>
        <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>{title}</h2>
        {subtitle && <p className="text-[12px] text-gray-600 mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Valores que el PDF trae por duplicado (12h/8h, Slow/Fast): se muestran como
 * opciones para que el monitorista elija, en vez de adivinar cuál corresponde.
 */
/**
 * Buscador de colaborador por CÓDIGO SAP (así lo hacen en campo, según lo confirmó
 * la ingeniera Jenny: identifican al colaborador por su número SAP, no por nombre).
 * Muestra nombre/DNI/puesto en la sugerencia solo como confirmación visual antes
 * de elegir. Un colaborador sin código SAP cargado en /personal no
 * aparece en los resultados.
 */

function DosimetriaPlantillaExcelContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { online: hayInternet } = useEstadoConexion();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyectoId') ?? '';
  // `?modo=revision`: el revisor (gabinete/líder) abre la MISMA pantalla del
  // monitorista para ver la cadena tal cual la llenó; arranca en solo lectura y
  // se desbloquea con "Editar".
  const modoRevision = searchParams.get('modo') === 'revision';
  // Snapshot histórico (RevisionPanel → Visualizar → Versiones): de solo
  // lectura, ver guard en `guardar`/`aprobarCadena` y el banner más abajo.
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

  // Valores capturados en el paso previo "Condiciones ambientales"
  // (`CondicionesAmbientalesModal.tsx`, disparado desde nueva-ficha al pulsar
  // "Continuar"). Los que tienen campo equivalente en esta ficha (fecha,
  // supervisor de Ceneris) prellenan directamente su propio estado, más abajo.
  const caFecha = searchParams.get('caFecha') ?? '';
  const caSupervisorCeneris = searchParams.get('caSupervisorCeneris') ?? '';
  // Temperatura/Presión/Humedad/Clima no tienen campo visible en Dosimetría
  // hoy: no se pierden, viajan igual dentro de `datosAgente.condicionesAmbientales`
  // al guardar (ver `guardar`), y se rehidratan desde ahí al reabrir un
  // borrador — igual que ya lo hace la familia de Polvo con estos mismos
  // cuatro campos, pero visibles en su formulario.
  const [condTemperatura, setCondTemperatura] = useState(() => searchParams.get('caTemperatura') ?? '');
  const [condPresion, setCondPresion] = useState(() => searchParams.get('caPresion') ?? '');
  const [condHumedad, setCondHumedad] = useState(() => searchParams.get('caHumedad') ?? '');
  const [condClima, setCondClima] = useState(() => searchParams.get('caClima') ?? '');


  const [proyecto, setProyecto] = useState<ProyectoExcel | null>(null);
  const [agenteId, setAgenteId] = useState('');
  const [cargando, setCargando] = useState(() => !!proyectoIdParam);
  const [error, setError] = useState<string | null>(null);
  const [exito, setExito] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<'borrador' | 'pasar_revision' | 'generar' | 'editar_revision' | 'aprobar' | null>(null);
  const [fichaId, setFichaId] = useState<string | undefined>();
  // Estado real de la ficha cargada (null = ficha nueva). Decide qué botones
  // mostrar: 'borrador' (o nueva) → Guardar borrador/Pasar a revisión;
  // 'pendiente_oficina' → solo Generar reporte (flujo campo→oficina).
  const [estadoActual, setEstadoActual] = useState<string | null>(null);
  // Modal de "Pasar a revisión"/"Generar reporte": corta el flujo con un
  // aviso explícito en vez de dejar al monitorista en la misma ficha viendo
  // el botón del siguiente paso (confuso — parecía que la cadena seguía
  // pendiente de la misma acción). Al aceptar, vuelve a la lista de Cadenas.
  const [modalResultado, setModalResultado] = useState<{ titulo: string; mensaje: string } | null>(null);
  // Fotos ya guardadas de esta ficha, para mostrarlas de vuelta en el mismo
  // campo del que salieron (no en una galería aparte) al reabrir el borrador.
  const fotosGuardadas = useFotosGuardadas(fichaId);

  // Catálogos administrables (jornada, régimen, orejeras/tapones, etc.) — ver /catalogos.
  const [catalogos, setCatalogos] = useState<Record<string, string[]>>({});
  const opcionesCatalogo = (campo: string) => catalogos[campo] ?? [];

  useEffect(() => {
    let activo = true;
    void (async () => {
      try {
        const data = await listarTodosCatalogos();
        if (!activo) return;
        const agrupado: Record<string, string[]> = {};
        for (const o of data) {
          if (!o.activo) continue;
          (agrupado[o.campo] ??= []).push(o.valor);
        }
        setCatalogos(agrupado);
      } catch {
        // Si falla, los <select> quedan vacíos; el resto del formulario sigue usable.
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

  // Datos del puesto y personal evaluado
  const [fechaCampo, setFechaCampo] = useState(() => caFecha || fechaHoyLocal());
  const [roster, setRoster] = useState<RosterPersonalExcel[]>([]);
  const [personalId, setPersonalId] = useState('');
  const [dniEvaluado, setDniEvaluado] = useState('');
  const [nombreEvaluado, setNombreEvaluado] = useState('');
  const [puestoEvaluado, setPuestoEvaluado] = useState('');
  const [superintendencia, setSuperintendencia] = useState('');
  const [codSapEvaluado, setCodSapEvaluado] = useState('');
  // Supervisor del área del colaborador: independiente del "Supervisor de
  // Ceneris"/"Supervisor Responsable" (mismo catálogo, ver más abajo) — este
  // campo queda vacío para que el monitorista lo escriba a mano.
  const [supervisor, setSupervisor] = useState('');
  const [numeroEquipo, setNumeroEquipo] = useState('');
  // Derivado, no un estado propio: "opera equipo" = el número de equipo tiene
  // contenido. Confirmado por el cliente ("si el monitorista llena el número de
  // equipo, aparece la línea amarilla; si no lo rellena, verificación de controles").
  const operaEquipo = numeroEquipo.trim() !== '';
  const [seg, setSeg] = useState('');
  const [jornadaLaboral, setJornadaLaboral] = useState('');
  const [regimen, setRegimen] = useState('');

  const catalogosSap = useCatalogosSap();
  const rosterDelPuesto = useRosterDelPuesto(roster, puestoEvaluado);

  /**
   * Al elegir otro puesto, el colaborador ya seleccionado deja de ser válido si
   * no pertenece a esa posición: se limpia junto con la superintendencia que
   * había traído, para no dejar la ficha con datos de dos personas distintas.
   */
  const elegirPuesto = useCallback((puesto: string) => {
    setPuestoEvaluado(puesto);
    const seleccionado = roster.find((p) => p.id === personalId);
    if (seleccionado && normalizarBusqueda(seleccionado.cargo ?? '') !== normalizarBusqueda(puesto)) {
      setNombreEvaluado('');
      setPersonalId('');
      setDniEvaluado('');
      setCodSapEvaluado('');
      setSuperintendencia('');
    }
  }, [roster, personalId]);

  // Puesto y superintendencia son espejo de solo lectura del colaborador: se
  // sueltan con él para no dejar el puesto de una persona junto al nombre de otra.
  const limpiarColaborador = useCallback(() => { setPersonalId(''); setDniEvaluado(''); setCodSapEvaluado(''); setPuestoEvaluado(''); setSuperintendencia(''); }, []);

  const seleccionarColaborador = useCallback((p: RosterPersonalExcel) => {
    setNombreEvaluado(`${p.apellidos} ${p.nombres}`.trim());
    setDniEvaluado(p.dni);
    setPuestoEvaluado(p.cargo ?? '');
    setPersonalId(p.id);
    setCodSapEvaluado(p.codSap ?? '');
    // Superintendencia del listado SAP: viaja con el roster, sin llamada de
    // red, para que se autocomplete igual con o sin internet.
    setSuperintendencia(p.superintendencia ?? '');
  }, []);

  // Información técnica
  const [autocompletado, setAutocompletado] = useState<Partial<Record<CamposAutocompletables, boolean>>>({});
  const [modeloDosimetro, setModeloDosimetro] = useState('');
  const [numeroSerieDosimetro, setNumeroSerieDosimetro] = useState('');
  const [modeloCalibrador, setModeloCalibrador] = useState('');
  const [numeroSerieCalibrador, setNumeroSerieCalibrador] = useState('');
  const [respuesta, setRespuesta] = useState('');
  const [tasaCambio, setTasaCambio] = useState('');
  const [ponderacion, setPonderacion] = useState('');
  const [periodoEvaluacion, setPeriodoEvaluacion] = useState('');
  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFin, setHoraFin] = useState('17:00');
  const [precalibracionDb, setPrecalibracionDb] = useState('');
  const [postcalibracionDb, setPostcalibracionDb] = useState('');
  const [estatusOperacion, setEstatusOperacion] = useState('');
  const [estrategiaMuestreo, setEstrategiaMuestreo] = useState('');
  const [lmp, setLmp] = useState('');
  const [lmpCandidatos, setLmpCandidatos] = useState<{ doce: string | null; ocho: string | null } | null>(null);
  // Valores que el PDF trae por duplicado y resuelve el monitorista con un clic.
  const [lMaxCandidatos, setLMaxCandidatos] = useState<{ lento: string | null; rapido: string | null } | null>(null);
  const [dosisCandidatos, setDosisCandidatos] = useState<{ doce: string | null; ocho: string | null } | null>(null);
  const [twaCandidatos, setTwaCandidatos] = useState<{ doce: string | null; ocho: string | null } | null>(null);
  const [cargandoPdf, setCargandoPdf] = useState(false);
  const [errorPdf, setErrorPdf] = useState<string | null>(null);

  const tiempoTotal = useMemo(() => calcularTiempoTotalMin(horaInicio, horaFin), [horaInicio, horaFin]);

  const marcarManual = useCallback((campo: CamposAutocompletables) => {
    setAutocompletado((prev) => (prev[campo] ? { ...prev, [campo]: false } : prev));
  }, []);

  /** Sombreado verde para campos que se llenaron con el PDF, en vez del texto "Autocompletado desde PDF". */
  const estiloAuto = (campo: CamposAutocompletables) =>
    autocompletado[campo] ? { background: '#e8f5e9', borderColor: '#34a853' } : undefined;

  // Estado del equipo (línea amarilla o pesado)
  const [estadoEquipo, setEstadoEquipo] = useState<EstadoEquipoFila[]>(ESTADO_EQUIPO_VACIO);
  const setEstadoEquipoCampo = (idx: number, key: 'campo' | 'detalles', value: string) => {
    setEstadoEquipo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  };
  const setEstadoEquipoBool = (idx: number, key: 'bueno' | 'deficiente', value: boolean) => {
    setEstadoEquipo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  };
  const [otrosEstadoEquipo, setOtrosEstadoEquipo] = useState('');
  const [zonasTrabajoEquipo, setZonasTrabajoEquipo] = useState('');
  const [comentariosAdicionalesEquipo, setComentariosAdicionalesEquipo] = useState('');

  // Registro fotográfico (recuadros estáticos + gráfico histórico)
  const [fotoRegistro1, setFotoRegistro1] = useState<File | null>(null);
  const [fotoRegistro2, setFotoRegistro2] = useState<File | null>(null);
  const [fotoGraficoHistorico, setFotoGraficoHistorico] = useState<File | null>(null);
  const [fotoPrecalibracion, setFotoPrecalibracion] = useState<File | null>(null);
  const [fotoPostcalibracion, setFotoPostcalibracion] = useState<File | null>(null);

  // Registro fotográfico dinámico — Ambiente de trabajo
  const [photoFields, setPhotoFields] = useState<FotoDinamica[]>(() => [
    nuevaFotoDinamica(),
    nuevaFotoDinamica(),
    nuevaFotoDinamica(),
  ]);
  const cantidadImagenes = useMemo(() => photoFields.filter((f) => f.file).length, [photoFields]);
  // Fotos de "ambiente de trabajo" ya guardadas: son las que no calzan con
  // ningún campo fijo (Fotografía 1/2, calibración, gráfico), en el mismo
  // orden (`orden, createdAt`) con el que ya se emparejan al exportar.
  const fotosAmbienteGuardadas = useMemo(
    () => fotosGuardadas.fotos.filter((f) => !NOMBRES_FOTO_FIJOS.has(f.fotoNombre ?? '')),
    [fotosGuardadas.fotos],
  );
  /** Props de `ImagePasteInput` para un campo fijo, a partir de su `fotoNombre`. */
  const propsFotoGuardada = (nombre: string) => {
    const foto = fotosGuardadas.porNombre(nombre);
    return {
      savedUrl: foto ? urlFotoFicha(foto.fotoUrl) : null,
      onDeleteSaved: foto ? () => fotosGuardadas.eliminar(foto.id) : undefined,
      eliminandoSaved: fotosGuardadas.eliminandoId === foto?.id,
    };
  };

  const addPhotoField = () => setPhotoFields((prev) => [...prev, nuevaFotoDinamica()]);
  const removePhotoField = (id: string) =>
    setPhotoFields((prev) => {
      if (prev.length <= 1) return prev;
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  const setPhotoFieldFile = (id: string, file: File | null) =>
    setPhotoFields((prev) =>
      prev.map((f) => {
        if (f.id !== id) return f;
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
        return { ...f, file, previewUrl: file ? URL.createObjectURL(file) : null };
      }),
    );
  const setPhotoFieldDescripcion = (id: string, descripcion: string) =>
    setPhotoFields((prev) => prev.map((f) => (f.id === id ? { ...f, descripcion } : f)));

  // EPP
  const [obsEpp, setObsEpp] = useState('');
  const [protOrejerasDescripcion, setProtOrejerasDescripcion] = useState('');
  const [protOrejerasMarca, setProtOrejerasMarca] = useState('');
  const [protOrejerasModelo, setProtOrejerasModelo] = useState('');
  const [protOrejerasNrr, setProtOrejerasNrr] = useState('');
  const [protOrejerasUsoConstante, setProtOrejerasUsoConstante] = useState(false);
  const [protTaponesDescripcion, setProtTaponesDescripcion] = useState('');
  const [protTaponesMarca, setProtTaponesMarca] = useState('');
  const [protTaponesModelo, setProtTaponesModelo] = useState('');
  const [protTaponesNrr, setProtTaponesNrr] = useState('');
  const [protTaponesUsoConstante, setProtTaponesUsoConstante] = useState(false);

  // Resultados de evaluación
  const [valorMin, setValorMin] = useState('');
  const [valorMax, setValorMax] = useState('');
  const [valorPico, setValorPico] = useState('');
  const [valorTwa, setValorTwa] = useState('');
  const [lpAeqT, setLpAeqT] = useState('');
  const [dosisPorcentaje, setDosisPorcentaje] = useState('');
  const [twa12DbA, setTwa12DbA] = useState('');

  // L máx: el PDF trae dos lecturas del mismo instante, LASmax (respuesta
  // Slow) y LAFmax (respuesta Fast) — sigue la "Respuesta" que el monitorista
  // elige en Información técnica, no un valor fijo. Si todavía no eligió
  // Respuesta al subir el PDF, se ofrece la más alta como punto de partida y
  // se recalcula solo en cuanto elige SLOW o FAST (Fast es siempre ≥ Slow por
  // cómo miden esas dos constantes de tiempo, así que "la más alta" y "Fast"
  // suelen coincidir, pero no hay que asumirlo: si el equipo quedó en Slow,
  // el valor de la ficha tiene que ser LASmax aunque sea el menor de los dos).
  useEffect(() => {
    if (!lMaxCandidatos) return;
    const lento = lMaxCandidatos.lento != null ? Number(lMaxCandidatos.lento) : null;
    const rapido = lMaxCandidatos.rapido != null ? Number(lMaxCandidatos.rapido) : null;
    let elegido: string | null = null;
    if (respuesta === 'SLOW') {
      elegido = lMaxCandidatos.lento;
    } else if (respuesta === 'FAST') {
      elegido = lMaxCandidatos.rapido;
    } else if (lento != null && rapido != null) {
      elegido = rapido > lento ? lMaxCandidatos.rapido : lMaxCandidatos.lento;
    } else {
      elegido = lMaxCandidatos.lento ?? lMaxCandidatos.rapido;
    }
    if (elegido != null) {
      // El valor no es derivado puro: se siembra desde el PDF y a partir de ahí
      // el monitorista puede corregirlo a mano, así que tiene que vivir en
      // estado y no recalcularse en cada render.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setValorMax(elegido);
      setAutocompletado((prev) => ({ ...prev, valorMax: true }));
    }
  }, [lMaxCandidatos, respuesta]);

  // LMP, DOSIS y TWA: el PDF trae una lectura para 8h y otra para 12h. Cuál
  // corresponde lo decide la jornada laboral que registra el monitorista, así
  // que estos campos se recalculan cada vez que la jornada cambia (o cuando
  // recién se cargan los candidatos, si la jornada ya estaba elegida).
  useEffect(() => {
    const esDoce = jornadaLaboral.includes('12');
    const esOcho = !esDoce && jornadaLaboral.includes('8');
    if (!esDoce && !esOcho) return;

    if (lmpCandidatos) {
      const valor = esDoce ? lmpCandidatos.doce : lmpCandidatos.ocho;
      if (valor != null) {
        // Mismo caso que valorMax: siembra desde el PDF, editable después.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLmp(valor);
        setAutocompletado((prev) => ({ ...prev, lmp: true }));
      }
    }
    if (dosisCandidatos) {
      const valor = esDoce ? dosisCandidatos.doce : dosisCandidatos.ocho;
      if (valor != null) {
        setDosisPorcentaje(valor);
        setAutocompletado((prev) => ({ ...prev, dosisPorcentaje: true }));
      }
    }
    if (twaCandidatos) {
      const valor = esDoce ? twaCandidatos.doce : twaCandidatos.ocho;
      if (valor != null) {
        setValorTwa(valor);
        setAutocompletado((prev) => ({ ...prev, valorTwa: true }));
      }
    }
  }, [jornadaLaboral, lmpCandidatos, dosisCandidatos, twaCandidatos]);

  // Descripción de actividades / fuentes de ruido durante la medición
  const [tareas, setTareas] = useState<TareaRow[]>([{ ...TAREA_VACIA }]);
  const setTareaCampo = (idx: number, key: keyof TareaRow, value: string) =>
    setTareas((prev) => prev.map((t, i) => (i === idx ? { ...t, [key]: value } : t)));
  const addTarea = () => setTareas((prev) => [...prev, { ...TAREA_VACIA }]);
  const removeTarea = (idx: number) =>
    setTareas((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));

  // Fuentes de ruido (tabla dinámica)
  const [fuentesRuido, setFuentesRuido] = useState<FuenteRuidoRow[]>([{ ...FUENTE_RUIDO_VACIA }]);
  const setFuenteRuidoCampo = (idx: number, key: keyof FuenteRuidoRow, value: string) =>
    setFuentesRuido((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  const addFuenteRuido = () => setFuentesRuido((prev) => [...prev, { ...FUENTE_RUIDO_VACIA }]);
  const removeFuenteRuido = (idx: number) =>
    setFuentesRuido((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  const [otrasFuentesRuido, setOtrasFuentesRuido] = useState('');

  // Comentarios y otras secciones de texto
  const [notasCampo, setNotasCampo] = useState('');
  const [actividadMayorInfluencia, setActividadMayorInfluencia] = useState('');
  const [fuentesExposicionAsociadas, setFuentesExposicionAsociadas] = useState('');
  const [zonasTrabajo, setZonasTrabajo] = useState('');

  // Pie de formulario
  // "Responsable de la Evaluación" ya no se escribe a mano: es siempre el
  // monitorista de campo que INICIÓ la cadena, fijo para siempre (pedido del
  // cliente 2026-08-11) — nunca cambia aunque oficina o gabinete la editen
  // después. Para una ficha nueva es quien la está llenando ahora mismo (se
  // completa apenas carga la sesión); para una ficha existente, `useCargarBorrador`
  // la pisa con `creadoPorNombre` de la ficha real. El campo queda deshabilitado.
  const [responsableEvaluacion, setResponsableEvaluacion] = useState('');
  const esFichaNueva = !searchParams.get('ficha_id');
  // Sembrado durante el render (patrón "adjusting state during rendering" de
  // React) para evitar `react-hooks/set-state-in-effect`.
  const [usuarioSeedId, setUsuarioSeedId] = useState<string | null>(null);
  if (esFichaNueva && usuario && usuarioSeedId !== usuario.id) {
    setUsuarioSeedId(usuario.id);
    setResponsableEvaluacion(`${usuario.nombres} ${usuario.apellidos}`.trim());
  }
  // Prellenado con el "Supervisor de Ceneris" elegido en el paso previo
  // "Condiciones ambientales": son el mismo rol, comparten catálogo
  // (`dosimetria_supervisor_responsable`).
  const [supervisorResponsable, setSupervisorResponsable] = useState(() => caSupervisorCeneris);
  const [responsableRevision, setResponsableRevision] = useState('');

  // Autocompletado desde el PDF del dosímetro. El extractor local (pdf.js) se
  // baja apenas se abre la pantalla, que es cuando todavía suele haber señal:
  // si se pide recién al subir el PDF, en la mina ya no hay de dónde bajarlo.
  useEffect(() => {
    precargarExtractorPdf();
  }, []);

  const aplicarPdf = useCallback(async (archivo: File) => {
    setCargandoPdf(true);
    setErrorPdf(null);
    try {
      // Con red lo resuelve el backend; sin red, pdf.js en el navegador.
      const d = await extraerPdfDosimetria(archivo, hayInternet);

      const marcados: Partial<Record<CamposAutocompletables, boolean>> = {};
      if (d.modeloDosimetro) {
        setModeloDosimetro(d.modeloDosimetro);
        marcados.modeloDosimetro = true;
      }
      if (d.numeroSerieDosimetro) {
        setNumeroSerieDosimetro(d.numeroSerieDosimetro);
        marcados.numeroSerieDosimetro = true;
      }
      if (d.tasaCambio) {
        setTasaCambio(d.tasaCambio);
        marcados.tasaCambio = true;
      }
      if (d.horaInicio) {
        setHoraInicio(d.horaInicio);
        marcados.horaInicio = true;
      }
      if (d.horaFin) {
        setHoraFin(d.horaFin);
        marcados.horaFin = true;
      }
      // Pre y post calibración quedan siempre manuales: el monitorista transcribe la
      // lectura de las fotos del calibrador. Ver DosimetriaPdfService.
      // Resultados de evaluación con un único valor posible en el PDF.
      if (d.lPico) {
        setValorPico(d.lPico);
        marcados.valorPico = true;
      }
      if (d.lpAeqT) {
        setLpAeqT(d.lpAeqT);
        marcados.lpAeqT = true;
      }
      if (d.twa12) {
        setTwa12DbA(d.twa12);
        marcados.twa12DbA = true;
      }
      setAutocompletado((prev) => ({ ...prev, ...marcados }));

      // Los que el PDF trae por duplicado se ofrecen como opción, no se adivinan.
      setLmpCandidatos(d.lmpCandidatos.doce || d.lmpCandidatos.ocho ? d.lmpCandidatos : null);
      setLMaxCandidatos(d.lMaxCandidatos.lento || d.lMaxCandidatos.rapido ? d.lMaxCandidatos : null);
      setDosisCandidatos(d.dosisCandidatos.doce || d.dosisCandidatos.ocho ? d.dosisCandidatos : null);
      setTwaCandidatos(d.twaCandidatos.doce || d.twaCandidatos.ocho ? d.twaCandidatos : null);

      // Las actividades abarcan toda la medición: la primera fila arranca a la hora
      // de inicio del PDF y la última cierra a la hora de fin.
      if (d.horaInicio || d.horaFin) {
        setTareas((prev) => {
          const filas = prev.length ? [...prev] : [{ ...TAREA_VACIA }];
          if (d.horaInicio) filas[0] = { ...filas[0], hora: d.horaInicio };
          if (d.horaFin) {
            const ultima = filas.length - 1;
            filas[ultima] = { ...filas[ultima], ubicacion: d.horaFin };
          }
          return filas;
        });
      }

      if (d.graficoBase64) {
        const file = await dataUrlAFile(d.graficoBase64, 'historia-de-tiempo.png');
        setFotoGraficoHistorico(file);
      }
    } catch (e) {
      setErrorPdf(getErrorMessage(e, 'No se pudo leer el PDF. Verifica que sea un reporte de Spartan 730 válido.'));
    } finally {
      setCargandoPdf(false);
    }
  }, [hayInternet]);

  useEffect(() => {
    let activo = true;
    if (!proyectoIdParam) {
      return;
    }
    void (async () => {
      try {
        const [proyectos, agentes, personalProyecto] = await Promise.all([
          plantillaFetchCache<ProyectoExcel[]>(`/monitoreo/proyectos?programa=${programaParam()}`),
          plantillaFetchCache<AgenteApi[]>('/monitoreo/agentes'),
          plantillaFetchCache<RosterPersonalExcel[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
        ]);
        if (!activo) return;
        setProyecto(proyectos.find((p) => p.id === proyectoIdParam) ?? null);
        const dosimetriaAgente = agentes.find((a) => a.nombre === 'Dosimetría');
        if (dosimetriaAgente) setAgenteId(dosimetriaAgente.id);
        setRoster(personalProyecto);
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
    const bool = (v: unknown): boolean => v === true;
    const arr = <T,>(v: unknown): T[] | null => (Array.isArray(v) && v.length ? (v as T[]) : null);
    const d = (f.datosAgente ?? {}) as Record<string, unknown>;

    setFichaId(f.id);
    setEstadoActual(typeof f.estado === 'string' ? f.estado : null);
    if (typeof f.fechaCampo === 'string' && f.fechaCampo) setFechaCampo(f.fechaCampo);
    setHoraInicio(hhmm(f.horaInicio as string) || '08:00');
    setHoraFin(hhmm(f.horaFin as string) || '17:00');
    setPersonalId(str(f.personalId));
    setDniEvaluado(str(f.dniEvaluado));
    setNombreEvaluado(str(f.nombreEvaluado));
    setPuestoEvaluado(str(f.puestoEvaluado));
    setValorMin(num(f.valorMin));
    setValorMax(num(f.valorMax));
    setValorPico(num(f.valorPico));
    setValorTwa(num(f.valorTwa));
    setNotasCampo(str(f.notasCampo));

    setSuperintendencia(str(d.superintendencia));
    setSupervisor(str(d.supervisor));
    const condAmbientales = (d.condicionesAmbientales ?? {}) as Record<string, unknown>;
    setCondTemperatura(num(condAmbientales.temperatura));
    setCondPresion(num(condAmbientales.presion));
    setCondHumedad(num(condAmbientales.humedad));
    setCondClima(str(condAmbientales.clima));
    setNumeroEquipo(str(d.numeroEquipo));
    setSeg(str(d.seg));
    setJornadaLaboral(str(d.jornadaLaboral));
    setRegimen(str(d.regimen));
    setModeloDosimetro(str(d.modeloDosimetro));
    setNumeroSerieDosimetro(str(d.numeroSerieDosimetro));
    setModeloCalibrador(str(d.modeloCalibrador));
    setNumeroSerieCalibrador(str(d.numeroSerieCalibrador));
    setRespuesta(str(d.respuesta));
    setTasaCambio(str(d.tasaCambio));
    setPonderacion(str(d.ponderacion));
    setPeriodoEvaluacion(str(d.periodoEvaluacion));
    setPrecalibracionDb(num(d.precalibracionDb));
    setPostcalibracionDb(num(d.postcalibracionDb));
    setEstatusOperacion(str(d.estatusOperacion));
    setEstrategiaMuestreo(str(d.estrategiaMuestreo));
    setLmp(num(d.lmp));
    const estadoEquipoArr = arr<EstadoEquipoFila>(d.estadoEquipo);
    if (estadoEquipoArr) setEstadoEquipo(estadoEquipoArr);
    setOtrosEstadoEquipo(str(d.otrosEstadoEquipo));
    setZonasTrabajoEquipo(str(d.zonasTrabajoEquipo));
    setComentariosAdicionalesEquipo(str(d.comentariosAdicionalesEquipo));
    const fuentesRuidoArr = arr<FuenteRuidoRow>(d.fuentesRuido);
    if (fuentesRuidoArr) setFuentesRuido(fuentesRuidoArr);
    setOtrasFuentesRuido(str(d.otrasFuentesRuido));
    setObsEpp(str(d.obsEpp));
    setProtOrejerasDescripcion(str(d.protOrejerasDescripcion));
    setProtOrejerasMarca(str(d.protOrejerasMarca));
    setProtOrejerasModelo(str(d.protOrejerasModelo));
    setProtOrejerasNrr(num(d.protOrejerasNrr));
    setProtOrejerasUsoConstante(bool(d.protOrejerasUsoConstante));
    setProtTaponesDescripcion(str(d.protTaponesDescripcion));
    setProtTaponesMarca(str(d.protTaponesMarca));
    setProtTaponesModelo(str(d.protTaponesModelo));
    setProtTaponesNrr(num(d.protTaponesNrr));
    setProtTaponesUsoConstante(bool(d.protTaponesUsoConstante));
    setLpAeqT(num(d.lpAeqT));
    setDosisPorcentaje(num(d.dosisPorcentaje));
    setTwa12DbA(num(d.twa12DbA));
    const tareasArr = arr<TareaRow>(d.tareasMonitoreo);
    if (tareasArr) setTareas(tareasArr);
    setActividadMayorInfluencia(str(d.actividadMayorInfluencia));
    setFuentesExposicionAsociadas(str(d.fuentesExposicionAsociadas));
    setZonasTrabajo(str(d.zonasTrabajo));
    // Fijo al monitorista de campo que creó la ficha, nunca a lo que haya
    // quedado guardado en datosAgente (podía haberse escrito a mano antes).
    setResponsableEvaluacion(str(f.creadoPorNombre) || str(d.responsableEvaluacion));
    setSupervisorResponsable(str(d.supervisorResponsable));
    setResponsableRevision(str(d.responsableRevision));
    const registroArr = arr<{ descripcion?: unknown }>(d.registroFotografico);
    if (registroArr) {
      setPhotoFields(
        registroArr.map((r) => ({ ...nuevaFotoDinamica(), descripcion: str(r?.descripcion) })),
      );
    }
  });

  const volver = () => {
    router.push(enEspacio(`/cadenas${proyectoIdParam ? `?proyectoId=${proyectoIdParam}` : ''}`));
  };

  // Inventario único de las fotos del formulario. Lo consumen los dos
  // caminos de guardado —la subida directa y la cola offline— para que una
  // ficha sincronizada después traiga exactamente las mismas etiquetas que
  // una guardada con red.
  //
  // `fotoNombre` identifica de qué campo salió cada foto: sin esa etiqueta
  // no hay forma de saber cuál es cuál al reabrir el borrador ni de
  // exportarlas a su ancla correcta.
  const fotosDelFormulario = (): FotoDelFormularioPlantilla[] => [
    { file: fotoRegistro1, nombre: 'Fotografía 1', limpiar: () => setFotoRegistro1(null) },
    { file: fotoRegistro2, nombre: 'Fotografía 2', limpiar: () => setFotoRegistro2(null) },
    { file: fotoGraficoHistorico, nombre: 'Gráfico histórico de ruido', limpiar: () => setFotoGraficoHistorico(null) },
    { file: fotoPrecalibracion, nombre: 'Foto de precalibración', limpiar: () => setFotoPrecalibracion(null) },
    { file: fotoPostcalibracion, nombre: 'Foto de post calibración', limpiar: () => setFotoPostcalibracion(null) },
    ...photoFields.map((f, idx) => ({
      file: f.file,
      nombre: f.descripcion.trim() || `Registro fotográfico ${idx + 1}`,
      limpiar: () => setPhotoFieldFile(f.id, null),
    })),
  ];

  // Delegado a `subirFotosPlantilla`: comprime cada foto antes de subirla (una foto
  // de cámara supera el tope del proxy en producción) y, si alguna falla, avisa
  // dejando claro que la CADENA sí se guardó. Ver modules/fichas-plantilla/fotos-plantilla.ts.
  const subirFotos = (fichaId: string) => subirFotosPlantilla(fichaId, fotosDelFormulario());

  const guardar = async (accion: 'borrador' | 'pasar_revision' | 'generar' | 'editar_revision') => {
    if (versionHistorica) {
      setError('Estás viendo una versión histórica de solo lectura. Cierra esta ventana y entra a la ficha real para guardar cambios.');
      return;
    }
    // Modo offline: fuerza guardar como borrador aunque se haya pulsado
    // "PASAR A REVISIÓN" o "GENERAR REPORTE" — sin internet la única acción
    // segura es dejarla en Borradores.
    if (!hayInternet && accion !== 'borrador' && accion !== 'editar_revision') accion = 'borrador';
    if (!proyecto || !agenteId) {
      setError('Falta el proyecto o el agente de higiene. Vuelva a seleccionarlos.');
      return;
    }
    setError(null);
    setExito(null);
    setGuardando(accion);
    try {
      const datosAgente = {
        superintendencia,
        supervisor,
        // `operaEquipo` viaja igual por compatibilidad con lecturas existentes, pero
        // ya es un valor derivado de `numeroEquipo`, no una decisión manual aparte.
        operaEquipo,
        numeroEquipo,
        seg,
        jornadaLaboral,
        regimen,
        modeloDosimetro,
        numeroSerieDosimetro,
        modeloCalibrador,
        numeroSerieCalibrador,
        respuesta,
        tasaCambio,
        ponderacion,
        periodoEvaluacion,
        tiempoTotal,
        precalibracionDb: numOrUndef(precalibracionDb),
        postcalibracionDb: numOrUndef(postcalibracionDb),
        estatusOperacion,
        estrategiaMuestreo,
        lmp: numOrUndef(lmp),
        estadoEquipo,
        otrosEstadoEquipo,
        zonasTrabajoEquipo,
        comentariosAdicionalesEquipo,
        fuentesRuido: fuentesRuido.filter((f) => f.fuente.trim() || f.comentario.trim()),
        otrasFuentesRuido,
        obsEpp,
        protOrejerasDescripcion,
        protOrejerasMarca,
        protOrejerasModelo,
        protOrejerasNrr: numOrUndef(protOrejerasNrr),
        protOrejerasUsoConstante,
        protTaponesDescripcion,
        protTaponesMarca,
        protTaponesModelo,
        protTaponesNrr: numOrUndef(protTaponesNrr),
        protTaponesUsoConstante,
        lpAeqT: numOrUndef(lpAeqT),
        dosisPorcentaje: numOrUndef(dosisPorcentaje),
        twa12DbA: numOrUndef(twa12DbA),
        tareasMonitoreo: tareas.filter((t) => t.descripcion.trim() || t.fuente.trim()),
        actividadMayorInfluencia,
        fuentesExposicionAsociadas,
        zonasTrabajo,
        responsableEvaluacion,
        supervisorResponsable,
        responsableRevision,
        // Las descripciones viajan como `fotoNombre` de cada foto, pero también se
        // guardan aquí para poder rehidratarlas al reabrir el borrador.
        registroFotografico: photoFields.map((f) => ({ descripcion: f.descripcion })),
        cantidadImagenesRegistro: cantidadImagenes,
        // Capturadas en el paso previo "Condiciones ambientales" — sin campo
        // visible en este formulario, viajan igual para no perderse (ver
        // `useCargarBorrador` más arriba, donde se rehidratan).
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
        personalId: personalId || undefined,
        agenteId,
        fechaCampo,
        horaInicio,
        horaFin,
        dniEvaluado: dniEvaluado || undefined,
        nombreEvaluado: nombreEvaluado || undefined,
        puestoEvaluado: puestoEvaluado || undefined,
        valorMin: numOrUndef(valorMin),
        valorMax: numOrUndef(valorMax),
        valorPico: numOrUndef(valorPico),
        valorTwa: numOrUndef(valorTwa),
        limitePermisible: numOrUndef(lmp),
        notasCampo: notasCampo || undefined,
        datosAgente,
      };

      // Sin conexión: la ficha queda como borrador en este dispositivo, con sus
      // fotos, y sube sola al volver la red (modules/fichas-plantilla/plantilla-offline.ts).
      if (!hayInternet) {
        const guardado = await guardarOfflinePlantilla({
          fichaId,
          rutaAgente: 'dosimetria',
          // Esta pantalla solo guarda el id del agente, no el objeto: el nombre
          // va fijo porque la ficha es siempre del mismo agente.
          agente: { nombre: 'Dosimetría' },
          proyecto,
          endpoint: '/monitoreo/fichas/dosimetria',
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

      const res = await apiFetch<{ fichaId: string }>('/monitoreo/fichas/dosimetria', {
        method: 'POST',
        body: dto,
      });

      setFichaId(res.fichaId);
      await subirFotos(res.fichaId);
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
      }
      // Guardado el borrador, el monitorista va directo a "Borradores": ahí ve
      // la ficha que acaba de llenar, resaltada, sin tener que buscarla.
      if (accion === 'borrador') router.push(urlBorradoresPlantilla(proyectoIdParam, res.fichaId));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar la ficha.'));
    } finally {
      // El mensaje de éxito/error se renderiza arriba del formulario; si el
      // monitorista estaba scrolleado en medio de un formulario largo, el
      // clic en el botón (siempre visible, en el header sticky) no mostraba
      // ningún cambio aparente. Sube la vista para que sea imposible perderlo.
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
      <div className="mx-auto w-full max-w-[2400px]">
        <div className="h-24 rounded-2xl animate-pulse" style={{ background: '#e5e7eb' }} />
      </div>
    );
  }

  if (!proyectoIdParam || !proyecto) {
    return (
      <div className="mx-auto w-full max-w-[2400px]">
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
          <span className="material-symbols-outlined text-base align-middle mr-1">graphic_eq</span>
          Registro de Monitoreo - Dosimetría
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

      {/* `fieldset disabled` deshabilita de forma nativa todos los campos que contiene,
          sin tener que tocar uno por uno los ~80 inputs del formulario. */}
      <fieldset
        disabled={soloLectura}
        className="flex-1 p-4 flex flex-col gap-4 max-w-[2400px] mx-auto w-full min-w-0 m-0 border-0"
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

        {/* Datos del puesto y personal evaluado + Registro fotográfico + EPP auditiva (bloque único, 3 columnas) */}
      <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-8 grid grid-cols-1 lg:grid-cols-3 gap-8 w-full">
        {/* Columna 1: Datos del puesto y personal evaluado */}
        <div className="flex flex-col gap-5">
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Datos del puesto y personal evaluado</h2>
          <Field label="Superintendencia">
            <ComboSap valor={superintendencia} opciones={catalogosSap.superintendencias} sinCoincidenciaTexto="No está en el listado SAP. Puedes dejarlo escrito tal cual." inputCls={inputCls} soloAutocompletado

              placeholder={codSapEvaluado ? 'Se completará desde SAP al sincronizar' : 'Se completa al elegir al colaborador'}

              onChange={setSuperintendencia} />
            <SuperintendenciaSap codSap={codSapEvaluado} superintendencia={superintendencia} />
          </Field>
          {/* Supervisor del área del colaborador (celda J6 del CEN.DS-01.1). Es distinto
              del "Supervisor responsable" del pie de la ficha. */}
          <Field label="Supervisor">
            <ComboSap valor={supervisor} opciones={opcionesCatalogo('cv_supervisor_responsable')} inputCls={inputCls}
              placeholder="Escriba o elija el supervisor" onChange={setSupervisor} />
          </Field>
          <Field label="Puesto de trabajo (Posición SAP)">
            <ComboSap valor={puestoEvaluado} opciones={catalogosSap.puestos} sinCoincidenciaTexto="No está en el listado SAP. Puedes dejarlo escrito tal cual." inputCls={inputCls} soloAutocompletado

              placeholder="Escriba o elija la posición SAP"

              onChange={setPuestoEvaluado} onElegir={elegirPuesto} />
          </Field>
          {/* "¿Opera equipo?" ya no es un check manual: el cliente confirmó que la
              condición es automática — si el monitorista llena el número de equipo,
              el bloque de la derecha pasa a "Estado del equipo línea amarilla o
              pesado"; si lo deja vacío, muestra "Verificación de controles
              implementados". `operaEquipo` es un valor derivado, no un estado propio. */}
          <Field label="Número de equipo">
            <input className={inputCls} value={numeroEquipo} onChange={(e) => setNumeroEquipo(e.target.value)} />
          </Field>
          <Field label="SEG">
            <input className={inputCls} value={seg} onChange={(e) => setSeg(e.target.value)} />
          </Field>
          <Field label="Nombre del colaborador" required>
            <ColaboradorBuscador
              roster={rosterDelPuesto}
              inputCls={inputCls}
              nombre={nombreEvaluado}
              onNombreChange={setNombreEvaluado}
              onSeleccionar={seleccionarColaborador}
              onLimpiar={limpiarColaborador}
            />
          </Field>
          <Field label="Fecha de monitoreo" required>
            <input type="date" className={inputCls} value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} />
          </Field>
          <Field label="Jornada laboral">
            <select className={selectCls} value={jornadaLaboral} onChange={(e) => setJornadaLaboral(e.target.value)}>
              <option value="">Seleccione...</option>
              {opcionesCatalogo('cv_jornada_laboral').map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
          <Field label="Régimen">
            <select className={selectCls} value={regimen} onChange={(e) => setRegimen(e.target.value)}>
              <option value="">Seleccione...</option>
              {opcionesCatalogo('cv_regimen').map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
        </div>

        {/* Columna 2: Registro fotográfico. Las fotos de pre/post calibración se
            piden de nuevo en Información técnica (junto a sus valores numéricos,
            como en el formato real) — se dejan también aquí, no se duplican. */}
        <div className="flex flex-col gap-5">
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Registro fotográfico</h2>
          <Field label="Fotografía 1">
            <ImagePasteInput
              className={fileCls}
              value={fotoRegistro1}
              onChange={(e) => setFotoRegistro1(e.target.files?.[0] ?? null)}
              {...propsFotoGuardada('Fotografía 1')}
            />
          </Field>
          <Field label="Fotografía 2">
            <ImagePasteInput
              className={fileCls}
              value={fotoRegistro2}
              onChange={(e) => setFotoRegistro2(e.target.files?.[0] ?? null)}
              {...propsFotoGuardada('Fotografía 2')}
            />
          </Field>
        </div>

        {/* Columna 3: Descripción de las actividades durante la medición +
            Equipos de protección personal auditiva (mismo orden y agrupación
            que el formato real: ambos bloques comparten esta columna). */}
        <div className="flex flex-col gap-5">
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Descripción de las actividades durante la medición</h2>
          <div className="flex flex-col gap-3">
            {tareas.map((t, idx) => (
              <div key={idx} className="flex flex-col gap-2 border border-[#ccc] rounded-lg p-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Hora inicio">
                    <input
                      type="time"
                      className={timeInputCls}
                      value={t.hora}
                      onChange={(e) => setTareaCampo(idx, 'hora', e.target.value)}
                    />
                  </Field>
                  <Field label="Hora fin">
                    <input
                      type="time"
                      className={timeInputCls}
                      value={t.ubicacion}
                      onChange={(e) => setTareaCampo(idx, 'ubicacion', e.target.value)}
                    />
                  </Field>
                </div>
                <Field label="Descripción">
                  <textarea
                    rows={2}
                    className={textareaCls}
                    value={t.descripcion}
                    onChange={(e) => setTareaCampo(idx, 'descripcion', e.target.value)}
                  />
                </Field>
                <button
                  type="button"
                  onClick={() => removeTarea(idx)}
                  disabled={tareas.length <= 1}
                  className="self-end inline-flex items-center gap-1 text-[12px] text-red-500 hover:text-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <IconTrash size={14} /> Eliminar
                </button>
              </div>
            ))}
          </div>
          <button type="button" onClick={addTarea} className={btnSecondary + ' self-start'}>
            <IconPlus size={16} /> Añadir fila
          </button>

          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded mt-2" style={{ background: '#37474F' }}>Equipos de protección personal auditiva</h2>
          <Field label="Obs.">
            <ComboSap valor={obsEpp} opciones={opcionesCatalogo('dosimetria_obs_epp')} inputCls={inputCls}
              placeholder="Escriba o elija una observación" onChange={setObsEpp} />
          </Field>

          <div className="flex flex-col gap-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Orejeras</h3>
            <Field label="Marca y modelo">
              <ComboSap
                valor={protOrejerasMarca && protOrejerasModelo ? `${protOrejerasMarca} / ${protOrejerasModelo}` : protOrejerasMarca}
                opciones={opcionesCatalogo('dosimetria_orejeras_marca_modelo')}
                inputCls={inputCls}
                placeholder="Escriba o elija marca y modelo"
                onChange={(v) => {
                  const [marca, ...resto] = v.split(' / ');
                  setProtOrejerasMarca(marca ?? '');
                  setProtOrejerasModelo(resto.join(' / '));
                }}
              />
            </Field>
            <Field label="NRR (dB)">
              <input type="number" list="dosimetria-nrr" step="0.1" className={inputCls} value={protOrejerasNrr} onChange={(e) => setProtOrejerasNrr(e.target.value)} />
            </Field>
          </div>

          <div className="flex flex-col gap-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Tapones</h3>
            <Field label="Marca y modelo">
              <ComboSap
                valor={protTaponesMarca && protTaponesModelo ? `${protTaponesMarca} / ${protTaponesModelo}` : protTaponesMarca}
                opciones={opcionesCatalogo('dosimetria_tapones_marca_modelo')}
                inputCls={inputCls}
                placeholder="Escriba o elija marca y modelo"
                onChange={(v) => {
                  const [marca, ...resto] = v.split(' / ');
                  setProtTaponesMarca(marca ?? '');
                  setProtTaponesModelo(resto.join(' / '));
                }}
              />
            </Field>
            <Field label="NRR (dB)">
              <input type="number" list="dosimetria-nrr" step="0.1" className={inputCls} value={protTaponesNrr} onChange={(e) => setProtTaponesNrr(e.target.value)} />
            </Field>
          </div>
        </div>
      </section>

      <datalist id="dosimetria-nrr">{opcionesCatalogo('cv_nrr').map((nrr) => <option key={nrr} value={nrr.replace(',', '.')} />)}</datalist>

      {/* Información técnica */}
      <Section title="Información técnica" subtitle="Puede autocompletar los campos subiendo el PDF de calibración/dosímetro.">
        <div className="flex flex-col lg:flex-row gap-8 lg:gap-0 lg:divide-x lg:divide-[#ccc]">
          <div className="flex flex-col gap-4 lg:pr-8 lg:flex-[2] min-w-0">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Equipo de medición</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-end">
              <Field label="Modelo del dosímetro">
                <input className={inputCls} style={estiloAuto('modeloDosimetro')} value={modeloDosimetro} onChange={(e) => { setModeloDosimetro(e.target.value); marcarManual('modeloDosimetro'); }} />
              </Field>
              <Field label="Número de serie (dosímetro)">
                <input className={inputCls} style={estiloAuto('numeroSerieDosimetro')} value={numeroSerieDosimetro} onChange={(e) => { setNumeroSerieDosimetro(e.target.value); marcarManual('numeroSerieDosimetro'); }} />
              </Field>
            </div>
          </div>

          <div className="flex flex-col gap-4 lg:px-8 lg:flex-[2] min-w-0">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Equipo de calibración</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-end">
              <Field label="Modelo calibrador">
                <ComboSap valor={modeloCalibrador} opciones={opcionesCatalogo('dosimetria_modelo_calibrador')} inputCls={inputCls}
                  placeholder="Escriba o elija el modelo" onChange={setModeloCalibrador} />
              </Field>
              <Field label="Número de serie (calibrador)">
                <ComboSap valor={numeroSerieCalibrador} opciones={opcionesCatalogo('dosimetria_numero_serie_calibrador')} inputCls={inputCls}
                  placeholder="Escriba o elija el número de serie" onChange={setNumeroSerieCalibrador} />
              </Field>
            </div>
          </div>

          <div className="flex flex-col gap-4 lg:px-8 lg:flex-[3] min-w-0">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Configuración de criterios</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 items-end">
              <Field label="Respuesta" required>
                <select className={selectCls} value={respuesta} onChange={(e) => setRespuesta(e.target.value)}>
                  <option value="">Seleccione...</option>
                  <option value="SLOW">SLOW</option>
                  <option value="FAST">FAST</option>
                </select>
              </Field>
              <Field label="Tasa de cambio" required>
                <input className={inputCls} style={estiloAuto('tasaCambio')} value={tasaCambio} onChange={(e) => { setTasaCambio(e.target.value); marcarManual('tasaCambio'); }} />
              </Field>
              <Field label="Ponderación" required>
                <select className={selectCls} value={ponderacion} onChange={(e) => setPonderacion(e.target.value)}>
                  <option value="">Seleccione...</option>
                  <option value="A">A</option>
                  <option value="C">C</option>
                  <option value="Z">Z</option>
                </select>
              </Field>
            </div>
          </div>

          <div className="flex flex-col gap-4 lg:pl-8 lg:flex-[1] min-w-0">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Estrategia de evaluación</h3>
            <div className="grid grid-cols-1 gap-5 items-end">
              <Field label="Periodo de evaluación" required>
                <select className={selectCls} value={periodoEvaluacion} onChange={(e) => setPeriodoEvaluacion(e.target.value)}>
                  <option value="">Seleccione...</option>
                  {opcionesCatalogo('cv_periodo_evaluacion').map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-6 pt-6 border-t border-[#ccc] items-end">
          <Field label="Hora de inicio" required>
            <input type="time" className={inputCls} style={estiloAuto('horaInicio')} value={horaInicio} onChange={(e) => { setHoraInicio(e.target.value); marcarManual('horaInicio'); }} />
          </Field>
          <Field label="Hora de finalización" required>
            <input type="time" className={inputCls} style={estiloAuto('horaFin')} value={horaFin} onChange={(e) => { setHoraFin(e.target.value); marcarManual('horaFin'); }} />
          </Field>
          <Field label="Tiempo total (min)">
            <input className={inputCls} value={tiempoTotal ?? ''} disabled placeholder="Calculado automáticamente" />
          </Field>
          <Field label="Pre calibración dB(A)" required>
            <input type="number" step="0.01" className={inputCls} style={estiloAuto('precalibracionDb')} value={precalibracionDb} onChange={(e) => { setPrecalibracionDb(e.target.value); marcarManual('precalibracionDb'); }} />
          </Field>
          <Field label="Foto de precalibración">
            <ImagePasteInput className={fileCls}
              value={fotoPrecalibracion}
              onChange={(e) => setFotoPrecalibracion(e.target.files?.[0] ?? null)}
              {...propsFotoGuardada('Foto de precalibración')}
            />
          </Field>
          <Field label="Post calibración dB(A)" required>
            <input type="number" step="0.01" className={inputCls} style={estiloAuto('postcalibracionDb')} value={postcalibracionDb} onChange={(e) => { setPostcalibracionDb(e.target.value); marcarManual('postcalibracionDb'); }} />
          </Field>
          <Field label="Foto de post calibración">
            <ImagePasteInput className={fileCls}
              value={fotoPostcalibracion}
              onChange={(e) => setFotoPostcalibracion(e.target.files?.[0] ?? null)}
              {...propsFotoGuardada('Foto de post calibración')}
            />
          </Field>
          <Field label="Estatus de la operación">
            <select className={selectCls} value={estatusOperacion} onChange={(e) => setEstatusOperacion(e.target.value)}>
              <option value="">Seleccione...</option>
              {opcionesCatalogo('cv_estatus_operacion').map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
          <Field label="Estrategia de muestreo" required>
            <select className={selectCls} value={estrategiaMuestreo} onChange={(e) => setEstrategiaMuestreo(e.target.value)}>
              <option value="">Seleccione...</option>
              {opcionesCatalogo('cv_estrategia_muestreo').map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
          <Field label="Límite máximo permisible dB(A)" required>
            <input type="number" step="0.1" className={inputCls} style={estiloAuto('lmp')} value={lmp} onChange={(e) => { setLmp(e.target.value); marcarManual('lmp'); }} />
          </Field>
        </div>

        <div className="grid grid-cols-1 pt-6 border-t border-[#ccc]">
          <Field label="Subir PDF de dosímetro para autocompletar">
            <input
              type="file"
              accept=".pdf"
              className={fileCls}
              disabled={cargandoPdf}
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                if (archivo) void aplicarPdf(archivo);
                e.target.value = '';
              }}
            />
          </Field>
        </div>
        {cargandoPdf && (
          <p className="text-[12px] text-gray-500">Leyendo el PDF y extrayendo los datos...</p>
        )}
        {errorPdf && (
          <p className="text-[12px] text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{errorPdf}</p>
        )}
      </Section>

      {/* Resultados de evaluación */}
      <Section title="Resultados de evaluación">
        {/* Fila 1: Métricas en una fila horizontal */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-5 items-end">
          <Field label="L máx dB(A)">
            <input type="number" step="0.1" className={inputCls} style={estiloAuto('valorMax')} value={valorMax} onChange={(e) => { setValorMax(e.target.value); marcarManual('valorMax'); }} />
          </Field>
          <Field label="L mín dB(A)">
            <input type="number" step="0.1" className={inputCls} value={valorMin} onChange={(e) => setValorMin(e.target.value)} />
          </Field>
          <Field label="L pico dB(C)">
            <input type="number" step="0.1" className={inputCls} style={estiloAuto('valorPico')} value={valorPico} onChange={(e) => { setValorPico(e.target.value); marcarManual('valorPico'); }} />
          </Field>
          <Field label="LpAeqT dB(A)">
            <input type="number" step="0.1" className={inputCls} style={estiloAuto('lpAeqT')} value={lpAeqT} onChange={(e) => { setLpAeqT(e.target.value); marcarManual('lpAeqT'); }} />
          </Field>
          <Field label="DOSIS (%)">
            <input type="number" step="0.1" min="0" className={inputCls} style={estiloAuto('dosisPorcentaje')} value={dosisPorcentaje} onChange={(e) => { setDosisPorcentaje(e.target.value); marcarManual('dosisPorcentaje'); }} />
          </Field>
          <Field label="TWA dB(A)">
            <input type="number" step="0.1" className={inputCls} style={estiloAuto('valorTwa')} value={valorTwa} onChange={(e) => { setValorTwa(e.target.value); marcarManual('valorTwa'); }} />
          </Field>
          <Field label="TWA(12) dB(A)">
            <input type="number" step="0.1" className={inputCls} style={estiloAuto('twa12DbA')} value={twa12DbA} onChange={(e) => { setTwa12DbA(e.target.value); marcarManual('twa12DbA'); }} />
          </Field>
        </div>

        {/* Fila 2: Gráfico histórico. "Descripción de las actividades durante la
            medición" vive ahora en "Datos del puesto y personal evaluado",
            igual que en el formato real (CEN.DS-01.1). */}
        <div className="grid grid-cols-1 pt-6 border-t border-[#ccc]">
          <div className="flex flex-col gap-4 max-w-xl">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Gráfico histórico de ruido en minutos</h3>
            <Field label="Imagen del gráfico">
              <ImagePasteInput
                className={fileCls}
                value={fotoGraficoHistorico}
                onChange={(e) => setFotoGraficoHistorico(e.target.files?.[0] ?? null)}
                {...propsFotoGuardada('Gráfico histórico de ruido')}
              />
            </Field>
          </div>
        </div>

        {/* Fila 3: Fuentes de ruido + actividad/observaciones (izq) | Estado del equipo (der) */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8 pt-6 border-t border-[#ccc]">
          {/* Panel izquierdo */}
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
                <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600 self-center">Fuentes de ruido</h3>
                <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600 self-center">Comentarios y/u observaciones</h3>
                <div className="w-[42px]" />
              </div>
              {fuentesRuido.map((f, idx) => (
                <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-3 items-end">
                  <ComboSap valor={f.fuente} opciones={opcionesCatalogo('dosimetria_fuente_ruido')} inputCls={inputCls}
                    placeholder="Escriba o elija una fuente"
                    onChange={(v) => setFuenteRuidoCampo(idx, 'fuente', v)} />
                  <input className={inputCls} value={f.comentario} onChange={(e) => setFuenteRuidoCampo(idx, 'comentario', e.target.value)} />
                  <button
                    type="button"
                    onClick={() => removeFuenteRuido(idx)}
                    disabled={fuentesRuido.length <= 1}
                    className="h-11 inline-flex items-center justify-center rounded-lg border border-[#ccc] px-3 text-red-500 hover:text-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                    aria-label="Eliminar fila"
                  >
                    <IconTrash size={14} />
                  </button>
                </div>
              ))}
              <button type="button" onClick={addFuenteRuido} className={btnSecondary + ' self-start'}>
                <IconPlus size={16} /> Añadir fila
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <Field label="Actividad de mayor influencia" className="flex flex-col">
                <textarea className={`${textareaCls} min-h-[160px]`} value={actividadMayorInfluencia} onChange={(e) => setActividadMayorInfluencia(e.target.value)} />
              </Field>
              <Field label="Observaciones generales" className="flex flex-col">
                <textarea className={`${textareaCls} min-h-[160px]`} value={zonasTrabajo} onChange={(e) => setZonasTrabajo(e.target.value)} />
              </Field>
            </div>

            <Field label="Fuentes de exposición asociadas" className="flex flex-col">
              <textarea className={`${textareaCls} min-h-[120px]`} value={fuentesExposicionAsociadas} onChange={(e) => setFuentesExposicionAsociadas(e.target.value)} />
            </Field>
          </div>

          {/* Panel derecho: estado del equipo (opera) o controles implementados (no opera) */}
          <BloqueEstadoEquipo
            operaEquipo={operaEquipo}
            filas={estadoEquipo}
            onCampo={setEstadoEquipoCampo}
            onBool={setEstadoEquipoBool}
            opcionesEstadoEquipo={opcionesCatalogo('cv_estado_equipo')}
            opcionesControles={opcionesCatalogo('cv_control_implementado')}
            otros={otrosEstadoEquipo}
            onOtros={setOtrosEstadoEquipo}
            zonas={zonasTrabajoEquipo}
            onZonas={setZonasTrabajoEquipo}
            comentarios={comentariosAdicionalesEquipo}
            onComentarios={setComentariosAdicionalesEquipo}
          />
        </div>

        {/* Último campo del formato real (fila 70, debajo de Zonas de trabajo /
            Comentarios adicionales del panel derecho). */}
        <Field label="Otras fuentes de ruido" className="pt-6 border-t border-[#ccc] max-w-md">
          <input className={inputCls} value={otrasFuentesRuido} onChange={(e) => setOtrasFuentesRuido(e.target.value)} />
        </Field>
      </Section>

      {/* Registro fotográfico — Ambiente de trabajo + Responsables */}
      <Section
        title="Registro fotográfico - Ambiente de trabajo"
        subtitle={`Cantidad de imágenes en registro: ${cantidadImagenes}`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          {photoFields.map((f, idx) => (
            <div key={f.id} className="rounded-xl border border-[#ccc] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-gray-600">Bloque {idx + 1}</span>
                <button
                  type="button"
                  onClick={() => removePhotoField(f.id)}
                  disabled={photoFields.length <= 1}
                  className="inline-flex items-center gap-1 text-[12px] text-red-500 hover:text-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <IconTrash size={14} /> Eliminar
                </button>
              </div>
              <ImagePasteInput className={fileCls}
                value={f.file}
                onChange={(e) => setPhotoFieldFile(f.id, e.target.files?.[0] ?? null)}
                savedUrl={fotosAmbienteGuardadas[idx] ? urlFotoFicha(fotosAmbienteGuardadas[idx].fotoUrl) : null}
                onDeleteSaved={
                  fotosAmbienteGuardadas[idx] ? () => fotosGuardadas.eliminar(fotosAmbienteGuardadas[idx].id) : undefined
                }
                eliminandoSaved={fotosGuardadas.eliminandoId === fotosAmbienteGuardadas[idx]?.id}
              />
              <input
                className={inputCls}
                placeholder="Descripción de la imagen"
                value={f.descripcion}
                onChange={(e) => setPhotoFieldDescripcion(f.id, e.target.value)}
              />
            </div>
          ))}
        </div>
        <button type="button" onClick={addPhotoField} className={btnSecondary + ' self-start'}>
          <IconPlus size={16} /> Añadir más campos
        </button>

        <div className="flex flex-col gap-4 pt-4 border-t border-[#ccc]">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Responsables</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <Field label="Responsable de la evaluación (monitorista)" required>
              {/* Fijo al monitorista de campo que inició la cadena — no editable. */}
              <input className={`${inputCls} bg-gray-100`} value={responsableEvaluacion} disabled title="Se fija automáticamente al monitorista de campo que inició la cadena." />
            </Field>
            <Field label="Supervisor responsable" required>
              <ComboSap valor={supervisorResponsable} opciones={opcionesCatalogo('cv_supervisor_responsable')} inputCls={inputCls}
                placeholder="Escriba o elija el supervisor responsable" onChange={setSupervisorResponsable} />
            </Field>
            <Field label="Responsable de la revisión" required>
              <ComboSap valor={responsableRevision} opciones={opcionesCatalogo('cv_responsable_revision')} inputCls={inputCls}
                placeholder="Escriba o elija el responsable de la revisión" onChange={setResponsableRevision} />
            </Field>
          </div>
        </div>
      </Section>

      </fieldset>
    </div>
  );
}

export default function DosimetriaPlantillaExcelPage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-[2400px] h-24 rounded-2xl animate-pulse" style={{ background: '#e5e7eb' }} />}>
      <DosimetriaPlantillaExcelContent />
    </Suspense>
  );
}
