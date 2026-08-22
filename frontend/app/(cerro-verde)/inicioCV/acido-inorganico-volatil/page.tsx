'use client';

import { useCallback, useEffect, useMemo, useState, Suspense, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { ErroresFichaModal } from '@/components/cerro-verde/ErroresFichaModal';
import { urlBorradoresCv } from '@/components/cerro-verde/FichasCampoTabs';
import ImagePasteInput from '@/components/cerro-verde/ImagePasteInput';
import { useControlesImplementados } from '@/modules/catalogos/useControlesImplementados';
import { useOpcionesCatalogo, CAMPO_RESPONSABLE_REVISION, CAMPO_SUPERVISOR_RESPONSABLE } from '@/modules/catalogos/useOpcionesCatalogo';
import { useCargarBorrador } from '@/app/(dashboard)/campo/useCargarBorrador';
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
import { EstadoConexionBadge } from '@/components/cerro-verde/EstadoConexionBadge';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { CAT_GENERAL, CAT_AGENTE } from '@/modules/catalogos/campos-catalogo';

const HEADER_BG = '#37474F';
const BTN_PRIMARY_BG = '#d4541e';
const ACCENT = '#F5A623';
const SURFACE_BG = '#f5f5f5';

const inputCls =
  'w-full min-w-0 border border-[#ccc] rounded px-2 h-7 text-xs text-gray-800 outline-none focus:border-[#F5A623] transition-colors duration-200 bg-white placeholder:text-gray-400 disabled:opacity-60 disabled:bg-gray-100 font-[\'Roboto_Condensed\',sans-serif]';
const selectCls = `${inputCls} appearance-none`;
const textareaCls =
  'w-full min-w-0 border border-[#ccc] rounded px-2 py-1.5 text-xs text-gray-800 outline-none focus:border-[#F5A623] transition-colors duration-200 bg-white resize-y font-[\'Roboto_Condensed\',sans-serif]';
const labelCls = 'block text-[10px] font-bold uppercase tracking-wide text-gray-600 mb-1 font-[\'Roboto_Condensed\',sans-serif]';

// Opciones tal cual el formato oficial (`28.07_ACIV-01_..._80284.xlsx`).
const JORNADA_OPTS = ['8 Horas', '12 Horas'];
const REGIMEN_OPTS = ['14x7', '10x10', '5X5', '5x2', '4x3', 'Otro'];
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
  'Mesa Labs / Defender 510 / 142827',
  'SKC / Chek - mate/16537682', 'SKC / Chek - mate/22553582 con rotámetro',
  'SKC / Chek - mate/16537682 con rotámetro',
];
/** Solo confirmado contra la cadena real: `NIOSH 7907`. */
const METODOLOGIA_OPTS = ['NIOSH 7907', 'Otro'];
const MEDIO_MUESTREO_EJEMPLO = 'Cassette de Cuarzo - 37 mm';
const CICLON_OPTS = ['N/A', 'SKC Aluminum Cyclone', 'Otro'];
const PERIODO_EVALUACION_OPTS = ['Tiempo Completo', 'Tiempo Parcial'];
const ESTATUS_OPERACION_OPTS = ['Capacidad Total', 'Capacidad Parcial', 'Mantenimiento', 'Parada', 'Construcción'];
const ESTRATEGIA_MUESTREO_OPTS = ['Típica', 'Peor de los casos', 'Queja', 'Conformidad'];
const DETALLES_ADICIONALES_OPTS = ['Verificado visualmente por Monitorista', 'Indicado por el Operador'];

/**
 * `* L.E.O. (ppm)` (celda `V39`) no es un número: el Excel real trae el
 * bloque de 4 líneas con los límites de los 3 ácidos que mide este agente
 * (HCl, HBr, HNO3) — todos en ppm, a diferencia de Neblina Ácida donde
 * algunos van en mg/m3. Cambia con la Jornada Laboral.
 *
 * ⚠ Solo el de 12 horas está confirmado contra la cadena real
 * (`28.07_ACIV-01_..._80284`). El de 8 horas queda en `null` a propósito
 * (mismo criterio que Neblina Ácida): son datos de seguridad ocupacional y
 * no hay forma de derivarlos sin una referencia real.
 */
