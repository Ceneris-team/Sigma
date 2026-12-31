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

// ── Catálogos fijos de la especificación (Iluminación) ────────────────────

/** Rangos de escala del luxómetro EXTECH 407026 (según el rótulo del formato). */
const RANGO_LUX_OPTS = ['2000', '20000', '50000'];
/** Modelo del luxómetro que trae precargado el formato oficial. */
const LUXOMETRO_POR_DEFECTO = 'EXTECH INSTRUMENTS / LIGHT METER 407026';
/** Tipos de luminaria del encabezado de la columna (GLO-PY-PR-01-F-08). */
const TIPO_LUMINARIA_OPTS = [
  'FLUORESCENTE',
  'INCANDESCENTES',
  'BAJO CONSUMO',
  'REFLECTORES',
  'LEDS',
  'OTROS (ESPECIFICAR)',
];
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

/** Una fila de "C. Resultados de evaluación" (un punto de monitoreo). Las dos
 *  fotos viven aparte, en la lista de fotos de la ficha, identificadas por
 *  `fotoNombre` (ver `subirFotos`); aquí solo se sostiene el `File` en edición. */
interface ResultadoRow {
  id: string;
  puntoReferencial: string;
  puestosActividades: string;
  tipoLuminaria: string;
  max: string;
  min: string;
  avg: string;
  nivelLux: string;
  tipoNivel: string;
  desviacionLux: string;
  estado: string;
  descripcionAmbiente: string;
  foto1: File | null;
  foto2: File | null;
}

function nuevaResultadoRow(): ResultadoRow {
  return {
    id: crypto.randomUUID(),
    puntoReferencial: '',
    puestosActividades: '',
    tipoLuminaria: '',
    max: '',
    min: '',
    avg: '',
    nivelLux: '',
    tipoNivel: '',
    desviacionLux: '',
    estado: '',
    descripcionAmbiente: '',
    foto1: null,
    foto2: null,
  };
}

/** `fotoNombre` de las dos fotos de la fila `idx` (1-indexado para el usuario). */
function nombreFotoResultado(idx: number, slot: 1 | 2): string {
  return `Resultado ${idx + 1} - Foto ${slot}`;
}

/** Fecha local de hoy en formato YYYY-MM-DD (para precargar "Fecha de monitoreo"). */
function fechaHoyLocal(): string {
  const d = new Date();
  const offsetMs = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

/**
 * "Desviación en Lux" y "Estado" no son datos que el monitorista escriba —
 * en el Excel oficial del cliente (`14.05_IL-01_...xlsx`, celda `N22`) son
 * fórmulas: `Desviación en Lux = A.V.G. − Nivel expresado en LUX` y
 * `Estado = SI(Desviación<0; "NO CUMPLE"; "SI CUMPLE")`. Se replican aquí en
 * vez de dejarlas como campos libres para que la cadena siempre coincida con
 * el formato auditado, sin depender de que alguien calcule bien a mano.
 */
function calcularDesviacionYEstado(avg: string, nivelLux: string): { desviacionLux: string; estado: string } {
  const avgNum = Number(avg);
  const nivelNum = Number(nivelLux);
  if (avg.trim() === '' || nivelLux.trim() === '' || Number.isNaN(avgNum) || Number.isNaN(nivelNum)) {
    return { desviacionLux: '', estado: '' };
  }
  const desviacion = avgNum - nivelNum;
  return { desviacionLux: String(desviacion), estado: desviacion < 0 ? 'NO CUMPLE' : 'SI CUMPLE' };
}

/** Diferencia en minutos entre dos horas HH:MM (null si no es un intervalo válido). */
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-white border border-[#ccc] rounded-lg shadow-sm p-6 flex flex-col gap-4">
      <h2 className="w-full py-2 px-4 text-center text-white text-xs font-bold uppercase tracking-wider rounded" style={{ background: '#37474F' }}>{title}</h2>
      {children}
    </section>
  );
}

