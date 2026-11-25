"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { IconArrowLeft, IconSettings } from "@tabler/icons-react";
import {
  PlantillaError,
  PlantillaEsqueleto,
  PlantillaPanelHero,
  PlantillaVacio,
} from "@/components/fichas-plantilla/PlantillaPanelUi";
import { ApiError, getErrorMessage } from "@/lib/api";
import { rutaEspacio } from "@/lib/rutas-espacio";
import { useGasesSoloLectura } from "@/modules/monitoreo/AccesoAnalisisDatos";
import { AccesosConfiguracion } from "../AccesosConfiguracion";
import {
  guardarUmbral,
  obtenerDerivaCero,
  obtenerHistorialConfiguracion,
  obtenerResumen,
  obtenerSerie,
  type CambioConfiguracionGas,
  type CampoUmbral,
  type DerivaCeroSerie,
  type GuardarUmbralInput,
  type Resumen,
  type Serie,
  type Umbral,
} from "@/modules/monitoreo/analisis-datos.api";
import { useTheme } from "@/modules/theme/ThemeContext";
import { ComparacionOrigenes } from "../ComparacionOrigenes";
import {
  ETIQUETA_TOLERANCIA_DERIVA,
  PanelLimites,
  nombresCotas,
  notaEquipo,
} from "../KpiGrid";
import { fmtDia, fmtHora, fmtValor, gasLabel } from "../formato";
import { nombreSigla } from "../siglas";
import { Sigla } from "../Sigla";
import type { OrigenLimites } from "../limites";
import {
  Aviso,
  Chip,
  Tarjeta,
  btnPrimario,
  btnSecundario,
  inputCls,
  labelCls,
} from "../ui";

/**
 * HU-12 · Configuración del módulo de gases. Junta lo que es del técnico y no
 * del cliente: los límites vigentes (la norma), los que trae el equipo, la
 * comparación de los archivos de origen y la deriva de cero del sensor. Solo
 * la abre quien tiene `campo:gases_configurar`; el API responde 403 a los
 * demás, así que la pantalla no depende de que el botón esté oculto.
 */
const SECCIONES = [
  ["norma", "Norma y límites"],
  ["equipo", "Límites del equipo"],
  ["origenes", "Comparar orígenes"],
  ["deriva", "Deriva de cero"],
  ["historial", "Historial de cambios"],
] as const;
type Seccion = (typeof SECCIONES)[number][0];

export default function ConfiguracionGasesPage() {
  return (
    // El acceso al módulo lo confirma el layout (HU-06).
    <Suspense fallback={<PlantillaEsqueleto />}>
      <Configuracion />
    </Suspense>
  );
}