const LEO_12_HORAS = [
  '12 HORAS',
  'Ácido Clorhídrico HCl 2 ppm',
  'Ácido Bromhídrico HBr 2 ppm',
  'Ácido Nítrico HNO3 1 ppm',
].join('\n');
const LEO_POR_JORNADA: Record<string, string | null> = {
  '12 Horas': LEO_12_HORAS,
  '8 Horas': null,
};

interface ProyectoCV { id: string; codigo: string | null; nombre: string; }
interface AgenteApi { id: string; nombre: string; }
interface MuestreoRow { horaInicio: string; horaFin: string; codigoFiltro: string; descripcionActividades: string; observaciones: string; }
interface ControlFila { campo: string; bueno: boolean; deficiente: boolean; detalles: string; }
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
const CONTROLES_VACIO: ControlFila[] = Array.from({ length: 4 }, () => ({ campo: '', bueno: false, deficiente: false, detalles: '' }));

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

function SectionHeader({ title }: { title: string }) {
  return (
    <div className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider" style={{ background: HEADER_BG }}>
      {title}
    </div>
  );
}

/* ── Celdas tipo tabla — igual look que Información Técnica de Gases VOC ── */
const celdaHeadCls =
  'flex items-center justify-center border border-[#ccc] bg-[#e4e4e4] px-2 py-2 text-center text-[10px] font-bold uppercase leading-tight tracking-wide text-gray-700';
const celdaBodyCls =
  'flex flex-1 items-center justify-center border border-t-0 border-[#ccc] bg-[#e4e4e4] px-3 py-3';

function Celda({ label, className, children }: { label: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={`flex flex-col ${className ?? ''}`}>
      <div className={celdaHeadCls}>{label}</div>
      <div className={celdaBodyCls}>{children}</div>
    </div>
  );
}

