'use client';

import { useCallback, useEffect, useMemo, useRef, useState, Fragment, Suspense, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { ErroresFichaModal } from '@/components/cerro-verde/ErroresFichaModal';
import { urlBorradoresCv } from '@/components/cerro-verde/FichasCampoTabs';
import ImagePasteInput from '@/components/cerro-verde/ImagePasteInput';
import { useControlesImplementados } from '@/modules/catalogos/useControlesImplementados';
import { useOpcionesCatalogo, CAMPO_RESPONSABLE_REVISION, CAMPO_SUPERVISOR_RESPONSABLE } from '@/modules/catalogos/useOpcionesCatalogo';
import { useCargarBorradorCv } from '@/modules/cerro-verde/useCargarBorradorCv';
import { useFotosGuardadas, urlFotoFicha } from '@/modules/monitoreo/useFotosGuardadas';
import { SuperintendenciaSap } from '@/components/cerro-verde/SuperintendenciaSap';
import {
  ColaboradorBuscador,
  ComboSap,
  normalizarBusqueda,
  useCatalogosSap,
  useRosterDelPuesto,
  type RosterPersonalCV,
} from '@/components/cerro-verde/PersonalSapCampos';
import { CadenaResultadoModal } from '@/components/cerro-verde/CadenaResultadoModal';
import { EstadoConexionBadge, useEstadoConexion } from '@/components/cerro-verde/EstadoConexionBadge';
import {
  cvFetchCache,
  guardarOfflineCv,
  type FotoDelFormularioCv,
} from '@/modules/cerro-verde/cv-offline';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { AGENTES_CERRO_VERDE } from '../cerro-verde-agentes';
import { CAT_GENERAL } from '@/modules/catalogos/campos-catalogo';

const HEADER_BG = '#37474F';
const BTN_PRIMARY_BG = '#d4541e';
const BTN_PRIMARY_HOVER = '#b8441a';
const ACCENT = '#F5A623';
const SURFACE_BG = '#f5f5f5';
const BORDER_COLOR = '#ccc';

const inputCls =
  'w-full min-w-0 border border-[#ccc] rounded px-2 h-7 text-xs text-gray-800 outline-none focus:border-[#F5A623] transition-colors duration-200 bg-white placeholder:text-gray-400 disabled:opacity-60 disabled:bg-gray-100 font-[\'Roboto_Condensed\',sans-serif]';
const selectCls = `${inputCls} appearance-none`;
const textareaCls =
  'w-full min-w-0 border border-[#ccc] rounded px-2 py-1.5 text-xs text-gray-800 outline-none focus:border-[#F5A623] transition-colors duration-200 bg-white resize-y font-[\'Roboto_Condensed\',sans-serif]';
const fileCls =
  'w-full border border-dashed border-[#999] rounded px-2 py-1.5 text-[11px] text-gray-500 bg-white file:mr-2 file:rounded file:border-0 file:bg-[#f0f0f0] file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-gray-700';
const labelCls = 'block text-[10px] font-bold uppercase tracking-wide text-gray-600 mb-1 font-[\'Roboto_Condensed\',sans-serif]';

/* Rejilla gris del formato oficial (celdas #c9c9c9 separadas por 2px de blanco).
 * Se usa en el bloque "Estado del equipo" de Resultados de Evaluación. */
const GRID_BOX = 'bg-[#ccc] p-[2px]';
const CELL = 'bg-white flex items-center justify-center text-center px-2 py-2 min-w-0';
const CELL_LABEL = "text-[11px] font-bold uppercase leading-tight text-gray-900 font-['Roboto_Condensed',sans-serif]";
const gridInputCls =
  "w-full min-w-0 h-7 border border-[#b0b0b0] rounded-[2px] bg-white px-2 text-[12px] text-gray-800 outline-none focus:border-[#F5A623] focus:ring-2 focus:ring-[#F5A623]/20 transition-colors placeholder:text-gray-400 font-['Roboto_Condensed',sans-serif]";
const gridSelectCls = `${gridInputCls} appearance-none`;
const pillCls =
  "px-4 py-1 rounded-full border-2 border-gray-900 bg-white text-[10px] font-bold uppercase tracking-wide text-gray-900 text-center leading-tight font-['Roboto_Condensed',sans-serif]";
const checkBoxCls =
  'appearance-none w-5 h-5 rounded-[4px] border-2 border-gray-900 bg-white cursor-pointer checked:bg-[#d4541e] checked:border-[#d4541e] transition-colors';

const JORNADA_OPTS = ['8 horas', '12 horas'];
const REGIMEN_OPTS = ['14x7', '10x10', '5x2', '4x3', 'Otro'];
const CLIMA_OPTS = ['Soleado', 'Nublado', 'Lluvioso', 'Ventoso'];
const TIPO_PROTECTOR_OPTS = ['Descartable', 'Silicona media cara', 'Full Face', 'No Aplica'];
const MARCA_MODELO_PROTECTOR_OPTS = [
  '3M / 8511', '3M / 8576', '3M / 8577', '3M / 7502', '3M / 6300', '3M / 6800', 'No Aplica',
];
const FILTROS_USADOS_OPTS = [
  '3M / 6003', '3M / 6003 con 3M / 7093', '3M / 2097', '3M / 7093',
  '3M / 6003 con paños retenedores de partículas', '3M / 2078', 'No Aplica',
];
const BOMBA_OPTS = ['XR 5000', 'AirChek Touch', 'Otro'];
const CALIBRADOR_OPTS = [
  'SKC / Chek - mate/22553582', 'Mesa Labs / Defender 520-M / 164815',
  'SKC / Chek - mate/16537682', 'SKC / Chek - mate/22553582 con rotámetro',
  'SKC / Chek - mate/16537682 con rotámetro',
];
/** Metodología y medio de muestreo del formato oficial de Gases VOC: son
 *  textos libres multilínea, no un catálogo de opciones (a diferencia del
 *  resto de la familia de Polvo, donde la metodología sí es un select).
 *  Los campos arrancan vacíos; esto va solo como placeholder, para que el
 *  monitorista vea el formato esperado sin que quede nada precargado. */
const METODOLOGIA_VOC_EJEMPLO = 'NIOSH 1400\nNIOSH 1300\nMULTIPLE NIOSH';
const MEDIO_MUESTREO_VOC_EJEMPLO =
  'SOLID SORBENT TUBE\n(coconut shell charcoal, 50/100 mg)';
/** El L.E.O. de VOC no es un número único: depende del analito reportado. */
const LEO_VOC_EJEMPLO = 'Según analito.';
const CICLON_OPTS = ['No Aplica', 'SKC Aluminum Cyclone', 'Otro'];
const PERIODO_EVALUACION_OPTS = ['Tiempo Completo', 'Tiempo Parcial'];
const ESTATUS_OPERACION_OPTS = ['Capacidad Total', 'Capacidad Parcial', 'Mantenimiento', 'Parada', 'Construcción'];
const ESTRATEGIA_MUESTREO_OPTS = ['Típica', 'Peor de los casos', 'Queja', 'Conformidad'];
const ESTADO_EQUIPO_OPTS = [
  'Estado del sello de puerta', 'Estado de gomas de puerta',
  'Funcionamiento sistema de ventilación', 'Estado de láminas',
];
const ESTADO_EQUIPO_ETIQUETAS = [
  'Estado del sello de puerta', 'Estado de gomas de puerta',
  'Funcionamiento sistema de ventilación', 'Estado de láminas',
];
const DETALLES_ADICIONALES_OPTS = ['Verificado visualmente por Monitorista', 'Indicado por el Operador'];
/** Nombres posibles del agente en `agentes_monitoreo`: canónico + legado. */
const NOMBRES_AGENTE_VOC = ['COV', 'COVs'];

interface ProyectoCV { id: string; codigo: string | null; nombre: string; }
interface AgenteApi { id: string; nombre: string; }
interface MuestreoRow { horaInicio: string; horaFin: string; codigoFiltro: string; descripcionActividades: string; observaciones: string; }
interface EstadoEquipoFila { campo: string; bueno: boolean; deficiente: boolean; detalles: string; }
interface FotoDinamica { id: string; file: File | null; previewUrl: string | null; descripcion: string; }

/** `fotoNombre` de los campos fijos (ver `subirFotos`) — el resto son del
 *  bloque dinámico "ambiente de trabajo". */
const NOMBRES_FOTO_FIJOS = new Set([
  'Fotografía 1',
  'Fotografía 2',
  'Foto de precalibración',
  'Foto de postcalibración',
]);

function nuevaFotoDinamica(): FotoDinamica {
  return { id: crypto.randomUUID(), file: null, previewUrl: null, descripcion: '' };
}

const MUESTREO_VACIO: MuestreoRow = { horaInicio: '', horaFin: '', codigoFiltro: '', descripcionActividades: '', observaciones: '' };
const ESTADO_EQUIPO_VACIO: EstadoEquipoFila[] = ESTADO_EQUIPO_ETIQUETAS.map(() => ({ campo: '', bueno: false, deficiente: false, detalles: '' }));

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
              style={{ background: BTN_PRIMARY_BG }}>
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

function GasesVocCerroVerdeContent() {
  // Opciones administrables desde /inicioCV/catalogos. El segundo argumento
  // es la lista que esta pantalla traía fija: se sigue usando mientras el
  // catálogo esté vacío o la petición falle (offline), así el desplegable
  // nunca se queda sin opciones.
  const optsJornada = useOpcionesCatalogo(CAT_GENERAL.JORNADA_LABORAL, JORNADA_OPTS);
  const optsRegimen = useOpcionesCatalogo(CAT_GENERAL.REGIMEN, REGIMEN_OPTS);
  const optsTipoProtector = useOpcionesCatalogo(CAT_GENERAL.PROTECTOR_TIPO, TIPO_PROTECTOR_OPTS);
  const optsMarcaProtector = useOpcionesCatalogo(CAT_GENERAL.PROTECTOR_MARCA_MODELO, MARCA_MODELO_PROTECTOR_OPTS);
  const optsFiltros = useOpcionesCatalogo(CAT_GENERAL.FILTROS_USADOS, FILTROS_USADOS_OPTS);
  const optsBomba = useOpcionesCatalogo(CAT_GENERAL.BOMBA, BOMBA_OPTS);
  const optsCalibrador = useOpcionesCatalogo(CAT_GENERAL.CALIBRADOR, CALIBRADOR_OPTS);
  const optsCiclon = useOpcionesCatalogo(CAT_GENERAL.CICLON, CICLON_OPTS);
  const optsPeriodo = useOpcionesCatalogo(CAT_GENERAL.PERIODO_EVALUACION, PERIODO_EVALUACION_OPTS);
  const optsEstatus = useOpcionesCatalogo(CAT_GENERAL.ESTATUS_OPERACION, ESTATUS_OPERACION_OPTS);
  const optsEstrategia = useOpcionesCatalogo(CAT_GENERAL.ESTRATEGIA_MUESTREO, ESTRATEGIA_MUESTREO_OPTS);
  const optsEstadoEquipo = useOpcionesCatalogo(CAT_GENERAL.ESTADO_EQUIPO, ESTADO_EQUIPO_OPTS);
  const optsDetalles = useOpcionesCatalogo(CAT_GENERAL.DETALLES_ADICIONALES, DETALLES_ADICIONALES_OPTS);

  const router = useRouter();
  const searchParams = useSearchParams();
  const { online: hayInternet } = useEstadoConexion();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyectoId') ?? '';
  // Condiciones ambientales tomadas en el paso previo a esta ficha (ver
  // components/cerro-verde/CondicionesAmbientalesModal.tsx): llegan por query
  // string y solo sirven como valor inicial — el monitorista puede corregirlas
  // aquí y, al reabrir un borrador, lo guardado manda sobre ellas.
  const caFecha = searchParams.get('caFecha') ?? '';
  const caSupervisorCeneris = searchParams.get('caSupervisorCeneris') ?? '';

  const agenteInfo = useMemo(() => AGENTES_CERRO_VERDE.find((a) => a.id === 'gases-voc'), []);

  // Modo revisión de gabinete: la misma pantalla del monitorista, en solo
  // lectura hasta que el revisor pulse EDITAR.
  const modoRevision = searchParams.get('modo') === 'revision';
  // Snapshot histórico (RevisionPanel → Visualizar → Versiones): de solo
  // lectura, ver guard en `guardar`/`aprobarCadena` y el banner más abajo.
  // `useCargarBorradorCv` ya intercambió `datosAgente` por el snapshot correcto.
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

  const [proyecto, setProyecto] = useState<ProyectoCV | null>(null);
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

  const [tipoOcupacional, setTipoOcupacional] = useState(false);
  const [tipoAmbiental, setTipoAmbiental] = useState(false);

  const [roster, setRoster] = useState<RosterPersonalCV[]>([]);
  const [personalId, setPersonalId] = useState('');
  const [superintendencia, setSuperintendencia] = useState('');
  const [codSapEvaluado, setCodSapEvaluado] = useState('');
  const catalogosSap = useCatalogosSap();
  // Supervisor del área del colaborador: independiente del "Supervisor de
  // Ceneris"/"Supervisor Responsable" (mismo catálogo, ver más abajo) — este
  // campo queda vacío para que el monitorista lo escriba a mano.
  const [supervisor, setSupervisor] = useState('');
  const [numeroEquipo, setNumeroEquipo] = useState('');
  // "Opera equipo" es un valor derivado, no un estado propio: si el monitorista
  // llena el número de equipo, el bloque de la derecha pasa a "Estado del equipo
  // línea amarilla o pesado"; si lo deja vacío, muestra "Verificación de
  // controles implementados" (confirmado por el cliente: es automático).
  const operaEquipo = numeroEquipo.trim() !== '';
  const controlesImplementados = useControlesImplementados();
  const [seg, setSeg] = useState('');
  const [nombreColaborador, setNombreColaborador] = useState('');
  const [dniColaborador, setDniColaborador] = useState('');
  const [puestoEvaluado, setPuestoEvaluado] = useState('');
  const [fechaCampo, setFechaCampo] = useState(() => caFecha || fechaHoyLocal());
  const [jornadaLaboral, setJornadaLaboral] = useState('');
  const [regimen, setRegimen] = useState('');
  const [regimenOtro, setRegimenOtro] = useState('');

  const rosterDelPuesto = useRosterDelPuesto(roster, puestoEvaluado);

  // Puesto y superintendencia son espejo de solo lectura del colaborador: se
  // sueltan con él para no dejar el puesto de una persona junto al nombre de otra.
  const limpiarColaborador = useCallback(() => { setPersonalId(''); setDniColaborador(''); setCodSapEvaluado(''); setPuestoEvaluado(''); setSuperintendencia(''); }, []);
  const seleccionarColaborador = useCallback((p: RosterPersonalCV) => {
    setNombreColaborador(`${p.apellidos} ${p.nombres}`.trim());
    setDniColaborador(p.dni); setPuestoEvaluado(p.cargo ?? ''); setPersonalId(p.id);
    setCodSapEvaluado(p.codSap ?? '');
    // Superintendencia del listado SAP: viaja con el roster, sin llamada de
    // red, para que se autocomplete igual con o sin internet.
    setSuperintendencia(p.superintendencia ?? '');
  }, []);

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
  const [modalValores, setModalValores] = useState({
    fecha: fechaHoyLocal(), temperatura: '', presion: '', humedad: '', clima: '', supervisor: '',
  });
  const guardarModal = () => {
    setTemperatura(modalValores.temperatura);
    setPresion(modalValores.presion);
    setHumedad(modalValores.humedad);
    setClima(modalValores.clima);
    setModalAbierto(false);
  };

  // Toda "Información Técnica" arranca vacía: el monitorista la llena en campo.
  const [bombaModelo, setBombaModelo] = useState('');
  const [numeroSerieBomba, setNumeroSerieBomba] = useState('');
  const [calibrador, setCalibrador] = useState('');
  // "PROMEDIO DE CALIBRACIÓN" en el Excel real (nombre de estado heredado de
  // una etiqueta equivocada del front, "Tasa de Flujo"): promedio de pre/post
  // calibración, no un valor manual. Se recalcula solo (ver `promedioCalibracionCalc`
  // más abajo); si el borrador viejo trae un valor guardado y todavía no hay
  // pre/post, se usa ese como respaldo hasta que el monitorista los complete.
  const [tasaFlujoDer, setTasaFlujoDer] = useState('');
  const [precalibracion, setPrecalibracion] = useState('');
  const [fotoPrecalibracion, setFotoPrecalibracion] = useState<File | null>(null);
  const [fotoPreviewPrecalibracion, setFotoPreviewPrecalibracion] = useState<string | null>(null);
  const [postcalibracion, setPostcalibracion] = useState('');
  const [fotoPostcalibracion, setFotoPostcalibracion] = useState<File | null>(null);
  const [fotoPreviewPostcalibracion, setFotoPreviewPostcalibracion] = useState<string | null>(null);
  const [metodologiaMuestreo, setMetodologiaMuestreo] = useState('');
  const [medioMuestreo, setMedioMuestreo] = useState('');
  const [ciclon, setCiclon] = useState('');
  const [flujoEvaluacion, setFlujoEvaluacion] = useState('');
  const [estrategiaEvaluacion, setEstrategiaEvaluacion] = useState('');
  const [leo, setLeo] = useState('');
  const [periodoEvaluacion, setPeriodoEvaluacion] = useState('');
  const [estatusOperacion, setEstatusOperacion] = useState('');
  const [estrategiaMuestreo, setEstrategiaMuestreo] = useState('');

  const [muestreo, setMuestreo] = useState<MuestreoRow[]>([{ ...MUESTREO_VACIO }]);
  const setMuestreoCampo = (idx: number, key: keyof MuestreoRow, value: string) =>
    setMuestreo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  const addMuestreo = () => setMuestreo((prev) => [...prev, { ...MUESTREO_VACIO }]);
  const removeMuestreo = (idx: number) => setMuestreo((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));

  /** Promedio de pre/post calibración ("PROMEDIO DE CALIBRACIÓN" del Excel real). */
  const promedioCalibracionCalc = useMemo(() => {
    const pre = Number(precalibracion);
    const post = Number(postcalibracion);
    if (precalibracion.trim() === '' || postcalibracion.trim() === '' || Number.isNaN(pre) || Number.isNaN(post)) {
      return null;
    }
    return Math.round(((pre + post) / 2) * 10000) / 10000;
  }, [precalibracion, postcalibracion]);

  const tiempoTotalMinCalc = useMemo(() => {
    const total = muestreo.reduce((acc, m) => acc + (calcularTiempoTotalMin(m.horaInicio, m.horaFin) ?? 0), 0);
    return total > 0 ? total : null;
  }, [muestreo]);
  const volumenAireCalc = useMemo(() => {
    const flujo = Number(flujoEvaluacion);
    if (tiempoTotalMinCalc == null || Number.isNaN(flujo) || flujo <= 0) return null;
    return Math.round(tiempoTotalMinCalc * flujo * 100) / 100;
  }, [tiempoTotalMinCalc, flujoEvaluacion]);

  const [fuentesExposicion, setFuentesExposicion] = useState('');
  const [actividadMayorInfluencia, setActividadMayorInfluencia] = useState('');
  const [fuenteExposicionAsociada, setFuenteExposicionAsociada] = useState('');
  const [consideracion1, setConsideracion1] = useState('');
  const [consideracion2, setConsideracion2] = useState('');
  const [consideracion3, setConsideracion3] = useState('');
  const [consideracion4, setConsideracion4] = useState('');

  const [estadoEquipo, setEstadoEquipo] = useState<EstadoEquipoFila[]>(ESTADO_EQUIPO_VACIO);
  const setEstadoEquipoCampo = (idx: number, key: keyof EstadoEquipoFila, value: string | boolean) =>
    setEstadoEquipo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  const [otrosEquipo, setOtrosEquipo] = useState('');
  const [zonasTrabajo, setZonasTrabajo] = useState('');
  const [comentariosAdicionales, setComentariosAdicionales] = useState('');

  const [photoFields, setPhotoFields] = useState<FotoDinamica[]>(() => [nuevaFotoDinamica(), nuevaFotoDinamica(), nuevaFotoDinamica(), nuevaFotoDinamica()]);
  const cantidadImagenes = useMemo(() => photoFields.filter((f) => f.file).length, [photoFields]);
  const fotosAmbienteGuardadas = useMemo(
    () => fotosGuardadas.fotos.filter((f) => !NOMBRES_FOTO_FIJOS.has(f.fotoNombre ?? '')),
    [fotosGuardadas.fotos],
  );
  const savedUrlPara = (nombre: string): string | null => {
    const foto = fotosGuardadas.porNombre(nombre);
    return foto ? urlFotoFicha(foto.fotoUrl) : null;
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
          cvFetchCache<ProyectoCV[]>('/monitoreo/proyectos?programa=CV'),
          cvFetchCache<AgenteApi[]>('/monitoreo/agentes'),
          cvFetchCache<RosterPersonalCV[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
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
  useCargarBorradorCv((f) => {
    const str = (v: unknown): string => (typeof v === 'string' ? v : '');
    const num = (v: unknown): string => (v == null || v === '' ? '' : String(v));
    const bool = (v: unknown): boolean => v === true;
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

    const tipoMonitoreo = obj(d.tipoMonitoreo);
    setTipoOcupacional(bool(tipoMonitoreo.ocupacional));
    setTipoAmbiental(bool(tipoMonitoreo.ambiental));
    setSuperintendencia(str(d.superintendencia));
    setSupervisor(str(d.supervisor));
    setNumeroEquipo(str(d.numeroEquipo));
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
    setBombaModelo(str(infoTecnica.bombaModelo));
    setNumeroSerieBomba(str(infoTecnica.numeroSerieBomba));
    setCalibrador(str(infoTecnica.calibrador));
    setCiclon(str(infoTecnica.ciclon));
    setMetodologiaMuestreo(str(infoTecnica.metodologiaMuestreo));
    setMedioMuestreo(str(infoTecnica.medioMuestreo));
    setFlujoEvaluacion(num(infoTecnica.flujoEvaluacion));
    setPeriodoEvaluacion(str(infoTecnica.periodoEvaluacion));
    setEstatusOperacion(str(infoTecnica.estatusOperacion));
    setEstrategiaMuestreo(str(infoTecnica.estrategiaMuestreo));
    setEstrategiaEvaluacion(str(infoTecnica.estrategiaEvaluacion));
    setLeo(str(infoTecnica.leo));
    setPrecalibracion(num(infoTecnica.precalibracion));
    setPostcalibracion(num(infoTecnica.postcalibracion));
    setTasaFlujoDer(num(infoTecnica.tasaFlujoDer));

    const resultados = obj(d.resultadosEvaluacion);
    const muestreoArr = arr(resultados.muestreo) as MuestreoRow[];
    if (muestreoArr.length) setMuestreo(muestreoArr);
    setFuentesExposicion(str(resultados.fuentesExposicion));
    setActividadMayorInfluencia(str(resultados.actividadMayorInfluencia));
    setFuenteExposicionAsociada(str(resultados.fuenteExposicionAsociada));
    const consideraciones = arr(resultados.consideracionesAdicionales) as string[];
    setConsideracion1(consideraciones[0] ?? '');
    setConsideracion2(consideraciones[1] ?? '');
    setConsideracion3(consideraciones[2] ?? '');
    setConsideracion4(consideraciones[3] ?? '');
    const estadoEquipoArr = arr(resultados.estadoEquipo) as EstadoEquipoFila[];
    if (estadoEquipoArr.length) setEstadoEquipo(estadoEquipoArr);
    setOtrosEquipo(str(resultados.otrosEquipo));
    setZonasTrabajo(str(resultados.zonasTrabajo));
    setComentariosAdicionales(str(resultados.comentariosAdicionales));

    setResponsableEvaluacion(str(f.creadoPorNombre) || str(d.responsableEvaluacion));
    setSupervisorResponsable(str(d.supervisorResponsable));
    setResponsableRevision(str(d.responsableRevision));
  });

  const volver = () => router.push(`/inicioCV/nueva-ficha${proyectoIdParam ? `?proyectoId=${proyectoIdParam}` : ''}`);

  // Inventario único de las fotos del formulario. Lo consumen los dos
  // caminos de guardado —la subida directa y la cola offline— para que una
  // ficha sincronizada después traiga exactamente las mismas etiquetas que
  // una guardada con red.
  //
  // `fotoNombre` identifica de qué campo salió cada foto: sin esa etiqueta
  // no hay forma de saber cuál es cuál al reabrir el borrador ni de
  // exportarlas a su ancla correcta.
  const fotosDelFormulario = (): FotoDelFormularioCv[] => [
    { file: fotoRegistro1, nombre: 'Fotografía 1', limpiar: () => handleFotoRegistro(1, null) },
    { file: fotoRegistro2, nombre: 'Fotografía 2', limpiar: () => handleFotoRegistro(2, null) },
    { file: fotoPrecalibracion, nombre: 'Foto de precalibración', limpiar: () => handleFotoPrecalibracion(null) },
    { file: fotoPostcalibracion, nombre: 'Foto de postcalibración', limpiar: () => handleFotoPostcalibracion(null) },
    ...photoFields.map((f, idx) => ({
      file: f.file,
      nombre: f.descripcion.trim() || `Registro fotográfico ${idx + 1}`,
      limpiar: () => setPhotoFieldFile(f.id, null),
    })),
  ];

  const subirFotos = async (fichaId: string) => {
    // Se limpia cada campo justo después de subirlo para que un segundo
    // "Guardar" no vuelva a subir la misma foto como una duplicada.
    for (const { file, nombre, limpiar } of fotosDelFormulario()) {
      if (!file) continue;
      const form = new FormData();
      form.append('foto', file);
      form.append('fotoNombre', nombre);
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos`, { method: 'POST', body: form, isFormData: true });
      limpiar();
    }
  };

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
    // En `agentes_monitoreo` el nombre canónico es "COV" (ver
    // agentes-catalogo.constants.ts); "COVs" es el legado previo a la fusión.
    const agente = agentes.find((a) => NOMBRES_AGENTE_VOC.includes(a.nombre));
    if (!agente) { setError('No se encontró el agente "COV" (Gases VOC). Vuelva a intentarlo.'); return; }
    setError(null); setExito(null); setGuardando(accion);
    try {
      const primeraMuestra = muestreo[0];
      const datosAgente = {
        tipoMonitoreo: { ocupacional: tipoOcupacional, ambiental: tipoAmbiental },
        superintendencia, supervisor, operaEquipo, numeroEquipo, seg, jornadaLaboral,
        regimen: regimen === 'Otro' ? regimenOtro : regimen,
        condicionesAmbientales: { temperatura: numOrUndef(temperatura), presion: numOrUndef(presion), humedad: numOrUndef(humedad), clima },
        protectorRespiratorio: { tipo: tipoProtector, marcaModelo: marcaModeloProtector, filtrosUsados },
        informacionTecnica: {
          bombaModelo, numeroSerieBomba, calibrador, ciclon, metodologiaMuestreo, medioMuestreo,
          flujoEvaluacion: numOrUndef(flujoEvaluacion), periodoEvaluacion, estatusOperacion, estrategiaMuestreo,
          estrategiaEvaluacion, leo, precalibracion: numOrUndef(precalibracion), postcalibracion: numOrUndef(postcalibracion),
          tasaFlujoDer: numOrUndef(promedioCalibracionCalc != null ? String(promedioCalibracionCalc) : tasaFlujoDer),
        },
        resultadosEvaluacion: {
          muestreo: muestreo.filter((m) => m.codigoFiltro.trim() || m.descripcionActividades.trim())
            .map((m) => ({ ...m, tiempoTotalMin: calcularTiempoTotalMin(m.horaInicio, m.horaFin) })),
          fuentesExposicion,
          tiempoTotalMin: tiempoTotalMinCalc ?? undefined,
          volumenAire: volumenAireCalc ?? undefined,
          actividadMayorInfluencia, fuenteExposicionAsociada,
          consideracionesAdicionales: [consideracion1, consideracion2, consideracion3, consideracion4],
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
        // Sin esto, `MonitoreoPolvoService.validarGenerar` rechaza "Guardar y
        // generar reporte" con "Ingrese al menos un valor de concentración
        // (TWA o máx.)": el resultado de laboratorio llega días después por
        // otro canal, así que lo medible en campo es el volumen de aire.
        // Mismo mapeo que Arsénico, Humos Metálicos, Plomo, Neblina Ácida y
        // Ácido Inorgánico Volátil.
        valorMax: volumenAireCalc ?? undefined,
        datosAgente,
      };
      // `GuardarFichaPolvoDto` es genérico (equipo como texto libre en `datosAgente`,
      // sin FK), y es el mismo endpoint que ya usan arsénico, plomo, metales pesados
      // y neblina ácida. No se crea uno dedicado idéntico solo para VOC.
      // Sin conexión: la ficha queda como borrador en este dispositivo, con sus
      // fotos, y sube sola al volver la red (modules/cerro-verde/cv-offline.ts).
      if (!hayInternet) {
        const guardado = await guardarOfflineCv({
          fichaId,
          rutaAgente: 'gases-voc',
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
        router.push(urlBorradoresCv(proyectoIdParam, guardado.idLocal));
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
        router.push(urlBorradoresCv(proyectoIdParam, res.fichaId));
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
  const handleFotoPrecalibracion = (file: File | null) => {
    if (fotoPreviewPrecalibracion) URL.revokeObjectURL(fotoPreviewPrecalibracion);
    setFotoPrecalibracion(file);
    setFotoPreviewPrecalibracion(file ? URL.createObjectURL(file) : null);
  };
  const handleFotoPostcalibracion = (file: File | null) => {
    if (fotoPreviewPostcalibracion) URL.revokeObjectURL(fotoPreviewPostcalibracion);
    setFotoPostcalibracion(file);
    setFotoPreviewPostcalibracion(file ? URL.createObjectURL(file) : null);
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
            style={{ background: BTN_PRIMARY_BG }}>
            Volver a Fichas de campo
          </button>
        </div>
      </div>
    );
  }

  const sectionAnim = (idx: number) =>
    `transition-all duration-300 ${seccionesVisibles[idx] ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'}`;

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
          <span className="text-lg font-black tracking-tight" style={{ color: '#d4541e' }}>
            <span className="inline-flex items-center gap-1">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="12" cy="12" r="10" stroke="#d4541e" strokeWidth="2" fill="none"/>
                <path d="M8 12 C8 8, 16 8, 16 12 C16 16, 8 16, 8 12Z" fill="#d4541e"/>
              </svg>
              Ceneris
            </span>
          </span>
        </div>
        <h1 className="text-white text-sm font-bold uppercase tracking-wider hidden sm:block">
          Registro de Monitoreo - Gases (VOC)
        </h1>
        <div className="flex items-center gap-2">
          {modoRevision && versionHistorica ? null : modoRevision ? (
            <>
              {!editando ? (
                <>
                  <button type="button" onClick={() => { setEditando(true); setExito(null); }}
                    className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                    style={{ background: BTN_PRIMARY_BG }}>
                    EDITAR
                  </button>
                  {estadoActual !== 'aprobada' && (
                    <button type="button" onClick={() => void aprobarCadena()} disabled={guardando !== null}
                      className="px-3 h-7 rounded text-[11px] font-bold text-black transition-all duration-150 hover:scale-[1.02] disabled:opacity-60"
                      style={{ background: 'rgb(255, 225, 108)' }}>
                      {guardando === 'aprobar' ? 'APROBANDO...' : 'APROBAR CADENA'}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button type="button" onClick={() => void guardar('editar_revision')} disabled={guardando !== null}
                    className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                    style={{ background: BTN_PRIMARY_BG }}>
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
              style={{ background: BTN_PRIMARY_BG }}>
              {guardando === 'generar' ? 'GENERANDO...' : 'GENERAR REPORTE'}
            </button>
          ) : (
            <>
              <button type="button" onClick={() => void guardar('borrador')} disabled={guardando !== null}
                className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                style={{ background: BTN_PRIMARY_BG }}>
                {guardando === 'borrador' ? 'GUARDANDO...' : 'GUARDAR BORRADOR'}
              </button>
              <button type="button" onClick={() => void guardar('pasar_revision')} disabled={guardando !== null}
                className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
                style={{ background: BTN_PRIMARY_BG }}>
                {guardando === 'pasar_revision' ? 'ENVIANDO...' : 'PASAR A REVISIÓN'}
              </button>
            </>
          )}
          <EstadoConexionBadge />
          {!incrustado && (
            <button type="button" onClick={volver}
              className="px-3 h-7 rounded text-[11px] font-bold text-white transition-all duration-150 hover:scale-[1.02]"
              style={{ background: BTN_PRIMARY_BG }}>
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

        {/* FILA TIPO */}
        <div className="bg-white rounded border border-[#ccc] p-3 flex items-center gap-6 flex-wrap">
          <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
            <input type="checkbox" checked={tipoOcupacional} onChange={(e) => setTipoOcupacional(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#d4541e]" />
            OCUPACIONAL
          </label>
          <label className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
            <input type="checkbox" checked={tipoAmbiental} onChange={(e) => setTipoAmbiental(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#d4541e]" />
            AMBIENTAL
          </label>
        </div>

        {/* SECCIÓN 1 — DATOS DEL PUESTO Y PERSONAL EVALUADO */}
        <div className={sectionAnim(0)}>
          <SectionHeader title="Datos del Puesto y Personal Evaluado" />
          <div className="bg-white border border-t-0 border-[#ccc] p-4">
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,3fr)_minmax(0,3fr)_minmax(0,4fr)] gap-4">
              {/* Columna izquierda
                * El orden es el del llenado en campo, no el del formato impreso:
                * COLABORADOR → PUESTO → SUPERINTENDENCIA. El colaborador va
                * primero (se busca por código SAP, que es lo que el monitorista
                * tiene a la mano) y de él salen ya rellenos el puesto y la
                * superintendencia. El puesto sigue sirviendo también al revés:
                * si se elige primero, acota el buscador de colaboradores a esa
                * posición. Están todos los campos de siempre, solo movidos. */}
              <div className="flex flex-col gap-2.5">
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
                  <Field label="Número Equipo">
                    <input className={inputCls} value={numeroEquipo} onChange={(e) => setNumeroEquipo(e.target.value)} />
                  </Field>
                  <Field label="SEG">
                    <input className={inputCls} value={seg} onChange={(e) => setSeg(e.target.value)} />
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

              {/* Columna centro — Registro Fotográfico */}
              <div className="flex flex-col gap-2.5">
                <span className={labelCls}>Registro Fotográfico</span>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-gray-300 rounded h-40 flex items-center justify-center overflow-hidden relative">
                    {fotoPreview1 || savedUrlPara('Fotografía 1') ? (
                      <img src={fotoPreview1 ?? savedUrlPara('Fotografía 1') ?? ''} alt="Foto 1" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-gray-500 text-[10px]">Sin imagen</span>
                    )}
                    <ImagePasteInput overlay className="absolute inset-0 opacity-0 cursor-pointer"
                      onChange={(e) => handleFotoRegistro(1, e.target.files?.[0] ?? null)} />
                    {!fotoPreview1 && fotosGuardadas.porNombre('Fotografía 1') && (
                      <button type="button"
                        onClick={() => fotosGuardadas.eliminar(fotosGuardadas.porNombre('Fotografía 1')!.id)}
                        className="absolute top-1 right-1 bg-white/80 rounded p-0.5 text-red-500 hover:text-red-700">
                        <IconTrash size={12} />
                      </button>
                    )}
                  </div>
                  <div className="bg-gray-300 rounded h-40 flex items-center justify-center overflow-hidden relative">
                    {fotoPreview2 || savedUrlPara('Fotografía 2') ? (
                      <img src={fotoPreview2 ?? savedUrlPara('Fotografía 2') ?? ''} alt="Foto 2" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-gray-500 text-[10px]">Sin imagen</span>
                    )}
                    <ImagePasteInput overlay className="absolute inset-0 opacity-0 cursor-pointer"
                      onChange={(e) => handleFotoRegistro(2, e.target.files?.[0] ?? null)} />
                    {!fotoPreview2 && fotosGuardadas.porNombre('Fotografía 2') && (
                      <button type="button"
                        onClick={() => fotosGuardadas.eliminar(fotosGuardadas.porNombre('Fotografía 2')!.id)}
                        className="absolute top-1 right-1 bg-white/80 rounded p-0.5 text-red-500 hover:text-red-700">
                        <IconTrash size={12} />
                      </button>
                    )}
                  </div>
                </div>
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
          * Layout de rejilla del formato oficial de VOC (no el de la familia
          * de Polvo): a la izquierda los datos del muestreo, a la derecha la
          * columna de tasa de flujo con pre/postcalibración y sus fotos. */}
        <div className={sectionAnim(1)}>
          <SectionHeader title="Información Técnica" />
          <div className="bg-white border border-t-0 border-[#ccc] p-4">
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] gap-4">

              {/* ── Columna izquierda ──────────────────────────────────── */}
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1.6fr]">
                  <Celda label="Bomba Usada (Modelo)">
                    <select className={selectCls} value={bombaModelo} onChange={(e) => setBombaModelo(e.target.value)}>
                      <option value="">Seleccione...</option>
                      {optsBomba.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Celda>
                  <Celda label="Número de Serie">
                    <input className={inputCls} value={numeroSerieBomba} onChange={(e) => setNumeroSerieBomba(e.target.value)} />
                  </Celda>
                  <Celda label="Modelo y Número de Serie del Calibrador">
                    <select className={selectCls} value={calibrador} onChange={(e) => setCalibrador(e.target.value)}>
                      <option value="">Seleccione...</option>
                      {optsCalibrador.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Celda>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-[1.3fr_1.3fr_0.9fr_1fr]">
                  <Celda label="Metodología de Muestreo">
                    <textarea
                      className={`${textareaCls} h-20 text-center`}
                      placeholder={METODOLOGIA_VOC_EJEMPLO}
                      value={metodologiaMuestreo}
                      onChange={(e) => setMetodologiaMuestreo(e.target.value)}
                    />
                  </Celda>
                  <Celda label="Medio de Muestreo">
                    <textarea
                      className={`${textareaCls} h-20`}
                      placeholder={MEDIO_MUESTREO_VOC_EJEMPLO}
                      value={medioMuestreo}
                      onChange={(e) => setMedioMuestreo(e.target.value)}
                    />
                  </Celda>
                  <Celda label="Ciclón">
                    <select className={`${selectCls} text-center`} value={ciclon} onChange={(e) => setCiclon(e.target.value)}>
                      <option value="">Seleccione...</option>
                      {optsCiclon.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Celda>
                  <Celda label={<>Flujo de Evaluación<br />(L/min)</>}>
                    <input type="number" step="0.01" className={`${inputCls} text-center`}
                      value={flujoEvaluacion} onChange={(e) => setFlujoEvaluacion(e.target.value)} />
                  </Celda>
                </div>

                {/* "Estrategia de Evaluación" es el encabezado que agrupa los
                  * tres selects de abajo; el L.E.O. ocupa la cuarta columna. */}
                <div className="grid grid-cols-1 sm:grid-cols-[3fr_1.4fr] gap-x-3">
                  <CeldaTitulo label="Estrategia de Evaluación" />
                  <CeldaTitulo label="* L.E.O. (mg/m3)" />

                  <div className="grid grid-cols-1 sm:grid-cols-3">
                    <Celda label="Periodo de Evaluación">
                      <select className={selectCls} value={periodoEvaluacion} onChange={(e) => setPeriodoEvaluacion(e.target.value)}>
                        <option value="">Seleccione...</option>
                        {optsPeriodo.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </Celda>
                    <Celda label="Estatus de la Operación">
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

                  {/* Criterio técnico: en VOC no es un número, depende del
                    * analito reportado, por eso es texto libre. */}
                  <div className="flex flex-col border border-t-0 border-[#ccc] bg-[#e4e4e4] p-3">
                    <input className={`${inputCls} text-center`} placeholder={LEO_VOC_EJEMPLO}
                      value={leo} onChange={(e) => setLeo(e.target.value)} />
                  </div>
                </div>
              </div>

              {/* ── Columna derecha — Tasa de flujo ────────────────────── */}
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(110px,0.45fr)] gap-3">
                <div className="flex flex-col">
                  <CeldaTitulo label="Tasa de Flujo (L/min)" />
                  <div className="flex flex-col gap-2 border border-t-0 border-[#ccc] bg-[#e4e4e4] p-2">
                    <CeldaTitulo label="Precalibración" />
                    <input type="number" step="0.01" className={`${inputCls} text-center`}
                      value={precalibracion} onChange={(e) => setPrecalibracion(e.target.value)} />
                    <div className="relative flex h-40 items-center justify-center overflow-hidden bg-white">
                      {fotoPreviewPrecalibracion || savedUrlPara('Foto de precalibración') ? (
                        <img src={fotoPreviewPrecalibracion ?? savedUrlPara('Foto de precalibración') ?? ''}
                          alt="Foto precalibración" className="h-full w-full object-cover" />
                      ) : (
                        <span className="text-[10px] text-gray-400">Foto precalibración</span>
                      )}
                      <ImagePasteInput overlay className="absolute inset-0 cursor-pointer opacity-0"
                        onChange={(e) => handleFotoPrecalibracion(e.target.files?.[0] ?? null)} />
                      {!fotoPreviewPrecalibracion && fotosGuardadas.porNombre('Foto de precalibración') && (
                        <button type="button"
                          onClick={() => fotosGuardadas.eliminar(fotosGuardadas.porNombre('Foto de precalibración')!.id)}
                          className="absolute right-1 top-1 rounded bg-white/80 p-0.5 text-red-500 hover:text-red-700">
                          <IconTrash size={12} />
                        </button>
                      )}
                    </div>

                    <CeldaTitulo label="Postcalibración" />
                    <input type="number" step="0.01" className={`${inputCls} text-center`}
                      value={postcalibracion} onChange={(e) => setPostcalibracion(e.target.value)} />
                    <div className="relative flex h-40 items-center justify-center overflow-hidden bg-white">
                      {fotoPreviewPostcalibracion || savedUrlPara('Foto de postcalibración') ? (
                        <img src={fotoPreviewPostcalibracion ?? savedUrlPara('Foto de postcalibración') ?? ''}
                          alt="Foto postcalibración" className="h-full w-full object-cover" />
                      ) : (
                        <span className="text-[10px] text-gray-400">Foto postcalibración</span>
                      )}
                      <ImagePasteInput overlay className="absolute inset-0 cursor-pointer opacity-0"
                        onChange={(e) => handleFotoPostcalibracion(e.target.files?.[0] ?? null)} />
                      {!fotoPreviewPostcalibracion && fotosGuardadas.porNombre('Foto de postcalibración') && (
                        <button type="button"
                          onClick={() => fotosGuardadas.eliminar(fotosGuardadas.porNombre('Foto de postcalibración')!.id)}
                          className="absolute right-1 top-1 rounded bg-white/80 p-0.5 text-red-500 hover:text-red-700">
                          <IconTrash size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col">
                  <CeldaTitulo label="Promedio de Calibración" />
                  <div className="flex flex-1 items-center justify-center border border-t-0 border-[#ccc] bg-[#e4e4e4] p-3">
                    <input className={`${inputCls} text-center`} disabled
                      value={promedioCalibracionCalc ?? tasaFlujoDer} placeholder="Calculado" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SECCIÓN 3 — RESULTADOS DE EVALUACIÓN */}
        <div className={sectionAnim(2)}>
          <SectionHeader title="Resultados de Evaluación" />
          <div className="bg-white border border-t-0 border-[#ccc] p-4 flex flex-col gap-4">
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-4">
              {/* Tabla izquierda — Cassettes */}
              <div className="flex flex-col gap-3">
                {muestreo.map((m, idx) => {
                  const tiempoTotal = calcularTiempoTotalMin(m.horaInicio, m.horaFin);
                  return (
                    <div key={idx} className="border border-[#ccc] rounded p-3 flex flex-col gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold text-gray-600">Cassette {idx + 1}</span>
                        <button type="button" onClick={() => removeMuestreo(idx)} disabled={muestreo.length <= 1}
                          className="text-[10px] text-red-500 hover:text-red-700 disabled:opacity-40 flex items-center gap-0.5">
                          <IconTrash size={12} /> Eliminar
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <Field label="Hora de Inicio">
                          <input type="time" className={inputCls} value={m.horaInicio} onChange={(e) => setMuestreoCampo(idx, 'horaInicio', e.target.value)} />
                        </Field>
                        <Field label="Hora de Finalización">
                          <input type="time" className={inputCls} value={m.horaFin} onChange={(e) => setMuestreoCampo(idx, 'horaFin', e.target.value)} />
                        </Field>
                        <Field label="Tiempo Total (min)">
                          <input className={inputCls} value={tiempoTotal ?? ''} disabled placeholder="Auto" />
                        </Field>
                        <Field label="Código de Filtro">
                          <input className={inputCls} value={m.codigoFiltro} onChange={(e) => setMuestreoCampo(idx, 'codigoFiltro', e.target.value)} />
                        </Field>
                      </div>
                      <Field label="Descripción de Actividades">
                        <textarea className={textareaCls} rows={2} value={m.descripcionActividades}
                          onChange={(e) => setMuestreoCampo(idx, 'descripcionActividades', e.target.value)} />
                      </Field>
                      <Field label="Observaciones / Lugar-Área">
                        <textarea className={textareaCls} rows={2} value={m.observaciones}
                          onChange={(e) => setMuestreoCampo(idx, 'observaciones', e.target.value)} />
                      </Field>
                    </div>
                  );
                })}
                <button type="button" onClick={addMuestreo}
                  className="self-start flex items-center gap-1 px-3 h-7 rounded border border-[#ccc] text-[10px] font-bold text-gray-600 bg-white hover:bg-gray-50">
                  <IconPlus size={12} /> Añadir cassette
                </button>
              </div>

              {/* Bloque centro — Fuentes de Exposición */}
              <div className="flex flex-col gap-2 min-w-[180px]">
                <Field label="Fuentes de Exposición">
                  <textarea className={textareaCls} rows={3} value={fuentesExposicion} onChange={(e) => setFuentesExposicion(e.target.value)} />
                </Field>
              </div>

              {/* Bloque derecha — Estado del equipo, con la rejilla gris del formato oficial */}
              <div className="flex flex-col gap-[2px] min-w-0">
                <datalist id="cv-controles-implementados">
                  {controlesImplementados.map((o) => (
                    <option key={o} value={o} />
                  ))}
                </datalist>

                {/* Cabecera: título en píldora + rótulos de columna */}
                <div className={`${GRID_BOX} grid gap-[2px] grid-cols-[minmax(0,1.5fr)_64px_64px_minmax(0,1.6fr)]`}>
                  <div className={CELL}>
                    <span className={pillCls}>
                      {operaEquipo ? 'Estado del Equipo Línea Amarilla o Pesado' : 'Verificación de Controles Implementados'}
                    </span>
                  </div>
                  <div className={CELL}><span className={CELL_LABEL}>Bueno</span></div>
                  <div className={CELL}><span className={CELL_LABEL}>Deficiente</span></div>
                  <div className={CELL}><span className={CELL_LABEL}>Detalles Adicionales</span></div>
                </div>

                {/* Las 4 filas fijas del formato */}
                <div className={`${GRID_BOX} grid gap-[2px] grid-cols-[minmax(0,1.5fr)_64px_64px_minmax(0,1.6fr)]`}>
                  {ESTADO_EQUIPO_ETIQUETAS.map((etiqueta, idx) => (
                    <Fragment key={etiqueta}>
                      <div className={CELL}>
                        {operaEquipo ? (
                          <select className={gridSelectCls} value={estadoEquipo[idx]?.campo ?? ''}
                            onChange={(e) => setEstadoEquipoCampo(idx, 'campo', e.target.value)}>
                            <option value="">Seleccione...</option>
                            {optsEstadoEquipo.map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        ) : (
                          /* Catálogo cv_control_implementado, pero de texto libre: si el control
                             no está en la lista, el monitorista lo escribe. */
                          <input
                            className={gridInputCls}
                            list="cv-controles-implementados"
                            placeholder={`Control ${idx + 1}`}
                            value={estadoEquipo[idx]?.campo ?? ''}
                            onChange={(e) => setEstadoEquipoCampo(idx, 'campo', e.target.value)}
                          />
                        )}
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

            {/* Fila inferior de resultados */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 border-t border-[#ccc] pt-3">
              <Field label="Tiempo Total (min.)">
                <input className={inputCls} value={tiempoTotalMinCalc ?? '0.0'} disabled />
              </Field>
              <Field label="Volumen de Aire (L)">
                <input className={inputCls} value={volumenAireCalc ?? ''} disabled placeholder="Calculado" />
              </Field>
              <Field label="Actividad de Mayor Influencia">
                <textarea className={textareaCls} rows={2} value={actividadMayorInfluencia} onChange={(e) => setActividadMayorInfluencia(e.target.value)} />
              </Field>
              <Field label="Fuente de Exposición Asociada">
                <textarea className={textareaCls} rows={2} value={fuenteExposicionAsociada} onChange={(e) => setFuenteExposicionAsociada(e.target.value)} />
              </Field>
              <div className="flex flex-col gap-1.5">
                <span className={labelCls}>Consideraciones Adicionales</span>
                <input className={inputCls} value={consideracion1} onChange={(e) => setConsideracion1(e.target.value)} placeholder="1" />
                <input className={inputCls} value={consideracion2} onChange={(e) => setConsideracion2(e.target.value)} placeholder="2" />
                <input className={inputCls} value={consideracion3} onChange={(e) => setConsideracion3(e.target.value)} placeholder="3" />
                <input className={inputCls} value={consideracion4} onChange={(e) => setConsideracion4(e.target.value)} placeholder="4" />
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
                const previewSrc = f.previewUrl ?? (guardada ? urlFotoFicha(guardada.fotoUrl) : null);
                return (
                <div key={f.id} className="flex flex-col gap-1.5">
                  <div className="relative bg-gray-300 rounded h-44 flex items-center justify-center overflow-hidden">
                    {previewSrc ? (
                      <img src={previewSrc} alt={`Foto ${idx + 1}`} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-gray-500 text-[10px]">Sin imagen</span>
                    )}
                    <ImagePasteInput overlay className="absolute inset-0 opacity-0 cursor-pointer"
                      onChange={(e) => setPhotoFieldFile(f.id, e.target.files?.[0] ?? null)} />
                    {!f.previewUrl && guardada && (
                      <button type="button" onClick={() => fotosGuardadas.eliminar(guardada.id)}
                        className="absolute top-1 left-1 bg-white/80 rounded p-0.5 text-red-500 hover:text-red-700"
                        title="Eliminar foto guardada">
                        <IconTrash size={12} />
                      </button>
                    )}
                    {photoFields.length > 1 && (
                      <button type="button" onClick={() => removePhotoField(f.id)}
                        className="absolute top-1 right-1 bg-white/80 rounded p-0.5 text-red-500 hover:text-red-700">
                        <IconTrash size={12} />
                      </button>
                    )}
                  </div>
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
                desde /inicioCV/catalogos. Es el mismo Administrador de Contrato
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

export default function GasesVocCerroVerdePage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-7xl h-24 rounded animate-pulse bg-gray-200" />}>
      <GasesVocCerroVerdeContent />
    </Suspense>
  );
}
