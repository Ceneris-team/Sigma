'use client';

import { enEspacio } from '@/modules/espacios/useRutaEspacio';

import { programaParam } from '@/lib/programa-activo';
import { useCallback, useEffect, useMemo, useState, Suspense, type ReactNode } from 'react';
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
import {
  extraerPdfVibracionPlantilla,
  precargarExtractorPdf,
} from '@/modules/fichas-plantilla/vibracion-plantilla-pdf';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { useOpcionesCatalogo, CAMPO_SUPERVISOR_RESPONSABLE, CAMPO_RESPONSABLE_REVISION } from '@/modules/catalogos/useOpcionesCatalogo';
import { CAT_GENERAL, CAT_AGENTE } from '@/modules/catalogos/campos-catalogo';

const HEADER_BG = '#37474F';
const BTN_PRIMARY_BG = 'var(--lg-primary)';
const SURFACE_BG = '#f5f5f5';

const inputCls =
  'w-full min-w-0 rounded-lg bg-white border border-[#ccc] px-3.5 h-11 text-[14px] text-gray-800 outline-none focus:border-project transition-colors placeholder:text-gray-400 disabled:opacity-60';
const selectCls = `${inputCls} appearance-none`;
const textareaCls =
  'w-full min-w-0 rounded-lg bg-white border border-[#ccc] px-3.5 py-2.5 text-[14px] text-gray-800 outline-none focus:border-project transition-colors resize-y';
const fileCls =
  'w-full min-w-0 rounded-lg bg-white border border-dashed border-[#999] px-3.5 py-2.5 text-[13px] text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#f0f0f0] file:px-3.5 file:py-2 file:text-[13px] file:font-medium file:text-gray-700';
const labelCls = 'block text-[11px] font-semibold uppercase tracking-[0.08em] text-gray-600 mb-2';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-xl border border-[#ccc] px-4 h-11 text-[14px] font-medium text-gray-800 hover:bg-gray-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

// ── Catálogos fijos ─────────────────────────────────────────────────────────

const JORNADA_OPTS = ['8 Horas', '12 Horas'];
const REGIMEN_OPTS = ['5x5', '5x2', '4x3', 'No aplica'];
/** El formato oficial deja con guiones los campos que no aplican. */
const NO_APLICA = '-';

const SISTEMA_AMORTIGUACION_OPTS = ['Mecánico', 'Hidráulico', 'No aplica'];
const ESTADO_ASIENTO_OPTS = ['Sin Irregularidades', 'Con Irregularidades', 'No aplica'];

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
  'Gráfico Histórico de Vibración en Minutos',
]);

function nuevaFotoDinamica(): FotoDinamica {
  return { id: nuevoId(), file: null, previewUrl: null, descripcion: '' };
}