function Configuracion() {
  const { codigo } = useParams<{ codigo: string }>();
  const router = useRouter();
  const parametros = useSearchParams();
  const pedida = parametros.get("seccion");
  // La sección viaja en la URL para poder enlazarla (?seccion=deriva), pero
  // la pestaña cambia al instante, sin esperar a la navegación.
  const [seccion, setSeccion] = useState<Seccion>(
    SECCIONES.some(([s]) => s === pedida) ? (pedida as Seccion) : "norma",
  );

  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [historial, setHistorial] = useState<CambioConfiguracionGas[] | null>(
    null,
  );
  const [sinPermiso, setSinPermiso] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargarHistorial = useCallback(
    () =>
      obtenerHistorialConfiguracion()
        .then(setHistorial)
        .catch((e) => {
          if (e instanceof ApiError && e.status === 403) setSinPermiso(true);
          else setError(getErrorMessage(e, "No se pudo cargar la configuración."));
        }),
    [],
  );

  useEffect(() => {
    let vigente = true;
    // El historial exige gases_configurar: es la prueba de acceso de la pantalla.
    void cargarHistorial();
    obtenerResumen()
      .then((r) => vigente && setResumen(r))
      .catch(
        (e) =>
          vigente &&
          setError(getErrorMessage(e, "No se pudo cargar la configuración.")),
      );
    return () => {
      vigente = false;
    };
  }, [cargarHistorial]);

  const volver = rutaEspacio(codigo, "/analisis-datos");
  const elegir = (s: Seccion) => {
    setSeccion(s);
    router.replace(`${rutaEspacio(codigo, "/analisis-datos/configuracion")}?seccion=${s}`, {
      scroll: false,
    });
  };
  /** Un umbral guardado en cualquier sección: se refleja en todas. */
  const alGuardar = (u: Umbral) => {
    setResumen((r) =>
      r ? { ...r, umbrales: r.umbrales.some((x) => x.gas === u.gas)
        ? r.umbrales.map((x) => (x.gas === u.gas ? u : x))
        : [...r.umbrales, u].sort((a, b) => a.gas.localeCompare(b.gas)) } : r,
    );
    void cargarHistorial();
  };

  return (
    <div className="flex flex-col gap-4">
      <PlantillaPanelHero
        icon={<IconSettings size={28} />}
        titulo="Configuración de gases"
        descripcion="Parámetros técnicos del módulo: no se muestran en la vista del cliente."
        acciones={
          <Link className={btnSecundario} href={volver}>
            <IconArrowLeft size={16} />
            Volver al análisis
          </Link>
        }
      />
      <AccesosConfiguracion />
      {sinPermiso ? (
        <PlantillaError>
          Esta pantalla es solo para quien configura el módulo de gases (permiso
          «Configurar umbrales y justificaciones de gases»). Pídelo al
          administrador del espacio.
        </PlantillaError>
      ) : error ? (
        <PlantillaError>{error}</PlantillaError>
      ) : !resumen || !historial ? (
        <PlantillaEsqueleto />
      ) : (
        <>
          <div
            role="tablist"
            aria-label="Secciones de la configuración"
            className="flex flex-wrap gap-1 rounded-xl bg-[var(--lg-overlay-soft)] p-1 text-sm"
          >
            {SECCIONES.map(([s, etiqueta]) => (
              <button
                key={s}
                type="button"
                role="tab"
                id={`config-tab-${s}`}
                aria-selected={seccion === s}
                aria-controls={`config-panel-${s}`}
                onClick={() => elegir(s)}
                className={`rounded-lg px-3 py-1.5 transition-colors ${
                  seccion === s
                    ? "bg-[var(--lg-surface-container-highest)] font-semibold text-[var(--lg-on-surface)] shadow-sm"
                    : "text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)]"
                }`}
              >
                {etiqueta}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={`config-panel-${seccion}`}
            aria-labelledby={`config-tab-${seccion}`}
          >
            {seccion === "norma" && (
              <SeccionNorma umbrales={resumen.umbrales} onGuardado={alGuardar} />
            )}
            {seccion === "equipo" && <SeccionEquipo umbrales={resumen.umbrales} />}
            {seccion === "origenes" && <SeccionOrigenes resumen={resumen} />}
            {seccion === "deriva" && (
              <SeccionDeriva umbrales={resumen.umbrales} onGuardado={alGuardar} />
            )}
            {seccion === "historial" && <SeccionHistorial cambios={historial} />}
          </div>
        </>
      )}
    </div>
  );
}

// ── Norma y límites vigentes ─────────────────────────────────────────────────

function SeccionNorma({
  umbrales,
  onGuardado,
}: {
  umbrales: Umbral[];
  onGuardado: (u: Umbral) => void;
}) {
  const soloLectura = useGasesSoloLectura();
  const [gas, setGas] = useState(umbrales[0]?.gas ?? "");
  const [origen, setOrigen] = useState<OrigenLimites>("norma");
  const [editando, setEditando] = useState(false);
  const [nuevoGas, setNuevoGas] = useState("");
  const [unidad, setUnidad] = useState("ppm");
  const [borrador, setBorrador] = useState<Umbral | null>(null);
  const [errorAlta, setErrorAlta] = useState<string | null>(null);
  const umbral = umbrales.find((u) => u.gas === gas) ?? (borrador?.gas === gas ? borrador : null);
  const prepararGas = () => {
    const codigo = nuevoGas.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_+().%-]{0,19}$/.test(codigo) || !unidad.trim()) {
      setErrorAlta("Indica el código del gas y su unidad.");
      return;
    }
    if (umbrales.some((u) => u.gas === codigo)) {
      setErrorAlta("Este gas ya está en el catálogo; selecciónalo para editarlo.");
      return;
    }
    setErrorAlta(null);
    setBorrador({ gas: codigo, unidad: unidad.trim(), limiteInferior: null,
      limiteSuperior: null, evacuacion: null, holgura: null, stel: null, twa: null,
      umbralCambio: 1, toleranciaDeriva: 0, fuenteNorma: null, equipo: null, norma: null });
    setGas(codigo);
    setOrigen("norma");
    setEditando(true);
  };
  return (
    <Tarjeta titulo="Catálogo de normas de gases del espacio">
      <p className="mb-3 text-[13px] text-[var(--lg-on-surface-variant)]">
        Son los que aplica todo el espacio: con ellos se pintan los gráficos y
        se marcan las horas fuera de límite. Cada cambio queda en el historial
        con quién lo hizo y cuándo.
      </p>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className={labelCls}>Gas
          <input className={inputCls} maxLength={20} placeholder="Ej. H2S" value={nuevoGas} onChange={(e) => setNuevoGas(e.target.value)} />
        </label>
        <label className={labelCls}>Unidad
          <input className={inputCls} maxLength={20} placeholder="Ej. ppm" value={unidad} onChange={(e) => setUnidad(e.target.value)} />
        </label>
        <button type="button" className={btnSecundario} onClick={prepararGas}>Añadir gas y configurar límites</button>
      </div>
      {errorAlta && <PlantillaError>{errorAlta}</PlantillaError>}
      {!umbral && <PlantillaVacio>Registra un gas para configurar su norma antes de importar lecturas.</PlantillaVacio>}
      <SelectorGas
        gases={[...umbrales.map((u) => u.gas), ...(borrador && !umbrales.some((u) => u.gas === borrador.gas) ? [borrador.gas] : [])]}
        valor={gas}
        onCambiar={(g) => {
          setGas(g);
          setEditando(false);
        }}
      />
      {umbral && <PanelLimites
        umbral={umbral}
        twaConfigurado={umbral.twa}
        origen={origen}
        onOrigen={setOrigen}
        edicion={soloLectura ? undefined : {
          editando,
          onEditar: (e) => {
            // Lo que se edita es el estándar: verlo mientras se edita.
            if (e) setOrigen("norma");
            setEditando(e);
          },
          onGuardado: (u) => {
            onGuardado(u);
            setBorrador(null);
            setNuevoGas("");
            setEditando(false);
          },
        }}
      />}
    </Tarjeta>
  );
}

function SelectorGas({
  gases,
  valor,
  onCambiar,
}: {
  gases: string[];
  valor: string;
  onCambiar: (gas: string) => void;
}) {
  return (
    <div role="group" aria-label="Gas" className="mb-3 flex flex-wrap gap-1.5">
      {gases.map((g) => (
        <button
          key={g}
          type="button"
          aria-pressed={valor === g}
          onClick={() => onCambiar(g)}
          className={
            valor === g
              ? `${btnSecundario} bg-[var(--lg-overlay-medium)] font-semibold`
              : btnSecundario
          }
        >
          {gasLabel(g)}
        </button>
      ))}
    </div>
  );
}

// ── Límites que trae el equipo ───────────────────────────────────────────────

function SeccionEquipo({ umbrales }: { umbrales: Umbral[] }) {
  const v = (n: number | null) => (n === null ? "—" : fmtValor(n));
  return (
    <Tarjeta titulo="Límites que declara el equipo">
      <p className="mb-3 text-[13px] text-[var(--lg-on-surface-variant)]">
        Lo que trae grabado el export de Blackline, al lado de los vigentes. No
        se aplican solos: para usar uno, cópialo en «Norma y límites».
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="text-[11px] uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
            <tr>
              <th className="px-2 py-1.5">Gas</th>
              <th className="px-2 py-1.5">Vigentes</th>
              <th className="px-2 py-1.5">Low / High Limit</th>
              <th className="px-2 py-1.5">
                <Sigla s="STEL" corta /> / <Sigla s="TWA" corta /> Limit
              </th>
              <th className="px-2 py-1.5">Over Limit</th>
              <th className="px-2 py-1.5">Archivo</th>
            </tr>
          </thead>
          <tbody>
            {umbrales.map((u) => {
              const eq = u.equipo;
              const cotas = nombresCotas(u);
              return (
                <tr key={u.gas} className="border-t border-[var(--lg-overlay-border)] align-top">
                  <td className="px-2 py-2 font-semibold">{gasLabel(u.gas)}</td>
                  <td className="px-2 py-2 tabular-nums">
                    {u.limiteInferior !== null && <>{cotas.inferior} {fmtValor(u.limiteInferior)} · </>}
                    {cotas.superior} {v(u.limiteSuperior)} {u.unidad}
                  </td>
                  {eq ? (
                    <>
                      <td className="px-2 py-2 tabular-nums">
                        {v(eq.limiteInferior)} / {v(eq.limiteSuperior)}
                      </td>
                      <td className="px-2 py-2 tabular-nums">
                        {v(eq.stel)} / {v(eq.twa)}
                      </td>
                      <td className="px-2 py-2 tabular-nums">{v(eq.sobreLimite)}</td>
                      <td className="px-2 py-2">
                        {eq.fuente ?? "Archivo no registrado"}
                        {eq.vistoEn && <> · {fmtDia(eq.vistoEn)}</>}
                        <p className="mt-1 text-[11px] text-[var(--lg-on-surface-variant)]">
                          {notaEquipo(eq)}
                        </p>
                      </td>
                    </>
                  ) : (
                    <td colSpan={4} className="px-2 py-2 text-[var(--lg-on-surface-variant)]">
                      Ningún archivo importado trae límites para este gas.
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Tarjeta>
  );
}

// ── Comparación de los archivos de origen ────────────────────────────────────

function SeccionOrigenes({ resumen }: { resumen: Resumen }) {
  const { theme } = useTheme();
  const equipos = [...new Set(resumen.series.map((s) => s.equipo))];
  const [equipo, setEquipo] = useState(equipos[0] ?? "");
  const gases = resumen.series.filter((s) => s.equipo === equipo).map((s) => s.gas);
  const [gas, setGas] = useState(gases[0] ?? "");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [serie, setSerie] = useState<Serie | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (equipos.length === 0) return <PlantillaVacio>No hay lecturas importadas.</PlantillaVacio>;
  const comparar = () => {
    setCargando(true);
    setError(null);
    obtenerSerie({ equipo, gas, desde: desde || undefined, hasta: hasta || undefined, comparar: true })
      .then(setSerie)
      .catch((e) => setError(getErrorMessage(e, "No se pudo comparar los orígenes.")))
      .finally(() => setCargando(false));
  };
  return (
    <div className="flex flex-col gap-3">
      <Tarjeta titulo="Comparar los archivos de origen">
        <p className="mb-3 text-[13px] text-[var(--lg-on-surface-variant)]">
          La vista del cliente une los exports en una sola serie. Aquí se
          separan para ver qué trae cada archivo y cada cuánto muestrea.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <label className={labelCls}>
            Equipo
            <select
              className={inputCls}
              value={equipo}
              onChange={(e) => {
                setEquipo(e.target.value);
                setGas(resumen.series.find((s) => s.equipo === e.target.value)?.gas ?? "");
                setSerie(null);
              }}
            >
              {equipos.map((e) => (
                <option key={e} value={e}>{e}</option>
              ))}
            </select>
          </label>
          <label className={labelCls}>
            Gas
            <select className={inputCls} value={gas} onChange={(e) => { setGas(e.target.value); setSerie(null); }}>
              {gases.map((g) => (
                <option key={g} value={g}>{gasLabel(g)}</option>
              ))}
            </select>
          </label>
          <label className={labelCls}>
            Desde
            <input type="date" className={inputCls} value={desde} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className={labelCls}>
            Hasta
            <input type="date" className={inputCls} value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </label>
        </div>
        <button type="button" className={`${btnPrimario} mt-3`} onClick={comparar} disabled={!gas || cargando}>
          {cargando ? "Comparando…" : "Comparar orígenes"}
        </button>
        {error && <PlantillaError>{error}</PlantillaError>}
      </Tarjeta>
      {serie && <ComparacionOrigenes serie={serie} tema={theme} />}
    </div>
  );
}

// ── Deriva de cero ───────────────────────────────────────────────────────────

/** Lo editable de un umbral, para guardar solo la tolerancia sin tocar el resto. */
const editables = (u: Umbral): GuardarUmbralInput => ({
  limiteInferior: u.limiteInferior,
  limiteSuperior: u.limiteSuperior,
  evacuacion: u.evacuacion,
  holgura: u.holgura,
  stel: u.stel,
  twa: u.twa,
  umbralCambio: u.umbralCambio,
  toleranciaDeriva: u.toleranciaDeriva,
});

function SeccionDeriva({
  umbrales,
  onGuardado,
}: {
  umbrales: Umbral[];
  onGuardado: (u: Umbral) => void;
}) {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [filas, setFilas] = useState<DerivaCeroSerie[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let vigente = true;
    obtenerDerivaCero({ desde: desde || undefined, hasta: hasta || undefined })
      .then((f) => {
        if (!vigente) return;
        setFilas(f);
        setError(null);
      })
      .catch((e) => vigente && setError(getErrorMessage(e, "No se pudo calcular la deriva.")));
    return () => {
      vigente = false;
    };
  }, [desde, hasta, revision]);

  return (
    <div className="flex flex-col gap-3">
      <Tarjeta titulo={`${ETIQUETA_TOLERANCIA_DERIVA} por gas`}>
        <p className="mb-3 text-[13px] text-[var(--lg-on-surface-variant)]">
          Un sensor de gas no mide menos de cero: una lectura negativa es su cero
          corrido, no gas. Se marca como deriva lo que baja de −tolerancia; con 0
          cuenta cualquier negativa. El cambio queda en el historial.
        </p>
        <div className="flex flex-col gap-2">
          {umbrales.map((u) => (
            <FilaTolerancia
              key={`${u.gas}-${u.toleranciaDeriva}`}
              umbral={u}
              onGuardado={(nuevo) => {
                onGuardado(nuevo);
                setRevision((r) => r + 1);
              }}
            />
          ))}
        </div>
      </Tarjeta>
      <Tarjeta titulo="Deriva detectada por equipo">
        <div className="mb-3 grid grid-cols-2 gap-3 sm:w-1/2">
          <label className={labelCls}>
            Desde
            <input type="date" className={inputCls} value={desde} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className={labelCls}>
            Hasta
            <input type="date" className={inputCls} value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </label>
        </div>
        {error ? (
          <PlantillaError>{error}</PlantillaError>
        ) : !filas ? (
          <PlantillaEsqueleto />
        ) : filas.length === 0 ? (
          <PlantillaVacio>Sin lecturas en el rango elegido.</PlantillaVacio>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="text-[11px] uppercase tracking-wide text-[var(--lg-on-surface-variant)]">
                <tr>
                  <th className="px-2 py-1.5">Equipo</th>
                  <th className="px-2 py-1.5">Gas</th>
                  <th className="px-2 py-1.5 text-right">Lecturas</th>
                  <th className="px-2 py-1.5 text-right">Negativas</th>
                  <th className="px-2 py-1.5 text-right">Con deriva</th>
                  <th className="px-2 py-1.5">Mínimo</th>
                  <th className="px-2 py-1.5">Diagnóstico</th>
                </tr>
              </thead>
              <tbody>
                {filas.map((f) => (
                  <tr key={`${f.equipo}|${f.gas}`} className="border-t border-[var(--lg-overlay-border)]">
                    <td className="px-2 py-2">{f.equipo}</td>
                    <td className="px-2 py-2">{gasLabel(f.gas)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.lecturas}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.negativas}</td>
                    <td className="px-2 py-2 text-right font-semibold tabular-nums">{f.conDeriva}</td>
                    <td className="px-2 py-2 tabular-nums">
                      {f.minimo ? `${fmtValor(f.minimo.valor)} ${f.unidad} · ${fmtHora(f.minimo.hora)}` : "—"}
                    </td>
                    <td className="px-2 py-2">
                      {f.conDeriva > 0 ? (
                        <Chip tono="rojo">Deriva de cero (tolerancia {fmtValor(f.tolerancia)})</Chip>
                      ) : (
                        <Chip tono="verde">Sin deriva</Chip>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Tarjeta>
    </div>
  );
}

function FilaTolerancia({
  umbral,
  onGuardado,
}: {
  umbral: Umbral;
  onGuardado: (u: Umbral) => void;
}) {
  const soloLectura = useGasesSoloLectura();
  const [valor, setValor] = useState(String(umbral.toleranciaDeriva));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const numero = Number(valor);
  const valido = valor.trim() !== "" && Number.isFinite(numero) && numero >= 0;
  const cambiado = valido && numero !== umbral.toleranciaDeriva;
  const guardar = () => {
    setGuardando(true);
    setError(null);
    guardarUmbral(umbral.gas, { ...editables(umbral), toleranciaDeriva: numero })
      .then(onGuardado)
      .catch((e) => setError(getErrorMessage(e, "No se pudo guardar la tolerancia.")))
      .finally(() => setGuardando(false));
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className={`${labelCls} w-48`}>
        {gasLabel(umbral.gas)} ({umbral.unidad})
        <input
          type="number"
          min={0}
          step="any"
          inputMode="decimal"
          aria-label={`${ETIQUETA_TOLERANCIA_DERIVA} de ${gasLabel(umbral.gas)}`}
          className={inputCls}
          value={valor}
          readOnly={soloLectura}
          onChange={(e) => setValor(e.target.value)}
        />
      </label>
      <button type="button" className={btnSecundario} onClick={guardar} disabled={soloLectura || !cambiado || guardando}>
        {guardando ? "Guardando…" : "Guardar"}
      </button>
      {!valido && <span className="text-[12px] text-red-600">Debe ser un número mayor o igual a 0.</span>}
      {error && <PlantillaError>{error}</PlantillaError>}
    </div>
  );
}

// ── Historial de la configuración ────────────────────────────────────────────

function SeccionHistorial({ cambios }: { cambios: CambioConfiguracionGas[] }) {
  const etiqueta: Record<CampoUmbral, string> = {
    limiteInferior: "Mínimo",
    limiteSuperior: "Máximo / alarma baja",
    evacuacion: "Alarma alta · evacuación",
    holgura: "Margen de alerta",
    stel: nombreSigla("STEL"),
    twa: nombreSigla("TWA"),
    umbralCambio: "Umbral de cambio",
    toleranciaDeriva: ETIQUETA_TOLERANCIA_DERIVA,
  };
  const valor = (v: number | null) => (v === null ? "sin límite" : fmtValor(v));
  return (
    <Tarjeta titulo="Historial de cambios de configuración">
      {cambios.length === 0 ? (
        <PlantillaVacio>Nadie ha cambiado la configuración de gases en este espacio.</PlantillaVacio>
      ) : (
        <ol className="flex flex-col gap-3">
          {cambios.map((c, i) => (
            <li key={`${c.fecha}-${c.gas}-${i}`} className="text-[13px]">
              <p className="text-[var(--lg-on-surface-variant)]">
                {new Date(c.fecha).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                <b className="font-semibold text-[var(--lg-on-surface)]">{c.usuario ?? "Usuario no registrado"}</b> ·{" "}
                {gasLabel(c.gas)}
              </p>
              <ul className="ml-4 list-disc">
                {c.cambios.map((d) => (
                  <li key={d.campo} className="tabular-nums">
                    {etiqueta[d.campo]}: {valor(d.antes)} → <b>{valor(d.despues)}</b>
                  </li>
                ))}
                {c.cambioFuente && (
                  <li>
                    Fuente: {c.cambioFuente.antes ?? "sin registrar"} → <b>{c.cambioFuente.despues ?? "sin registrar"}</b>
                  </li>
                )}
              </ul>
            </li>
          ))}
        </ol>
      )}
      <Aviso tono="info">
        Se registran todos los cambios de límites y de tolerancia de deriva, con
        su autor, la fecha y el valor anterior. Los registros no se pueden editar
        ni borrar.
      </Aviso>
    </Tarjeta>
  );
}