function CeldaTitulo({ label, className }: { label: ReactNode; className?: string }) {
  return <div className={`${celdaHeadCls} ${className ?? ''}`}>{label}</div>;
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
          <Field label="Presión (hPa)">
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

function AcidoInorganicoVolatilCerroVerdeContent() {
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
  const optsDetalles = useOpcionesCatalogo(CAT_GENERAL.DETALLES_ADICIONALES, DETALLES_ADICIONALES_OPTS);
  const optsMetodologia = useOpcionesCatalogo(CAT_AGENTE.ACIDO_INORGANICO_VOLATIL_METODOLOGIA, METODOLOGIA_OPTS);

  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  const proyectoIdParam = searchParams.get('proyectoId') ?? '';
  const caFecha = searchParams.get('caFecha') ?? '';
  const caSupervisorCeneris = searchParams.get('caSupervisorCeneris') ?? '';

  const modoRevision = searchParams.get('modo') === 'revision';
  // Snapshot histórico (RevisionPanel → Visualizar → Versiones): de solo
  // lectura, ver guard en `guardar`/`aprobarCadena` y el banner más abajo.
  // `useCargarBorrador` ya intercambió `datosAgente` por el snapshot correcto.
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
  const [estadoActual, setEstadoActual] = useState<string | null>(null);
  const [modalResultado, setModalResultado] = useState<{ titulo: string; mensaje: string } | null>(null);
  const fotosGuardadas = useFotosGuardadas(fichaId);

  const [roster, setRoster] = useState<RosterPersonalCV[]>([]);
  const [personalId, setPersonalId] = useState('');
  const [superintendencia, setSuperintendencia] = useState('');
  const [codSapEvaluado, setCodSapEvaluado] = useState('');
  // Supervisor del área del colaborador: independiente del "Supervisor de
  // Ceneris"/"Supervisor Responsable" (mismo catálogo, ver más abajo) — este
  // campo queda vacío para que el monitorista lo escriba a mano.
  const [supervisor, setSupervisor] = useState('');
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
  const seleccionarColaborador = useCallback((p: RosterPersonalCV) => {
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

  const [bombaModelo, setBombaModelo] = useState('XR 5000');
  const [numeroSerieBomba, setNumeroSerieBomba] = useState('');
  const [calibrador, setCalibrador] = useState('');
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
  const [leo, setLeo] = useState(LEO_12_HORAS);
  /** Cambia el bloque de L.E.O. al cambiar la jornada, sin pisar lo que el
   *  monitorista haya escrito a mano. */
  const cambiarJornada = (nueva: string) => {
    setJornadaLaboral(nueva);
    const porDefecto = Object.values(LEO_POR_JORNADA).filter((v): v is string => !!v);
    const sinTocar = leo.trim() === '' || porDefecto.includes(leo);
    if (sinTocar) setLeo(LEO_POR_JORNADA[nueva] ?? '');
  };
  const [periodoEvaluacion, setPeriodoEvaluacion] = useState('Tiempo Completo');
  const [estatusOperacion, setEstatusOperacion] = useState('Capacidad Total');
  const [estrategiaMuestreo, setEstrategiaMuestreo] = useState('Típica');

  const [muestreo, setMuestreo] = useState<MuestreoRow[]>([{ ...MUESTREO_VACIO }]);
  const setMuestreoCampo = (idx: number, key: keyof MuestreoRow, value: string) =>
    setMuestreo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  const addMuestreo = () => setMuestreo((prev) => [...prev, { ...MUESTREO_VACIO }]);
  const removeMuestreo = (idx: number) => setMuestreo((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));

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

  const [controles, setControles] = useState<ControlFila[]>(CONTROLES_VACIO);
  const setControlCampo = (idx: number, key: keyof ControlFila, value: string | boolean) =>
    setControles((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  const [otros, setOtros] = useState('');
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
  const [responsableRevision, setResponsableRevision] = useState('');
  const responsablesRevision = useOpcionesCatalogo(CAMPO_RESPONSABLE_REVISION);
  const supervisoresResponsables = useOpcionesCatalogo(CAMPO_SUPERVISOR_RESPONSABLE);

  const [seccionesVisibles, setSeccionesVisibles] = useState<boolean[]>([false, false, false, false]);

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
          apiFetch<ProyectoCV[]>('/monitoreo/proyectos?programa=CV'),
          apiFetch<AgenteApi[]>('/monitoreo/agentes'),
          apiFetch<RosterPersonalCV[]>(`/monitoreo/personal-proyecto?proyecto_id=${proyectoIdParam}`),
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

  useCargarBorrador((f) => {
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
    setBombaModelo(str(infoTecnica.bombaModelo) || 'XR 5000');
    setNumeroSerieBomba(str(infoTecnica.numeroSerieBomba));
    setCalibrador(str(infoTecnica.calibrador));
    setCiclon(str(infoTecnica.ciclon));
    setMetodologiaMuestreo(str(infoTecnica.metodologiaMuestreo));
    setMedioMuestreo(str(infoTecnica.medioMuestreo));
    setFlujoEvaluacion(num(infoTecnica.flujoEvaluacion));
    setPeriodoEvaluacion(str(infoTecnica.periodoEvaluacion) || 'Tiempo Completo');
    setEstatusOperacion(str(infoTecnica.estatusOperacion) || 'Capacidad Total');
    setEstrategiaMuestreo(str(infoTecnica.estrategiaMuestreo) || 'Típica');
    setLeo(str(infoTecnica.leo) || LEO_12_HORAS);
    setPrecalibracion(num(infoTecnica.precalibracion));
    setPostcalibracion(num(infoTecnica.postcalibracion));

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
    const controlesArr = arr(resultados.controles) as ControlFila[];
    if (controlesArr.length) setControles(controlesArr);
    setOtros(str(resultados.otros));
    setZonasTrabajo(str(resultados.zonasTrabajo));
    setComentariosAdicionales(str(resultados.comentariosAdicionales));

    setResponsableEvaluacion(str(f.creadoPorNombre) || str(d.responsableEvaluacion));
    setSupervisorResponsable(str(d.supervisorResponsable));
    setResponsableRevision(str(d.responsableRevision));
  });

  const volver = () => router.push(`/inicioCV/nueva-ficha${proyectoIdParam ? `?proyectoId=${proyectoIdParam}` : ''}`);

  const subirFotos = async (fichaId: string) => {
    const subirYLimpiar = async (file: File | null, nombre: string, limpiar: () => void) => {
      if (!file) return;
      const form = new FormData();
      form.append('foto', file);
      form.append('fotoNombre', nombre);
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos`, { method: 'POST', body: form, isFormData: true });
      limpiar();
    };
    await subirYLimpiar(fotoRegistro1, 'Fotografía 1', () => handleFotoRegistro(1, null));
    await subirYLimpiar(fotoRegistro2, 'Fotografía 2', () => handleFotoRegistro(2, null));
    await subirYLimpiar(fotoPrecalibracion, 'Foto de precalibración', () => handleFotoPrecalibracion(null));
    await subirYLimpiar(fotoPostcalibracion, 'Foto de postcalibración', () => handleFotoPostcalibracion(null));
    for (const [idx, f] of photoFields.entries()) {
      const nombre = f.descripcion.trim() || `Registro fotográfico ${idx + 1}`;
      await subirYLimpiar(f.file, nombre, () => setPhotoFieldFile(f.id, null));
    }
  };

  const guardar = async (accion: 'borrador' | 'pasar_revision' | 'generar' | 'editar_revision') => {
    if (versionHistorica) {
      setError('Estás viendo una versión histórica de solo lectura. Cierra esta ventana y entra a la ficha real para guardar cambios.');
      return;
    }
    if (!proyecto) { setError('Falta el proyecto. Vuelva a seleccionarlo.'); return; }
    const agente = agentes.find((a) => a.nombre === 'Ácido Inorgánico Volátil');
    if (!agente) { setError('No se encontró el agente "Ácido Inorgánico Volátil". Vuelva a intentarlo.'); return; }
    setError(null); setExito(null); setGuardando(accion);
    try {
      const primeraMuestra = muestreo[0];
      const datosAgente = {
        superintendencia, supervisor, seg, jornadaLaboral,
        regimen: regimen === 'Otro' ? regimenOtro : regimen,
        condicionesAmbientales: { temperatura: numOrUndef(temperatura), presion: numOrUndef(presion), humedad: numOrUndef(humedad), clima },
        protectorRespiratorio: { tipo: tipoProtector, marcaModelo: marcaModeloProtector, filtrosUsados },
        informacionTecnica: {
          bombaModelo, numeroSerieBomba, calibrador, ciclon, metodologiaMuestreo, medioMuestreo,
          flujoEvaluacion: numOrUndef(flujoEvaluacion), periodoEvaluacion, estatusOperacion, estrategiaMuestreo,
          leo, precalibracion: numOrUndef(precalibracion), postcalibracion: numOrUndef(postcalibracion),
        },
        resultadosEvaluacion: {
          muestreo: muestreo.filter((m) => m.codigoFiltro.trim() || m.descripcionActividades.trim())
            .map((m) => ({ ...m, tiempoTotalMin: calcularTiempoTotalMin(m.horaInicio, m.horaFin) })),
          fuentesExposicion,
          tiempoTotalMin: tiempoTotalMinCalc ?? undefined,
          volumenAire: volumenAireCalc ?? undefined,
          actividadMayorInfluencia, fuenteExposicionAsociada,
          consideracionesAdicionales: [consideracion1, consideracion2, consideracion3, consideracion4],
          controles, otros, zonasTrabajo, comentariosAdicionales,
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
        // Mismo mapeo que Neblina Ácida/Polvo/Arsénico/Plomo: sin al menos uno
        // de estos, `MonitoreoPolvoService.validarGenerar` rechaza "Guardar y
        // generar reporte" — el resultado de laboratorio llega días después
        // por otro canal, así que lo medible en campo es el volumen de aire.
        valorMax: volumenAireCalc ?? undefined,
        limitePermisible: numOrUndef(leo),
        notasCampo: comentariosAdicionales || undefined,
        datosAgente,
      };
      // `GuardarFichaPolvoDto` es genérico (equipo como texto libre en
      // `datosAgente`, sin FK) — el mismo endpoint que ya usan Neblina Ácida,
      // Gases VOC, Gases SO2/H2S, etc.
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
        router.push(urlBorradoresCv(proyectoIdParam, res.fichaId));
      }
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo guardar la ficha.'));
    } finally {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setGuardando(null);
    }
  };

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
          Registro de Monitoreo - Ácido Inorgánico Volátil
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
        className="flex-1 p-4 flex flex-col gap-4 max-w-[1600px] mx-auto w-full min-w-0 m-0 border-0 animate-[fadeIn_300ms_ease-out]"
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
        <ErroresFichaModal mensaje={error} onCerrar={() => setError(null)} />
        {exito && <div className="rounded border border-green-300 bg-green-50 px-3 py-2 text-xs text-green-700">{exito}</div>}

        {/* SECCIÓN A — DATOS DEL PUESTO Y PERSONAL EVALUADO */}
        <div className={sectionAnim(0)}>
          <SectionHeader title="Datos del Puesto y Personal Evaluado" />
          <div className="bg-white border border-t-0 border-[#ccc] p-4">
            <div className="grid grid-cols-1 lg:grid-cols-[30%_30%_40%] gap-4">
              {/* Columna izquierda */}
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
                <Field label="N° Registro">
                  <input className={`${inputCls} bg-gray-100`} value={codSapEvaluado} disabled placeholder="Se completa al elegir al colaborador" />
                </Field>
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
                <Field label="SEG">
                  <input className={inputCls} value={seg} onChange={(e) => setSeg(e.target.value)} />
                </Field>
                <Field label="Fecha de Monitoreo">
                  <input type="date" className={inputCls} value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} />
                </Field>
                <Field label="Jornada Laboral">
                  <select className={selectCls} value={jornadaLaboral} onChange={(e) => cambiarJornada(e.target.value)}>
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

        {/* SECCIÓN B — INFORMACIÓN TÉCNICA */}
        <div className={sectionAnim(1)}>
          <SectionHeader title="Información Técnica" />
          <div className="bg-white border border-t-0 border-[#ccc] p-4">
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] gap-4">
              {/* ── Columna izquierda ──────────────────────────────────── */}
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_1.6fr]">
                  <Celda label="Bomba Usada (Modelo)">
                    <select className={selectCls} value={bombaModelo} onChange={(e) => setBombaModelo(e.target.value)}>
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
                    <select className={`${selectCls} text-center`} value={metodologiaMuestreo} onChange={(e) => setMetodologiaMuestreo(e.target.value)}>
                      <option value="">Seleccione...</option>
                      {optsMetodologia.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </Celda>
                  <Celda label="Medio de Muestreo">
                    <input className={`${inputCls} text-center`} placeholder={MEDIO_MUESTREO_EJEMPLO}
                      value={medioMuestreo} onChange={(e) => setMedioMuestreo(e.target.value)} />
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

                <div className="grid grid-cols-1 sm:grid-cols-[3fr_1.4fr] gap-x-3">
                  <CeldaTitulo label="Estrategia de Evaluación" />
                  <CeldaTitulo label="* L.E.O. (ppm)" />

                  <div className="grid grid-cols-1 sm:grid-cols-3">
                    <Celda label="Periodo de Evaluación">
                      <select className={selectCls} value={periodoEvaluacion} onChange={(e) => setPeriodoEvaluacion(e.target.value)}>
                        {optsPeriodo.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </Celda>
                    <Celda label="Estatus de la Operación">
                      <select className={selectCls} value={estatusOperacion} onChange={(e) => setEstatusOperacion(e.target.value)}>
                        {optsEstatus.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </Celda>
                    <Celda label="Estrategia de Muestreo">
                      <select className={selectCls} value={estrategiaMuestreo} onChange={(e) => setEstrategiaMuestreo(e.target.value)}>
                        {optsEstrategia.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    </Celda>
                  </div>

                  <div className="flex flex-col border border-t-0 border-[#ccc] bg-[#e4e4e4] p-3">
                    <textarea className={`${textareaCls} text-center h-24`} value={leo} onChange={(e) => setLeo(e.target.value)} />
                    {LEO_POR_JORNADA[jornadaLaboral] ? (
                      <p className="mt-1 text-[10px] text-gray-500">
                        Bloque oficial para la jornada de <strong>{jornadaLaboral.toLowerCase()}</strong>. Puedes corregirlo.
                      </p>
                    ) : jornadaLaboral ? (
                      <p className="mt-1 text-[10px] text-amber-700">
                        Todavía no tenemos el bloque oficial de límites para la jornada de{' '}
                        <strong>{jornadaLaboral.toLowerCase()}</strong>: escríbelo a mano.
                      </p>
                    ) : (
                      <p className="mt-1 text-[10px] text-gray-500">
                        Elige la <strong>Jornada Laboral</strong> y el bloque de límites se ajusta solo.
                      </p>
                    )}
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
                      value={
                        precalibracion.trim() !== '' && postcalibracion.trim() !== ''
                          ? Math.round(((Number(precalibracion) + Number(postcalibracion)) / 2) * 100000) / 100000
                          : ''
                      }
                      placeholder="Calculado" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* SECCIÓN C — RESULTADOS DE EVALUACIÓN
          * A diferencia de Neblina Ácida/Polvo, este agente no tiene "Número
          * de Equipo": el formato oficial siempre muestra "Verificación de
          * Controles Implementados", sin el toggle a "Estado del Equipo". */}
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

              {/* Bloque derecha — Verificación de Controles Implementados */}
              <div className="flex flex-col gap-3">
                <div className="border border-[#ccc] rounded p-2">
                  <span className="text-[10px] font-bold text-gray-600 uppercase block text-center mb-2">Verificación de Controles Implementados</span>
                  <div className="flex flex-col gap-2">
                    <datalist id="cv-controles-implementados">
                      {controlesImplementados.map((o) => (
                        <option key={o} value={o} />
                      ))}
                    </datalist>
                    {controles.map((_, idx) => (
                      <div key={idx} className="grid grid-cols-[1fr_auto_auto_1fr] gap-2 items-end">
                        <Field label={`Control ${idx + 1}`}>
                          <input
                            className={inputCls}
                            list="cv-controles-implementados"
                            placeholder="Elija o escriba un control"
                            value={controles[idx]?.campo ?? ''}
                            onChange={(e) => setControlCampo(idx, 'campo', e.target.value)}
                          />
                        </Field>
                        <label className="flex items-center gap-1 h-7 text-[10px] text-gray-700">
                          <input type="checkbox" checked={controles[idx]?.bueno ?? false}
                            onChange={(e) => setControlCampo(idx, 'bueno', e.target.checked)}
                            className="w-3 h-3 accent-[#d4541e]" />
                          Bueno
                        </label>
                        <label className="flex items-center gap-1 h-7 text-[10px] text-gray-700">
                          <input type="checkbox" checked={controles[idx]?.deficiente ?? false}
                            onChange={(e) => setControlCampo(idx, 'deficiente', e.target.checked)}
                            className="w-3 h-3 accent-[#d4541e]" />
                          Deficiente
                        </label>
                        <Field label="Detalles Adicionales">
                          <select className={selectCls} value={controles[idx]?.detalles ?? ''}
                            onChange={(e) => setControlCampo(idx, 'detalles', e.target.value)}>
                            <option value="">Seleccione...</option>
                            {optsDetalles.map((o) => <option key={o} value={o}>{o}</option>)}
                          </select>
                        </Field>
                      </div>
                    ))}
                  </div>
                </div>
                <Field label="Otros">
                  <input className={inputCls} value={otros} onChange={(e) => setOtros(e.target.value)} />
                </Field>
                <Field label="Zona de Tránsito Durante la Actividad">
                  <input className={inputCls} value={zonasTrabajo} onChange={(e) => setZonasTrabajo(e.target.value)} />
                </Field>
                <Field label="Comentarios Adicionales">
                  <input className={inputCls} value={comentariosAdicionales} onChange={(e) => setComentariosAdicionales(e.target.value)} />
                </Field>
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

        {/* SECCIÓN D — REGISTRO FOTOGRÁFICO - AMBIENTE DE TRABAJO */}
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
        <div className={`${sectionAnim(3)} bg-white border border-[#ccc] rounded p-4`}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label="Responsable de la Evaluación (Monitorista)" required>
              <input className={`${inputCls} bg-gray-100`} value={responsableEvaluacion} disabled title="Se fija automáticamente al monitorista de campo que inició la cadena." />
            </Field>
            <Field label="Supervisor Responsable" required>
              <ComboSap valor={supervisorResponsable} opciones={supervisoresResponsables} inputCls={inputCls}
                placeholder="Escriba o elija el supervisor responsable" onChange={setSupervisorResponsable} />
            </Field>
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

export default function AcidoInorganicoVolatilCerroVerdePage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-7xl h-24 rounded animate-pulse bg-gray-200" />}>
      <AcidoInorganicoVolatilCerroVerdeContent />
    </Suspense>
  );
}
