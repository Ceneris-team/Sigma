'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch, ApiError } from '@/lib/api';
import { guardarMiFirma } from '@/modules/auth/firma.api';
import { FirmaImagenUpload } from './FirmaImagenUpload';
import { SignaturePad } from './SignaturePad';
import { SelectorMetodoFirma, EspaciadorMetodoFirma } from './SelectorMetodoFirma';
import {
  MONITORISTAS_PREDEFINIDOS,
  buscarMonitoristaPredefinido,
  cargarFirmaMonitoristaPredefinido,
  cargarFirmaPropiaUsuario,
  olvidarFirmaCacheada,
} from '../firmas-predefinidas';
import { getApiUrl } from '@/lib/api-url';

const API_URL = getApiUrl();

export interface FirmaRolContexto {
  rolFirmante: string;
  estadoFirma: string;
  nombreFirmante: string | null;
  dniFirmante: string | null;
  firmaImagenUrl: string | null;
  firmadoEn: string | null;
}

export interface ContextoFirmas {
  ficha: {
    id: string;
    fechaCampo: string;
    horaInicio: string;
    horaFin: string;
    dniEvaluado: string;
    nombreEvaluado: string;
    /** Trabajador, o área o punto si la ficha no evalúa a una persona. */
    evaluadoEtiqueta?: string | null;
    codigoCadena?: string | null;
    agenteNombre: string;
    proyectoCodigo: string | null;
    proyectoNombre: string;
    cadenaPdfUrl?: string | null;
    cadenaPdfUpdatedAt?: string | null;
    plantillaFichaCampo?: 'dosimetria' | 'agentes_quimicos' | 'humos_metalicos' | 'gases' | 'biologicos' | 'estres_termico_calor' | 'sonometria' | 'iluminacion' | 'radiacion_uv' | 'factores_disergonomicos' | 'factores_psicosociales' | 'vibracion_mano_brazo' | 'vibracion_cuerpo_completo' | null;
    requiereFirmaMonitorista?: boolean;
    colaboradorNoAplica?: boolean;
    monitoristaNombre?: string | null;
    monitoristaPersonalId?: string | null;
    tipoDisergonomico?: 'general' | 'pantallas' | null;
  };
  monitoristasProyecto?: Array<{
    personalId: string;
    nombres: string;
    apellidos: string;
    dni: string | null;
    nombreCompleto: string;
  }>;
  /**
   * Identidad del monitorista logueado, resuelta por el backend a partir de la
   * sesión. Solo viene cuando el rol del usuario es "monitorista": es quien
   * llenó la ficha en campo y el único que puede firmar como tal.
   * `personalId` es null cuando no figura en el roster del proyecto — la ficha
   * se firma igual, a su nombre. `firmaImagenUrl` es su firma ya registrada
   * (`/auth/me/firma`); null significa que todavía debe subir una imagen.
   */
  monitoristaLogueado?: {
    usuarioId: string;
    nombreCompleto: string;
    personalId: string | null;
    dni: string | null;
    enRosterDelProyecto: boolean;
    firmaImagenUrl: string | null;
  } | null;
  /** La firma del monitorista ya capturada en la ficha no coincide con la que
   *  él tiene registrada ahora en "Mi firma": la cambió después de firmarla. */
  firmaMonitoristaDesactualizada?: boolean;
  firmas: FirmaRolContexto[];
}

function urlFirma(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `${API_URL}${path}`;
}

export interface ResultadoGuardarFirmas {
  estado: string;
  listaParaPendiente: boolean;
  camposFaltantes: string[];
  firmasFaltantes: string[];
}

/** Bandeja donde queda la ficha tras cerrar el modal, para saber adónde navegar. */
export type DestinoTrasFirmas = 'borradores' | 'informes';

interface CapturaFirmasPanelProps {
  fichaId: string;
  /**
   * Se llama tras guardar (con o sin firmas). `destino` indica en qué bandeja
   * quedó la ficha: 'informes' solo cuando el monitorista pulsó "Enviar a
   * Informes" y la promoción se confirmó en el backend.
   */
  onGuardado?: (destino: DestinoTrasFirmas) => void;
}

/** De dónde salió la imagen que hay ahora en el recuadro del monitorista.
 *  Solo `manual` (la subió en este momento) se puede ofrecer para registrarla
 *  como su firma propia. */
type OrigenFirmaMonitorista = 'registrada' | 'predefinida' | 'manual' | null;

