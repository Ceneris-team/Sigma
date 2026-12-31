'use client';

import { enEspacio } from '@/modules/espacios/useRutaEspacio';

import { programaParam } from '@/lib/programa-activo';
import { useCallback, useEffect, useMemo, useRef, useState, Fragment, Suspense, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { ErroresFichaModal } from '@/components/fichas-plantilla/ErroresFichaModal';
import { urlBorradoresPlantilla } from '@/components/fichas-plantilla/FichasCampoTabs';
import ImagePasteInput from '@/components/fichas-plantilla/ImagePasteInput';
import { useControlesImplementados } from '@/modules/catalogos/useControlesImplementados';
import { useOpcionesCatalogo, CAMPO_RESPONSABLE_REVISION, CAMPO_SUPERVISOR_RESPONSABLE } from '@/modules/catalogos/useOpcionesCatalogo';
import { useCargarBorradorPlantilla } from '@/modules/fichas-plantilla/useCargarBorradorPlantilla';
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
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { CAT_GENERAL, CAT_AGENTE } from '@/modules/catalogos/campos-catalogo';

const HEADER_BG = '#37474F';
const BTN_PRIMARY_BG = 'var(--lg-primary)';
const ACCENT = 'var(--lg-primary)';
const SURFACE_BG = '#f5f5f5';

const inputCls =
  'w-full min-w-0 border border-[#ccc] rounded px-2 h-7 text-xs text-gray-800 outline-none focus:border-project transition-colors duration-200 bg-white placeholder:text-gray-400 disabled:opacity-60 disabled:bg-gray-100 font-[\'Roboto_Condensed\',sans-serif]';
const selectCls = `${inputCls} appearance-none`;
/* Caja del campo de imagen (misma que Dosimetría): borde punteado donde se pega
 * con Ctrl+V, con el botón "Subir imagen" dentro. */
const fileCls =
  'w-full border border-dashed border-[#999] rounded px-2 py-1.5 text-[11px] text-gray-500 bg-white';
const labelCls = 'block text-[10px] font-bold uppercase tracking-wide text-gray-600 mb-1 font-[\'Roboto_Condensed\',sans-serif]';

/* Rejilla gris del formato oficial (celdas #c9c9c9 separadas por 2px de blanco).
 * Se usa en el bloque "Estado del equipo" de Resultados de Evaluación. */
const GRID_BOX = 'bg-[#ccc] p-[2px]';
const CELL = 'bg-white flex items-center justify-center text-center px-2 py-2 min-w-0';
const CELL_LABEL = "text-[11px] font-bold uppercase leading-tight text-gray-900 font-['Roboto_Condensed',sans-serif]";
const gridInputCls =
  "w-full min-w-0 h-7 border border-[#b0b0b0] rounded-[2px] bg-white px-2 text-[12px] text-gray-800 outline-none focus:border-project focus:ring-2 focus:ring-project/20 transition-colors placeholder:text-gray-400 font-['Roboto_Condensed',sans-serif]";
const gridSelectCls = `${gridInputCls} appearance-none`;
const pillCls =
  "px-4 py-1 rounded-full border-2 border-gray-900 bg-white text-[10px] font-bold uppercase tracking-wide text-gray-900 text-center leading-tight font-['Roboto_Condensed',sans-serif]";
const checkBoxCls =
  'appearance-none w-5 h-5 rounded-[4px] border-2 border-gray-900 bg-white cursor-pointer checked:bg-project checked:border-project transition-colors';

/* Rejilla gris de "Resultados de Evaluación" tal como está en el formato oficial:
 * cabeceras en gris claro, cuerpo en gris medio y los controles como recuadros
 * blancos dentro de la celda (no la etiqueta-sobre-input del resto de la ficha). */
const RES_HEAD =
  "flex items-center justify-center border border-[#8c8c8c] bg-[#d4d4d4] px-2 py-2 min-h-[46px] text-center text-[11px] font-bold leading-tight text-gray-900 font-['Roboto_Condensed',sans-serif]";
const RES_SUBHEAD = `${RES_HEAD} min-h-[30px]`;
const RES_BODY = 'flex items-center justify-center border border-[#8c8c8c] bg-[#b8b8b8] px-2 py-2 min-w-0';
const RES_BAND =
  "flex items-center justify-center border border-[#8c8c8c] bg-[#c4c4c4] px-3 py-1.5 text-center text-[12px] font-bold uppercase tracking-wide text-gray-900 font-['Roboto_Condensed',sans-serif]";
const resInputCls =
  "w-full min-w-0 h-7 border border-[#8c8c8c] rounded-[2px] bg-white px-2 text-center text-[12px] text-gray-800 outline-none focus:border-project focus:ring-2 focus:ring-project/20 transition-colors placeholder:text-gray-400 disabled:bg-white disabled:text-gray-700 font-['Roboto_Condensed',sans-serif]";
const resTextareaCls =
  "w-full min-w-0 h-full min-h-[64px] border border-[#8c8c8c] rounded-[2px] bg-white px-2 py-1 text-[12px] text-gray-800 outline-none focus:border-project focus:ring-2 focus:ring-project/20 transition-colors resize-none font-['Roboto_Condensed',sans-serif]";
const resMiniBtnCls =
  'flex items-center gap-1 px-2.5 h-6 rounded border border-[#8c8c8c] bg-white text-[10px] font-bold text-gray-600 hover:bg-gray-50 disabled:opacity-40';

const JORNADA_OPTS = ['8 Horas', '12 Horas'];
const REGIMEN_OPTS = ['14x7', '10x10', '5x2', '4x3', 'Otro'];
const TIPO_PROTECTOR_OPTS = ['Descartable', 'Silicona de Media Cara', 'Full Face', 'No Aplica'];
const MARCA_MODELO_PROTECTOR_OPTS = [
  '3M / 8511', '3M / 8576', '3M / 8577', '3M / 7502', '3M / 6300', '3M / 6800', 'No Aplica',
];
const FILTROS_USADOS_OPTS = [
  '3M / 6003', '3M / 6003 con 3M / 7093', '3M / 2097', '3M / 7093',
  '3M / 6003 con paños retenedores de partículas', '3M / 2078', 'No Aplica',
];
/* ── Información técnica de Blackline ─────────────────────────────────────
 * El equipo Blackline es de LECTURA DIRECTA: no hay bomba, calibrador,
 * ciclón, medio de muestreo ni tasa de flujo (y por lo tanto tampoco volumen
 * de aire). De ese bloque solo quedan el equipo (modelo + número de serie),
 * la metodología, la estrategia de evaluación y el límite de exposición, que
 * aquí se expresa como TWA en ppm y no como L.E.O. en mg/m3.
 */
/** Modelos de detector Blackline en uso. Va como datalist, no como select
 *  cerrado: si llega un modelo nuevo, el monitorista lo escribe. */
const MODELO_BLACKLINE_OPTS = ['G7C-NA2'];
/** La metodología de un equipo de lectura directa es siempre esta; queda
 *  editable por si el cliente la precisa en algún monitoreo puntual. */
const METODOLOGIA_BLACKLINE = 'Lectura Directa';
/** El TWA de VOC no es un número único: depende del analito reportado. */
const TWA_BLACKLINE_EJEMPLO = 'Según analito.';
const PERIODO_EVALUACION_OPTS = ['Tiempo Completo', 'Tiempo Parcial'];
const ESTATUS_OPERACION_OPTS = ['Capacidad Total', 'Capacidad Parcial', 'Mantenimiento', 'Parada', 'Construcción'];
const ESTRATEGIA_MUESTREO_OPTS = ['Típica', 'Peor de los casos', 'Queja', 'Conformidad'];
/** 4 filas fijas de "Verificación de Controles Implementados" — el formato
 *  real de Blackline no tiene "Número de Equipo" en la sección A, así que a
 *  diferencia de Gases VOC (con bomba) nunca alterna a "Estado del Equipo". */
const CONTROL_ETIQUETAS = ['Control 1', 'Control 2', 'Control 3', 'Control 4'];
const DETALLES_ADICIONALES_OPTS = ['Verificado visualmente por Monitorista', 'Indicado por el Operador'];
/** Nombre del agente en `agentes_monitoreo` (migración 0063). Blackline es
 *  el mismo analito que COV pero con equipo de lectura directa, y el cliente
 *  lo reporta por separado: agente propio, no un alias de COV. */
const NOMBRE_AGENTE_VOC_BLACKLINE = 'Gases VOC Blackline';

interface ProyectoExcel { id: string; codigo: string | null; nombre: string; }
interface AgenteApi { id: string; nombre: string; }
/* Lectura directa: no hay cassette ni filtro, así que la fila de muestreo es
 * solo horario + qué hizo el colaborador y dónde. */
interface MuestreoRow { horaInicio: string; horaFin: string; descripcionActividades: string; observaciones: string; }
interface EstadoEquipoFila { campo: string; bueno: boolean; deficiente: boolean; detalles: string; }
/** Fila de "Resultados de Monitoreo de Gases (VOC)": el Blackline entrega la
 *  concentración máxima, mínima y promedio del analito más la gráfica de la
 *  jornada, que el monitorista pega como captura desde el software del equipo. */
interface ResultadoVocRow {
  agente: string; max: string; min: string; avg: string;
  grafica: File | null; graficaPreview: string | null;
}
interface FotoDinamica { id: string; file: File | null; previewUrl: string | null; descripcion: string; }

/** `fotoNombre` de los campos fijos (ver `subirFotos`) — el resto son del
 *  bloque dinámico "ambiente de trabajo". */
const NOMBRES_FOTO_FIJOS = new Set([
  'Fotografía 1',
  'Fotografía 2',
]);
/** Prefijo de `fotoNombre` de las gráficas del bloque VOC (una por analito). */
const NOMBRE_FOTO_GRAFICA = 'Gráfica VOC';
const nombreFotoGrafica = (idx: number) => `${NOMBRE_FOTO_GRAFICA} ${idx + 1}`;

function nuevaFotoDinamica(): FotoDinamica {
  return { id: crypto.randomUUID(), file: null, previewUrl: null, descripcion: '' };
}

const MUESTREO_VACIO: MuestreoRow = { horaInicio: '', horaFin: '', descripcionActividades: '', observaciones: '' };
/** El Blackline se calibra con isobutileno, así que ese es el analito por
 *  defecto de la tabla de resultados (editable: puede reportarse otro). */
const RESULTADO_VOC_VACIO: ResultadoVocRow = { agente: 'Isobutileno', max: '', min: '', avg: '', grafica: null, graficaPreview: null };
const ESTADO_EQUIPO_VACIO: EstadoEquipoFila[] = CONTROL_ETIQUETAS.map(() => ({ campo: '', bueno: false, deficiente: false, detalles: '' }));

function fechaHoyLocal(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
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

function Field({ label, required, className, children }: { label: ReactNode; required?: boolean; className?: string; children: ReactNode }) {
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

/* ── Celdas tipo tabla ────────────────────────────────────────────────────
 * "Información Técnica" del formato oficial de VOC no se ve como el resto del
 * formulario (etiqueta chica sobre el input): es una rejilla de celdas grises
 * con borde, encabezado centrado arriba y el control debajo. Estos helpers
 * reproducen ese look sin tocar el `Field` que usan las demás secciones.
 */
const celdaHeadCls =
  'flex items-center justify-center border border-[#ccc] bg-[#e4e4e4] px-2 py-2 text-center text-[10px] font-bold uppercase leading-tight tracking-wide text-gray-700';
const celdaBodyCls =
  'flex flex-1 items-center justify-center border border-t-0 border-[#ccc] bg-[#e4e4e4] px-3 py-3';

/** Celda de tabla: encabezado gris arriba, control centrado debajo. */
function Celda({ label, className, children }: { label: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={`flex flex-col ${className ?? ''}`}>
      <div className={celdaHeadCls}>{label}</div>
      <div className={celdaBodyCls}>{children}</div>
    </div>
  );
}

/** Encabezado gris que agrupa varias celdas (sin control propio). */
function CeldaTitulo({ label, className }: { label: ReactNode; className?: string }) {
  return <div className={`${celdaHeadCls} ${className ?? ''}`}>{label}</div>;
}

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider" style={{ background: HEADER_BG }}>
      {title}
    </div>
  );
}


function CondicionesAmbientalesModal({
  open, onClose, onSave,
  valores, setValores,
}: {
  open: boolean; onClose: () => void; onSave: () => void;
  valores: { fecha: string; temperatura: string; presion: string; humedad: string; clima: string; supervisor: string };
  setValores: (v: { fecha: string; temperatura: string; presion: string; humedad: string; clima: string; supervisor: string }) => void;
}) {
  if (!open) return null;
  const set = (k: string, v: string) => setValores({ ...valores, [k]: v });
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center animate-[fadeIn_200ms_ease-out]" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div
        className="relative bg-white rounded-lg shadow-2xl w-full max-w-md animate-[scaleIn_200ms_ease-out]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="py-2.5 px-4 text-center text-white text-sm font-bold uppercase rounded-t-lg" style={{ background: HEADER_BG }}>
          Condiciones Ambientales
        </div>
        <div className="p-5 flex flex-col gap-3">
          <Field label="Fecha de Registro">
            <input type="date" className={inputCls} value={valores.fecha} onChange={(e) => set('fecha', e.target.value)} />
          </Field>
          <Field label="Temperatura">
            <div className="flex items-center gap-1">
              <input type="number" step="0.1" className={inputCls} value={valores.temperatura} onChange={(e) => set('temperatura', e.target.value)} />
              <span className="text-xs font-bold" style={{ color: ACCENT }}>°C</span>
            </div>
          </Field>
          <Field label="Presión">
            <input type="number" step="0.1" className={inputCls} value={valores.presion} onChange={(e) => set('presion', e.target.value)} />
          </Field>
          <Field label="Humedad">
            <input type="number" step="0.1" className={inputCls} value={valores.humedad} onChange={(e) => set('humedad', e.target.value)} />
          </Field>
          <Field label="Clima">
            <input className={inputCls} value={valores.clima} onChange={(e) => set('clima', e.target.value)} />
          </Field>
          <Field label="Supervisor">
            <input className={inputCls} value={valores.supervisor} onChange={(e) => set('supervisor', e.target.value)} />
          </Field>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button type="button" onClick={onSave}
              className="px-5 h-8 rounded text-xs font-bold text-white transition-transform duration-150 hover:scale-[1.02]"
              style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
              GUARDAR
            </button>
            <button type="button" onClick={onClose}
              className="px-5 h-8 rounded text-xs font-bold text-white transition-transform duration-150 hover:scale-[1.02] bg-gray-500 hover:bg-gray-600">
              CANCELAR
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function GasesVocBlacklinePlantillaExcelContent() {
  // Opciones administrables desde /catalogos. El segundo argumento
  // es la lista que esta pantalla traía fija: se sigue usando mientras el
  // catálogo esté vacío o la petición falle (offline), así el desplegable
  // nunca se queda sin opciones.
  const optsJornada = useOpcionesCatalogo(CAT_GENERAL.JORNADA_LABORAL, JORNADA_OPTS);
  const optsRegimen = useOpcionesCatalogo(CAT_GENERAL.REGIMEN, REGIMEN_OPTS);
  const optsTipoProtector = useOpcionesCatalogo(CAT_GENERAL.PROTECTOR_TIPO, TIPO_PROTECTOR_OPTS);
  const optsMarcaProtector = useOpcionesCatalogo(CAT_GENERAL.PROTECTOR_MARCA_MODELO, MARCA_MODELO_PROTECTOR_OPTS);
  const optsFiltros = useOpcionesCatalogo(CAT_GENERAL.FILTROS_USADOS, FILTROS_USADOS_OPTS);
  const optsPeriodo = useOpcionesCatalogo(CAT_GENERAL.PERIODO_EVALUACION, PERIODO_EVALUACION_OPTS);
  const optsEstatus = useOpcionesCatalogo(CAT_GENERAL.ESTATUS_OPERACION, ESTATUS_OPERACION_OPTS);
  const optsEstrategia = useOpcionesCatalogo(CAT_GENERAL.ESTRATEGIA_MUESTREO, ESTRATEGIA_MUESTREO_OPTS);
  const optsDetalles = useOpcionesCatalogo(CAT_GENERAL.DETALLES_ADICIONALES, DETALLES_ADICIONALES_OPTS);
  const optsModeloBlackline = useOpcionesCatalogo(CAT_AGENTE.GASES_VOC_BLACKLINE_MODELO, MODELO_BLACKLINE_OPTS);

  const router = useRouter();
  const searchParams = useSearchParams();
  const { online: hayInternet } = useEstadoConexion();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyectoId') ?? '';
  // Condiciones ambientales tomadas en el paso previo a esta ficha (ver
  // components/fichas-plantilla/CondicionesAmbientalesModal.tsx): llegan por query
  // string y solo sirven como valor inicial — el monitorista puede corregirlas
  // aquí y, al reabrir un borrador, lo guardado manda sobre ellas.
  const caFecha = searchParams.get('caFecha') ?? '';
  const caSupervisorCeneris = searchParams.get('caSupervisorCeneris') ?? '';

  // Modo revisión de gabinete: la misma pantalla del monitorista, en solo
  // lectura hasta que el revisor pulse EDITAR.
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

  const [proyecto, setProyecto] = useState<ProyectoExcel | null>(null);
  const [agentes, setAgentes] = useState<AgenteApi[]>([]);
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
  // el botón del siguiente paso. Al aceptar, vuelve a la lista de Cadenas.
  const [modalResultado, setModalResultado] = useState<{ titulo: string; mensaje: string } | null>(null);
  const fotosGuardadas = useFotosGuardadas(fichaId);

  const [roster, setRoster] = useState<RosterPersonalExcel[]>([]);
  const [personalId, setPersonalId] = useState('');
  const [superintendencia, setSuperintendencia] = useState('');
  const [codSapEvaluado, setCodSapEvaluado] = useState('');
  // Supervisor del área del colaborador: independiente del "Supervisor de
  // Ceneris"/"Supervisor Responsable" (mismo catálogo, ver más abajo) — este
  // campo queda vacío para que el monitorista lo escriba a mano.
  const [supervisor, setSupervisor] = useState('');
  // El formato real de Blackline no tiene "Número de Equipo" en la sección A:
  // a diferencia de Gases VOC (con bomba), no hay toggle a "Estado del
  // Equipo" — siempre muestra "Verificación de Controles Implementados".
  const controlesImplementados = useControlesImplementados();
  const [seg, setSeg] = useState('');
  const [nombreColaborador, setNombreColaborador] = useState('');
  const [dniColaborador, setDniColaborador] = useState('');
  const [puestoEvaluado, setPuestoEvaluado] = useState('');
  const [fechaCampo, setFechaCampo] = useState(() => caFecha || fechaHoyLocal());
  const [jornadaLaboral, setJornadaLaboral] = useState('');
  const [regimen, setRegimen] = useState('');
  const [regimenOtro, setRegimenOtro] = useState('');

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
      setNombreColaborador('');
      setPersonalId('');
      setDniColaborador('');
      setCodSapEvaluado('');
      setSuperintendencia('');
    }
  }, [roster, personalId]);

  // Puesto y superintendencia son espejo de solo lectura del colaborador: se
  // sueltan con él para no dejar el puesto de una persona junto al nombre de otra.
  const limpiarColaborador = useCallback(() => { setPersonalId(''); setDniColaborador(''); setCodSapEvaluado(''); setPuestoEvaluado(''); setSuperintendencia(''); }, []);
  const seleccionarColaborador = useCallback((p: RosterPersonalExcel) => {
    setNombreColaborador(`${p.apellidos} ${p.nombres}`.trim());
    setDniColaborador(p.dni); setPuestoEvaluado(p.cargo ?? ''); setPersonalId(p.id);
    setCodSapEvaluado(p.codSap ?? '');
    // Superintendencia del listado SAP: viaja con el roster, sin llamada de
    // red, para que se autocomplete igual con o sin internet.
    setSuperintendencia(p.superintendencia ?? '');
  }, []);

  const [fotoRegistro1, setFotoRegistro1] = useState<File | null>(null);
  const [fotoRegistro2, setFotoRegistro2] = useState<File | null>(null);
  const [fotoPreview1, setFotoPreview1] = useState<string | null>(null);
  const [fotoPreview2, setFotoPreview2] = useState<string | null>(null);

  const [temperatura, setTemperatura] = useState(() => searchParams.get('caTemperatura') ?? '');
  const [presion, setPresion] = useState(() => searchParams.get('caPresion') ?? '');
  const [humedad, setHumedad] = useState(() => searchParams.get('caHumedad') ?? '');
  const [clima, setClima] = useState(() => searchParams.get('caClima') ?? '');

  const [tipoProtector, setTipoProtector] = useState('');
  const [marcaModeloProtector, setMarcaModeloProtector] = useState('');
  const [filtrosUsados, setFiltrosUsados] = useState('');

  const [modalAbierto, setModalAbierto] = useState(false);
  // Arranca con lo capturado en el paso previo para que reabrir el modal no
  // muestre campos vacíos sobre datos que la ficha ya tiene.
  const [modalValores, setModalValores] = useState(() => ({
    fecha: caFecha || fechaHoyLocal(),
    temperatura: searchParams.get('caTemperatura') ?? '',
    presion: searchParams.get('caPresion') ?? '',
    humedad: searchParams.get('caHumedad') ?? '',
    clima: searchParams.get('caClima') ?? '',
    supervisor: caSupervisorCeneris,
  }));
  const guardarModal = () => {
    setTemperatura(modalValores.temperatura);
    setPresion(modalValores.presion);
    setHumedad(modalValores.humedad);
    setClima(modalValores.clima);
    setModalAbierto(false);
  };

  // "Información Técnica" arranca vacía salvo la metodología, que en un equipo
  // de lectura directa no es una decisión de campo.
  const [modeloEquipo, setModeloEquipo] = useState('');
  const [numeroSerieEquipo, setNumeroSerieEquipo] = useState('');
  const [metodologiaMuestreo, setMetodologiaMuestreo] = useState(METODOLOGIA_BLACKLINE);
  const [twa, setTwa] = useState('');
  const [periodoEvaluacion, setPeriodoEvaluacion] = useState('');
  const [estatusOperacion, setEstatusOperacion] = useState('');
  const [estrategiaMuestreo, setEstrategiaMuestreo] = useState('');

  const [muestreo, setMuestreo] = useState<MuestreoRow[]>([{ ...MUESTREO_VACIO }]);
  const setMuestreoCampo = (idx: number, key: keyof MuestreoRow, value: string) =>
    setMuestreo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  const addMuestreo = () => setMuestreo((prev) => [...prev, { ...MUESTREO_VACIO }]);
  const removeMuestreo = (idx: number) => setMuestreo((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));

  const tiempoTotalMinCalc = useMemo(() => {
    const total = muestreo.reduce((acc, m) => acc + (calcularTiempoTotalMin(m.horaInicio, m.horaFin) ?? 0), 0);
    return total > 0 ? total : null;
  }, [muestreo]);
  // Sin bomba no hay tasa de flujo, y sin tasa de flujo no hay volumen de aire
  // muestreado: en lectura directa el resultado es la concentración leída por
  // el equipo, por eso ese campo no existe en esta ficha.

  // A diferencia de Gases VOC (con bomba), el formato real de Blackline no
  // trae "Actividad de Mayor Influencia" ni "Fuente de Exposición Asociada"
  // al pie de Resultados de Evaluación — salta directo a "RESULTADOS DE
  // MONITOREO DE GASES (VOC)".
  const [fuentesExposicion, setFuentesExposicion] = useState('');

  const [resultadosVoc, setResultadosVoc] = useState<ResultadoVocRow[]>([{ ...RESULTADO_VOC_VACIO }]);
  const setResultadoVocCampo = (idx: number, key: 'agente' | 'max' | 'min' | 'avg', value: string) =>
    setResultadosVoc((prev) => prev.map((r, i) => (i === idx ? { ...r, [key]: value } : r)));
  const setResultadoVocGrafica = (idx: number, file: File | null) =>
    setResultadosVoc((prev) => prev.map((r, i) => {
      if (i !== idx) return r;
      if (r.graficaPreview) URL.revokeObjectURL(r.graficaPreview);
      return { ...r, grafica: file, graficaPreview: file ? URL.createObjectURL(file) : null };
    }));
  const addResultadoVoc = () => setResultadosVoc((prev) => [...prev, { ...RESULTADO_VOC_VACIO, agente: '' }]);
  const removeResultadoVoc = (idx: number) => setResultadosVoc((prev) => {
    if (prev.length <= 1) return prev;
    const target = prev[idx];
    if (target?.graficaPreview) URL.revokeObjectURL(target.graficaPreview);
    return prev.filter((_, i) => i !== idx);
  });

  const [estadoEquipo, setEstadoEquipo] = useState<EstadoEquipoFila[]>(ESTADO_EQUIPO_VACIO);
  const setEstadoEquipoCampo = (idx: number, key: keyof EstadoEquipoFila, value: string | boolean) =>
    setEstadoEquipo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  const [otrosEquipo, setOtrosEquipo] = useState('');
  const [zonasTrabajo, setZonasTrabajo] = useState('');
  const [comentariosAdicionales, setComentariosAdicionales] = useState('');

  const [photoFields, setPhotoFields] = useState<FotoDinamica[]>(() => [nuevaFotoDinamica(), nuevaFotoDinamica(), nuevaFotoDinamica(), nuevaFotoDinamica()]);
  const cantidadImagenes = useMemo(() => photoFields.filter((f) => f.file).length, [photoFields]);
  const fotosAmbienteGuardadas = useMemo(
    () => fotosGuardadas.fotos.filter(
      (f) => !NOMBRES_FOTO_FIJOS.has(f.fotoNombre ?? '') && !(f.fotoNombre ?? '').startsWith(NOMBRE_FOTO_GRAFICA),
    ),
    [fotosGuardadas.fotos],
  );
  const savedUrlPara = (nombre: string): string | null => {
    const foto = fotosGuardadas.porNombre(nombre);
    return foto ? urlFotoFicha(foto.fotoUrl) : null;
  };
  /** Props de `ImagePasteInput` para un campo fijo, a partir de su `fotoNombre`.
   *  Mismo helper que Dosimetría: el propio campo muestra la foto ya guardada y
   *  su botón de borrar, en vez de que la pantalla dibuje un recuadro aparte. */
  const propsFotoGuardada = (nombre: string) => {
    const foto = fotosGuardadas.porNombre(nombre);
    return {
      savedUrl: foto ? urlFotoFicha(foto.fotoUrl) : null,
      onDeleteSaved: foto ? () => fotosGuardadas.eliminar(foto.id) : undefined,
      eliminandoSaved: fotosGuardadas.eliminandoId === foto?.id,
    };
  };

  const addPhotoField = () => setPhotoFields((prev) => [...prev, nuevaFotoDinamica()]);
  const removePhotoField = (id: string) => setPhotoFields((prev) => {
    if (prev.length <= 1) return prev;
    const target = prev.find((f) => f.id === id);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    return prev.filter((f) => f.id !== id);
  });
  const setPhotoFieldFile = (id: string, file: File | null) =>
    setPhotoFields((prev) => prev.map((f) => {
      if (f.id !== id) return f;
      if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      return { ...f, file, previewUrl: file ? URL.createObjectURL(file) : null };
    }));
  const setPhotoFieldDescripcion = (id: string, descripcion: string) =>
    setPhotoFields((prev) => prev.map((f) => (f.id === id ? { ...f, descripcion } : f)));

  // "Responsable de la Evaluación" ya no se escribe a mano: es siempre el
  // monitorista de campo que INICIÓ la cadena, fijo para siempre (pedido del
  // cliente 2026-08-11) — ya no un default hardcodeado. Para una ficha nueva
  // es quien la está llenando ahora mismo; para una existente, `useCargarBorrador`
  // la pisa con `creadoPorNombre`.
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
  // (CAMPO_SUPERVISOR_RESPONSABLE).
  const [supervisorResponsable, setSupervisorResponsable] = useState(() => caSupervisorCeneris);
  // Administrador de Contrato: es donde se estampa su firma en el PDF, así que
  // sin este campo la cadena sale con la etiqueta y el valor en blanco.
  const [responsableRevision, setResponsableRevision] = useState('');
  const responsablesRevision = useOpcionesCatalogo(CAMPO_RESPONSABLE_REVISION);
  const supervisoresResponsables = useOpcionesCatalogo(CAMPO_SUPERVISOR_RESPONSABLE);

  const [seccionesVisibles, setSeccionesVisibles] = useState<boolean[]>([false, false, false, false, false]);

  useEffect(() => {
    const timers = seccionesVisibles.map((_, i) =>
      setTimeout(() => setSeccionesVisibles((prev) => { const n = [...prev]; n[i] = true; return n; }), 80 * (i + 1))
    );
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let activo = true;
    if (!proyectoIdParam) return;
    void (async () => {
      try {
        const [proyectos, agentesData, personalProyecto] = await Promise.all([
          plantillaFetchCache<ProyectoExcel[]>(`/monitoreo/proyectos?programa=${programaParam()}`),
          plantillaFetchCache<AgenteApi[]>('/monitoreo/agentes'),
          plantillaFetchCache<RosterPersonalExcel[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
        ]);
        if (!activo) return;
        setProyecto(proyectos.find((p) => p.id === proyectoIdParam) ?? null);
        setAgentes(agentesData);
        setRoster(personalProyecto);
      } catch (e) {
        if (activo) setError(getErrorMessage(e, 'No se pudo cargar el contexto del formulario.'));
      } finally {
        if (activo) setCargando(false);
      }
    })();
    return () => { activo = false; };
  }, [proyectoIdParam]);

  // Edición de borrador: rehidrata el formulario y fija `fichaId` para actualizar en vez de duplicar.
  useCargarBorradorPlantilla((f) => {
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    const num = (v: unknown): string => (v == null || v === '' ? '' : String(v));
    const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
    const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
    const d = (f.datosAgente ?? {}) as Record<string, unknown>;

    setFichaId(f.id);
    setEstadoActual(typeof f.estado === 'string' ? f.estado : null);
    if (typeof f.fechaCampo === 'string' && f.fechaCampo) setFechaCampo(f.fechaCampo);
    setPersonalId(str(f.personalId));
    setDniColaborador(str(f.dniEvaluado));
    setNombreColaborador(str(f.nombreEvaluado));
    setPuestoEvaluado(str(f.puestoEvaluado));

    setSuperintendencia(str(d.superintendencia));
    setSupervisor(str(d.supervisor));
    setSeg(str(d.seg));
    setJornadaLaboral(str(d.jornadaLaboral));
    const regimenGuardado = str(d.regimen);
    if (regimenGuardado && !REGIMEN_OPTS.slice(0, -1).includes(regimenGuardado)) {
      setRegimen('Otro');
      setRegimenOtro(regimenGuardado);
    } else {
      setRegimen(regimenGuardado);
    }

    const condiciones = obj(d.condicionesAmbientales);
    setTemperatura(num(condiciones.temperatura));
    setPresion(num(condiciones.presion));
    setHumedad(num(condiciones.humedad));
    setClima(str(condiciones.clima));

    const protector = obj(d.protectorRespiratorio);
    setTipoProtector(str(protector.tipo));
    setMarcaModeloProtector(str(protector.marcaModelo));
    setFiltrosUsados(str(protector.filtrosUsados));

    const infoTecnica = obj(d.informacionTecnica);
    setModeloEquipo(str(infoTecnica.modeloEquipo));
    setNumeroSerieEquipo(str(infoTecnica.numeroSerieEquipo));
    // Si el borrador es previo a que existiera el campo, se conserva el valor
    // por defecto en vez de dejar la metodología en blanco.
    if (infoTecnica.metodologiaMuestreo) setMetodologiaMuestreo(str(infoTecnica.metodologiaMuestreo));
    setPeriodoEvaluacion(str(infoTecnica.periodoEvaluacion));
    setEstatusOperacion(str(infoTecnica.estatusOperacion));
    setEstrategiaMuestreo(str(infoTecnica.estrategiaMuestreo));
    setTwa(str(infoTecnica.twa));

    const resultados = obj(d.resultadosEvaluacion);
    const muestreoArr = arr(resultados.muestreo) as MuestreoRow[];
    if (muestreoArr.length) setMuestreo(muestreoArr);
    setFuentesExposicion(str(resultados.fuentesExposicion));
    const monitoreoGases = arr(resultados.monitoreoGases) as Record<string, unknown>[];
    if (monitoreoGases.length) {
      setResultadosVoc(monitoreoGases.map((r) => ({
        agente: str(r.agente), max: num(r.max), min: num(r.min), avg: num(r.avg),
        grafica: null, graficaPreview: null,
      })));
    }
    const estadoEquipoArr = arr(resultados.estadoEquipo) as EstadoEquipoFila[];
    if (estadoEquipoArr.length) setEstadoEquipo(estadoEquipoArr);
    setOtrosEquipo(str(resultados.otrosEquipo));
    setZonasTrabajo(str(resultados.zonasTrabajo));
    setComentariosAdicionales(str(resultados.comentariosAdicionales));

    setResponsableEvaluacion(str(f.creadoPorNombre) || str(d.responsableEvaluacion));
    setSupervisorResponsable(str(d.supervisorResponsable));
    setResponsableRevision(str(d.responsableRevision));
  });

  const volver = () => router.push(enEspacio(`/cadenas${proyectoIdParam ? `?proyectoId=${proyectoIdParam}` : ''}`));

  // Inventario único de las fotos del formulario. Lo consumen los dos caminos
  // de guardado —la subida directa y la cola offline— para que una ficha
  // sincronizada después traiga exactamente las mismas etiquetas que una
  // guardada con red.
  //
  // `fotoNombre` identifica de qué campo salió cada foto: sin esa etiqueta no
  // hay forma de saber cuál es cuál al reabrir el borrador ni de exportarlas a
  // su ancla correcta.
  const fotosDelFormulario = (): FotoDelFormularioPlantilla[] => [
    { file: fotoRegistro1, nombre: 'Fotografía 1', limpiar: () => handleFotoRegistro(1, null) },
    { file: fotoRegistro2, nombre: 'Fotografía 2', limpiar: () => handleFotoRegistro(2, null) },
    ...resultadosVoc.map((r, idx) => ({
      file: r.grafica,
      nombre: nombreFotoGrafica(idx),
      limpiar: () => setResultadoVocGrafica(idx, null),
    })),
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
    if (!proyecto) { setError('Falta el proyecto. Vuelva a seleccionarlo.'); return; }
    const agente = agentes.find((a) => a.nombre === NOMBRE_AGENTE_VOC_BLACKLINE);
    if (!agente) { setError('No se encontró el agente "Gases VOC Blackline". Vuelva a intentarlo.'); return; }
    setError(null); setExito(null); setGuardando(accion);
    try {
      const primeraMuestra = muestreo[0];
      const datosAgente = {
        superintendencia, supervisor, seg, jornadaLaboral,
        regimen: regimen === 'Otro' ? regimenOtro : regimen,
        condicionesAmbientales: { temperatura: numOrUndef(temperatura), presion: numOrUndef(presion), humedad: numOrUndef(humedad), clima },
        protectorRespiratorio: { tipo: tipoProtector, marcaModelo: marcaModeloProtector, filtrosUsados },
        informacionTecnica: {
          modeloEquipo, numeroSerieEquipo, metodologiaMuestreo,
          periodoEvaluacion, estatusOperacion, estrategiaMuestreo, twa,
        },
        resultadosEvaluacion: {
          muestreo: muestreo.filter((m) => m.horaInicio.trim() || m.descripcionActividades.trim() || m.observaciones.trim())
            .map((m) => ({ ...m, tiempoTotalMin: calcularTiempoTotalMin(m.horaInicio, m.horaFin) })),
          fuentesExposicion,
          tiempoTotalMin: tiempoTotalMinCalc ?? undefined,
          // Resultados del equipo de lectura directa: un analito por fila, con
          // su máximo/mínimo/promedio en ppm. La gráfica va como foto de la
          // ficha (`Gráfica VOC n`), igual que el registro fotográfico.
          monitoreoGases: resultadosVoc
            .filter((r) => r.agente.trim() || r.max.trim() || r.min.trim() || r.avg.trim())
            .map((r) => ({ agente: r.agente, max: numOrUndef(r.max), min: numOrUndef(r.min), avg: numOrUndef(r.avg) })),
          estadoEquipo, otrosEquipo, zonasTrabajo, comentariosAdicionales,
        },
        responsableEvaluacion, supervisorResponsable, responsableRevision,
        cantidadImagenesRegistro: cantidadImagenes,
      };
      const dto = {
        fichaId: fichaId || undefined,
        accion, proyectoId: proyecto.id, personalId: personalId || undefined, agenteId: agente.id,
        fechaCampo, horaInicio: primeraMuestra?.horaInicio ?? '', horaFin: primeraMuestra?.horaFin ?? '',
        dniEvaluado: dniColaborador || undefined, nombreEvaluado: nombreColaborador || undefined,
        puestoEvaluado: puestoEvaluado || undefined,
        datosAgente,
      };
      // `GuardarFichaPolvoDto` es genérico (equipo como texto libre en `datosAgente`,
      // sin FK), y es el mismo endpoint que ya usan arsénico, plomo, metales pesados
      // y neblina ácida. No se crea uno dedicado idéntico solo para VOC.
      // Sin conexión: la ficha queda como borrador en este dispositivo, con sus
      // fotos, y sube sola al volver la red (modules/fichas-plantilla/plantilla-offline.ts).
      if (!hayInternet) {
        const guardado = await guardarOfflinePlantilla({
          fichaId,
          rutaAgente: 'gases-voc-blackline',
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

      const res = await apiFetch<{ fichaId: string }>('/monitoreo/fichas/polvo', { method: 'POST', body: dto });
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

  const handleFotoRegistro = (idx: 1 | 2, file: File | null) => {
    const setFoto = idx === 1 ? setFotoRegistro1 : setFotoRegistro2;
    const setPreview = idx === 1 ? setFotoPreview1 : setFotoPreview2;
    const oldPreview = idx === 1 ? fotoPreview1 : fotoPreview2;
    if (oldPreview) URL.revokeObjectURL(oldPreview);
    setFoto(file);
    setPreview(file ? URL.createObjectURL(file) : null);
  };

  if (cargando) {
    return <div className="mx-auto w-full max-w-7xl"><div className="h-24 rounded animate-pulse bg-gray-200" /></div>;
  }

  if (!proyectoIdParam || !proyecto) {
    return (
      <div className="mx-auto w-full max-w-7xl">
        <div className="bg-white rounded border border-[#ccc] p-6 flex flex-col items-start gap-3">
          <p className="text-sm text-gray-700">No se encontró el proyecto para esta ficha. Vuelva a seleccionarlo.</p>
          <EstadoConexionBadge />
          <button type="button" onClick={volver}
            className="flex items-center gap-1 px-4 h-8 rounded text-xs font-bold text-white transition-transform duration-150 hover:scale-[1.02]"
            style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
            Volver a Fichas de campo
          </button>
        </div>
      </div>
    );
  }

  const sectionAnim = (idx: number) =>
    `transition-all duration-300 ${seccionesVisibles[idx] ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'}`;

  /* Filas de la rejilla de "Resultados de Evaluación" (la fila 1 es la cabecera):
   * una por tramo de monitoreo y dos fijas al pie — cabecera y cuerpo de
   * Fuentes de Exposición. El formato real de Blackline no trae "Actividad
   * de Mayor Influencia" ni "Fuente de Exposición Asociada" (a diferencia de
   * Gases VOC con bomba): salta directo a "RESULTADOS DE MONITOREO DE GASES
   * (VOC)". Las columnas de horarios abarcan todo el cuerpo, así que
   * necesitan saber cuántas filas hay en total. */
  const filasCuerpoResultados = muestreo.length + 2;
  const filaFuentesHead = 2 + muestreo.length;
  const filaFuentesBody = filaFuentesHead + 1;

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
      <header className={`sticky z-50 flex items-center justify-between px-5 py-4 shadow-md ${versionHistorica ? 'top-0' : 'top-[74px]'}`} style={{ background: HEADER_BG }}>
        <div className="flex items-center gap-2">
          <span className="text-xl font-black tracking-tight" style={{ color: 'var(--lg-primary)' }}>
            <span className="inline-flex items-center gap-1">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="12" r="10" stroke="var(--lg-primary)" strokeWidth="2" fill="none"/>
                <path d="M8 12 C8 8, 16 8, 16 12 C16 16, 8 16, 8 12Z" fill="var(--lg-primary)"/>
              </svg>
              Ceneris
            </span>
          </span>
        </div>
        <h1 className="text-white text-base font-bold uppercase tracking-wider hidden sm:block">
          Registro de Monitoreo - Gases (VOC) Blackline
        </h1>
        <div className="flex items-center gap-2">
          {modoRevision && versionHistorica ? null : modoRevision ? (
            <>
              {!editando ? (
                <>
                  <button type="button" onClick={() => { setEditando(true); setExito(null); }}
                    className="px-4 h-9 rounded text-xs font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                    style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
                    EDITAR
                  </button>
                  {estadoActual !== 'aprobada' && (
                    <button type="button" onClick={() => void aprobarCadena()} disabled={guardando !== null}
                      className="px-4 h-9 rounded text-xs font-bold text-black transition-all duration-150 hover:scale-[1.02] disabled:opacity-60"
                      style={{ background: 'var(--lg-primary)', color: 'var(--lg-on-primary)' }}>
                      {guardando === 'aprobar' ? 'APROBANDO...' : 'APROBAR CADENA'}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button type="button" onClick={() => void guardar('editar_revision')} disabled={guardando !== null}
                    className="px-4 h-9 rounded text-xs font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                    style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
                    {guardando === 'editar_revision' ? 'GUARDANDO...' : 'GUARDAR CAMBIOS'}
                  </button>
                  <button type="button" onClick={() => { setEditando(false); setError(null); }} disabled={guardando !== null}
                    className="px-4 h-9 rounded text-xs font-bold text-white/90 border border-white/40 transition-all duration-150 hover:scale-[1.02]">
                    CANCELAR
                  </button>
                </>
              )}
            </>
          ) : estadoActual === 'pendiente_oficina' ? (
            // Cadena ya entregada por campo (ver "Por completar"): el monitorista
            // de oficina solo puede terminarla y generar el reporte final.
            <button type="button" onClick={() => void guardar('generar')} disabled={guardando !== null}
              className="px-4 h-9 rounded text-xs font-bold text-white transition-all duration-150 hover:scale-[1.02]"
              style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
              {guardando === 'generar' ? 'GENERANDO...' : 'GENERAR REPORTE'}
            </button>
          ) : (
            <>
              <button type="button" onClick={() => void guardar('borrador')} disabled={guardando !== null}
                className="px-4 h-9 rounded text-xs font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
                {guardando === 'borrador' ? 'GUARDANDO...' : 'GUARDAR BORRADOR'}
              </button>
              <button type="button" onClick={() => void guardar('pasar_revision')} disabled={guardando !== null}
                className="px-4 h-9 rounded text-xs font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
                {guardando === 'pasar_revision' ? 'ENVIANDO...' : 'PASAR A REVISIÓN'}
              </button>
            </>
          )}
          <EstadoConexionBadge />
          {!incrustado && (
            <button type="button" onClick={volver}
              className="px-4 h-9 rounded text-xs font-bold text-white transition-all duration-150 hover:scale-[1.02]"
              style={{ background: BTN_PRIMARY_BG, color: 'var(--lg-on-primary)' }}>
              REGRESAR
            </button>
          )}
        </div>
      </header>

      <fieldset
        disabled={soloLectura}
        className="flex-1 p-4 flex flex-col gap-4 w-full min-w-0 m-0 border-0 animate-[fadeIn_300ms_ease-out]"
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

        {/* SECCIÓN 1 — DATOS DEL PUESTO Y PERSONAL EVALUADO */}
        <div className={sectionAnim(0)}>
          <SectionHeader title="Datos del Puesto y Personal Evaluado" />
          <div className="bg-white border border-t-0 border-[#ccc] p-4">
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,3fr)_minmax(0,4fr)] gap-4">
              {/* Columna izquierda */}
              <div className="flex flex-col gap-2.5">
                {/* El orden es el del llenado en campo, no el del formato impreso:
                  * COLABORADOR → PUESTO → SUPERINTENDENCIA. El colaborador va
                  * primero (se busca por código SAP, que es lo que el monitorista
                  * tiene a la mano) y de él salen ya rellenos el puesto y la
                  * superintendencia. El puesto sirve también al revés: si se elige
                  * primero, acota el buscador a esa posición. Están todos los
                  * campos de siempre, solo movidos. */}
                <div className="flex items-end gap-2">
                  <Field label="Nombre del Colaborador" className="flex-1">
                    <ColaboradorBuscador roster={rosterDelPuesto} nombre={nombreColaborador} inputCls={inputCls}
                      onNombreChange={setNombreColaborador} onSeleccionar={seleccionarColaborador} onLimpiar={limpiarColaborador} />
                  </Field>
                  <button type="button"
                    className="px-3 h-7 rounded border border-[#ccc] text-[10px] font-bold text-gray-600 bg-white hover:bg-gray-50 transition-colors whitespace-nowrap">
                    REGISTRO
                  </button>
                </div>
                <Field label="Puesto de Trabajo (Posición SAP)">
                  <ComboSap valor={puestoEvaluado} opciones={catalogosSap.puestos} sinCoincidenciaTexto="No está en el listado SAP. Puedes dejarlo escrito tal cual." inputCls={inputCls} soloAutocompletado
                    placeholder="Escriba o elija la posición SAP"
                    onChange={setPuestoEvaluado} onElegir={elegirPuesto} />
                </Field>
                <Field label="Superintendencia">
                  <ComboSap valor={superintendencia} opciones={catalogosSap.superintendencias} sinCoincidenciaTexto="No está en el listado SAP. Puedes dejarlo escrito tal cual." inputCls={inputCls} soloAutocompletado
                    placeholder={codSapEvaluado ? 'Se completará desde SAP al sincronizar' : 'Se completa al elegir al colaborador'}
                    onChange={setSuperintendencia} />
                  <SuperintendenciaSap codSap={codSapEvaluado} superintendencia={superintendencia} />
                </Field>
                <Field label="Supervisor">
                  <ComboSap valor={supervisor} opciones={supervisoresResponsables} inputCls={inputCls}
                    placeholder="Escriba o elija el supervisor" onChange={setSupervisor} />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="SEG">
                    <input className={inputCls} value={seg} onChange={(e) => setSeg(e.target.value)} />
                  </Field>
                  <Field label="N° Registro">
                    <input className={`${inputCls} bg-gray-100`} value={codSapEvaluado} disabled placeholder="Se completa al elegir al colaborador" />
                  </Field>
                </div>
                <Field label="Fecha de Monitoreo">
                  <input type="date" className={inputCls} value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} />
                </Field>
                <Field label="Jornada Laboral">
                  <select className={selectCls} value={jornadaLaboral} onChange={(e) => setJornadaLaboral(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {optsJornada.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </Field>
                <div className="flex items-end gap-2">
                  <Field label="Régimen" className="flex-1">
                    <select className={selectCls} value={regimen} onChange={(e) => setRegimen(e.target.value)}>
                      <option value="">Seleccione...</option>
                      {optsRegimen.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Field>
                  {regimen === 'Otro' && (
                    <div className="flex-1">
                      <input className={inputCls} placeholder="Especifique..." value={regimenOtro} onChange={(e) => setRegimenOtro(e.target.value)} />
                    </div>
                  )}
                </div>
              </div>

              {/* Columna centro — Registro Fotográfico. Mismo campo que
                  Dosimetría: caja punteada para pegar con Ctrl+V + botón
                  "Subir imagen", con la miniatura debajo. */}
              <div className="flex flex-col gap-2.5">
                <span className={labelCls}>Registro Fotográfico</span>
                <Field label="Fotografía 1">
                  <ImagePasteInput
                    className={fileCls}
                    value={fotoRegistro1}
                    onChange={(e) => handleFotoRegistro(1, e.target.files?.[0] ?? null)}
                    {...propsFotoGuardada('Fotografía 1')}
                  />
                </Field>
                <Field label="Fotografía 2">
                  <ImagePasteInput
                    className={fileCls}
                    value={fotoRegistro2}
                    onChange={(e) => handleFotoRegistro(2, e.target.files?.[0] ?? null)}
                    {...propsFotoGuardada('Fotografía 2')}
                  />
                </Field>
              </div>

              {/* Columna derecha — Condiciones Ambientales + Protector Respiratorio */}
              <div className="flex flex-col gap-2.5 min-w-0">
                <button type="button" onClick={() => setModalAbierto(true)}
                  className="self-start px-3 h-7 rounded border border-[#ccc] text-[10px] font-bold text-gray-600 bg-white hover:bg-gray-50 transition-colors">
                  CONDICIONES AMBIENTALES
                </button>
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-1.5 items-center">
                    <span className="text-[10px] font-bold text-gray-600 uppercase">Temperatura</span>
                    <input className={inputCls} value={temperatura} onChange={(e) => setTemperatura(e.target.value)} />
                    <span className="text-[10px] font-bold text-gray-600 uppercase">Presión</span>
                    <input className={inputCls} value={presion} onChange={(e) => setPresion(e.target.value)} />
                    <span className="text-[10px] font-bold text-gray-600 uppercase">Humedad</span>
                    <input className={inputCls} value={humedad} onChange={(e) => setHumedad(e.target.value)} />
                    <span className="text-[10px] font-bold text-gray-600 uppercase">Clima</span>
                    <input className={inputCls} value={clima} onChange={(e) => setClima(e.target.value)} />
                  </div>
                </div>
                <hr className="border-gray-300 my-1" />
                <span className="text-[10px] font-bold text-gray-600 uppercase">Descripción de Uso del Protector Respiratorio</span>
                <Field label="Tipo">
                  <select className={selectCls} value={tipoProtector} onChange={(e) => setTipoProtector(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {optsTipoProtector.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </Field>
                <Field label="Marca y Modelo">
                  <select className={selectCls} value={marcaModeloProtector} onChange={(e) => setMarcaModeloProtector(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {optsMarcaProtector.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </Field>
                <Field label="Filtros Usados">
                  <select className={selectCls} value={filtrosUsados} onChange={(e) => setFiltrosUsados(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {optsFiltros.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </Field>
              </div>
            </div>
          </div>
        </div>

        {/* SECCIÓN 2 — INFORMACIÓN TÉCNICA
          * Rejilla del formato oficial de Blackline: a la izquierda el equipo
          * de lectura directa (modelo, número de serie y metodología) y a la
          * derecha la estrategia de evaluación junto al límite de exposición.
          * No hay bomba, calibrador, ciclón, medio de muestreo ni tasa de
          * flujo — ver el bloque de constantes "Información técnica de
          * Blackline" para el porqué. */}
        <div className={sectionAnim(1)}>
          <SectionHeader title="Información Técnica" />
          <div className="bg-white border border-t-0 border-[#ccc] p-4">
            <datalist id="plantilla-modelos-blackline">
              {optsModeloBlackline.map((o) => <option key={o} value={o} />)}
            </datalist>

            <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">

              {/* ── Equipo de lectura directa ──────────────────────────── */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1.4fr]">
                <Celda label="Modelo">
                  <input className={`${inputCls} text-center`} list="plantilla-modelos-blackline"
                    placeholder={MODELO_BLACKLINE_OPTS[0]}
                    value={modeloEquipo} onChange={(e) => setModeloEquipo(e.target.value)} />
                </Celda>
                <Celda label="Número de Serie">
                  <input className={`${inputCls} text-center`} value={numeroSerieEquipo}
                    onChange={(e) => setNumeroSerieEquipo(e.target.value)} />
                </Celda>
                <Celda label="Metodología de Muestreo">
                  <input className={`${inputCls} text-center`} value={metodologiaMuestreo}
                    onChange={(e) => setMetodologiaMuestreo(e.target.value)} />
                </Celda>
              </div>

              {/* ── Estrategia de evaluación + límite de exposición ────── */}
              <div className="grid grid-cols-1 sm:grid-cols-[3fr_1.3fr] gap-x-3">
                <CeldaTitulo label="Estrategia de Evaluación" />
                <CeldaTitulo label="Límite de Exposición" />

                <div className="grid grid-cols-1 sm:grid-cols-3">
                  <Celda label={<>Periodo de<br />Evaluación</>}>
                    <select className={selectCls} value={periodoEvaluacion} onChange={(e) => setPeriodoEvaluacion(e.target.value)}>
                      <option value="">Seleccione...</option>
                      {optsPeriodo.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Celda>
                  <Celda label={<>Estatus de la<br />Operación</>}>
                    <select className={selectCls} value={estatusOperacion} onChange={(e) => setEstatusOperacion(e.target.value)}>
                      <option value="">Seleccione...</option>
                      {optsEstatus.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Celda>
                  <Celda label="Estrategia de Muestreo">
                    <select className={selectCls} value={estrategiaMuestreo} onChange={(e) => setEstrategiaMuestreo(e.target.value)}>
                      <option value="">Seleccione...</option>
                      {optsEstrategia.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Celda>
                </div>

                {/* Criterio técnico: en VOC no es un número fijo, depende del
                  * analito reportado, por eso es texto libre. */}
                <Celda label="* TWA (PPM)">
                  <input className={`${inputCls} text-center`} placeholder={TWA_BLACKLINE_EJEMPLO}
                    value={twa} onChange={(e) => setTwa(e.target.value)} />
                </Celda>
              </div>
            </div>
          </div>
        </div>

        {/* SECCIÓN 3 — RESULTADOS DE EVALUACIÓN */}
        <div className={sectionAnim(2)}>
          <SectionHeader title="Resultados de Evaluación" />
          <div className="bg-white border border-t-0 border-[#ccc] p-4 flex flex-col gap-4">
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] gap-3 items-stretch">
              {/* Rejilla izquierda — horarios, actividades y observaciones, tal
                * como está distribuida en el formato oficial: una fila por
                * tramo de monitoreo y, debajo, el bloque de Fuentes de
                * Exposición colgando de su columna. */}
              <div
                className="grid h-full"
                style={{
                  gridTemplateColumns:
                    'minmax(0,0.85fr) minmax(0,0.85fr) minmax(0,0.7fr) minmax(0,0.7fr) minmax(0,1.5fr) minmax(0,1.6fr)',
                }}
              >
                {/* Cabecera */}
                <div className={RES_HEAD}>HORA DE INICIO</div>
                <div className={RES_HEAD}>HORA DE FINALIZACIÓN</div>
                <div className={RES_HEAD} style={{ gridColumn: 'span 2' }}>Tiempo Total (min)</div>
                <div className={RES_HEAD}>Descripción de actividades</div>
                <div className={RES_HEAD}>Observaciones / Lugar-Área donde realizó las actividades</div>

                {/* Filas de monitoreo. Los tramos se reparten el alto total del
                  * bloque para que, con una sola fila (el caso normal), las
                  * horas queden centradas como en el formato impreso. */}
                {muestreo.map((m, idx) => {
                  const tiempoTotal = calcularTiempoTotalMin(m.horaInicio, m.horaFin);
                  const fila = 2 + idx;
                  const base = Math.floor(filasCuerpoResultados / muestreo.length);
                  const resto = filasCuerpoResultados % muestreo.length;
                  const alto = base + (idx < resto ? 1 : 0);
                  const desde = 2 + muestreo.slice(0, idx).reduce(
                    (acc, _, i) => acc + base + (i < resto ? 1 : 0), 0,
                  );
                  const tramo = { gridRow: `${desde} / span ${alto}` };
                  return (
                    <Fragment key={idx}>
                      <div className={RES_BODY} style={{ ...tramo, gridColumn: 1 }}>
                        <input type="time" className={resInputCls} value={m.horaInicio}
                          onChange={(e) => setMuestreoCampo(idx, 'horaInicio', e.target.value)} />
                      </div>
                      <div className={RES_BODY} style={{ ...tramo, gridColumn: 2 }}>
                        <input type="time" className={resInputCls} value={m.horaFin}
                          onChange={(e) => setMuestreoCampo(idx, 'horaFin', e.target.value)} />
                      </div>
                      <div className={RES_BODY} style={{ ...tramo, gridColumn: 3 }}>
                        <input className={resInputCls} value={tiempoTotal ?? ''} disabled
                          title="Tiempo total del tramo (calculado)" />
                      </div>
                      <div className={RES_BODY} style={{ ...tramo, gridColumn: 4 }}>
                        {idx === 0 && (
                          <input className={resInputCls} value={tiempoTotalMinCalc ?? ''} disabled
                            title="Tiempo total acumulado de la evaluación (calculado)" />
                        )}
                      </div>
                      <div className={`${RES_BODY} min-h-[86px]`} style={{ gridRow: fila, gridColumn: 5 }}>
                        <textarea className={resTextareaCls} value={m.descripcionActividades}
                          onChange={(e) => setMuestreoCampo(idx, 'descripcionActividades', e.target.value)} />
                      </div>
                      <div className={`${RES_BODY} min-h-[86px]`} style={{ gridRow: fila, gridColumn: 6 }}>
                        <textarea className={resTextareaCls} value={m.observaciones}
                          onChange={(e) => setMuestreoCampo(idx, 'observaciones', e.target.value)} />
                      </div>
                    </Fragment>
                  );
                })}

                {/* Columna "Descripción de actividades": hueco a la altura de
                  * Fuentes de Exposición, para que la columna quede pareja. */}
                <div className={RES_BODY} style={{ gridColumn: 5, gridRow: `${filaFuentesHead} / span 2` }} />

                {/* Columna "Observaciones": fuentes de exposición. El formato
                  * real de Blackline no trae "Fuente de Exposición Asociada"
                  * (a diferencia de Gases VOC con bomba). */}
                <div className={RES_SUBHEAD} style={{ gridColumn: 6, gridRow: filaFuentesHead }}>
                  Fuentes de Exposición
                </div>
                <div className={`${RES_BODY} min-h-[74px]`} style={{ gridColumn: 6, gridRow: filaFuentesBody }}>
                  <textarea className={resTextareaCls} value={fuentesExposicion}
                    onChange={(e) => setFuentesExposicion(e.target.value)} />
                </div>
              </div>

              {/* Bloque derecha — Verificación de Controles Implementados */}
              <div className="flex flex-col gap-[2px] min-w-0">
                <datalist id="plantilla-controles-implementados">
                  {controlesImplementados.map((o) => (
                    <option key={o} value={o} />
                  ))}
                </datalist>

                {/* Cabecera: título en píldora + rótulos de columna */}
                <div className={`${GRID_BOX} grid gap-[2px] grid-cols-[minmax(0,1.5fr)_64px_64px_minmax(0,1.6fr)]`}>
                  <div className={CELL}>
                    <span className={pillCls}>Verificación de Controles Implementados</span>
                  </div>
                  <div className={CELL}><span className={CELL_LABEL}>Bueno</span></div>
                  <div className={CELL}><span className={CELL_LABEL}>Deficiente</span></div>
                  <div className={CELL}><span className={CELL_LABEL}>Detalles Adicionales</span></div>
                </div>

                {/* Las 4 filas fijas del formato */}
                <div className={`${GRID_BOX} grid gap-[2px] grid-cols-[minmax(0,1.5fr)_64px_64px_minmax(0,1.6fr)]`}>
                  {CONTROL_ETIQUETAS.map((etiqueta, idx) => (
                    <Fragment key={etiqueta}>
                      <div className={CELL}>
                        {/* Catálogo cv_control_implementado, pero de texto libre: si el control
                           no está en la lista, el monitorista lo escribe. */}
                        <input
                          className={gridInputCls}
                          list="plantilla-controles-implementados"
                          placeholder={`Control ${idx + 1}`}
                          value={estadoEquipo[idx]?.campo ?? ''}
                          onChange={(e) => setEstadoEquipoCampo(idx, 'campo', e.target.value)}
                        />
                      </div>
                      <label className={`${CELL} cursor-pointer`}>
                        <input type="checkbox" className={checkBoxCls}
                          checked={estadoEquipo[idx]?.bueno ?? false}
                          onChange={(e) => setEstadoEquipoCampo(idx, 'bueno', e.target.checked)} />
                      </label>
                      <label className={`${CELL} cursor-pointer`}>
                        <input type="checkbox" className={checkBoxCls}
                          checked={estadoEquipo[idx]?.deficiente ?? false}
                          onChange={(e) => setEstadoEquipoCampo(idx, 'deficiente', e.target.checked)} />
                      </label>
                      <div className={CELL}>
                        <select className={gridSelectCls} value={estadoEquipo[idx]?.detalles ?? ''}
                          onChange={(e) => setEstadoEquipoCampo(idx, 'detalles', e.target.value)}>
                          <option value="">Seleccione...</option>
                          {optsDetalles.map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      </div>
                    </Fragment>
                  ))}
                </div>

                {/* Otros / Zonas de trabajo / Comentarios adicionales */}
                <div className={`${GRID_BOX} grid gap-[2px] grid-cols-[minmax(0,1fr)_minmax(0,2fr)]`}>
                  <div className={CELL}><span className={CELL_LABEL}>Otros:</span></div>
                  <div className={CELL}>
                    <input className={gridInputCls} value={otrosEquipo} onChange={(e) => setOtrosEquipo(e.target.value)} />
                  </div>

                  <div className={CELL}><span className={CELL_LABEL}>Zonas de Trabajo:</span></div>
                  <div className={CELL}>
                    <input className={gridInputCls} value={zonasTrabajo} onChange={(e) => setZonasTrabajo(e.target.value)} />
                  </div>

                  <div className={CELL}><span className={CELL_LABEL}>Comentarios Adicionales:</span></div>
                  <div className={CELL}>
                    <input className={gridInputCls} value={comentariosAdicionales}
                      onChange={(e) => setComentariosAdicionales(e.target.value)} />
                  </div>
                </div>
              </div>
            </div>

            {/* Controles de filas del muestreo: no están en el formato impreso,
              * pero una jornada puede partirse en varios tramos horarios. */}
            <div className="flex items-center gap-2">
              <button type="button" onClick={addMuestreo} className={resMiniBtnCls}>
                <IconPlus size={12} /> Añadir tramo
              </button>
              <button type="button" onClick={() => removeMuestreo(muestreo.length - 1)}
                disabled={muestreo.length <= 1} className={resMiniBtnCls}>
                <IconTrash size={12} /> Quitar último tramo
              </button>
            </div>

            {/* ── RESULTADOS DE MONITOREO DE GASES (VOC) ─────────────────────
              * El Blackline es de lectura directa: no se envía nada al
              * laboratorio, el resultado sale del propio equipo como máximo,
              * mínimo y promedio del analito, acompañado de la gráfica de la
              * jornada que el monitorista exporta del software. */}
            <div className="flex flex-col">
              <div className={RES_BAND}>RESULTADOS DE MONITOREO DE GASES (VOC)</div>
              <div
                className="grid"
                style={{
                  gridTemplateColumns:
                    'minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,6fr)',
                }}
              >
                <div className={RES_HEAD}>AGENTE</div>
                <div className={RES_HEAD}>MAX<br />(ppm)</div>
                <div className={RES_HEAD}>MIN<br />(ppm)</div>
                <div className={RES_HEAD}>AVG<br />(ppm)</div>
                <div className={RES_HEAD}>GRÁFICA</div>

                {resultadosVoc.map((r, idx) => {
                  const graficaGuardada = savedUrlPara(nombreFotoGrafica(idx));
                  const graficaSrc = r.graficaPreview ?? graficaGuardada;
                  return (
                    <Fragment key={idx}>
                      <div className={RES_BODY}>
                        <input className={resInputCls} value={r.agente}
                          onChange={(e) => setResultadoVocCampo(idx, 'agente', e.target.value)} />
                      </div>
                      <div className={RES_BODY}>
                        <input type="number" step="0.01" className={resInputCls} value={r.max}
                          onChange={(e) => setResultadoVocCampo(idx, 'max', e.target.value)} />
                      </div>
                      <div className={RES_BODY}>
                        <input type="number" step="0.01" className={resInputCls} value={r.min}
                          onChange={(e) => setResultadoVocCampo(idx, 'min', e.target.value)} />
                      </div>
                      <div className={RES_BODY}>
                        <input type="number" step="0.01" className={resInputCls} value={r.avg}
                          onChange={(e) => setResultadoVocCampo(idx, 'avg', e.target.value)} />
                      </div>
                      {/* La gráfica conserva su visor grande (es un dato del
                          informe, no una miniatura), y debajo lleva el mismo
                          campo de Dosimetría para pegarla o subirla. */}
                      <div className={`${RES_BODY} p-3`}>
                        <div className="flex w-full flex-col gap-1.5">
                          <div className="relative flex h-64 w-full items-center justify-center overflow-hidden border border-[#8c8c8c] bg-white">
                            {graficaSrc ? (
                              /* eslint-disable-next-line @next/next/no-img-element */
                              <img src={graficaSrc} alt={`Gráfica ${r.agente || idx + 1}`} className="w-full h-full object-contain" />
                            ) : (
                              <span className="text-gray-400 text-[10px]">Sin gráfica todavía</span>
                            )}
                            {resultadosVoc.length > 1 && (
                              <button type="button" onClick={() => removeResultadoVoc(idx)}
                                className="absolute top-1 right-1 bg-white/80 rounded p-0.5 text-red-500 hover:text-red-700"
                                title="Quitar este agente">
                                <IconTrash size={12} />
                              </button>
                            )}
                          </div>
                          {/* Sin `value`/`savedUrl`: el visor de arriba ya
                              muestra la gráfica, aquí solo van los controles. */}
                          <ImagePasteInput
                            className={fileCls}
                            onChange={(e) => setResultadoVocGrafica(idx, e.target.files?.[0] ?? null)}
                          />
                        </div>
                      </div>
                    </Fragment>
                  );
                })}
              </div>
              <div className="flex items-center gap-2 pt-2">
                <button type="button" onClick={addResultadoVoc} className={resMiniBtnCls}>
                  <IconPlus size={12} /> Añadir agente
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* SECCIÓN 4 — REGISTRO FOTOGRÁFICO - AMBIENTE DE TRABAJO */}
        <div className={sectionAnim(3)}>
          <SectionHeader title="Registro Fotográfico - Ambiente de Trabajo" />
          <div className="bg-white border border-t-0 border-[#ccc] p-4 flex flex-col gap-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {photoFields.map((f, idx) => {
                const guardada = fotosAmbienteGuardadas[idx];
                return (
                <div key={f.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-gray-600">
                      Foto {idx + 1}
                    </span>
                    {photoFields.length > 1 && (
                      <button type="button" onClick={() => removePhotoField(f.id)}
                        className="inline-flex items-center gap-1 text-[10px] text-red-500 hover:text-red-700">
                        <IconTrash size={12} /> Eliminar
                      </button>
                    )}
                  </div>
                  <ImagePasteInput
                    className={fileCls}
                    value={f.file}
                    onChange={(e) => setPhotoFieldFile(f.id, e.target.files?.[0] ?? null)}
                    savedUrl={guardada ? urlFotoFicha(guardada.fotoUrl) : null}
                    onDeleteSaved={guardada ? () => fotosGuardadas.eliminar(guardada.id) : undefined}
                    eliminandoSaved={fotosGuardadas.eliminandoId === guardada?.id}
                  />
                  <input className={inputCls} placeholder="Descripción de la imagen"
                    value={f.descripcion} onChange={(e) => setPhotoFieldDescripcion(f.id, e.target.value)} />
                </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between">
              <button type="button" onClick={addPhotoField}
                className="flex items-center gap-1 px-3 h-7 rounded border border-[#ccc] text-[10px] font-bold text-gray-600 bg-white hover:bg-gray-50">
                <IconPlus size={12} /> Añadir imagen
              </button>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold text-gray-600 uppercase">Cantidad de Imágenes en Registro:</span>
                <input className={`${inputCls} w-12 text-center`} value={cantidadImagenes} disabled />
              </div>
            </div>
          </div>
        </div>

        {/* FOOTER — Responsables */}
        <div className={`${sectionAnim(4)} bg-white border border-[#ccc] rounded p-4`}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Responsable de la Evaluación (Monitorista)" required>
              {/* Fijo al monitorista de campo que inició la cadena — no editable. */}
              <input className={`${inputCls} bg-gray-100`} value={responsableEvaluacion} disabled title="Se fija automáticamente al monitorista de campo que inició la cadena." />
            </Field>
            <Field label="Supervisor Responsable" required>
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
        </div>
      </fieldset>

      {/* Modal Condiciones Ambientales */}
      <CondicionesAmbientalesModal
        open={modalAbierto} onClose={() => setModalAbierto(false)} onSave={guardarModal}
        valores={modalValores} setValores={setModalValores}
      />

      <style jsx global>{`
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes scaleIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
      `}</style>
    </div>
  );
}

export default function GasesVocBlacklinePlantillaExcelPage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-7xl h-24 rounded animate-pulse bg-gray-200" />}>
      <GasesVocBlacklinePlantillaExcelContent />
    </Suspense>
  );
}
