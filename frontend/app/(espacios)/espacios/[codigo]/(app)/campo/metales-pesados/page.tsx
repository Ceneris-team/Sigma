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
const SURFACE_BG = '#f5f5f5';

const inputCls =
  'w-full min-w-0 rounded-lg bg-white border border-[#ccc] px-3 h-10 text-[13px] text-gray-800 outline-none focus:border-project transition-colors placeholder:text-gray-400 disabled:opacity-60';
const selectCls = `${inputCls} appearance-none`;
const textareaCls =
  'w-full min-w-0 rounded-lg bg-white border border-[#ccc] px-3 py-2 text-[13px] text-gray-800 outline-none focus:border-project transition-colors resize-y';
const fileCls =
  'w-full min-w-0 rounded-lg bg-white border border-dashed border-[#999] px-3 py-2 text-[12px] text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#f0f0f0] file:px-3 file:py-1.5 file:text-[12px] file:font-medium file:text-gray-700';
const labelCls = 'block text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-600 mb-1.5';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-xl border border-[#ccc] px-4 h-10 text-[13px] font-medium text-gray-800 hover:bg-gray-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

// ── Catálogos fijos de la especificación (Metales Pesados) ────────────────

const JORNADA_OPTS = ['8 Horas', '12 Horas'];
const REGIMEN_OPTS = ['14x7', '10x10', '5x2', '4x3', 'Otro'];
const CLIMA_OPTS = ['Soleado', 'Nublado', 'Lluvioso', 'Ventoso'];
const TIPO_PROTECTOR_OPTS = ['Descartable', 'Silicona media cara', 'Full Face', 'No Aplica'];
const MARCA_MODELO_PROTECTOR_OPTS = [
  '3M / 8511',
  '3M / 8576',
  '3M / 8577',
  '3M / 7502',
  '3M / 6300',
  '3M / 6800',
  'No Aplica',
];
const FILTROS_USADOS_OPTS = [
  '3M / 6003',
  '3M / 6003 con 3M / 7093',
  '3M / 2097',
  '3M / 7093',
  '3M / 6003 con paños retenedores de partículas',
  '3M / 2078',
  'No Aplica',
];
const BOMBA_OPTS = ['XR 5000', 'AirChek Touch', 'Otro'];
const CALIBRADOR_OPTS = [
  'SKC / Chek - mate/22553582',
  'Mesa Labs / Defender 520-M / 164815',
  'SKC / Chek - mate/16537682',
  'SKC / Chek - mate/22553582 con rotámetro',
  'SKC / Chek - mate/16537682 con rotámetro',
];
const METODOLOGIA_OPTS = ['NIOSH 7303', 'NIOSH 7082', 'Otro'];
const MEDIO_MUESTREO_OPTS = [
  'Cassette with cellulose ester membrane filter 0.8 μm pore size, 37 mm diameter',
  'Otro',
];
const CICLON_OPTS = ['No Aplica', 'SKC Aluminum Cyclone', 'Otro'];
const PERIODO_EVALUACION_OPTS = ['Tiempo Completo', 'Tiempo Parcial'];
const ESTATUS_OPERACION_OPTS = ['Capacidad Total', 'Capacidad Parcial', 'Mantenimiento', 'Parada', 'Construcción'];
const ESTRATEGIA_MUESTREO_OPTS = ['Típica', 'Peor de los casos', 'Queja', 'Conformidad'];
const ESTADO_EQUIPO_OPTS = [
  'Estado del sello de puerta',
  'Estado de gomas de puerta',
  'Funcionamiento sistema de ventilación',
  'Estado de láminas',
  'Colectores de Polvo',
  'Aspersores de Agua en Fajas',
  'Chancadora con paneles acústicos (CR-01)',
  'Presurizador de aire',
  'Gomas en puertas y ventanas',
  'Doble puerta',
  'Aire acondicionado',
  'Aspersores de Agua en Dump Pocket',
  'Campanas como Sistema de extracción',
  'En el sector 5 - sistema de extracción para polvo',
  'Mangas de extracción de polvo',
  'Caja acústica para equipos de rotapeo',
  'Uso de reactivo tenso activo, FC-1100',
  'Esfera de polipropileno sobre las celdas',
  'Mantas Nomad',
  'Uso de adaptador silenciador en pistola',
  'Uso de máscara Full Face con PAPR',
  'Uso de pistola para sopleteo marca Silver',
  'Uso de panel view',
  'Cámara de corte',
];
const ESTADO_EQUIPO_ETIQUETAS = [
  'Estado del sello de puerta',
  'Estado de gomas de puerta',
  'Funcionamiento sistema de ventilación',
  'Estado de láminas',
];
const DETALLES_ADICIONALES_OPTS = ['Verificado visualmente por Monitorista', 'Indicado por el Operador'];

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
interface MuestreoRow {
  horaInicio: string;
  horaFin: string;
  codigoFiltro: string;
  descripcionActividades: string;
  observaciones: string;
}
interface EstadoEquipoFila {
  campo: string;
  bueno: boolean;
  deficiente: boolean;
  detalles: string;
}
interface FotoDinamica {
  id: string;
  file: File | null;
  previewUrl: string | null;
  descripcion: string;
}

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

const MUESTREO_VACIO: MuestreoRow = {
  horaInicio: '',
  horaFin: '',
  codigoFiltro: '',
  descripcionActividades: '',
  observaciones: '',
};
const ESTADO_EQUIPO_VACIO: EstadoEquipoFila[] = ESTADO_EQUIPO_ETIQUETAS.map(() => ({
  campo: '',
  bueno: false,
  deficiente: false,
  detalles: '',
}));

/** Fecha local de hoy en formato YYYY-MM-DD (para precargar "Fecha de monitoreo"). */
function fechaHoyLocal(): string {
  const d = new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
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
    <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-6 flex flex-col gap-4">
      <div>
        <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>{title}</h2>
        {subtitle && <p className="text-[12px] text-gray-600 mt-0.5">{subtitle}</p>}
      </div>
      {children}
    </section>
  );
}