function IluminacionPlantillaExcelContent() {
  // Opciones administrables desde /catalogos. El segundo argumento
  // es la lista que esta pantalla traía fija: se sigue usando mientras el
  // catálogo esté vacío o la petición falle (offline), así el desplegable
  // nunca se queda sin opciones.
  const optsRangoLux = useOpcionesCatalogo(CAT_AGENTE.ILUMINACION_RANGO_LUX, RANGO_LUX_OPTS);
  const optsTipoLuminaria = useOpcionesCatalogo(CAT_AGENTE.ILUMINACION_TIPO_LUMINARIA, TIPO_LUMINARIA_OPTS);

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
  // Falta en el formato oficial de Iluminación (CEN.SN-01) al lado de los otros
  // dos responsables del pie — mismo catálogo que ya usan el resto de agentes CV.
  const [responsableRevision, setResponsableRevision] = useState('');
  const responsablesRevision = useOpcionesCatalogo(CAMPO_RESPONSABLE_REVISION);

  // A. Datos de la evaluación
  const [areaUbicacion, setAreaUbicacion] = useState('');
  const [comentarios, setComentarios] = useState('');
  const [fechaCampo, setFechaCampo] = useState(() => caFecha || fechaHoyLocal());

  // B. Información técnica
  const [luxometroMarcaModelo, setLuxometroMarcaModelo] = useState(LUXOMETRO_POR_DEFECTO);
  const [luxometroNumeroSerie, setLuxometroNumeroSerie] = useState('');
  const [rangoLux, setRangoLux] = useState('');
  const [horaInicio, setHoraInicio] = useState('');
  const [horaFin, setHoraFin] = useState('');
  const tiempoTotalMin = useMemo(() => calcularTiempoTotalMin(horaInicio, horaFin), [horaInicio, horaFin]);

  // C. Resultados de evaluación — 3 filas por defecto; el generador de lotes de
  // abajo agrega tantas como se indique, hasta un total de 40 puntos.
  const [resultados, setResultados] = useState<ResultadoRow[]>(() =>
    Array.from({ length: FILAS_RESULTADO_POR_DEFECTO }, () => nuevaResultadoRow()),
  );
  const [cantidadLote, setCantidadLote] = useState('');
  const cuposRestantes = MAX_PUNTOS_RESULTADO - resultados.length;

  const setResultadoCampo = (id: string, key: keyof ResultadoRow, value: string | File | null) =>
    setResultados((prev) => prev.map((r) => {
      if (r.id !== id) return r;
      const actualizado = { ...r, [key]: value };
      if (key === 'avg' || key === 'nivelLux') {
        const { desviacionLux, estado } = calcularDesviacionYEstado(actualizado.avg, actualizado.nivelLux);
        actualizado.desviacionLux = desviacionLux;
        actualizado.estado = estado;
      }
      return actualizado;
    }));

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
  const propsFotoGuardada = (nombre: string) => {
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
    setHoraInicio(hhmm(f.horaInicio as string));
    setHoraFin(hhmm(f.horaFin as string));

    // Área evaluada: se guarda como puestoEvaluado (cadena de área) y también en
    // datosAgente.areaUbicacion; se relee de cualquiera de los dos.
    setAreaUbicacion(str(f.puestoEvaluado) || str(d.areaUbicacion));
    setComentarios(str(f.notasCampo) || str(d.comentarios));
    setResponsableEvaluacion(str(f.creadoPorNombre) || str(d.responsableEvaluacion));
    setSupervisorResponsable(str(d.supervisorResponsable));
    setResponsableRevision(str(d.responsableRevision));

    const info = obj(d.informacionTecnica);
    setLuxometroMarcaModelo(str(info.luxometroMarcaModelo) || LUXOMETRO_POR_DEFECTO);
    setLuxometroNumeroSerie(str(info.luxometroNumeroSerie));
    setRangoLux(str(info.rangoLux));

    const resultadosArr = Array.isArray(d.resultadosEvaluacion)
      ? (d.resultadosEvaluacion as Record<string, unknown>[])
      : [];
    if (resultadosArr.length) {
      setResultados(
        resultadosArr.map((r) => {
          const avg = num(r.avg);
          const nivelLux = num(r.nivelLux);
          // Recalcula en vez de confiar en lo guardado: borradores de antes de
          // este fix pueden traer un "Estado"/"Desviación" tecleado a mano que
          // no coincida con la fórmula oficial.
          const { desviacionLux, estado } = calcularDesviacionYEstado(avg, nivelLux);
          return {
            ...nuevaResultadoRow(),
            puntoReferencial: str(r.puntoReferencial),
            puestosActividades: str(r.puestosActividades),
            tipoLuminaria: str(r.tipoLuminaria),
            max: num(r.max),
            min: num(r.min),
            avg,
            nivelLux,
            tipoNivel: str(r.tipoNivel),
            desviacionLux,
            estado,
            descripcionAmbiente: str(r.descripcionAmbiente),
          };
        }),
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

  // Inventario único de las fotos del formulario. Lo consumen los dos caminos
  // de guardado —la subida directa y la cola offline— para que una ficha
  // sincronizada después traiga exactamente las mismas etiquetas que una
  // guardada con red.
  //
  // `fotoNombre` identifica de qué fila/slot salió cada foto (`Resultado N -
  // Foto 1|2`): la lista de fotos de la ficha es plana, así que sin esa
  // etiqueta no se puede recolocar cada foto en su celda al reabrir el
  // borrador ni exportarla a su ancla.
  const fotosDelFormulario = (): FotoDelFormularioPlantilla[] =>
    resultados.flatMap((r, idx) => [
      {
        file: r.foto1,
        nombre: nombreFotoResultado(idx, 1),
        limpiar: () => setResultadoCampo(r.id, 'foto1', null),
      },
      {
        file: r.foto2,
        nombre: nombreFotoResultado(idx, 2),
        limpiar: () => setResultadoCampo(r.id, 'foto2', null),
      },
    ]);

  // Delegado a `subirFotosPlantilla`: comprime cada foto antes de subirla (una foto
  // de cámara supera el tope del proxy en producción) y, si alguna falla, avisa
  // dejando claro que la CADENA sí se guardó. Ver modules/fichas-plantilla/fotos-plantilla.ts.
  const subirFotos = (idFicha: string) => subirFotosPlantilla(idFicha, fotosDelFormulario());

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
    const agente = agentes.find((a) => a.nombre === 'Iluminación');
    if (!agente) {
      setError('No se encontró el agente "Iluminación". Vuelva a intentarlo.');
      return;
    }

    setError(null);
    setExito(null);
    setGuardando(accion);
    try {
      const datosAgente = {
        areaUbicacion,
        comentarios,
        informacionTecnica: {
          luxometroMarcaModelo,
          luxometroNumeroSerie,
          rangoLux,
          tiempoTotalMin: tiempoTotalMin ?? undefined,
        },
        // Los `File` (foto1/foto2) no se serializan aquí — se suben aparte por
        // `subirFotos` y se rehidratan por `fotoNombre`. Se guardan solo las
        // filas con algún dato para no arrastrar puntos vacíos.
        resultadosEvaluacion: resultados
          .filter((r) =>
            r.puntoReferencial.trim() ||
            r.puestosActividades.trim() ||
            r.tipoLuminaria.trim() ||
            r.max.trim() ||
            r.min.trim() ||
            r.avg.trim() ||
            r.nivelLux.trim() ||
            r.tipoNivel.trim() ||
            r.desviacionLux.trim() ||
            r.estado.trim() ||
            r.descripcionAmbiente.trim(),
          )
          .map((r) => ({
            puntoReferencial: r.puntoReferencial,
            puestosActividades: r.puestosActividades,
            tipoLuminaria: r.tipoLuminaria,
            max: r.max,
            min: r.min,
            avg: r.avg,
            nivelLux: r.nivelLux,
            tipoNivel: r.tipoNivel,
            desviacionLux: r.desviacionLux,
            estado: r.estado,
            descripcionAmbiente: r.descripcionAmbiente,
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
        horaInicio,
        horaFin,
        // Iluminación es un monitoreo de ÁREA: el área/ubicación ocupa el lugar
        // del puesto evaluado, sin colaborador.
        puestoEvaluado: areaUbicacion || undefined,
        notasCampo: comentarios || undefined,
        datosAgente,
      };

      // Sin conexión: la ficha queda como borrador en este dispositivo, con sus
      // fotos, y sube sola al volver la red (modules/fichas-plantilla/plantilla-offline.ts).
      if (!hayInternet) {
        const guardado = await guardarOfflinePlantilla({
          fichaId,
          rutaAgente: 'iluminacion',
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
      window.scrollTo({ top: 0, behavior: 'smooth' });
      setGuardando(null);
    }
  };

  /** Aprobar cadena desde la propia ficha en modo revisión: el gabinetista ya
   *  está viendo todos los campos y, si hizo falta, ya los corrigió con
   *  EDITAR/GUARDAR CAMBIOS — aprobar es un paso más del mismo flujo. */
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
          <span className="material-symbols-outlined text-base align-middle mr-1">lightbulb</span>
          Registro de Monitoreo - Iluminación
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
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="Marca y modelo del luxómetro" className="lg:col-span-2">
              <input className={inputCls} value={luxometroMarcaModelo} onChange={(e) => setLuxometroMarcaModelo(e.target.value)} />
            </Field>
            <Field label="N° de serie del luxómetro">
              <input className={inputCls} value={luxometroNumeroSerie} onChange={(e) => setLuxometroNumeroSerie(e.target.value)} />
            </Field>
            <Field label="Rango lux (2000 / 20000 / 50000)">
              <select className={selectCls} value={rangoLux} onChange={(e) => setRangoLux(e.target.value)}>
                <option value="">Seleccione...</option>
                {optsRangoLux.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </Field>
            <Field label="Hora de inicio (en horas)">
              <input type="time" className={inputCls} value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
            </Field>
            <Field label="Hora de finalización (en horas)">
              <input type="time" className={inputCls} value={horaFin} onChange={(e) => setHoraFin(e.target.value)} />
            </Field>
            <Field label="Tiempo total (min)">
              {/* Calculado desde las horas de inicio/fin; no editable. */}
              <input className={`${inputCls} bg-gray-100`} value={tiempoTotalMin != null ? String(tiempoTotalMin) : ''} readOnly placeholder="—" />
            </Field>
          </div>
        </Section>

        {/* C. Resultados de evaluación */}
        <Section title="C. Resultados de evaluación">
          <p className="text-center text-[12px] font-semibold text-gray-600 uppercase tracking-wide">
            Recuerde que solo pueden ingresarse una cantidad máxima de {MAX_PUNTOS_RESULTADO} puntos
          </p>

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
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[150px]">Punto referencial de monitoreo</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[150px]">Puestos dentro del área / actividades que desarrollan</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[130px]">Tipo de luminaria</th>
                  <th colSpan={3} className="border border-[#ccc] px-2 py-2">Resultados obtenidos</th>
                  <th colSpan={4} className="border border-[#ccc] px-2 py-2">Nivel de iluminación requerido según Anexo Nº 37 · D.S. Nº 024-2016-EM</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[160px]">Descripción del ambiente o zona</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[130px]">Registro fotográfico</th>
                  <th rowSpan={2} className="border border-[#ccc] px-2 py-2 min-w-[130px]">Registro fotográfico</th>
                  <th rowSpan={2} className="border border-[#ccc] px-1 py-2 w-10"></th>
                </tr>
                <tr className="bg-[#37474F] text-white text-[10px] uppercase tracking-wide">
                  <th className="border border-[#ccc] px-1 py-1 min-w-[70px]">Max</th>
                  <th className="border border-[#ccc] px-1 py-1 min-w-[70px]">Min</th>
                  <th className="border border-[#ccc] px-1 py-1 min-w-[70px]">A.V.G.</th>
                  <th className="border border-[#ccc] px-1 py-1 min-w-[80px]">Nivel expresado en LUX</th>
                  <th className="border border-[#ccc] px-1 py-1 min-w-[110px]">Tipo</th>
                  <th className="border border-[#ccc] px-1 py-1 min-w-[90px]">Desviación en Lux</th>
                  <th className="border border-[#ccc] px-1 py-1 min-w-[90px]">Estado</th>
                </tr>
              </thead>
              <tbody>
                {resultados.map((r, idx) => (
                  <tr key={r.id} className="align-top">
                    <td className="border border-[#ccc] px-1 py-2 text-center font-semibold">{idx + 1}</td>
                    <td className="border border-[#ccc] p-1">
                      <textarea className={`${textareaCls} min-h-[64px] text-[12px]`} value={r.puntoReferencial} onChange={(e) => setResultadoCampo(r.id, 'puntoReferencial', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <textarea className={`${textareaCls} min-h-[64px] text-[12px]`} value={r.puestosActividades} onChange={(e) => setResultadoCampo(r.id, 'puestosActividades', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <select className={`${selectCls} text-[12px]`} value={r.tipoLuminaria} onChange={(e) => setResultadoCampo(r.id, 'tipoLuminaria', e.target.value)}>
                        <option value="">Seleccione...</option>
                        {optsTipoLuminaria.map((o) => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.01" className={`${inputCls} text-[12px] px-2`} value={r.max} onChange={(e) => setResultadoCampo(r.id, 'max', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.01" className={`${inputCls} text-[12px] px-2`} value={r.min} onChange={(e) => setResultadoCampo(r.id, 'min', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.01" className={`${inputCls} text-[12px] px-2`} value={r.avg} onChange={(e) => setResultadoCampo(r.id, 'avg', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input type="number" step="0.01" className={`${inputCls} text-[12px] px-2`} value={r.nivelLux} onChange={(e) => setResultadoCampo(r.id, 'nivelLux', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <textarea className={`${textareaCls} min-h-[64px] text-[12px]`} value={r.tipoNivel} onChange={(e) => setResultadoCampo(r.id, 'tipoNivel', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input
                        className={`${inputCls} bg-gray-100 text-[12px] px-2`}
                        value={r.desviacionLux}
                        readOnly
                        placeholder="—"
                        title="Calculado: A.V.G. − Nivel expresado en LUX"
                      />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <input
                        className={`${inputCls} bg-gray-100 text-[12px] px-2`}
                        value={r.estado}
                        readOnly
                        placeholder="—"
                        title="Calculado: NO CUMPLE si la desviación es negativa, SI CUMPLE en caso contrario"
                      />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <textarea className={`${textareaCls} min-h-[64px] text-[12px]`} value={r.descripcionAmbiente} onChange={(e) => setResultadoCampo(r.id, 'descripcionAmbiente', e.target.value)} />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <ImagePasteInput
                        className={`${inputCls} h-auto py-2 text-[11px]`}
                        value={r.foto1}
                        onChange={(e) => setResultadoCampo(r.id, 'foto1', e.target.files?.[0] ?? null)}
                        {...propsFotoGuardada(nombreFotoResultado(idx, 1))}
                      />
                    </td>
                    <td className="border border-[#ccc] p-1">
                      <ImagePasteInput
                        className={`${inputCls} h-auto py-2 text-[11px]`}
                        value={r.foto2}
                        onChange={(e) => setResultadoCampo(r.id, 'foto2', e.target.files?.[0] ?? null)}
                        {...propsFotoGuardada(nombreFotoResultado(idx, 2))}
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

export default function IluminacionPlantillaExcelPage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-7xl h-24 rounded-2xl animate-pulse" style={{ background: '#e5e7eb' }} />}>
      <IluminacionPlantillaExcelContent />
    </Suspense>
  );
}