export function CapturaFirmasPanel({ fichaId, onGuardado }: CapturaFirmasPanelProps) {
  const [contexto, setContexto] = useState<ContextoFirmas | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [firmaTrabajador, setFirmaTrabajador] = useState<string | null>(null);
  const [firmaMonitorista, setFirmaMonitorista] = useState<string | null>(null);
  const [firmaCliente, setFirmaCliente] = useState<string | null>(null);
  const [nombreMonitorista, setNombreMonitorista] = useState('');
  const [nombreCliente, setNombreCliente] = useState('');
  const [monitoristaPersonalId, setMonitoristaPersonalId] = useState('');
  const [cargandoFirmaPredefinida, setCargandoFirmaPredefinida] = useState(false);
  const [origenFirmaMonitorista, setOrigenFirmaMonitorista] = useState<OrigenFirmaMonitorista>(null);
  const [guardarComoFirmaPropia, setGuardarComoFirmaPropia] = useState(true);
  const [metodoTrabajador, setMetodoTrabajador] = useState<'imagen' | 'digital'>('imagen');
  const [metodoCliente, setMetodoCliente] = useState<'imagen' | 'digital'>('imagen');
  const [resultadoGuardado, setResultadoGuardado] = useState<ResultadoGuardarFirmas | null>(null);
  const [enviandoAInformes, setEnviandoAInformes] = useState(false);
  const [corrigiendoRol, setCorrigiendoRol] = useState<string | null>(null);
  const [actualizandoFirmaPropia, setActualizandoFirmaPropia] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await apiFetch<ContextoFirmas>(`/monitoreo/fichas/${fichaId}/firmas/contexto`);
      setContexto(data);
      const mon = data.firmas.find((f) => f.rolFirmante === 'monitorista');
      const clienteFirma = data.firmas.find((f) => f.rolFirmante === 'cliente');
      const monOk = mon?.estadoFirma === 'capturada' && !!mon?.firmaImagenUrl;
      const clienteOk = clienteFirma?.estadoFirma === 'capturada' && !!clienteFirma?.firmaImagenUrl;

      setNombreCliente(clienteOk ? (clienteFirma?.nombreFirmante ?? '') : '');

      // Solo pre-poblar monitorista si ya está asignado en la ficha (no auto-seleccionar).
      // Excepción: si quien está logueado es Monitorista, el backend ya resolvió
      // su identidad desde la sesión (`monitoristaLogueado`) y esa manda: firma
      // por sí mismo, aparezca o no en el roster del proyecto.
      const listaMon = data.monitoristasProyecto ?? [];
      const yo = data.monitoristaLogueado ?? null;
      const pid = yo ? (yo.personalId ?? '') : (data.ficha.monitoristaPersonalId ?? '');
      const seleccionado = listaMon.find((m) => m.personalId === pid);
      setMonitoristaPersonalId(pid);
      setNombreMonitorista(
        monOk
          ? (mon?.nombreFirmante ?? '')
          : (yo?.nombreCompleto ?? seleccionado?.nombreCompleto ?? ''),
      );

      setFirmaTrabajador(null);
      setFirmaMonitorista(null);
      setFirmaCliente(null);
      setOrigenFirmaMonitorista(null);

      // Precargar la firma del monitorista logueado (si aún no está capturada):
      // primero la que él mismo registró desde este panel, y si no tiene, la
      // imagen predefinida que ya existía en el servidor para su nombre. Si no
      // hay ninguna de las dos, el recuadro queda vacío para que suba una foto.
      if (yo && !monOk) {
        setCargandoFirmaPredefinida(true);
        const propia = yo.firmaImagenUrl ? await cargarFirmaPropiaUsuario(yo.firmaImagenUrl) : null;
        if (propia) {
          setFirmaMonitorista(propia);
          setOrigenFirmaMonitorista('registrada');
        } else {
          const predefinido = buscarMonitoristaPredefinido(yo.nombreCompleto);
          if (predefinido) {
            const base64 = await cargarFirmaMonitoristaPredefinido(predefinido.archivo);
            if (base64) {
              setFirmaMonitorista(base64);
              setOrigenFirmaMonitorista('predefinida');
            }
          }
        }
        setCargandoFirmaPredefinida(false);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo cargar la ficha');
    } finally {
      setCargando(false);
    }
  }, [fichaId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void cargar();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [cargar]);

  const esColaboradorNoAplica =
    contexto?.ficha.plantillaFichaCampo === 'sonometria' ||
    Boolean(contexto?.ficha.colaboradorNoAplica);

  const esDisergonomicoPantallas =
    contexto?.ficha.plantillaFichaCampo === 'factores_disergonomicos' &&
    contexto?.ficha.tipoDisergonomico === 'pantallas';

  const labelRolMonitorista = esDisergonomicoPantallas ? 'Proyectista' : 'Monitorista';
  const labelRolCliente = esDisergonomicoPantallas ? 'Cliente' : 'Jefe SSOMAC / Representante SM';

  const trabajador = contexto?.firmas.find((f) => f.rolFirmante === 'trabajador_evaluado');
  const monitorista = contexto?.firmas.find((f) => f.rolFirmante === 'monitorista');
  const clienteFirma = contexto?.firmas.find((f) => f.rolFirmante === 'cliente');

  const trabajadorCapturada =
    trabajador?.estadoFirma === 'capturada' && !!trabajador.firmaImagenUrl;
  const monitoristaCapturada =
    monitorista?.estadoFirma === 'capturada' && !!monitorista.firmaImagenUrl;
  const clienteCapturada =
    clienteFirma?.estadoFirma === 'capturada' && !!clienteFirma.firmaImagenUrl;

  const necesitaTrabajador = !esColaboradorNoAplica && !trabajadorCapturada;
  const necesitaMonitorista = !monitoristaCapturada;
  const necesitaCliente = !clienteCapturada;

  const hayListaMonitoristas = (contexto?.monitoristasProyecto?.length ?? 0) > 0;
  /** Monitorista logueado (identidad de la sesión) o null si quien mira la
   *  ficha tiene otro rol y debe elegir a mano del roster del proyecto. */
  const monLogueado = contexto?.monitoristaLogueado ?? null;

  // El monitorista es quien llena la ficha en campo: lo único obligatorio es
  // **identificarlo**. La imagen de firma es opcional — solo parte del equipo
  // tiene una cargada, y exigirla dejaba al resto sin poder cerrar la ficha.
  // Con sesión de monitorista la identidad ya viene dada por el backend; con
  // otro rol basta con elegirlo del roster (o escribir su nombre si el proyecto
  // no tiene roster cargado).
  const monitoristaListo =
    monitoristaCapturada ||
    !!monLogueado ||
    (hayListaMonitoristas ? !!monitoristaPersonalId : !!nombreMonitorista.trim());

  const puedeGuardar = monitoristaListo;

  /** Subió una imagen a mano y todavía no la tiene registrada como firma propia:
   *  se le ofrece guardarla para que las próximas fichas la precarguen solas. */
  const ofrecerRegistrarFirmaPropia =
    !!monLogueado && !monitoristaCapturada && !!firmaMonitorista && origenFirmaMonitorista === 'manual';

  const manejarSeleccionMonitoristaProyecto = (id: string) => {
    setMonitoristaPersonalId(id);
    const m = contexto?.monitoristasProyecto?.find((x) => x.personalId === id);
    const nombreCompleto = m?.nombreCompleto ?? '';
    setNombreMonitorista(nombreCompleto);
    if (id && nombreCompleto) {
      const predefinido = buscarMonitoristaPredefinido(nombreCompleto);
      if (predefinido) {
        void seleccionarMonitoristaPredefinido(predefinido);
      } else {
        setFirmaMonitorista(null);
        setOrigenFirmaMonitorista(null);
      }
    } else {
      setFirmaMonitorista(null);
      setOrigenFirmaMonitorista(null);
    }
  };

  const seleccionarMonitoristaPredefinido = async (m: typeof MONITORISTAS_PREDEFINIDOS[number]) => {
    setCargandoFirmaPredefinida(true);
    const base64 = await cargarFirmaMonitoristaPredefinido(m.archivo);
    setCargandoFirmaPredefinida(false);
    if (base64) {
      setFirmaMonitorista(base64);
      setOrigenFirmaMonitorista('predefinida');
      setNombreMonitorista(m.nombre);
    } else {
      setError(`No se pudo cargar la firma de ${m.nombre}. Verifique que la imagen existe en el servidor.`);
      setOrigenFirmaMonitorista(null);
    }
  };

  /**
   * Deja registrada la imagen recién subida como la firma propia del monitorista
   * (`/auth/me/firma`), para que la próxima ficha la precargue sola y no tenga
   * que volver a fotografiarla. Es una comodidad: si falla, la firma de ESTA
   * ficha ya quedó guardada igual, así que no se interrumpe el flujo.
   */
  const registrarFirmaPropiaSiCorresponde = async () => {
    if (!ofrecerRegistrarFirmaPropia || !guardarComoFirmaPropia || !firmaMonitorista) return;
    try {
      // El archivo de la firma propia lleva nombre fijo por usuario: subir una
      // nueva reusa la misma URL, así que hay que invalidar la copia cacheada.
      if (monLogueado?.firmaImagenUrl) olvidarFirmaCacheada(monLogueado.firmaImagenUrl);
      const { firmaImagenUrl } = await guardarMiFirma(firmaMonitorista);
      olvidarFirmaCacheada(firmaImagenUrl);
      setOrigenFirmaMonitorista('registrada');
    } catch {
      /* la firma de la ficha ya se guardó; registrarla como propia es opcional */
    }
  };

  /** Firmas capturadas en esta sesión; las vacías simplemente no se envían. */
  const firmasParaEnviar = () => {
    const firmas: Array<{
      rolFirmante: string;
      imagenBase64: string;
      nombreFirmante?: string;
      dniFirmante?: string;
    }> = [];
    if (!contexto) return firmas;
    if (necesitaTrabajador && firmaTrabajador) {
      firmas.push({
        rolFirmante: 'trabajador_evaluado',
        imagenBase64: firmaTrabajador,
        nombreFirmante: contexto.ficha.nombreEvaluado,
        dniFirmante: contexto.ficha.dniEvaluado,
      });
    }
    if (necesitaMonitorista && firmaMonitorista) {
      firmas.push({
        rolFirmante: 'monitorista',
        imagenBase64: firmaMonitorista,
        nombreFirmante: nombreMonitorista.trim() || undefined,
      });
    }
    if (necesitaCliente && firmaCliente) {
      firmas.push({
        rolFirmante: 'cliente',
        imagenBase64: firmaCliente,
        nombreFirmante: nombreCliente.trim() || undefined,
      });
    }
    return firmas;
  };

  const enviarFirmas = async (firmas: ReturnType<typeof firmasParaEnviar>) => {
    return apiFetch<ResultadoGuardarFirmas>(`/monitoreo/fichas/${fichaId}/firmas`, {
      method: 'POST',
      body: {
        firmas,
        monitoristaPersonalId: monitoristaPersonalId || undefined,
        // La imagen de firma es opcional, así que la identidad ya no puede
        // viajar solo dentro de ella: se manda aparte para que la ficha sepa
        // quién la llenó aunque no haya subido nada.
        nombreMonitorista: nombreMonitorista.trim() || undefined,
      },
    });
  };

  const guardarFirmas = async () => {
    if (!contexto) return;
    if (!monitoristaListo) {
      setError(
        hayListaMonitoristas
          ? `Seleccione el ${labelRolMonitorista.toLowerCase()} del proyecto: es lo único obligatorio.`
          : `Indique el nombre del ${labelRolMonitorista.toLowerCase()} que llenó la ficha.`,
      );
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      const resultado = await enviarFirmas(firmasParaEnviar());
      await registrarFirmaPropiaSiCorresponde();
      setGuardando(false);
      setResultadoGuardado(resultado);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al guardar las firmas');
      setGuardando(false);
    }
  };

  /** Guarda el progreso tal cual esté: firmas parciales o ninguna. */
  const guardarBorrador = async () => {
    setGuardando(true);
    setError(null);
    try {
      const firmas = firmasParaEnviar();
      if (firmas.length > 0 || monitoristaPersonalId) {
        const resultado = await enviarFirmas(firmas);
        await registrarFirmaPropiaSiCorresponde();
        setGuardando(false);
        setResultadoGuardado(resultado);
      } else {
        await apiFetch(`/monitoreo/fichas/${fichaId}/firmas/pendiente`, {
          method: 'POST',
          body: {
            nombreMonitorista: nombreMonitorista.trim() || undefined,
            nombreCliente: nombreCliente.trim() || undefined,
          },
        });
        setGuardando(false);
        onGuardado?.('borradores');
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Error al guardar el borrador');
      setGuardando(false);
    }
  };

  if (cargando) {
    return <p className="text-sm text-gray-500 py-4">Cargando firmas…</p>;
  }
  if (!contexto) {
    return <p className="text-sm text-red-600">{error ?? 'Ficha no encontrada'}</p>;
  }

  const inputNombreCls =
    'mt-1 w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white';
  const inputNombreReadonlyCls = `${inputNombreCls} bg-gray-50 dark:bg-slate-900/30 cursor-default`;
  const pieFirmaCls = 'mt-2 min-h-[68px]';

  const cerrarResultadoGuardado = (destino: DestinoTrasFirmas = 'borradores') => {
    setResultadoGuardado(null);
    onGuardado?.(destino);
  };

  const dejarEnBorradores = () => {
    cerrarResultadoGuardado('borradores');
  };

  const enviarDirectoAInformes = async () => {
    setEnviandoAInformes(true);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/enviar-a-informes`, { method: 'POST' });
      setEnviandoAInformes(false);
      // La ficha dejó de ser borrador: llevar al monitorista a Borradores aquí
      // la hacía "desaparecer" y parecía que el envío no se había aplicado.
      cerrarResultadoGuardado('informes');
    } catch (e) {
      setEnviandoAInformes(false);
      setError(e instanceof ApiError ? e.message : 'No se pudo enviar la ficha a Informes');
    }
  };

  /** Borra una firma ya capturada para permitir volver a firmar. Solo se ofrece
   *  para colaborador y cliente/jefe SSOMAC: la del monitorista queda bloqueada. */
  const corregirFirma = async (rol: 'trabajador_evaluado' | 'cliente') => {
    if (!contexto) return;
    const etiqueta = rol === 'trabajador_evaluado' ? 'del colaborador' : `del ${labelRolCliente.toLowerCase()}`;
    const ok = window.confirm(
      `Se eliminará la firma ${etiqueta} para volver a capturarla. ¿Continuar?`,
    );
    if (!ok) return;
    setCorrigiendoRol(rol);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/firmas/${rol}`, { method: 'DELETE' });
      if (rol === 'trabajador_evaluado') setFirmaTrabajador(null);
      if (rol === 'cliente') {
        setFirmaCliente(null);
        setNombreCliente('');
      }
      await cargar();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo eliminar la firma');
    } finally {
      setCorrigiendoRol(null);
    }
  };

  /** Vuelve a estampar en la ficha la firma que el monitorista tiene registrada
   *  hoy. La imagen la resuelve el backend desde su usuario, así que no depende
   *  de la copia cacheada en este navegador. */
  const actualizarFirmaMonitorista = async () => {
    setActualizandoFirmaPropia(true);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/firmas/monitorista/actualizar`, {
        method: 'POST',
      });
      if (monLogueado?.firmaImagenUrl) olvidarFirmaCacheada(monLogueado.firmaImagenUrl);
      await cargar();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'No se pudo actualizar la firma en la ficha');
    } finally {
      setActualizandoFirmaPropia(false);
    }
  };

  const faltantesResultado = resultadoGuardado
    ? [...resultadoGuardado.camposFaltantes, ...resultadoGuardado.firmasFaltantes]
    : [];

  return (
    <div>
      {resultadoGuardado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm" aria-hidden="true" />
          <div
            role="dialog"
            aria-modal="true"
            className="relative w-full max-w-md rounded-2xl bg-white dark:bg-project-panel border border-gray-200 dark:border-white/10 shadow-xl p-6 text-center space-y-4"
          >
            {resultadoGuardado.listaParaPendiente ? (
              <>
                <p className="text-3xl">✅</p>
                <h2 className="text-base font-bold text-[#0B2341] dark:text-white">
                  Ficha completa
                </h2>
                <p className="text-[13px] text-gray-600 dark:text-gray-300">
                  Todos los campos quedaron registrados a nombre del{' '}
                  {labelRolMonitorista.toLowerCase()} que la llenó. ¿Desea guardarla en Borradores
                  para revisarla antes, o enviarla directamente a Informes?
                </p>
                <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
                  <button
                    type="button"
                    onClick={dejarEnBorradores}
                    disabled={enviandoAInformes}
                    className="px-5 py-2.5 rounded-lg border-2 border-amber-500 text-amber-700 dark:text-amber-400 text-[13px] font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Guardar en Borradores
                  </button>
                  <button
                    type="button"
                    onClick={() => void enviarDirectoAInformes()}
                    disabled={enviandoAInformes}
                    className="px-5 py-2.5 rounded-lg bg-project text-on-project text-[13px] font-semibold hover:bg-project-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {enviandoAInformes ? 'Enviando…' : 'Enviar a Informes'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-3xl">📝</p>
                <h2 className="text-base font-bold text-[#0B2341] dark:text-white">
                  Firma guardada — ficha en Borradores
                </h2>
                <p className="text-[13px] text-gray-600 dark:text-gray-300">
                  Todavía faltan datos por completar, así que la ficha no se envía a Informes
                  automáticamente. Quedó guardada en Mis Borradores.
                </p>
                {faltantesResultado.length > 0 && (
                  <ul className="text-left text-[12px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-700/30 rounded-lg px-3 py-2 space-y-0.5">
                    {faltantesResultado.map((item) => (
                      <li key={item}>• {item}</li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => cerrarResultadoGuardado('borradores')}
                  className="px-5 py-2.5 rounded-lg bg-project text-on-project text-[13px] font-semibold hover:bg-project-hover transition-colors"
                >
                  Entendido
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {error && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-700/40 dark:bg-red-900/20 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
        {/* ── 1. COLABORADOR ── */}
        <div className="flex flex-col h-full min-h-[320px]">
          {esColaboradorNoAplica ? (
            <div className="flex flex-col flex-1 rounded-2xl border border-gray-200 dark:border-white/10 bg-gray-50/80 dark:bg-slate-900/30 p-4 min-h-[320px] justify-center">
              <p className="text-sm font-semibold text-gray-600 dark:text-gray-400 text-center">
                Colaborador — NO APLICA
              </p>
              <p className="text-[10px] text-gray-500 text-center mt-2">
                {contexto.ficha.plantillaFichaCampo === 'sonometria'
                  ? 'Sonometría de ruido (evaluación por punto / área)'
                  : contexto.ficha.plantillaFichaCampo === 'iluminacion'
                    ? 'Iluminación (evaluación por área / zona — sin firma del colaborador)'
                    : contexto.ficha.plantillaFichaCampo === 'factores_psicosociales'
                      ? 'Factores psicosociales (cuestionario anónimo — sin firma del evaluado)'
                      : contexto.ficha.plantillaFichaCampo === 'biologicos'
                        ? 'Biológicos superficie (muestreo por fuente / área)'
                        : 'Evaluación por área o fuente (sin firma del colaborador)'}
              </p>
            </div>
          ) : trabajadorCapturada && trabajador?.firmaImagenUrl ? (
            <div className="flex flex-col flex-1 rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4 min-h-[320px]">
              <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                ✓ Colaborador — Capturada
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlFirma(trabajador.firmaImagenUrl) ?? ''}
                alt="Firma colaborador"
                className="max-h-32 mx-auto border border-gray-200 rounded bg-white flex-1 object-contain"
              />
              <p className={`text-[10px] text-gray-500 ${pieFirmaCls}`}>
                Apellidos y nombres: {trabajador.nombreFirmante ?? contexto.ficha.nombreEvaluado ?? '—'}
              </p>
              <button
                type="button"
                onClick={() => void corregirFirma('trabajador_evaluado')}
                disabled={corrigiendoRol !== null || guardando}
                className="mt-3 self-center px-3 py-1.5 rounded-lg border border-amber-400 text-amber-700 dark:text-amber-400 text-[11px] font-semibold hover:bg-amber-50 dark:hover:bg-amber-900/20 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {corrigiendoRol === 'trabajador_evaluado' ? 'Eliminando…' : 'Corregir firma'}
              </button>
            </div>
          ) : (
            <>
              <SelectorMetodoFirma
                metodo={metodoTrabajador}
                disabled={guardando}
                onChange={(m) => {
                  setMetodoTrabajador(m);
                  setFirmaTrabajador(null);
                }}
              />
              <div className="flex-1">
                {metodoTrabajador === 'imagen' ? (
                  <FirmaImagenUpload
                    label="Firma: Colaborador"
                    value={firmaTrabajador}
                    onChange={setFirmaTrabajador}
                    disabled={guardando}
                  />
                ) : (
                  <SignaturePad
                    label="Firma: Colaborador"
                    value={firmaTrabajador}
                    onChange={setFirmaTrabajador}
                    disabled={guardando}
                    placeholder="Firme aquí con el dedo, mouse o lápiz óptico"
                  />
                )}
              </div>
              <label className={`block text-xs text-gray-500 dark:text-gray-400 ${pieFirmaCls}`}>
                Apellidos y nombres:
                <input
                  type="text"
                  readOnly
                  value={contexto.ficha.nombreEvaluado ?? ''}
                  className={inputNombreReadonlyCls}
                />
              </label>
            </>
          )}
        </div>

        {/* ── 2. MONITORISTA / PROYECTISTA ── */}
        <div className="flex flex-col h-full min-h-[320px]">
          {monitoristaCapturada && monitorista?.firmaImagenUrl ? (
            <div className="flex flex-col flex-1 rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4 min-h-[320px]">
              <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                ✓ {labelRolMonitorista} — Capturada
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlFirma(monitorista.firmaImagenUrl) ?? ''}
                alt={`Firma ${labelRolMonitorista.toLowerCase()}`}
                className="max-h-32 mx-auto border border-gray-200 rounded bg-white flex-1 object-contain"
              />
              <p className={`text-[10px] text-gray-500 ${pieFirmaCls}`}>
                Apellidos y nombres: {monitorista.nombreFirmante || '—'}
              </p>
              {contexto.firmaMonitoristaDesactualizada && (
                <div className="mt-2 rounded-lg border border-amber-300 dark:border-amber-700/40 bg-amber-50 dark:bg-amber-900/15 px-3 py-2 text-[10px] text-amber-800 dark:text-amber-300 space-y-2">
                  <p>
                    La firma estampada aquí no coincide con la que tiene registrada ahora en
                    <span className="font-semibold"> Mi firma</span>.
                  </p>
                  <button
                    type="button"
                    onClick={() => void actualizarFirmaMonitorista()}
                    disabled={actualizandoFirmaPropia || guardando}
                    className="w-full px-3 py-1.5 rounded-lg border border-amber-400 text-amber-700 dark:text-amber-400 text-[11px] font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/25 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {actualizandoFirmaPropia ? 'Actualizando…' : 'Actualizar firma'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* El selector vive dentro de esta columna, justo encima de la
                  firma del monitorista: es la única firma obligatoria y al
                  elegirlo se autocompletan nombre y firma predefinida.
                  Con sesión de monitorista no hay nada que elegir: el selector
                  muestra su propio nombre, venga o no del roster del proyecto. */}
              {monLogueado ? (
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">
                  {labelRolMonitorista} del proyecto (usuario logueado)
                  <select
                    value="yo"
                    disabled
                    aria-label={`${labelRolMonitorista} que firma`}
                    className="mt-1 w-full text-[11px] font-semibold py-1.5 px-2 rounded-lg border border-gray-300 dark:border-white/20 bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-300 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    <option value="yo">
                      {monLogueado.nombreCompleto}
                      {monLogueado.dni ? ` · DNI ${monLogueado.dni}` : ''}
                    </option>
                  </select>
                </label>
              ) : hayListaMonitoristas ? (
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">
                  {labelRolMonitorista} del proyecto (obligatorio)
                  <select
                    value={monitoristaPersonalId}
                    onChange={(e) => manejarSeleccionMonitoristaProyecto(e.target.value)}
                    disabled={guardando}
                    className="mt-1 w-full text-[11px] font-semibold py-1.5 px-2 rounded-lg border border-gray-300 dark:border-white/20 bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-300 disabled:opacity-70 disabled:cursor-not-allowed"
                  >
                    <option value="">Seleccione monitorista…</option>
                    {contexto.monitoristasProyecto!.map((m) => (
                      <option key={m.personalId} value={m.personalId}>
                        {m.nombreCompleto}
                        {m.dni ? ` · DNI ${m.dni}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <EspaciadorMetodoFirma />
              )}
              <div className="flex-1">
                <FirmaImagenUpload
                  label={`Firma: ${labelRolMonitorista} (opcional)`}
                  value={firmaMonitorista}
                  onChange={(v) => {
                    setFirmaMonitorista(v);
                    // Solo el usuario dispara este onChange: las precargas
                    // (firma propia / predefinida) fijan el origen aparte.
                    setOrigenFirmaMonitorista(v ? 'manual' : null);
                  }}
                  placeholder={
                    monLogueado
                      ? 'Opcional: suba una foto o escaneo (.png, .jpg, .jpeg), o cárguela una sola vez en "Mi firma"'
                      : undefined
                  }
                  disabled={guardando || cargandoFirmaPredefinida}
                />
              </div>
              <label className={`block text-xs text-gray-500 dark:text-gray-400 ${pieFirmaCls}`}>
                Apellidos y nombres:
                <input
                  type="text"
                  value={nombreMonitorista}
                  onChange={(e) => setNombreMonitorista(e.target.value)}
                  placeholder="Seleccionar responsable..."
                  readOnly={!!monLogueado || hayListaMonitoristas}
                  className={
                    !!monLogueado || hayListaMonitoristas ? inputNombreReadonlyCls : inputNombreCls
                  }
                />
              </label>
              {monLogueado && !monLogueado.enRosterDelProyecto && (
                <p className="mt-2 text-[10px] text-amber-700 dark:text-amber-400">
                  No figura en el equipo asignado a este proyecto. La ficha se firma igual a su
                  nombre; pida a su líder que lo asigne para que quede enlazado al roster.
                </p>
              )}
              {ofrecerRegistrarFirmaPropia && (
                <label className="mt-2 flex items-start gap-2 text-[10px] text-gray-600 dark:text-gray-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={guardarComoFirmaPropia}
                    onChange={(e) => setGuardarComoFirmaPropia(e.target.checked)}
                    disabled={guardando}
                    className="mt-0.5"
                  />
                  <span>
                    Guardar esta imagen como mi firma: en las próximas fichas se cargará sola y no
                    tendrá que volver a subirla.
                  </span>
                </label>
              )}
            </>
          )}
        </div>

        {/* ── 3. JEFE SSOMAC / SUPERVISOR / CLIENTE ── */}
        <div className="flex flex-col h-full min-h-[320px]">
          {clienteCapturada && clienteFirma?.firmaImagenUrl ? (
            <div className="flex flex-col flex-1 rounded-2xl border border-green-200 dark:border-green-700/40 bg-green-50/50 dark:bg-green-900/10 p-4 min-h-[320px]">
              <p className="text-sm font-semibold text-green-800 dark:text-green-400 mb-2">
                ✓ {labelRolCliente} — Capturada
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={urlFirma(clienteFirma.firmaImagenUrl) ?? ''}
                alt="Firma cliente"
                className="max-h-32 mx-auto border border-gray-200 rounded bg-white flex-1 object-contain"
              />
              <p className={`text-[10px] text-gray-500 ${pieFirmaCls}`}>
                Apellidos y nombres: {clienteFirma.nombreFirmante || '—'}
              </p>
              <button
                type="button"
                onClick={() => void corregirFirma('cliente')}
                disabled={corrigiendoRol !== null || guardando}
                className="mt-3 self-center px-3 py-1.5 rounded-lg border border-amber-400 text-amber-700 dark:text-amber-400 text-[11px] font-semibold hover:bg-amber-50 dark:hover:bg-amber-900/20 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {corrigiendoRol === 'cliente' ? 'Eliminando…' : 'Corregir firma'}
              </button>
            </div>
          ) : (
            <>
              <SelectorMetodoFirma
                metodo={metodoCliente}
                disabled={guardando}
                onChange={(m) => {
                  setMetodoCliente(m);
                  setFirmaCliente(null);
                }}
              />
              <div className="flex-1">
                {metodoCliente === 'imagen' ? (
                  <FirmaImagenUpload
                    label={`Firma: ${labelRolCliente}`}
                    value={firmaCliente}
                    onChange={setFirmaCliente}
                    disabled={guardando}
                  />
                ) : (
                  <SignaturePad
                    label={`Firma: ${labelRolCliente}`}
                    value={firmaCliente}
                    onChange={setFirmaCliente}
                    disabled={guardando}
                    placeholder="Firme aquí con el dedo, mouse o lápiz óptico"
                  />
                )}
              </div>
              <label className={`block text-xs text-gray-500 dark:text-gray-400 ${pieFirmaCls}`}>
                Apellidos y nombres:
                <input
                  type="text"
                  value={nombreCliente}
                  onChange={(e) => setNombreCliente(e.target.value)}
                  placeholder={`Nombre del ${labelRolCliente}`}
                  className={inputNombreCls}
                />
              </label>
            </>
          )}
        </div>
      </div>

      <div className="space-y-3 max-w-2xl mx-auto">
        <button
          type="button"
          onClick={() => void guardarFirmas()}
          disabled={guardando || !puedeGuardar}
          title={
            puedeGuardar ? undefined : `Indique el ${labelRolMonitorista.toLowerCase()} de la ficha`
          }
          className="w-full py-3 rounded-xl bg-project text-on-project font-bold text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer hover:bg-project-hover"
        >
          {guardando ? 'Guardando…' : 'Guardar firmas'}
        </button>
        <button
          type="button"
          onClick={() => void guardarBorrador()}
          disabled={guardando}
          className="w-full py-3 rounded-xl border-2 border-amber-500 text-amber-700 dark:text-amber-400 font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          Guardar borrador
        </button>
        <p className="text-[11px] text-gray-500 dark:text-gray-400 text-center">
          Todas las firmas son opcionales: la ficha se cierra a nombre del{' '}
          {labelRolMonitorista.toLowerCase()} que la llenó. Si tiene una imagen de firma cargada en{' '}
          <span className="font-semibold">Mi firma</span> se estampa sola.
        </p>
        {monitoristaCapturada && (
          <p className="text-sm text-green-600 dark:text-green-400 font-medium text-center py-1">
            ✓ Firma del {labelRolMonitorista.toLowerCase()} capturada
          </p>
        )}
      </div>
    </div>
  );
}
