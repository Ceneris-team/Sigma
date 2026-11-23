"use client";

/**
 * HU-06: estado compartido del módulo de gases.
 *
 * Antes todo vivía en `page.tsx` (una sola página con filtros, avisos, KPIs,
 * gráficos, tablas, registro, importación y asistente). Ahora el módulo tiene
 * una ruta por pantalla (Panel, Importar, Jornadas, Reportes, Configuración) y
 * lo que comparten —el resumen de lo importado, la selección de equipo/gas/
 * rango, la serie elegida y el modo simulación— se carga una sola vez aquí, en
 * el layout, y las pantallas lo leen con `useModuloGases()`. Así cambiar de
 * pestaña no vuelve a pedir nada al API ni pierde la selección.
 *
 * La selección vive en la URL (`useDetalleJornada`): las pestañas la llevan en
 * sus enlaces y sobrevive a recargar o a compartir el enlace.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getErrorMessage } from "@/lib/api";
import { errorRangoAnalisis } from "@/modules/monitoreo/rango-analisis";
import {
  obtenerCobertura,
  obtenerResumen,
  obtenerSerie,
  type Cobertura,
  type EscenarioSimulado,
  type Resumen,
  type Serie,
  type SerieDisponible,
} from "@/modules/monitoreo/analisis-datos.api";
import { useDetalleJornada } from "./useDetalleJornada";
import { useEstadoGases } from "./ResumenGases";
import type { EstadoGas } from "@/modules/monitoreo/analisis-datos.api";
import { usePuedeConfigurarGases } from "./usePuedeConfigurarGases";
import { escalaAutomatica } from "./grafico";
import type { EleccionEje, EscalaEje } from "./ui";

export interface ModuloGases {
  resumen: Resumen | null;
  cargandoResumen: boolean;
  errorResumen: string | null;
  /** Vuelve a pedir el resumen (y con él la cobertura de exports). */
  cargarResumen: () => Promise<void>;
  cobertura: Cobertura | null;
  setCobertura: (c: Cobertura | null) => void;

  /** Un equipo por fila, con su gas de más lecturas. */
  equipos: SerieDisponible[];
  /** Gases del equipo elegido, de más a menos lecturas. */
  gasesDelEquipo: SerieDisponible[];
  serieActual: SerieDisponible | null;
  estadosGas: EstadoGas[];

  /** Selección efectiva: la de la URL o, si falta, la de más lecturas. */
  equipo: string;
  gas: string;
  desde: string;
  hasta: string;
  setEquipo: (v: string) => void;
  setGas: (v: string) => void;
  setDesde: (v: string) => void;
  setHasta: (v: string) => void;
  /** Query string con la selección efectiva, para los enlaces de las pestañas. */
  querySeleccion: string;

  /**
   * Lo que se pinta: la serie simulada mientras el modo simulación tiene un
   * escenario aplicado (HU-18) y, si no, la vigente.
   */
  serie: Serie | null;
  /** La serie con los límites vigentes. Las justificaciones se guardan sobre ella. */
  serieVigente: Serie | null;
  /** Actualiza la serie vigente (p. ej. al guardar una justificación). */
  setSerie: React.Dispatch<React.SetStateAction<Serie | null>>;
  /** La serie que dibujan los gráficos: ya trae los límites de la norma (HU-11). */
  serieGrafico: Serie | null;
  cargandoSerie: boolean;
  /** Error del rango de fechas o de la última petición de la serie. */
  errorSerie: string | null;
  cargarSerie: () => Promise<void>;
  /** Clave equipo|gas|desde|hasta de la selección; "" si no hay serie posible. */
  claveSerie: string;
  /** La serie vigente cargada corresponde a la selección actual. */
  serieAlDia: boolean;

  /** HU-18: modo simulación «¿qué pasaría si?». */
  simulando: boolean;
  activarSimulacion: () => void;
  /** La serie simulada de la selección actual; null si no hay escenario aplicado. */
  serieSimulada: Serie | null;
  aplicandoSim: boolean;
  errorSim: string | null;
  /** Recalcula la serie con el escenario. El backend no guarda nada. */
  aplicarEscenario: (escenario: EscenarioSimulado) => void;
  /** Salir es soltar la serie simulada; no hay nada que deshacer. */
  salirSimulacion: () => void;

  eleccionEje: EleccionEje;
  setEleccionEje: (e: EleccionEje) => void;
  escalaAuto: EscalaEje;
  escala: EscalaEje;

  puedeConfigurar: boolean;
  /** Tras vaciar el módulo: suelta selección y serie que ya no existen. */
  reiniciarSeleccion: () => void;
}