function fechaHoyLocal(): string {
  const d = new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

function numOrUndef(v: string): number | undefined {
  if (v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isNaN(n) ? undefined : n;
}

type CampoAutocompletableVib =
  | 'vibrometroModelo'
  | 'numeroSerie'
  | 'horaInicio'
  | 'horaFin'
  | 'aeqEjeX'
  | 'aeqEjeY'
  | 'aeqEjeZ'
  | 'nivelAccion'
  | 'aeq8EjeX'
  | 'aeq8EjeY'
  | 'aeq8EjeZ'
  | 'lmp'
  | 'coefEjeX'
  | 'coefEjeY'
  | 'coefEjeZ';

/** Convierte el data URL (base64) del gráfico extraído del PDF en un File utilizable por los inputs de foto. */
async function dataUrlAFile(dataUrl: string, nombre: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], nombre, { type: blob.type || 'image/png' });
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
 * Buscador de colaborador por CÓDIGO SAP (así lo hacen en campo, según lo confirmó
 * la ingeniera Jenny: identifican al colaborador por su número SAP, no por nombre).
 * Muestra nombre/DNI/puesto en la sugerencia solo como confirmación visual antes
 * de elegir. Un colaborador sin código SAP cargado en /personal no
 * aparece en los resultados.
 */

function VibracionPlantillaExcelContent() {
  // Opciones administrables desde /catalogos. El segundo argumento
  // es la lista que esta pantalla traía fija: se sigue usando mientras el
  // catálogo esté vacío o la petición falle (offline), así el desplegable
  // nunca se queda sin opciones.
  const optsJornada = useOpcionesCatalogo(CAT_GENERAL.JORNADA_LABORAL, JORNADA_OPTS);
  const optsRegimen = useOpcionesCatalogo(CAT_GENERAL.REGIMEN, REGIMEN_OPTS);
  const optsSistemaAmortiguacion = useOpcionesCatalogo(CAT_AGENTE.VIBRACION_SISTEMA_AMORTIGUACION, SISTEMA_AMORTIGUACION_OPTS);
  const optsEstadoAsiento = useOpcionesCatalogo(CAT_AGENTE.VIBRACION_ESTADO_ASIENTO, ESTADO_ASIENTO_OPTS);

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
  // "Continuar"). Fecha y Supervisor de Ceneris prellenan su propio estado,
  // más abajo. Temperatura/Presión/Humedad/Clima no tienen campo visible en
  // Vibración hoy: no se pierden, viajan igual dentro de
  // `datosAgente.condicionesAmbientales` al guardar, y se rehidratan desde
  // ahí al reabrir un borrador.
  const caFecha = searchParams.get('caFecha') ?? '';
  const caSupervisorCeneris = searchParams.get('caSupervisorCeneris') ?? '';
  const [condTemperatura, setCondTemperatura] = useState(() => searchParams.get('caTemperatura') ?? '');
  const [condPresion, setCondPresion] = useState(() => searchParams.get('caPresion') ?? '');
  const [condHumedad, setCondHumedad] = useState(() => searchParams.get('caHumedad') ?? '');
  const [condClima, setCondClima] = useState(() => searchParams.get('caClima') ?? '');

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

  // Tipo de vibración (excluyente)
  const [tipoVibracion, setTipoVibracion] = useState<'Cuerpo Completo' | 'Mano - Brazo' | ''>('');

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
  const responsablesRevision = useOpcionesCatalogo(CAMPO_RESPONSABLE_REVISION);
  const [numeroEquipo, setNumeroEquipo] = useState('');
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

  // Registro fotográfico (recuadros estáticos)
  const [fotoRegistro1, setFotoRegistro1] = useState<File | null>(null);
  const [fotoRegistro2, setFotoRegistro2] = useState<File | null>(null);

  // Tareas del puesto de trabajo
  const [tareasPuesto, setTareasPuesto] = useState('');

  // Información técnica
  const [vibrometroModelo, setVibrometroModelo] = useState('');
  const [numeroSerie, setNumeroSerie] = useState('');
  const [posicionColaborador, setPosicionColaborador] = useState<'Sentado' | 'Parado' | 'Recostado' | ''>('');
  // Ponderación por eje (Wd/Wd/Wk): valor fijo de la norma ISO 2631-1 (cuerpo
  // completo), no viene del PDF — arranca con el valor de siempre y queda editable
  // solo por si algún día hiciera falta un caso distinto.
  const [ponderacionEjeX, setPonderacionEjeX] = useState('Wd');
  const [ponderacionEjeY, setPonderacionEjeY] = useState('Wd');
  const [ponderacionEjeZ, setPonderacionEjeZ] = useState('Wk');
  // Coeficiente de frecuencia (los "Factores k" del reporte del vibrómetro):
  // sí se autocompleta desde el PDF. Antes vivía en un bloque "Serie 1"/"Serie 2"
  // confuso (nunca hubo una segunda serie real) — se quitó esa nomenclatura.
  const [coefEjeX, setCoefEjeX] = useState('');
  const [coefEjeY, setCoefEjeY] = useState('');
  const [coefEjeZ, setCoefEjeZ] = useState('');
  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFin, setHoraFin] = useState('17:00');
  const [dataFila1, setDataFila1] = useState(() => fechaHoyLocal());
  const [obsFila1, setObsFila1] = useState('');
  const [dataFila2, setDataFila2] = useState(() => fechaHoyLocal());
  const [obsFila2, setObsFila2] = useState('');
  const [guanteAntivibracion, setGuanteAntivibracion] = useState('');
  const [guanteMarca, setGuanteMarca] = useState('');
  const [guanteUso, setGuanteUso] = useState('');
  const [marcaModelo, setMarcaModelo] = useState('');
  const [fechaFuncionamiento, setFechaFuncionamiento] = useState('');
  const [tiempoMantenimiento, setTiempoMantenimiento] = useState('');
  const [tiempoUsoDia, setTiempoUsoDia] = useState('');
  const [sistemaAmortiguacion, setSistemaAmortiguacion] = useState('');
  const [sistemaAmortiguacionBueno, setSistemaAmortiguacionBueno] = useState(false);
  const [sistemaAmortiguacionDeficiente, setSistemaAmortiguacionDeficiente] = useState(false);
  const [estadoAsiento, setEstadoAsiento] = useState('');
  const [estadoAsientoBueno, setEstadoAsientoBueno] = useState(false);
  const [estadoAsientoDeficiente, setEstadoAsientoDeficiente] = useState(false);
  const [otros, setOtros] = useState('');
  const [estadoViasSuperficie, setEstadoViasSuperficie] = useState('');
  // "Opera equipo" es un valor derivado, no un estado propio: si el monitorista
  // llena el número de equipo, el bloque "Estado del asiento" se activa; si lo
  // deja vacío, esos campos van con guiones en la cadena (confirmado por el
  // cliente: la condición es automática, no un check aparte).
  const operaEquipo = numeroEquipo.trim() !== '';

  const [cargandoPdf, setCargandoPdf] = useState(false);
  const [errorPdf, setErrorPdf] = useState<string | null>(null);

  // El extractor local (pdf.js) se baja apenas se abre la pantalla, que es
  // cuando todavía suele haber señal: si se pide recién al subir el PDF, en la
  // mina ya no hay de dónde bajarlo.
  useEffect(() => {
    precargarExtractorPdf();
  }, []);

  // Campos que puede llenar el PDF de vibración, para sombrear en verde los que
  // se autocompletaron (igual que en Dosimetría) y saber cuáles editó el
  // monitorista a mano.
  const [autocompletado, setAutocompletado] = useState<Partial<Record<CampoAutocompletableVib, boolean>>>({});
  const marcarManual = useCallback((campo: CampoAutocompletableVib) => {
    setAutocompletado((prev) => (prev[campo] ? { ...prev, [campo]: false } : prev));
  }, []);
  const estiloAuto = (campo: CampoAutocompletableVib) =>
    autocompletado[campo] ? { background: '#e8f5e9', borderColor: '#34a853' } : undefined;

  // Resultados de evaluación. Se declaran aquí, antes de `aplicarPdfVibracion`,
  // porque esa función autocompleta estos campos desde el PDF y no puede usar
  // sus setters antes de que existan.
  const [aeqEjeX, setAeqEjeX] = useState('');
  const [aeqEjeY, setAeqEjeY] = useState('');
  const [aeqEjeZ, setAeqEjeZ] = useState('');
  const [nivelAccion, setNivelAccion] = useState('');
  const [aeq8EjeX, setAeq8EjeX] = useState('');
  const [aeq8EjeY, setAeq8EjeY] = useState('');
  const [aeq8EjeZ, setAeq8EjeZ] = useState('');
  const [lmp, setLmp] = useState('');
  // Misma razón: el PDF trae el gráfico de historia del tiempo y
  // `aplicarPdfVibracion` lo guarda aquí.
  const [fotoGraficoHistorico, setFotoGraficoHistorico] = useState<File | null>(null);

  const aplicarPdfVibracion = useCallback(async (archivo: File) => {
    setCargandoPdf(true);
    setErrorPdf(null);
    try {
      // Con red lo resuelve el backend; sin red, pdf.js en el navegador.
      const d = await extraerPdfVibracionPlantilla(archivo, hayInternet);

      const marcados: Partial<Record<CampoAutocompletableVib, boolean>> = {};
      if (d.vibrometroModelo) { setVibrometroModelo(d.vibrometroModelo); marcados.vibrometroModelo = true; }
      if (d.numeroSerie) { setNumeroSerie(d.numeroSerie); marcados.numeroSerie = true; }
      if (d.horaInicio) { setHoraInicio(d.horaInicio); marcados.horaInicio = true; }
      if (d.horaFin) { setHoraFin(d.horaFin); marcados.horaFin = true; }
      if (d.aeqEjeX) { setAeqEjeX(d.aeqEjeX); marcados.aeqEjeX = true; }
      if (d.aeqEjeY) { setAeqEjeY(d.aeqEjeY); marcados.aeqEjeY = true; }
      if (d.aeqEjeZ) { setAeqEjeZ(d.aeqEjeZ); marcados.aeqEjeZ = true; }
      if (d.nivelAccion) { setNivelAccion(d.nivelAccion); marcados.nivelAccion = true; }
      if (d.aeq8EjeX) { setAeq8EjeX(d.aeq8EjeX); marcados.aeq8EjeX = true; }
      if (d.aeq8EjeY) { setAeq8EjeY(d.aeq8EjeY); marcados.aeq8EjeY = true; }
      if (d.aeq8EjeZ) { setAeq8EjeZ(d.aeq8EjeZ); marcados.aeq8EjeZ = true; }
      if (d.lmp) { setLmp(d.lmp); marcados.lmp = true; }
      // Coeficiente de frecuencia (Factores k): el reporte trae un solo set,
      // uno por eje. La Ponderación (Wd/Wd/Wk) no viene del PDF — es fija.
      if (d.coefEjeX) { setCoefEjeX(d.coefEjeX); marcados.coefEjeX = true; }
      if (d.coefEjeY) { setCoefEjeY(d.coefEjeY); marcados.coefEjeY = true; }
      if (d.coefEjeZ) { setCoefEjeZ(d.coefEjeZ); marcados.coefEjeZ = true; }
      setAutocompletado((prev) => ({ ...prev, ...marcados }));

      if (d.graficoBase64) {
        const file = await dataUrlAFile(d.graficoBase64, 'historia-del-tiempo.png');
        setFotoGraficoHistorico(file);
      }
    } catch (e) {
      setErrorPdf(getErrorMessage(e, 'No se pudo leer el PDF.'));
    } finally {
      setCargandoPdf(false);
    }
  }, [hayInternet]);

  // Registro fotográfico dinámico — Ambiente de trabajo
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
  // Administrador de Contrato que autoriza la cadena. Su celda ya existía en
  // las dos plantillas ("Responsable de la revisión") pero el formulario nunca
  // tuvo el campo, así que salía siempre en blanco en el Excel y el PDF.
  const [responsableRevision, setResponsableRevision] = useState('');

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
    const d = (f.datosAgente ?? {}) as Record<string, unknown>;

    setFichaId(f.id);
    setEstadoActual(typeof f.estado === 'string' ? f.estado : null);
    if (typeof f.fechaCampo === 'string' && f.fechaCampo) setFechaCampo(f.fechaCampo);
    setHoraInicio(hhmm(f.horaInicio as string) || '08:00');
    setHoraFin(hhmm(f.horaFin as string) || '17:00');
    setPersonalId(str(f.personalId));
    setDniColaborador(str(f.dniEvaluado));
    setNombreColaborador(str(f.nombreEvaluado));
    setPuestoEvaluado(str(f.puestoEvaluado));

    const tv = d.tipoVibracion;
    if (tv === 'Cuerpo Completo' || tv === 'Mano - Brazo') setTipoVibracion(tv);
    setSuperintendencia(str(d.superintendencia));
    setSupervisor(str(d.supervisor));
    const condAmbientales = obj(d.condicionesAmbientales);
    setCondTemperatura(num(condAmbientales.temperatura));
    setCondPresion(num(condAmbientales.presion));
    setCondHumedad(num(condAmbientales.humedad));
    setCondClima(str(condAmbientales.clima));
    setNumeroEquipo(str(d.numeroEquipo));
    setSeg(str(d.seg));
    setJornadaLaboral(str(d.jornadaLaboral));
    setRegimen(str(d.regimen));
    setTareasPuesto(str(d.tareasPuesto));
    setVibrometroModelo(str(d.vibrometroModelo));
    setNumeroSerie(str(d.numeroSerie));
    const posicion = d.posicionColaborador;
    if (posicion === 'Sentado' || posicion === 'Parado' || posicion === 'Recostado') setPosicionColaborador(posicion);

    // Ponderación: si la ficha es de antes del 2026-08-10 no trae este campo
    // guardado — se mantiene el valor por defecto (Wd/Wd/Wk) ya inicializado.
    const ponderacionGuardada = obj(d.ponderacion);
    if (ponderacionGuardada.ejeX) setPonderacionEjeX(str(ponderacionGuardada.ejeX));
    if (ponderacionGuardada.ejeY) setPonderacionEjeY(str(ponderacionGuardada.ejeY));
    if (ponderacionGuardada.ejeZ) setPonderacionEjeZ(str(ponderacionGuardada.ejeZ));

    // Coeficiente de frecuencia: fichas nuevas lo guardan plano; las de antes
    // del 2026-08-10 lo traen envuelto en `.serie1` (nomenclatura vieja).
    const coef = obj(d.coeficienteFrecuencia);
    const coefLegacy = obj(coef.serie1);
    setCoefEjeX(num(coef.ejeX) || num(coefLegacy.ejeX));
    setCoefEjeY(num(coef.ejeY) || num(coefLegacy.ejeY));
    setCoefEjeZ(num(coef.ejeZ) || num(coefLegacy.ejeZ));

    const dataObs = Array.isArray(d.dataObservaciones) ? (d.dataObservaciones as Record<string, unknown>[]) : [];
    const fila1 = obj(dataObs[0]);
    const fila2 = obj(dataObs[1]);
    setDataFila1(str(fila1.data) || fechaHoyLocal());
    setObsFila1(str(fila1.observaciones));
    setDataFila2(str(fila2.data) || fechaHoyLocal());
    setObsFila2(str(fila2.observaciones));

    setGuanteAntivibracion(str(d.guanteAntivibracion));
    setGuanteMarca(str(d.guanteMarca));
    setGuanteUso(str(d.guanteUso));
    setMarcaModelo(str(d.marcaModelo));
    setFechaFuncionamiento(str(d.fechaFuncionamiento));
    setTiempoMantenimiento(str(d.tiempoMantenimiento));
    setTiempoUsoDia(str(d.tiempoUsoDia));
    setSistemaAmortiguacion(str(d.sistemaAmortiguacion));
    setSistemaAmortiguacionBueno(bool(d.sistemaAmortiguacionBueno));
    setSistemaAmortiguacionDeficiente(bool(d.sistemaAmortiguacionDeficiente));
    setEstadoAsiento(str(d.estadoAsiento));
    setEstadoAsientoBueno(bool(d.estadoAsientoBueno));
    setEstadoAsientoDeficiente(bool(d.estadoAsientoDeficiente));
    setOtros(str(d.otros));
    setEstadoViasSuperficie(str(d.estadoViasSuperficie));

    const aeq = obj(d.aeq);
    setAeqEjeX(num(aeq.ejeX));
    setAeqEjeY(num(aeq.ejeY));
    setAeqEjeZ(num(aeq.ejeZ));
    setNivelAccion(num(d.nivelAccion));
    const aeq8 = obj(d.aeq8);
    setAeq8EjeX(num(aeq8.ejeX));
    setAeq8EjeY(num(aeq8.ejeY));
    setAeq8EjeZ(num(aeq8.ejeZ));
    setLmp(num(d.lmp));
    setResponsableEvaluacion(str(f.creadoPorNombre) || str(d.responsableEvaluacion));
    setSupervisorResponsable(str(d.supervisorResponsable));
    setResponsableRevision(str(d.responsableRevision));
  });

  const volver = () => {
    router.push(enEspacio(`/cadenas${proyectoIdParam ? `?proyectoId=${proyectoIdParam}` : ''}`));
  };

  // Inventario único de las fotos del formulario. Lo consumen los dos caminos
  // de guardado —la subida directa y la cola offline— para que una ficha
  // sincronizada después traiga exactamente las mismas etiquetas que una
  // guardada con red.
  //
  // `fotoNombre` identifica de qué campo salió cada foto: `ficha_fotos` es una
  // lista plana sin columna de slot, así que sin esta etiqueta el export a
  // Excel no puede saber cuál foto va en cada ancla (mismo bug que hubo en
  // Dosimetría, ver HANDOFF §9.2).
  const fotosDelFormulario = (): FotoDelFormularioPlantilla[] => [
    { file: fotoRegistro1, nombre: 'Fotografía 1', limpiar: () => setFotoRegistro1(null) },
    { file: fotoRegistro2, nombre: 'Fotografía 2', limpiar: () => setFotoRegistro2(null) },
    {
      file: fotoGraficoHistorico,
      nombre: 'Gráfico Histórico de Vibración en Minutos',
      limpiar: () => setFotoGraficoHistorico(null),
    },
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
    if (!tipoVibracion) {
      setError('Seleccione el tipo de vibración (Cuerpo Completo o Mano - Brazo).');
      return;
    }
    const nombreAgente = tipoVibracion === 'Cuerpo Completo' ? 'Vibración Cuerpo Completo' : 'Vibración Mano Brazo';
    const agente = agentes.find((a) => a.nombre === nombreAgente);
    if (!agente) {
      setError(`No se encontró el agente "${nombreAgente}". Vuelva a intentarlo.`);
      return;
    }

    setError(null);
    setExito(null);
    setGuardando(accion);
    try {
      const datosAgente = {
        tipoVibracion,
        superintendencia,
        supervisor,
        numeroEquipo,
        seg,
        jornadaLaboral,
        regimen,
        tareasPuesto,
        vibrometroModelo,
        numeroSerie,
        posicionColaborador,
        ponderacion: { ejeX: ponderacionEjeX, ejeY: ponderacionEjeY, ejeZ: ponderacionEjeZ },
        coeficienteFrecuencia: { ejeX: numOrUndef(coefEjeX), ejeY: numOrUndef(coefEjeY), ejeZ: numOrUndef(coefEjeZ) },
        dataObservaciones: [
          { data: dataFila1, observaciones: obsFila1 },
          { data: dataFila2, observaciones: obsFila2 },
        ],
        guanteAntivibracion,
        guanteMarca,
        guanteUso,
        marcaModelo,
        fechaFuncionamiento,
        tiempoMantenimiento,
        tiempoUsoDia,
        // Estado del asiento: solo aplica a quien opera equipo de línea amarilla o
        // pesado. Cuando no aplica, el formato oficial se rellena con guiones.
        operaEquipo,
        sistemaAmortiguacion: operaEquipo ? sistemaAmortiguacion : NO_APLICA,
        sistemaAmortiguacionBueno: operaEquipo ? sistemaAmortiguacionBueno : false,
        sistemaAmortiguacionDeficiente: operaEquipo ? sistemaAmortiguacionDeficiente : false,
        estadoAsiento: operaEquipo ? estadoAsiento : NO_APLICA,
        estadoAsientoBueno: operaEquipo ? estadoAsientoBueno : false,
        estadoAsientoDeficiente: operaEquipo ? estadoAsientoDeficiente : false,
        otros: operaEquipo ? otros : NO_APLICA,
        estadoViasSuperficie: operaEquipo ? estadoViasSuperficie : NO_APLICA,
        aeq8: { ejeX: numOrUndef(aeq8EjeX), ejeY: numOrUndef(aeq8EjeY), ejeZ: numOrUndef(aeq8EjeZ) },
        lmp: numOrUndef(lmp),
        responsableEvaluacion,
        supervisorResponsable,
        responsableRevision,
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
        agenteId: agente.id,
        fechaCampo,
        horaInicio,
        horaFin,
        dniEvaluado: dniColaborador || undefined,
        nombreEvaluado: nombreColaborador || undefined,
        puestoEvaluado: puestoEvaluado || undefined,
        valorMin: undefined,
        valorMax: numOrUndef(aeqEjeX) ?? numOrUndef(aeqEjeY) ?? numOrUndef(aeqEjeZ),
        valorPico: undefined,
        valorTwa: numOrUndef(aeq8EjeX) ?? numOrUndef(aeq8EjeY) ?? numOrUndef(aeq8EjeZ),
        limitePermisible: numOrUndef(lmp) ?? numOrUndef(nivelAccion),
        notasCampo: undefined,
        datosAgente: {
          ...datosAgente,
          aeq: { ejeX: numOrUndef(aeqEjeX), ejeY: numOrUndef(aeqEjeY), ejeZ: numOrUndef(aeqEjeZ) },
          nivelAccion: numOrUndef(nivelAccion),
        },
      };

      // Sin conexión: la ficha queda como borrador en este dispositivo, con sus
      // fotos, y sube sola al volver la red (modules/fichas-plantilla/plantilla-offline.ts).
      if (!hayInternet) {
        const guardado = await guardarOfflinePlantilla({
          fichaId,
          rutaAgente: 'vibracion',
          agente,
          proyecto,
          endpoint: '/monitoreo/fichas/vibracion-plantilla',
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

      const res = await apiFetch<{ fichaId: string }>('/monitoreo/fichas/vibracion-plantilla', {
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
      <div className="mx-auto w-full max-w-[1600px]">
        <div className="h-24 rounded-2xl animate-pulse" style={{ background: '#e5e7eb' }} />
      </div>
    );
  }

  if (!proyectoIdParam || !proyecto) {
    return (
      <div className="mx-auto w-full max-w-[1600px]">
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
          <span className="material-symbols-outlined text-base align-middle mr-1">vibration</span>
          Registro de Monitoreo - Vibración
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
          sin tener que tocar uno por uno los inputs del formulario. */}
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

        {/* Datos del puesto y personal evaluado + Registro fotográfico + Tareas del puesto (bloque único, 3 columnas) */}
      <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-8 grid grid-cols-1 lg:grid-cols-3 gap-8 w-full">
        {/* Columna 1: Datos del puesto y personal evaluado */}
        <div className="flex flex-col gap-5">
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Datos del puesto y personal evaluado</h2>
          <Field label="Nombre del colaborador" required>
            <ColaboradorBuscador
              roster={rosterDelPuesto}
              inputCls={inputCls}
              nombre={nombreColaborador}
              onNombreChange={setNombreColaborador}
              onSeleccionar={seleccionarColaborador}
              onLimpiar={limpiarColaborador}
            />
          </Field>
          <Field label="Puesto de trabajo (Posición SAP)">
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
          <Field label="Número equipo">
            <input className={inputCls} value={numeroEquipo} onChange={(e) => setNumeroEquipo(e.target.value)} />
          </Field>
          <Field label="SEG">
            <input className={inputCls} value={seg} onChange={(e) => setSeg(e.target.value)} />
          </Field>
          <Field label="Supervisor">
            <ComboSap valor={supervisor} opciones={supervisoresResponsables} inputCls={inputCls}
              placeholder="Escriba o elija el supervisor" onChange={setSupervisor} />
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

        {/* Columna 3: Tareas del puesto de trabajo */}
        <div className="flex flex-col gap-5 h-full">
          <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>Tareas del puesto de trabajo</h2>
          <Field label="Descripción de tareas del puesto" className="flex-1 flex flex-col">
            <textarea
              className={`${textareaCls} flex-1 min-h-[280px]`}
              value={tareasPuesto}
              onChange={(e) => setTareasPuesto(e.target.value)}
            />
          </Field>
        </div>
      </section>

      {/* Información técnica */}
      <Section title="Información técnica">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Vibrómetro utilizado (modelo)">
            <input className={inputCls} style={estiloAuto('vibrometroModelo')} value={vibrometroModelo} onChange={(e) => { setVibrometroModelo(e.target.value); marcarManual('vibrometroModelo'); }} />
          </Field>
          <Field label="N° de serie">
            <input className={inputCls} style={estiloAuto('numeroSerie')} value={numeroSerie} onChange={(e) => { setNumeroSerie(e.target.value); marcarManual('numeroSerie'); }} />
          </Field>
        </div>

        {/* Tipo de vibración: define contra qué agente se guarda la ficha
            ("Vibración Cuerpo Completo" o "Vibración Mano Brazo"). Los campos del
            formulario son los mismos en ambos casos; lo que cambia son los valores
            (coeficientes de frecuencia, posición del colaborador). */}
        <Field label="Tipo de vibración" required>
          <div className="flex flex-wrap items-center gap-5 h-11">
            {(['Cuerpo Completo', 'Mano - Brazo'] as const).map((opcion) => (
              <label key={opcion} className="flex items-center gap-2 text-[14px] text-gray-800 cursor-pointer">
                <input
                  type="radio"
                  name="tipoVibracion"
                  className="h-4 w-4 accent-project"
                  checked={tipoVibracion === opcion}
                  onChange={() => setTipoVibracion(opcion)}
                />
                {opcion}
              </label>
            ))}
          </div>
        </Field>

        <Field label="Posición del colaborador">
          <div className="flex items-center gap-5 h-10">
            {(['Sentado', 'Parado', 'Recostado'] as const).map((p) => (
              <label key={p} className="flex items-center gap-2 text-[13px] text-gray-800">
                <input
                  type="radio"
                  name="posicion_colaborador"
                  checked={posicionColaborador === p}
                  onChange={() => setPosicionColaborador(p)}
                />
                {p}
              </label>
            ))}
          </div>
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="flex flex-col gap-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Ponderación</h3>
            <Field label="Eje X">
              <input className={inputCls} value={ponderacionEjeX} onChange={(e) => setPonderacionEjeX(e.target.value)} />
            </Field>
            <Field label="Eje Y">
              <input className={inputCls} value={ponderacionEjeY} onChange={(e) => setPonderacionEjeY(e.target.value)} />
            </Field>
            <Field label="Eje Z">
              <input className={inputCls} value={ponderacionEjeZ} onChange={(e) => setPonderacionEjeZ(e.target.value)} />
            </Field>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Coeficiente de frecuencia</h3>
            <Field label="Eje X">
              <input type="number" step="0.01" className={inputCls} style={estiloAuto('coefEjeX')} value={coefEjeX} onChange={(e) => { setCoefEjeX(e.target.value); marcarManual('coefEjeX'); }} />
            </Field>
            <Field label="Eje Y">
              <input type="number" step="0.01" className={inputCls} style={estiloAuto('coefEjeY')} value={coefEjeY} onChange={(e) => { setCoefEjeY(e.target.value); marcarManual('coefEjeY'); }} />
            </Field>
            <Field label="Eje Z">
              <input type="number" step="0.01" className={inputCls} style={estiloAuto('coefEjeZ')} value={coefEjeZ} onChange={(e) => { setCoefEjeZ(e.target.value); marcarManual('coefEjeZ'); }} />
            </Field>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Hora de inicio" required>
            <input type="time" className={inputCls} style={estiloAuto('horaInicio')} value={horaInicio} onChange={(e) => { setHoraInicio(e.target.value); marcarManual('horaInicio'); }} />
          </Field>
          <Field label="Hora de finalización" required>
            <input type="time" className={inputCls} style={estiloAuto('horaFin')} value={horaFin} onChange={(e) => { setHoraFin(e.target.value); marcarManual('horaFin'); }} />
          </Field>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-600">
                <th className="pb-2 pr-3">Data</th>
                <th className="pb-2">Observaciones</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-[#ccc]">
                <td className="py-2 pr-3 w-40">
                  <input type="date" className={inputCls} value={dataFila1} onChange={(e) => setDataFila1(e.target.value)} />
                </td>
                <td className="py-2">
                  <input className={inputCls} value={obsFila1} onChange={(e) => setObsFila1(e.target.value)} />
                </td>
              </tr>
              <tr className="border-t border-[#ccc]">
                <td className="py-2 pr-3 w-40">
                  <input type="date" className={inputCls} value={dataFila2} onChange={(e) => setDataFila2(e.target.value)} />
                </td>
                <td className="py-2">
                  <input className={inputCls} value={obsFila2} onChange={(e) => setObsFila2(e.target.value)} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Guante antivibración">
            <input className={inputCls} placeholder="N/A" value={guanteAntivibracion} onChange={(e) => setGuanteAntivibracion(e.target.value)} />
          </Field>
          <Field label="Marca">
            <input className={inputCls} placeholder="N/A" value={guanteMarca} onChange={(e) => setGuanteMarca(e.target.value)} />
          </Field>
          <Field label="Uso">
            <input className={inputCls} placeholder="N/A" value={guanteUso} onChange={(e) => setGuanteUso(e.target.value)} />
          </Field>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-[#ccc]">
          {/* Columna izquierda: Equipo / herramienta */}
          <div className="flex flex-col gap-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Equipo / herramienta</h3>
            <Field label="Marca/Modelo">
              <input className={inputCls} value={marcaModelo} onChange={(e) => setMarcaModelo(e.target.value)} />
            </Field>
            <Field label="Fecha de funcionamiento">
              <input className={inputCls} placeholder="N/A" value={fechaFuncionamiento} onChange={(e) => setFechaFuncionamiento(e.target.value)} />
            </Field>
            <Field label="Tiempo de mantenimiento">
              <input className={inputCls} placeholder="250 horas" value={tiempoMantenimiento} onChange={(e) => setTiempoMantenimiento(e.target.value)} />
            </Field>
            <Field label="Tiempo de uso al día (hrs., min.)">
              <input className={inputCls} value={tiempoUsoDia} onChange={(e) => setTiempoUsoDia(e.target.value)} />
            </Field>
          </div>

          {/* Columna derecha: estado del asiento (solo si opera línea amarilla) */}
          <div className="flex flex-col gap-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">
              Estado de asiento del equipo línea amarilla o pesado
            </h3>

            {!operaEquipo ? (
              <div className="rounded-md border border-dashed border-[#ccc] bg-[#fafafa] px-4 py-3 text-[13px] text-gray-600">
                No aplica: falta el número de equipo. Complételo arriba si el colaborador opera equipo de línea
                amarilla o pesado; mientras tanto, estos campos saldrán con guiones
                (<span className="font-mono">{NO_APLICA}</span>) en la cadena, como en el formato oficial.
              </div>
            ) : (
              <>
            <div className="grid grid-cols-1 sm:grid-cols-[1.5fr_auto_auto] gap-3 items-end">
              <Field label="Sistema de amortiguación">
                <select className={selectCls} value={sistemaAmortiguacion} onChange={(e) => setSistemaAmortiguacion(e.target.value)}>
                  <option value="">Seleccione...</option>
                  {optsSistemaAmortiguacion.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </Field>
              <label className="flex items-center gap-2 h-11 text-[13px] text-gray-800">
                <input
                  type="checkbox"
                  className="w-3.5 h-3.5 accent-project"
                  checked={sistemaAmortiguacionBueno}
                  onChange={(e) => setSistemaAmortiguacionBueno(e.target.checked)}
                />
                Bueno
              </label>
              <label className="flex items-center gap-2 h-11 text-[13px] text-gray-800">
                <input
                  type="checkbox"
                  className="w-3.5 h-3.5 accent-project"
                  checked={sistemaAmortiguacionDeficiente}
                  onChange={(e) => setSistemaAmortiguacionDeficiente(e.target.checked)}
                />
                Deficiente
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1.5fr_auto_auto] gap-3 items-end">
              <Field label="Estado del asiento (características físicas)">
                <select className={selectCls} value={estadoAsiento} onChange={(e) => setEstadoAsiento(e.target.value)}>
                  <option value="">Seleccione...</option>
                  {optsEstadoAsiento.map((o) => (
                    <option key={o} value={o}>{o}</option>
                  ))}
                </select>
              </Field>
              <label className="flex items-center gap-2 h-11 text-[13px] text-gray-800">
                <input
                  type="checkbox"
                  className="w-3.5 h-3.5 accent-project"
                  checked={estadoAsientoBueno}
                  onChange={(e) => setEstadoAsientoBueno(e.target.checked)}
                />
                Bueno
              </label>
              <label className="flex items-center gap-2 h-11 text-[13px] text-gray-800">
                <input
                  type="checkbox"
                  className="w-3.5 h-3.5 accent-project"
                  checked={estadoAsientoDeficiente}
                  onChange={(e) => setEstadoAsientoDeficiente(e.target.checked)}
                />
                Deficiente
              </label>
            </div>

            <Field label="Otros">
              <input className={inputCls} value={otros} onChange={(e) => setOtros(e.target.value)} />
            </Field>
            <Field label="Estado de vías y superficie de trabajo">
              <input className={inputCls} value={estadoViasSuperficie} onChange={(e) => setEstadoViasSuperficie(e.target.value)} />
            </Field>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#ccc]">
          <Field label="Subir PDF de medición para autocompletar">
            <input
              type="file"
              accept=".pdf"
              className={fileCls}
              disabled={cargandoPdf}
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                if (archivo) void aplicarPdfVibracion(archivo);
                e.target.value = '';
              }}
            />
            {cargandoPdf && <p className="mt-1.5 text-[12px] text-gray-500">Leyendo PDF…</p>}
            {errorPdf && <p className="mt-1.5 text-[12px] text-red-600">{errorPdf}</p>}
          </Field>
          <div className="flex items-end">
            <button type="button" onClick={volver} className={btnSecondary}>
              Cancelar
            </button>
          </div>
        </div>
      </Section>

      {/* Resultados de evaluación */}
      <Section title="Resultados de evaluación">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Field label="Niveles de aceleración (eje X) - AEQ (m/s²)">
            <input type="number" step="0.01" className={inputCls} style={estiloAuto('aeqEjeX')} value={aeqEjeX} onChange={(e) => { setAeqEjeX(e.target.value); marcarManual('aeqEjeX'); }} />
          </Field>
          <Field label="Niveles de aceleración (eje Y) - AEQ (m/s²)">
            <input type="number" step="0.01" className={inputCls} style={estiloAuto('aeqEjeY')} value={aeqEjeY} onChange={(e) => { setAeqEjeY(e.target.value); marcarManual('aeqEjeY'); }} />
          </Field>
          <Field label="Niveles de aceleración (eje Z) - AEQ (m/s²)">
            <input type="number" step="0.01" className={inputCls} style={estiloAuto('aeqEjeZ')} value={aeqEjeZ} onChange={(e) => { setAeqEjeZ(e.target.value); marcarManual('aeqEjeZ'); }} />
          </Field>
          <Field label="Nivel de acción (m/s²)">
            <input type="number" step="0.01" className={inputCls} style={estiloAuto('nivelAccion')} value={nivelAccion} onChange={(e) => { setNivelAccion(e.target.value); marcarManual('nivelAccion'); }} />
          </Field>
          <Field label="Niveles de aceleración (eje X) - AEQ (8)">
            <input type="number" step="0.01" className={inputCls} style={estiloAuto('aeq8EjeX')} value={aeq8EjeX} onChange={(e) => { setAeq8EjeX(e.target.value); marcarManual('aeq8EjeX'); }} />
          </Field>
          <Field label="Niveles de aceleración (eje Y) - AEQ (8)">
            <input type="number" step="0.01" className={inputCls} style={estiloAuto('aeq8EjeY')} value={aeq8EjeY} onChange={(e) => { setAeq8EjeY(e.target.value); marcarManual('aeq8EjeY'); }} />
          </Field>
          <Field label="Niveles de aceleración (eje Z) - AEQ (8)">
            <input type="number" step="0.01" className={inputCls} style={estiloAuto('aeq8EjeZ')} value={aeq8EjeZ} onChange={(e) => { setAeq8EjeZ(e.target.value); marcarManual('aeq8EjeZ'); }} />
          </Field>
          <Field label="L.M.P (m/s²)">
            <input type="number" step="0.01" className={inputCls} style={estiloAuto('lmp')} value={lmp} onChange={(e) => { setLmp(e.target.value); marcarManual('lmp'); }} />
          </Field>
        </div>

        <div className="flex flex-col gap-4 pt-4 border-t border-[#ccc]">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-gray-600">Gráfico histórico de vibración en minutos</h3>
          <Field label="Imagen del gráfico">
            <ImagePasteInput
              className={fileCls}
              value={fotoGraficoHistorico}
              onChange={(e) => setFotoGraficoHistorico(e.target.files?.[0] ?? null)}
              {...propsFotoGuardada('Gráfico Histórico de Vibración en Minutos')}
            />
          </Field>
        </div>
      </Section>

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
        </div>
      </Section>

      </fieldset>
    </div>
  );
}

export default function VibracionPlantillaExcelPage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-[1600px] h-24 rounded-2xl animate-pulse" style={{ background: '#e5e7eb' }} />}>
      <VibracionPlantillaExcelContent />
    </Suspense>
  );
}