/**
 * Buscador de colaborador por CÓDIGO SAP (así lo hacen en campo, según lo confirmó
 * la ingeniera Jenny: identifican al colaborador por su número SAP, no por nombre).
 * Muestra nombre/DNI/puesto en la sugerencia solo como confirmación visual antes
 * de elegir. Un colaborador sin código SAP cargado en /personal no
 * aparece en los resultados.
 */

function MetalesPesadosPlantillaExcelContent() {
  // Opciones administrables desde /catalogos. El segundo argumento
  // es la lista que esta pantalla traía fija: se sigue usando mientras el
  // catálogo esté vacío o la petición falle (offline), así el desplegable
  // nunca se queda sin opciones.
  const optsJornada = useOpcionesCatalogo(CAT_GENERAL.JORNADA_LABORAL, JORNADA_OPTS);
  const optsRegimen = useOpcionesCatalogo(CAT_GENERAL.REGIMEN, REGIMEN_OPTS);
  const optsClima = useOpcionesCatalogo(CAT_GENERAL.CLIMA, CLIMA_OPTS);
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
  const optsMetodologia = useOpcionesCatalogo(CAT_AGENTE.METALES_PESADOS_METODOLOGIA, METODOLOGIA_OPTS);
  const optsMedioMuestreo = useOpcionesCatalogo(CAT_AGENTE.METALES_PESADOS_MEDIO_MUESTREO, MEDIO_MUESTREO_OPTS);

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

  // Tipo de monitoreo
  const [tipoOcupacional, setTipoOcupacional] = useState(false);
  const [tipoAmbiental, setTipoAmbiental] = useState(false);

  // Datos del puesto y personal evaluado
  const [roster, setRoster] = useState<RosterPersonalExcel[]>([]);
  const [personalId, setPersonalId] = useState('');
  const [superintendencia, setSuperintendencia] = useState('');
  const [codSapEvaluado, setCodSapEvaluado] = useState('');
  // Supervisor del área del colaborador: independiente del "Supervisor de
  // Ceneris"/"Supervisor Responsable" (mismo catálogo, ver más abajo) — este
  // campo queda vacío para que el monitorista lo escriba a mano.
  const [supervisor, setSupervisor] = useState('');
  const supervisoresResponsables = useOpcionesCatalogo(CAMPO_SUPERVISOR_RESPONSABLE);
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
    setDniColaborador(p.dni);
    setPuestoEvaluado(p.cargo ?? '');
    setPersonalId(p.id);
    setCodSapEvaluado(p.codSap ?? '');
    // Superintendencia del listado SAP: viaja con el roster, sin llamada de
    // red, para que se autocomplete igual con o sin internet.
    setSuperintendencia(p.superintendencia ?? '');
  }, []);

  // Registro fotográfico estático
  const [fotoRegistro1, setFotoRegistro1] = useState<File | null>(null);
  const [fotoRegistro2, setFotoRegistro2] = useState<File | null>(null);

  // Condiciones ambientales
  const [temperatura, setTemperatura] = useState(() => searchParams.get('caTemperatura') ?? '');
  const [presion, setPresion] = useState(() => searchParams.get('caPresion') ?? '');
  const [humedad, setHumedad] = useState(() => searchParams.get('caHumedad') ?? '');
  const [clima, setClima] = useState(() => searchParams.get('caClima') ?? '');

  // Descripción de uso del protector respiratorio
  const [tipoProtector, setTipoProtector] = useState('');
  const [marcaModeloProtector, setMarcaModeloProtector] = useState('');
  const [filtrosUsados, setFiltrosUsados] = useState('');

  // Información técnica (valores por defecto de la especificación de Metales Pesados)
  const [bombaModelo, setBombaModelo] = useState('XR 5000');
  const [numeroSerieBomba, setNumeroSerieBomba] = useState('');
  const [calibrador, setCalibrador] = useState('');
  const [ciclon, setCiclon] = useState('No Aplica');
  const [metodologiaMuestreo, setMetodologiaMuestreo] = useState('NIOSH 7303');
  const [medioMuestreo, setMedioMuestreo] = useState(MEDIO_MUESTREO_OPTS[0]);
  const [flujoEvaluacion, setFlujoEvaluacion] = useState('2');
  const [periodoEvaluacion, setPeriodoEvaluacion] = useState('Tiempo Completo');
  const [estatusOperacion, setEstatusOperacion] = useState('Capacidad Total');
  const [estrategiaMuestreo, setEstrategiaMuestreo] = useState('Típica');
  const [estrategiaEvaluacion, setEstrategiaEvaluacion] = useState('');
  const [leo, setLeo] = useState('');
  const [precalibracion, setPrecalibracion] = useState('');
  const [fotoPrecalibracion, setFotoPrecalibracion] = useState<File | null>(null);
  const [postcalibracion, setPostcalibracion] = useState('');
  const [fotoPostcalibracion, setFotoPostcalibracion] = useState<File | null>(null);
  const [tasaFlujoCol2, setTasaFlujoCol2] = useState('');

  // Resultados de evaluación
  const [muestreo, setMuestreo] = useState<MuestreoRow[]>([{ ...MUESTREO_VACIO }]);
  const setMuestreoCampo = (idx: number, key: keyof MuestreoRow, value: string) =>
    setMuestreo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  const addMuestreo = () => setMuestreo((prev) => [...prev, { ...MUESTREO_VACIO }]);
  const removeMuestreo = (idx: number) =>
    setMuestreo((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));

  // Tiempo total = suma de los tiempos de cada cassette; Volumen de aire = tiempo × flujo.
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

  // Estado del equipo (línea amarilla o pesado)
  const [estadoEquipo, setEstadoEquipo] = useState<EstadoEquipoFila[]>(ESTADO_EQUIPO_VACIO);
  const setEstadoEquipoCampo = (idx: number, key: keyof EstadoEquipoFila, value: string | boolean) => {
    setEstadoEquipo((prev) => prev.map((f, i) => (i === idx ? { ...f, [key]: value } : f)));
  };
  const [otrosEquipo, setOtrosEquipo] = useState('');
  const [zonasTrabajo, setZonasTrabajo] = useState('');
  const [comentariosAdicionales, setComentariosAdicionales] = useState('');

  // Registro fotográfico dinámico — Ambiente de trabajo (4 slots)
  const [photoFields, setPhotoFields] = useState<FotoDinamica[]>(() => [
    nuevaFotoDinamica(),
    nuevaFotoDinamica(),
    nuevaFotoDinamica(),
    nuevaFotoDinamica(),
  ]);
  const cantidadImagenes = useMemo(() => photoFields.filter((f) => f.file).length, [photoFields]);
  const fotosAmbienteGuardadas = useMemo(
    () => fotosGuardadas.fotos.filter((f) => !NOMBRES_FOTO_FIJOS.has(f.fotoNombre ?? '')),
    [fotosGuardadas.fotos],
  );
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

  // Pie de formulario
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
  // Prellenado con el "Supervisor de Ceneris" elegido en el paso previo
  // "Condiciones ambientales": son el mismo rol, comparten catálogo
  // (CAMPO_SUPERVISOR_RESPONSABLE).
  const [supervisorResponsable, setSupervisorResponsable] = useState(() => caSupervisorCeneris);
  // Administrador de Contrato: es donde se estampa su firma en el PDF, así que
  // sin este campo la cadena sale con la etiqueta y el valor en blanco.
  const [responsableRevision, setResponsableRevision] = useState('');
  const responsablesRevision = useOpcionesCatalogo(CAMPO_RESPONSABLE_REVISION);

  useEffect(() => {
    let activo = true;
    if (!proyectoIdParam) {
      return;
    }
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
    return () => {
      activo = false;
    };
  }, [proyectoIdParam]);

  // Edición de borrador: rehidrata el formulario y fija `fichaId` para actualizar en vez de duplicar.
  useCargarBorradorPlantilla((f) => {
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
    setRegimen(str(d.regimen));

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
    setTasaFlujoCol2(num(infoTecnica.tasaFlujoCol2));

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
    { file: fotoPrecalibracion, nombre: 'Foto de precalibración', limpiar: () => setFotoPrecalibracion(null) },
    { file: fotoPostcalibracion, nombre: 'Foto de postcalibración', limpiar: () => setFotoPostcalibracion(null) },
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
    if (!proyecto) {
      setError('Falta el proyecto. Vuelva a seleccionarlo.');
      return;
    }
    const agente = agentes.find((a) => a.nombre === 'Metales Pesados');
    if (!agente) {
      setError('No se encontró el agente "Metales Pesados". Vuelva a intentarlo.');
      return;
    }

    setError(null);
    setExito(null);
    setGuardando(accion);
    try {
      const primeraMuestra = muestreo[0];
      const horaInicio = primeraMuestra?.horaInicio ?? '';
      const horaFin = primeraMuestra?.horaFin ?? '';

      const datosAgente = {
        tipoMonitoreo: {
          ocupacional: tipoOcupacional,
          ambiental: tipoAmbiental,
        },
        superintendencia,
        supervisor,
        // `operaEquipo` viaja igual por compatibilidad, pero ya es un valor
        // derivado de `numeroEquipo`, no una decisión manual aparte.
        operaEquipo,
        numeroEquipo,
        seg,
        jornadaLaboral,
        regimen,
        condicionesAmbientales: {
          temperatura: numOrUndef(temperatura),
          presion: numOrUndef(presion),
          humedad: numOrUndef(humedad),
          clima,
        },
        protectorRespiratorio: {
          tipo: tipoProtector,
          marcaModelo: marcaModeloProtector,
          filtrosUsados,
        },
        informacionTecnica: {
          bombaModelo,
          numeroSerieBomba,
          calibrador,
          ciclon,
          metodologiaMuestreo,
          medioMuestreo,
          flujoEvaluacion: numOrUndef(flujoEvaluacion),
          periodoEvaluacion,
          estatusOperacion,
          estrategiaMuestreo,
          estrategiaEvaluacion,
          leo,
          precalibracion: numOrUndef(precalibracion),
          postcalibracion: numOrUndef(postcalibracion),
          tasaFlujoCol2: numOrUndef(tasaFlujoCol2),
        },
        resultadosEvaluacion: {
          muestreo: muestreo
            .filter((m) => m.codigoFiltro.trim() || m.descripcionActividades.trim() || m.observaciones.trim())
            .map((m) => ({
              ...m,
              tiempoTotalMin: calcularTiempoTotalMin(m.horaInicio, m.horaFin),
            })),
          fuentesExposicion,
          tiempoTotalMin: tiempoTotalMinCalc ?? undefined,
          volumenAire: volumenAireCalc ?? undefined,
          actividadMayorInfluencia,
          fuenteExposicionAsociada,
          consideracionesAdicionales: [consideracion1, consideracion2, consideracion3, consideracion4],
          estadoEquipo,
          otrosEquipo,
          zonasTrabajo,
          comentariosAdicionales,
        },
        responsableEvaluacion,
        supervisorResponsable,
        responsableRevision,
        cantidadImagenesRegistro: cantidadImagenes,
      };

      const dto = {
        fichaId: fichaId || undefined,
        accion,
        proyectoId: proyecto.id,
        personalId: personalId || undefined,
        agenteId: agente.id,
        fechaCampo,
        horaInicio,
        horaFin,
        dniEvaluado: dniColaborador || undefined,
        nombreEvaluado: nombreColaborador || undefined,
        puestoEvaluado: puestoEvaluado || undefined,
        datosAgente,
      };

      // Sin conexión: la ficha queda como borrador en este dispositivo, con sus
      // fotos, y sube sola al volver la red (modules/fichas-plantilla/plantilla-offline.ts).
      if (!hayInternet) {
        const guardado = await guardarOfflinePlantilla({
          fichaId,
          rutaAgente: 'metales-pesados',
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
      <div className="mx-auto w-full max-w-4xl">
        <div className="h-24 rounded-2xl animate-pulse" style={{ background: '#e5e7eb' }} />
      </div>
    );
  }

  if (!proyectoIdParam || !proyecto) {
    return (
      <div className="mx-auto w-full max-w-4xl">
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
          <span className="material-symbols-outlined text-base align-middle mr-1">scatter_plot</span>
          Registro de Monitoreo - Metales Pesados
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

      {/* `fieldset disabled` deshabilita de forma nativa todos los campos que
          contiene, sin tener que tocar uno por uno los ~90 inputs. */}
      <fieldset
        disabled={soloLectura}
        className="flex-1 p-4 flex flex-col gap-4 max-w-[1600px] mx-auto w-full min-w-0 m-0 border-0"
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

        {/* Tipo de monitoreo */}
      <Section title="Tipo de monitoreo">
        <div className="grid grid-cols-1 gap-4">
          <Field label="Tipo de monitoreo">
            <div className="flex items-center gap-5 h-10">
              <label className="flex items-center gap-2 text-[13px] text-gray-800">
                <input type="checkbox" className="w-3.5 h-3.5 accent-project" checked={tipoOcupacional} onChange={(e) => setTipoOcupacional(e.target.checked)} />
                Ocupacional
              </label>
              <label className="flex items-center gap-2 text-[13px] text-gray-800">
                <input type="checkbox" className="w-3.5 h-3.5 accent-project" checked={tipoAmbiental} onChange={(e) => setTipoAmbiental(e.target.checked)} />
                Ambiental
              </label>
            </div>
          </Field>
        </div>
      </Section>

      {/* Datos del puesto y personal evaluado + Registro fotográfico + Condiciones ambientales (bloque único, 3 columnas) */}
      <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-6 grid grid-cols-1 lg:grid-cols-3 gap-6 w-full">
        {/* Columna 1: Datos del puesto y personal evaluado */}
        <div className="flex flex-col gap-4">
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Datos del puesto y personal evaluado</h2>
          {/* Metales Pesados admite cadenas de ÁREA: si no se elige colaborador,
              el formato oficial pone "No aplica" en nombre, registro y régimen, y
              el código de cadena cierra con el correlativo en vez del código SAP. */}
          <Field label="Nombre del colaborador">
            <ColaboradorBuscador
              roster={rosterDelPuesto}
              inputCls={inputCls}
              nombre={nombreColaborador}
              onNombreChange={setNombreColaborador}
              onSeleccionar={seleccionarColaborador}
              onLimpiar={limpiarColaborador}
            />
            <p className="mt-1 text-[11px] text-gray-500">
              Déjalo vacío si la cadena es de área (monitoreo de punto, sin trabajador).
            </p>
          </Field>
          {/* A diferencia del resto de agentes, aquí el campo admite además un
              área evaluada (cadena de punto, sin trabajador): por eso el combo
              sigue aceptando texto libre fuera del catálogo SAP. */}
          <Field label="Puesto de trabajo (Posición SAP) / Área evaluada">
            <ComboSap valor={puestoEvaluado} opciones={catalogosSap.puestos} sinCoincidenciaTexto="No está en el listado SAP. Puedes dejarlo escrito tal cual." inputCls={inputCls} soloAutocompletado
              placeholder="Escriba la posición SAP o el área evaluada"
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
          <Field label="Número de equipo">
            <input className={inputCls} value={numeroEquipo} onChange={(e) => setNumeroEquipo(e.target.value)} />
          </Field>
          <Field label="SEG">
            <input className={inputCls} value={seg} onChange={(e) => setSeg(e.target.value)} />
          </Field>
          <Field label="Fecha de monitoreo" required>
            <input type="date" className={inputCls} value={fechaCampo} onChange={(e) => setFechaCampo(e.target.value)} />
          </Field>
          <Field label="Jornada laboral">
            <select className={selectCls} value={jornadaLaboral} onChange={(e) => setJornadaLaboral(e.target.value)}>
              <option value="">Seleccione...</option>
              {optsJornada.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
          <Field label="Régimen">
            <select className={selectCls} value={regimen} onChange={(e) => setRegimen(e.target.value)}>
              <option value="">Seleccione...</option>
              {optsRegimen.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          </Field>
        </div>

        {/* Columna 2: Registro fotográfico */}
        <div className="flex flex-col gap-4">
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

        {/* Columna 3: Condiciones ambientales + Descripción de uso del protector respiratorio */}
        <div className="flex flex-col gap-4">
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Condiciones ambientales</h2>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Temperatura (°C)">
              <input type="number" step="0.1" className={inputCls} value={temperatura} onChange={(e) => setTemperatura(e.target.value)} />
            </Field>
            {/* hPa, no mmHg: es la unidad que traen las cadenas reales del
                cliente y la que escribe el export de Cerro Verde. */}
            <Field label="Presión (hPa)">
              <input type="number" step="0.1" className={inputCls} value={presion} onChange={(e) => setPresion(e.target.value)} />
            </Field>
            <Field label="Humedad (%)">
              <input type="number" step="0.1" className={inputCls} value={humedad} onChange={(e) => setHumedad(e.target.value)} />
            </Field>
            <Field label="Clima">
              <select className={selectCls} value={clima} onChange={(e) => setClima(e.target.value)}>
                <option value="">Seleccione...</option>
                {optsClima.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
          </div>

          <div className="flex flex-col gap-4 pt-4 border-t border-[#ccc]">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Descripción de uso del protector respiratorio</h3>
            <Field label="Tipo">
              <select className={selectCls} value={tipoProtector} onChange={(e) => setTipoProtector(e.target.value)}>
                <option value="">Seleccione...</option>
                {optsTipoProtector.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Marca y modelo">
              <select className={selectCls} value={marcaModeloProtector} onChange={(e) => setMarcaModeloProtector(e.target.value)}>
                <option value="">Seleccione...</option>
                {optsMarcaProtector.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Filtros usados">
              <select className={selectCls} value={filtrosUsados} onChange={(e) => setFiltrosUsados(e.target.value)}>
                <option value="">Seleccione...</option>
                {optsFiltros.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </section>

      {/* Información técnica (bloque único, 3 columnas: datos técnicos / tasa de flujo
          precal.+postcal. / tasa de flujo independiente) */}
      <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-8 grid grid-cols-1 lg:grid-cols-[2fr_1fr_1fr] gap-10 w-full">
        {/* Columna izquierda: datos técnicos del equipo y estrategia de evaluación */}
        <div className="flex flex-col gap-5 min-w-0">
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Información técnica</h2>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <Field label="Bomba usada (modelo)">
              <select className={selectCls} value={bombaModelo} onChange={(e) => setBombaModelo(e.target.value)}>
                <option value="">Seleccione...</option>
                {optsBomba.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Número de serie">
              <input className={inputCls} value={numeroSerieBomba} onChange={(e) => setNumeroSerieBomba(e.target.value)} />
            </Field>
            <Field label="Modelo y número de serie del calibrador" className="sm:col-span-2">
              <select className={selectCls} value={calibrador} onChange={(e) => setCalibrador(e.target.value)}>
                <option value="">Seleccione...</option>
                {optsCalibrador.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>

            <Field label="Metodología de muestreo" className="flex flex-col h-full">
              <select className={`${selectCls} mt-auto`} value={metodologiaMuestreo} onChange={(e) => setMetodologiaMuestreo(e.target.value)}>
                <option value="">Seleccione...</option>
                {optsMetodologia.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Medio de muestreo" className="flex flex-col h-full">
              <select className={`${selectCls} mt-auto`} value={medioMuestreo} onChange={(e) => setMedioMuestreo(e.target.value)}>
                <option value="">Seleccione...</option>
                {optsMedioMuestreo.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Ciclón" className="flex flex-col h-full">
              <select className={`${selectCls} mt-auto`} value={ciclon} onChange={(e) => setCiclon(e.target.value)}>
                <option value="">Seleccione...</option>
                {optsCiclon.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Flujo de evaluación (L/min)" className="flex flex-col h-full">
              <input type="number" step="0.01" className={`${inputCls} mt-auto`} value={flujoEvaluacion} onChange={(e) => setFlujoEvaluacion(e.target.value)} />
            </Field>

            <div className="sm:col-span-3 flex flex-col gap-3 pt-2 border-t border-[#ccc]">
              <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Estrategia de evaluación</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Periodo de evaluación">
                  <select className={selectCls} value={periodoEvaluacion} onChange={(e) => setPeriodoEvaluacion(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {optsPeriodo.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Estatus de la operación">
                  <select className={selectCls} value={estatusOperacion} onChange={(e) => setEstatusOperacion(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {optsEstatus.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Estrategia de muestreo">
                  <select className={selectCls} value={estrategiaMuestreo} onChange={(e) => setEstrategiaMuestreo(e.target.value)}>
                    <option value="">Seleccione...</option>
                    {optsEstrategia.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Estrategia de evaluación (detalle)">
                <textarea
                  className={textareaCls}
                  rows={2}
                  value={estrategiaEvaluacion}
                  onChange={(e) => setEstrategiaEvaluacion(e.target.value)}
                />
              </Field>
            </div>
            <Field
              label="* L.E.O. (mg/m3)"
              className="flex flex-col h-full pt-2 border-t border-[#ccc]"
            >
              <input
                type="number"
                step="0.01"
                className={`${inputCls} mt-auto`}
                value={leo}
                onChange={(e) => setLeo(e.target.value)}
              />
            </Field>
          </div>
        </div>

        {/* Columna centro: Tasa de flujo (L/min) — Precalibración + Postcalibración */}
        <div className="flex flex-col gap-5">
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Tasa de flujo (L/min)</h2>

          <div className="flex flex-col gap-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Precalibración</h3>
            <Field label="Precalibración">
              <input type="number" step="0.01" className={inputCls} placeholder="0.00" value={precalibracion} onChange={(e) => setPrecalibracion(e.target.value)} />
            </Field>
            <Field label="Foto de precalibración">
              <ImagePasteInput
                className={fileCls}
                value={fotoPrecalibracion}
                onChange={(e) => setFotoPrecalibracion(e.target.files?.[0] ?? null)}
                {...propsFotoGuardada('Foto de precalibración')}
              />
            </Field>
          </div>

          <div className="flex flex-col gap-3 pt-2 border-t border-[#ccc]">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Postcalibración</h3>
            <Field label="Postcalibración">
              <input type="number" step="0.01" className={inputCls} placeholder="0.00" value={postcalibracion} onChange={(e) => setPostcalibracion(e.target.value)} />
            </Field>
            <Field label="Foto de postcalibración">
              <ImagePasteInput
                className={fileCls}
                value={fotoPostcalibracion}
                onChange={(e) => setFotoPostcalibracion(e.target.files?.[0] ?? null)}
                {...propsFotoGuardada('Foto de postcalibración')}
              />
            </Field>
          </div>
        </div>

        {/* Columna derecha: Tasa de flujo (L/min) independiente, sin foto asociada */}
        <div className="flex flex-col gap-5">
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Tasa de flujo (L/min)</h2>
          <Field label="Tasa de flujo (L/min)">
            <input type="number" step="0.01" className={inputCls} placeholder="0.00" value={tasaFlujoCol2} onChange={(e) => setTasaFlujoCol2(e.target.value)} />
          </Field>
        </div>
      </section>

      {/* Resultados de evaluación (bloque único, 2 columnas: cassettes+exposición / estado del equipo+consideraciones) */}
      <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-8 flex flex-col gap-6 w-full">
        <div>
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Resultados de evaluación</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Columna izquierda: cassettes + fuentes/tiempos de exposición */}
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-3">
              {muestreo.map((m, idx) => {
                const tiempoTotal = calcularTiempoTotalMin(m.horaInicio, m.horaFin);
                return (
                  <div key={idx} className="rounded-xl border border-[#ccc] p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[12px] font-semibold text-gray-600">Cassette {idx + 1}</span>
                      <button
                        type="button"
                        onClick={() => removeMuestreo(idx)}
                        disabled={muestreo.length <= 1}
                        className="inline-flex items-center gap-1 text-[12px] text-red-500 hover:text-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <IconTrash size={14} /> Eliminar
                      </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <Field label="Hora de inicio">
                        <input type="time" className={inputCls} value={m.horaInicio} onChange={(e) => setMuestreoCampo(idx, 'horaInicio', e.target.value)} />
                      </Field>
                      <Field label="Hora de finalización">
                        <input type="time" className={inputCls} value={m.horaFin} onChange={(e) => setMuestreoCampo(idx, 'horaFin', e.target.value)} />
                      </Field>
                      <Field label="Tiempo total (min)">
                        <input className={inputCls} value={tiempoTotal ?? ''} disabled placeholder="Calculado automáticamente" />
                      </Field>
                      <Field label="Código de filtro">
                        <input className={inputCls} value={m.codigoFiltro} onChange={(e) => setMuestreoCampo(idx, 'codigoFiltro', e.target.value)} />
                      </Field>
                    </div>
                    <Field label="Descripción de actividades">
                      <textarea
                        className={textareaCls}
                        rows={2}
                        value={m.descripcionActividades}
                        onChange={(e) => setMuestreoCampo(idx, 'descripcionActividades', e.target.value)}
                      />
                    </Field>
                    <Field label="Observaciones / Lugar-Área donde realizó las actividades">
                      <textarea
                        className={textareaCls}
                        rows={2}
                        value={m.observaciones}
                        onChange={(e) => setMuestreoCampo(idx, 'observaciones', e.target.value)}
                      />
                    </Field>
                  </div>
                );
              })}
            </div>
            <button type="button" onClick={addMuestreo} className={btnSecondary + ' self-start'}>
              <IconPlus size={16} /> Añadir cassette
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Tiempo total (min.)">
                <input className={inputCls} value={tiempoTotalMinCalc ?? ''} disabled placeholder="Calculado automáticamente" />
              </Field>
              <Field label="Volumen de aire (L)">
                <input className={inputCls} value={volumenAireCalc ?? ''} disabled placeholder="Tiempo total × flujo" />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Actividad de mayor influencia">
                <textarea className={textareaCls} rows={2} value={actividadMayorInfluencia} onChange={(e) => setActividadMayorInfluencia(e.target.value)} />
              </Field>
              <Field label="Fuente de exposición asociada">
                <textarea className={textareaCls} rows={2} value={fuenteExposicionAsociada} onChange={(e) => setFuenteExposicionAsociada(e.target.value)} />
              </Field>
            </div>
          </div>

          {/* Columna derecha: estado del equipo + consideraciones adicionales */}
          <div className="flex flex-col gap-5">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">{operaEquipo ? 'Estado del equipo (línea amarilla o pesado)' : 'Verificación de controles implementados'}</h3>
            <div className="flex flex-col gap-4">
              <datalist id="plantilla-controles-implementados">
                {controlesImplementados.map((o) => (
                  <option key={o} value={o} />
                ))}
              </datalist>
              {ESTADO_EQUIPO_ETIQUETAS.map((etiqueta, idx) => (
                <div key={etiqueta} className="grid grid-cols-1 sm:grid-cols-[1.5fr_auto_auto_1.5fr] gap-4 items-end">
                  <Field label={operaEquipo ? etiqueta : `Control ${idx + 1}`}>
                    {operaEquipo ? (
                      <select  
                        className={`${selectCls} mt-auto`}  
                        value={estadoEquipo[idx]?.campo ?? ''}  
                        onChange={(e) => setEstadoEquipoCampo(idx, 'campo', e.target.value)}  
                      >  
                        <option value="">Seleccione...</option>  
                        {optsEstadoEquipo.map((o) => (  
                          <option key={o} value={o}>{o}</option>  
                        ))}  
                      </select>
                    ) : (
                      /* Catálogo cv_control_implementado, pero de texto libre: si el control
                         no está en la lista, el monitorista lo escribe. */
                      <input
                        className={inputCls}
                        list="plantilla-controles-implementados"
                        placeholder="Elija o escriba un control"
                        value={estadoEquipo[idx]?.campo ?? ''}
                        onChange={(e) => setEstadoEquipoCampo(idx, 'campo', e.target.value)}
                      />
                    )}
                  </Field>
                  <label className="flex items-center gap-2 h-10 text-[13px] text-gray-800">
                    <input
                      type="checkbox"
                      className="w-3.5 h-3.5 accent-project"
                      checked={estadoEquipo[idx]?.bueno ?? false}
                      onChange={(e) => setEstadoEquipoCampo(idx, 'bueno', e.target.checked)}
                    />
                    Bueno
                  </label>
                  <label className="flex items-center gap-2 h-10 text-[13px] text-gray-800">
                    <input
                      type="checkbox"
                      className="w-3.5 h-3.5 accent-project"
                      checked={estadoEquipo[idx]?.deficiente ?? false}
                      onChange={(e) => setEstadoEquipoCampo(idx, 'deficiente', e.target.checked)}
                    />
                    Deficiente
                  </label>
                  <Field label="Detalles adicionales" className="flex flex-col h-full">
                    <select
                      className={`${selectCls} mt-auto`}
                      value={estadoEquipo[idx]?.detalles ?? ''}
                      onChange={(e) => setEstadoEquipoCampo(idx, 'detalles', e.target.value)}
                    >
                      <option value="">Seleccione...</option>
                      {optsDetalles.map((o) => (
                        <option key={o} value={o}>{o}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-4 pt-2 border-t border-[#ccc]">
              <Field label="Fuentes de exposición">
                <textarea className={textareaCls} rows={3} value={fuentesExposicion} onChange={(e) => setFuentesExposicion(e.target.value)} />
              </Field>
              <Field label="Otros">
                <input className={inputCls} value={otrosEquipo} onChange={(e) => setOtrosEquipo(e.target.value)} />
              </Field>
              <Field label="Zonas de trabajo">
                <input className={inputCls} value={zonasTrabajo} onChange={(e) => setZonasTrabajo(e.target.value)} />
              </Field>
              <Field label="Comentarios adicionales">
                <textarea className={textareaCls} rows={2} value={comentariosAdicionales} onChange={(e) => setComentariosAdicionales(e.target.value)} />
              </Field>
            </div>

            <div className="flex flex-col gap-3 pt-2 border-t border-[#ccc]">
              <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Consideraciones adicionales</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Consideraciones adicionales 1">
                  <input className={inputCls} value={consideracion1} onChange={(e) => setConsideracion1(e.target.value)} />
                </Field>
                <Field label="Consideraciones adicionales 2">
                  <input className={inputCls} value={consideracion2} onChange={(e) => setConsideracion2(e.target.value)} />
                </Field>
                <Field label="Consideraciones adicionales 3">
                  <input className={inputCls} value={consideracion3} onChange={(e) => setConsideracion3(e.target.value)} />
                </Field>
                <Field label="Consideraciones adicionales 4">
                  <input className={inputCls} value={consideracion4} onChange={(e) => setConsideracion4(e.target.value)} />
                </Field>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Registro fotográfico dinámico — Ambiente de trabajo + Responsables */}
      <Section
        title="Registro fotográfico - Ambiente de trabajo"
        subtitle={`Cantidad de imágenes en registro: ${cantidadImagenes}`}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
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
        </div>
      </Section>
      </fieldset>
    </div>
  );
}

export default function MetalesPesadosPlantillaExcelPage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-4xl h-24 rounded-2xl animate-pulse" style={{ background: '#e5e7eb' }} />}>
      <MetalesPesadosPlantillaExcelContent />
    </Suspense>
  );
}