const Contexto = createContext<ModuloGases | null>(null);

export function useModuloGases(): ModuloGases {
  const v = useContext(Contexto);
  if (!v) throw new Error("useModuloGases fuera de ModuloGasesProvider");
  return v;
}

export function ModuloGasesProvider({ children }: { children: ReactNode }) {
  const puedeConfigurar = usePuedeConfigurarGases();

  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [cargandoResumen, setCargandoResumen] = useState(true);
  const [errorResumen, setErrorResumen] = useState<string | null>(null);
  // Qué exports cubre lo importado y qué falta. Informativo, nunca bloquea.
  const [cobertura, setCobertura] = useState<Cobertura | null>(null);

  const {
    equipo: equipoUrl,
    gas: gasUrl,
    desde,
    hasta,
    setEquipo,
    setGas,
    setDesde,
    setHasta,
  } = useDetalleJornada();

  // `cargandoResumen` arranca en true, así que la carga inicial no necesita
  // ningún setState síncrono dentro del efecto.
  const traerResumen = useCallback(
    () =>
      obtenerResumen()
        .then((r) => {
          setResumen(r);
          setErrorResumen(null);
          // La cobertura se calcula sobre todo lo importado, así que sigue al
          // resumen: también cambia al limpiar una importación.
          void obtenerCobertura()
            .then(setCobertura)
            .catch(() => setCobertura(null));
        })
        .catch((e) =>
          setErrorResumen(getErrorMessage(e, "No se pudo cargar el resumen.")),
        )
        .finally(() => setCargandoResumen(false)),
    [],
  );

  const cargarResumen = useCallback(() => {
    setCargandoResumen(true);
    return traerResumen();
  }, [traerResumen]);

  useEffect(() => {
    void traerResumen();
  }, [traerResumen]);

  // Mantener la selección predeterminada sin escribir la URL durante el render.
  const seleccion =
    resumen?.series.find((s) => s.equipo === equipoUrl && s.gas === gasUrl) ??
    [...(resumen?.series ?? [])]
      .filter((s) => s.equipo === equipoUrl)
      .sort((a, b) => b.lecturas - a.lecturas)[0] ??
    [...(resumen?.series ?? [])].sort((a, b) => b.lecturas - a.lecturas)[0];
  const equipo = seleccion?.equipo ?? equipoUrl;
  const gas = seleccion?.gas ?? gasUrl;

  const equipos = useMemo(() => {
    const m = new Map<string, SerieDisponible>();
    for (const s of resumen?.series ?? []) {
      const prev = m.get(s.equipo);
      if (!prev || s.lecturas > prev.lecturas) m.set(s.equipo, s);
    }
    return [...m.values()].sort((a, b) => a.equipo.localeCompare(b.equipo));
  }, [resumen]);

  const gasesDelEquipo = useMemo(
    () =>
      (resumen?.series ?? [])
        .filter((s) => s.equipo === equipo)
        .sort((a, b) => b.lecturas - a.lecturas),
    [resumen, equipo],
  );
  const serieActual = gasesDelEquipo.find((s) => s.gas === gas) ?? null;

  const claveSerie =
    equipo && gas ? [equipo, gas, desde, hasta].join("|") : "";
  const [serieVigente, setSerie] = useState<Serie | null>(null);
  /** Clave de la última serie cargada; si difiere de la actual, está cargando. */
  const [claveCargada, setClaveCargada] = useState("");
  const [errorSolicitudSerie, setErrorSerie] = useState<string | null>(null);
  // Un rango imposible (fin antes del inicio, demasiado largo) no se pide.
  const errorRango = errorRangoAnalisis(desde, hasta);
  const errorSerie = errorRango ?? errorSolicitudSerie;
  const cargandoSerie =
    !errorRango && claveSerie !== "" && claveSerie !== claveCargada;
  // Solo la última petición escribe: si el usuario cambia la selección antes de
  // que llegue una respuesta, esa respuesta ya no vale.
  const ultimaSolicitudSerie = useRef(0);

  // HU-18: modo simulación. La serie simulada lleva la clave de la serie con la
  // que se pidió: si cambian equipo, gas o fechas, deja de valer y todo vuelve
  // solo a lo vigente.
  const [simulando, setSimulando] = useState(false);
  const [simulada, setSimulada] = useState<{
    clave: string;
    serie: Serie;
  } | null>(null);
  const [aplicandoSim, setAplicandoSim] = useState(false);
  const [errorSim, setErrorSim] = useState<string | null>(null);
  const serieSimulada =
    simulando && simulada?.clave === claveSerie ? simulada.serie : null;
  const serie = serieSimulada ?? serieVigente;

  const aplicarEscenario = useCallback(
    (escenario: EscenarioSimulado) => {
      if (!claveSerie) return;
      const clave = claveSerie;
      setAplicandoSim(true);
      setErrorSim(null);
      obtenerSerie({
        equipo,
        gas,
        desde: desde || undefined,
        hasta: hasta || undefined,
        escenario,
      })
        .then((s) => setSimulada({ clave, serie: s }))
        .catch((e) =>
          setErrorSim(getErrorMessage(e, "No se pudo calcular el escenario.")),
        )
        .finally(() => setAplicandoSim(false));
    },
    [claveSerie, equipo, gas, desde, hasta],
  );

  const salirSimulacion = useCallback(() => {
    setSimulando(false);
    setSimulada(null);
    setErrorSim(null);
  }, []);

  const activarSimulacion = useCallback(() => setSimulando(true), []);

  const cargarSerie = useCallback(() => {
    if (!claveSerie) return Promise.resolve();
    const solicitud = ++ultimaSolicitudSerie.current;
    if (errorRango) return Promise.resolve();
    return obtenerSerie({
      equipo,
      gas,
      desde: desde || undefined,
      hasta: hasta || undefined,
    })
      .then((s) => {
        if (solicitud !== ultimaSolicitudSerie.current) return;
        setSerie(s);
        setErrorSerie(null);
      })
      .catch((e) => {
        if (solicitud === ultimaSolicitudSerie.current)
          setErrorSerie(getErrorMessage(e, "No se pudo cargar la serie."));
      })
      .finally(() => {
        if (solicitud === ultimaSolicitudSerie.current)
          setClaveCargada(claveSerie);
      });
  }, [claveSerie, equipo, gas, desde, hasta, errorRango]);

  useEffect(() => {
    void cargarSerie();
  }, [cargarSerie]);

  const estadosGas = useEstadoGases(equipo, desde, hasta, 0);

  // Arranca en "auto": con "limites" fijo el eje de H₂S llega a 18 ppm por la
  // evacuación y una jornada de 0.67 ppm se ve como una raya en el suelo.
  const [eleccionEje, setEleccionEje] = useState<EleccionEje>("auto");
  // Lo que dibujan los gráficos: la serie con los límites de la norma, los
  // únicos que lleva (HU-11, SIG-616). Los que trae el equipo se consultan en
  // Configuración, no en la vista del cliente.
  const serieGrafico = serie;
  const escalaAuto: EscalaEje = serieGrafico
    ? escalaAutomatica(serieGrafico)
    : "datos";
  const escala: EscalaEje = eleccionEje === "auto" ? escalaAuto : eleccionEje;

  const querySeleccion = new URLSearchParams({
    ...(equipo ? { equipo } : {}),
    ...(gas ? { gas } : {}),
    ...(desde ? { desde } : {}),
    ...(hasta ? { hasta } : {}),
  }).toString();

  const reiniciarSeleccion = useCallback(() => {
    setEquipo("");
    setGas("");
    setDesde("");
    setHasta("");
    setSerie(null);
    setClaveCargada("");
    setErrorSerie(null);
    setSimulando(false);
    setSimulada(null);
    setErrorSim(null);
    // setEquipo & co. vienen de un hook que se rehace en cada render; la
    // función solo se usa tras vaciar el módulo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const valor: ModuloGases = {
    resumen,
    cargandoResumen,
    errorResumen,
    cargarResumen,
    cobertura,
    setCobertura,
    equipos,
    gasesDelEquipo,
    serieActual,
    estadosGas,
    equipo,
    gas,
    desde,
    hasta,
    setEquipo,
    setGas,
    setDesde,
    setHasta,
    querySeleccion,
    serie,
    serieVigente,
    setSerie,
    serieGrafico,
    cargandoSerie,
    errorSerie,
    cargarSerie,
    claveSerie,
    serieAlDia: claveSerie !== "" && claveSerie === claveCargada,
    simulando,
    activarSimulacion,
    serieSimulada,
    aplicandoSim,
    errorSim,
    aplicarEscenario,
    salirSimulacion,
    eleccionEje,
    setEleccionEje,
    escalaAuto,
    escala,
    puedeConfigurar,
    reiniciarSeleccion,
  };

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}
