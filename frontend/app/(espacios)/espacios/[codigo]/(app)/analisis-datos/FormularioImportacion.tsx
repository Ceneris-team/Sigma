"use client";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { getErrorMessage } from "@/lib/api";
import {
  revisarCadenciaImportacion,
  revisarDetectoresImportacion,
  desactivarDetectorDuplicado,
  type EleccionDetector,
  type RevisionDetectores,
  type RevisionCadencia,
} from "@/modules/monitoreo/analisis-datos.api";
import {
  IconAlertTriangle,
  IconCheck,
  IconFileSpreadsheet,
  IconLoader2,
  IconPaperclip,
  IconSend,
  IconX,
} from "@tabler/icons-react";
import type {
  OrigenLecturas,
  TipoExport,
} from "@/modules/monitoreo/analisis-datos.api";
import { EXPORTS_CONSOLA, ORIGEN, type CasillaExport } from "./formato";
import { detectarExport } from "./detectar-export";
import { SelectorMarca } from "./SelectorMarca";
import { IdentificarDetectores } from "./IdentificarDetectores";
import { btnEnlace, btnPrimario, btnSecundario } from "./ui";
import { authService, PERMISOS_ACTUALIZADOS } from "@/modules/auth/services/auth.service";

/**
 * HU-06 (CA2): la importación dejó de ser una ventana emergente
 * (`ModalSubirArchivos`) y es una pantalla propia (/analisis-datos/importar).
 * Este formulario es el contenido de aquella ventana, sin el marco del
 * diálogo: 1 · marca del detector, 2 · archivos. El resultado del lote y la
 * cobertura los pinta la página debajo.
 *
 * Primero de qué consola vienen los archivos, después una casilla por export
 * con lo que trae y si es obligatorio.
 *
 * Antes era una sola zona donde se soltaba lo que hubiera, y cualquier
 * combinación se importaba. Con el Device Log solo, el gráfico mostraba
 * huecos de 10 a 30 min que el STEL.xlsx sí cubría, y se leyeron como tramos
 * sin medir. Ahora no se envía nada hasta que están los tres que arman el
 * gráfico.
 *
 * Cada archivo se reconoce por sus columnas (`detectarExport`), no por el
 * nombre ni por la casilla donde se soltó: si alguien pone el Device Log en
 * la casilla del STEL, pasa solo a la suya y se le dice.
 */

type Casillas = Partial<Record<TipoExport, File[]>>;

/** Consola a la que pertenece un export, para decir "esto es de Crowcon". */
function consolaDe(tipo: TipoExport): OrigenLecturas | null {
  for (const o of Object.keys(EXPORTS_CONSOLA) as OrigenLecturas[])
    if (EXPORTS_CONSOLA[o].some((c) => c.tipo === tipo)) return o;
  return null;
}

export function FormularioImportacion({
  importando,
  origenInicial,
  iniciales,
  error,
  onImportar,
}: {
  importando: boolean;
  /** Marca elegida antes (p. ej. en un enlace): abre directo en sus casillas. */
  origenInicial?: OrigenLecturas;
  /** Archivos soltados antes de elegir la marca. */
  iniciales?: File[];
  /** Rechazo del servidor (p. ej. lote incompleto): se ve junto al botón. */
  error?: React.ReactNode;
  onImportar: (
    archivos: File[],
    confirmarCadencia?: boolean,
    detectores?: EleccionDetector[],
  ) => void;
}) {
  const [origen, setOrigen] = useState<OrigenLecturas | null>(
    origenInicial ?? null,
  );
  const [casillas, setCasillas] = useState<Casillas>({});
  const [notas, setNotas] = useState<string[]>([]);
  const [revision, setRevision] = useState<RevisionCadencia | null>(null);
  const [detectores, setDetectores] = useState<RevisionDetectores | null>(null);
  const [elecciones, setElecciones] = useState<
    Record<string, EleccionDetector>
  >({});
  const [errorRevision, setErrorRevision] = useState<string | null>(null);
  const [verificandoCadencia, setVerificandoCadencia] = useState(false);
  const [revisando, setRevisando] = useState(0);
  const [sobre, setSobre] = useState<TipoExport | "todo" | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const destino = useRef<TipoExport | undefined>(undefined);
  const inicialesUsados = useRef(false);
  const abierto = useRef(true);
  const [puedeEditarDuplicados, setPuedeEditarDuplicados] = useState(false);

  useEffect(() => {
    let vigente = true;
    const actualizar = () => {
      if (vigente) setPuedeEditarDuplicados(authService.getUsuario()?.rol.nombre === "owner" || authService.tienePermiso("equipos", "editar"));
    };
    queueMicrotask(actualizar);
    window.addEventListener(PERMISOS_ACTUALIZADOS, actualizar);
    window.addEventListener("storage", actualizar);
    return () => { vigente = false; window.removeEventListener(PERMISOS_ACTUALIZADOS, actualizar); window.removeEventListener("storage", actualizar); };
  }, []);

  useEffect(() => {
    abierto.current = true;
    return () => {
      abierto.current = false;
    };
  }, []);

  const lista = origen ? EXPORTS_CONSOLA[origen] : [];
  const todos = Object.values(casillas).flat();
  const faltan = lista.filter(
    (c) => c.obligatorio && !casillas[c.tipo]?.length,
  );
  const opcionales = lista.filter((c) => !c.obligatorio);
  const obligatorias = lista.filter((c) => c.obligatorio);
  // Un STEL de dos equipos con un solo Device Log deja a uno de ellos cojo.
  const conteos = new Set(
    obligatorias.map((c) => casillas[c.tipo]?.length ?? 0),
  );
  const desparejo = faltan.length === 0 && conteos.size > 1;

  const agregar = async (
    nuevos: File[],
    consola: OrigenLecturas,
    preferida?: TipoExport,
  ) => {
    if (nuevos.length === 0) return;
    setDetectores(null);
    setElecciones({});
    setRevision(null);
    setErrorRevision(null);
    const casillasConsola = EXPORTS_CONSOLA[consola];
    setRevisando((n) => n + nuevos.length);
    const avisos: string[] = [];
    const ubicados: Array<[TipoExport, File]> = [];
    for (const f of nuevos) {
      const tipo = await detectarExport(f);
      const casilla = casillasConsola.find((c) => c.tipo === tipo);
      if (!casilla) {
        const otra = consolaDe(tipo);
        avisos.push(
          otra && otra !== consola
            ? `${f.name} es un export de ${ORIGEN[otra].nombre}, no de ${ORIGEN[consola].nombre}: no se agregó.`
            : `${f.name} no se reconoce como ningún export de ${ORIGEN[consola].nombre}: no tiene las columnas que se esperan. Revisa que sea el archivo tal como se descargó de la consola.`,
        );
        continue;
      }
      if (preferida && preferida !== tipo) {
        const pedida = casillasConsola.find((c) => c.tipo === preferida);
        avisos.push(
          `${f.name} es el ${casilla.nombre}, no el ${pedida?.nombre ?? "que se pedía"}: se puso en su casilla.`,
        );
      }
      ubicados.push([tipo, f]);
    }
    setCasillas((prev) => {
      const sig: Casillas = { ...prev };
      const nombres = new Set(
        Object.values(prev)
          .flat()
          .map((f) => f.name),
      );
      for (const [tipo, f] of ubicados) {
        // El mismo archivo dos veces no aporta nada y confunde el recuento.
        if (nombres.has(f.name)) continue;
        nombres.add(f.name);
        sig[tipo] = [...(sig[tipo] ?? []), f];
      }
      return sig;
    });
    setNotas((prev) => [...prev, ...avisos]);
    setRevisando((n) => n - nuevos.length);
  };

  // Lo soltado en la página vacía entra ya repartido en sus casillas.
  useEffect(() => {
    if (inicialesUsados.current || !iniciales?.length) return;
    inicialesUsados.current = true;
    const consola: OrigenLecturas =
      origenInicial ??
      (iniciales.every((f) => f.name.toLowerCase().endsWith(".csv"))
        ? "crowcon"
        : iniciales.every((f) => /\.xls$/i.test(f.name)) ? "hanwei" : "blackline");
    setOrigen(consola);
    void agregar(iniciales, consola);
    // Solo al abrir: el ref evita repartirlos dos veces.
  }, [iniciales, origenInicial]);

  const quitar = (tipo: TipoExport, nombre: string) => {
    setDetectores(null);
    setElecciones({});
    setRevision(null);
    setCasillas((prev) => ({
      ...prev,
      [tipo]: (prev[tipo] ?? []).filter((f) => f.name !== nombre),
    }));
  };

  const elegir = (tipo?: TipoExport) => {
    destino.current = tipo;
    input.current?.click();
  };

  const soltar = (e: DragEvent<HTMLElement>, tipo?: TipoExport) => {
    e.preventDefault();
    e.stopPropagation();
    setSobre(null);
    if (!importando && !verificandoCadencia && origen)
      void agregar([...(e.dataTransfer.files ?? [])], origen, tipo);
  };

  const vaciar = () => {
    setDetectores(null);
    setElecciones({});
    setRevision(null);
    setErrorRevision(null);
    setCasillas({});
    setNotas([]);
  };

  const cambiarConsola = () => {
    setDetectores(null);
    setElecciones({});
    setRevision(null);
    setOrigen(null);
    setCasillas({});
    setNotas([]);
  };

  const puedeEnviar =
    origen !== null &&
    todos.length > 0 &&
    faltan.length === 0 &&
    revisando === 0 &&
    !importando &&
    !verificandoCadencia;

  const identificando = !!detectores?.pendientes.length;
  const identidadCompleta =
    !detectores ||
    detectores.pendientes.every((p) => {
      if (p.motivo === "ambiguo") return false;
      const e = elecciones[p.clave];
      return p.numeroSerie === null
        ? !!(e?.equipoId || (e?.registrar && e.numeroSerie?.trim()))
        : !!e?.registrar;
    });
  const volverAArchivos = () => {
    setDetectores(null);
    setElecciones({});
    setRevision(null);
    setErrorRevision(null);
  };

  const comprobar = async () => {
    if (!puedeEnviar) return;
    setVerificandoCadencia(true);
    setErrorRevision(null);
    try {
      if (!detectores) {
        const identificacion = await revisarDetectoresImportacion(todos);
        if (!abierto.current) return;
        setDetectores(identificacion);
        if (identificacion.pendientes.length) return;
      }
      if (!identidadCompleta) return;
      const seleccion = Object.values(elecciones);
      const resultado = await revisarCadenciaImportacion(todos, seleccion);
      if (!abierto.current) return;
      if (resultado.requiereConfirmacion) setRevision(resultado);
      else onImportar(todos, false, seleccion);
    } catch (e) {
      setErrorRevision(
        getErrorMessage(
          e,
          "No se pudo revisar la importación. No se importó ningún archivo.",
        ),
      );
    } finally {
      setVerificandoCadencia(false);
    }
  };

  const revisarDuplicados = async (id?: string) => {
    setVerificandoCadencia(true);
    setErrorRevision(null);
    try {
      if (id) await desactivarDetectorDuplicado(id);
      const identificacion = await revisarDetectoresImportacion(todos);
      if (!abierto.current) return;
      setDetectores(identificacion);
      setElecciones({});
      setRevision(null);
    } catch (e) {
      if (abierto.current) setErrorRevision(getErrorMessage(e, "No se pudo resolver el detector. Vuelve a revisar antes de importar."));
    } finally {
      if (abierto.current) setVerificandoCadencia(false);
    }
  };

  return (
    <section
      aria-labelledby="subir-archivos-titulo"
      data-tone={revision ? "warning" : "info"}
      className="flex flex-col rounded-2xl border border-[var(--lg-overlay-border)] p-5"
    >
        <h2
          id="subir-archivos-titulo"
          className="text-[15px] font-semibold text-[var(--lg-on-surface)]"
        >
          {revision
            ? "Revisa la cadencia antes de importar"
            : identificando
              ? "Identifica los detectores"
              : origen === null
                ? "1 · Marca del detector"
                : "2 · Archivos"}
        </h2>

        {revision ? (
          <div role="alert" className="mt-4 text-[13px]">
            <ul className="flex flex-col gap-2 rounded-lg border border-amber-400 bg-amber-50 p-3 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
              {revision.advertencias.map((aviso, i) => (
                <li key={i}>
                  {aviso.archivo} · {aviso.equipo} · {aviso.gas} · {aviso.fecha}
                  : una lectura cada {Number(aviso.cadenciaMin.toFixed(2))} min.
                  El máximo aceptable configurado es {aviso.cadenciaMaxMin} min.
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[var(--lg-on-surface-variant)]">
              Pueden perderse eventos cortos entre lecturas. No se ha guardado
              ningún archivo. Puedes cancelar o importar de todos modos; los
              indicadores conservarán sus advertencias de calidad.
            </p>
          </div>
        ) : identificando && detectores ? (
          <IdentificarDetectores
            puedeEditarDuplicados={puedeEditarDuplicados}
            onDesactivarDuplicado={id => void revisarDuplicados(id)}
            onRevisarDuplicados={() => void revisarDuplicados()}
            revision={detectores}
            elecciones={elecciones}
            deshabilitado={importando || verificandoCadencia}
            onCambiar={(e) => {
              setElecciones((prev) => ({ ...prev, [e.clave]: e }));
              setErrorRevision(null);
            }}
          />
        ) : origen === null ? (
          <>
            <p className="mt-1 text-[13px] text-[var(--lg-on-surface-variant)]">
              ¿De qué marca es el detector?
            </p>
            <div className="mt-4">
              <SelectorMarca valor={origen} onElegir={setOrigen} />
            </div>
          </>
        ) : (
          <div
            className="mt-3"
            onDragOver={(e) => {
              e.preventDefault();
              if (sobre === null) setSobre("todo");
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node))
                setSobre(null);
            }}
            onDrop={(e) => soltar(e)}
          >
            <div className="flex items-center gap-2 text-[13px] text-[var(--lg-on-surface-variant)]">
              <span>
                Detector:{" "}
                <b className="text-[var(--lg-on-surface)]">
                  {ORIGEN[origen].nombre}
                </b>
              </span>
              <button
                type="button"
                onClick={cambiarConsola}
                disabled={importando || verificandoCadencia}
                className="text-[12px] underline underline-offset-2 hover:text-[var(--lg-on-surface)] disabled:opacity-40"
              >
                cambiar
              </button>
            </div>

            {lista.length > 1 && (
              <p className="mt-2 text-[12px] leading-relaxed text-[var(--lg-on-surface-variant)]">
                Descarga estos archivos de la consola de {ORIGEN[origen].nombre}{" "}
                y adjunta cada uno en su casilla, o arrastra todos juntos: cada
                archivo se reconoce por sus columnas y va solo a su lugar. Los{" "}
                <b className="text-[var(--lg-on-surface)]">
                  {obligatorias.length} obligatorios
                </b>{" "}
                arman el gráfico: cada uno cubre lo que a los otros les falta, y
                sin alguno aparecen huecos que no existieron o se pierden las
                alarmas.
              </p>
            )}

            <ul
              className={`mt-3 grid gap-2 rounded-xl transition-colors ${
                sobre === "todo" ? "bg-[var(--lg-overlay-soft)]" : ""
              }`}
            >
              {[...obligatorias, ...opcionales].map((c) => (
                <Casilla
                  key={c.tipo}
                  casilla={c}
                  archivos={casillas[c.tipo] ?? []}
                  resaltada={sobre === c.tipo}
                  deshabilitada={importando || verificandoCadencia}
                  onAdjuntar={() => elegir(c.tipo)}
                  onQuitar={(n) => quitar(c.tipo, n)}
                  onSobre={(v) => setSobre(v ? c.tipo : "todo")}
                  onSoltar={(e) => soltar(e, c.tipo)}
                />
              ))}
            </ul>

            <input
              ref={input}
              type="file"
              multiple
              accept={ORIGEN[origen].extension}
              className="hidden"
              onChange={(e) => {
                void agregar(
                  [...(e.target.files ?? [])],
                  origen,
                  destino.current,
                );
                e.target.value = "";
              }}
            />

            {revisando > 0 && (
              <p className="mt-3 flex items-center gap-1.5 text-[12px] text-[var(--lg-on-surface-variant)]">
                <IconLoader2 size={14} className="animate-spin" />
                Revisando{" "}
                {revisando === 1 ? "el archivo" : `${revisando} archivos`}…
              </p>
            )}

            {notas.length > 0 && (
              <ul className="mt-3 grid gap-1 rounded-xl border border-amber-300 bg-amber-50 p-3 text-[12px] leading-relaxed text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
                {notas.map((n, i) => (
                  <li key={i} className="flex gap-1.5">
                    <IconAlertTriangle
                      size={14}
                      className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
                    />
                    {n}
                  </li>
                ))}
              </ul>
            )}

            {desparejo && (
              <p className="mt-3 flex gap-1.5 text-[12px] leading-relaxed text-[var(--lg-on-surface-variant)]">
                <IconAlertTriangle
                  size={14}
                  className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
                />
                No hay la misma cantidad de archivos en las casillas
                obligatorias. Si son varios equipos, cada uno necesita sus{" "}
                {obligatorias.length}; al equipo que le falte alguno se le verán
                huecos.
              </p>
            )}
          </div>
        )}

        {(errorRevision || (error && !importando)) && (
          <p
            role="alert"
            className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-[12px] text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100"
          >
            {errorRevision || error}
          </p>
        )}
        {(identificando || revision) && (
          <button
            type="button"
            onClick={volverAArchivos}
            disabled={importando || verificandoCadencia}
            className={`${btnEnlace} mt-3 self-start`}
          >
            Volver a los archivos
          </button>
        )}

        <div className="mt-5 flex shrink-0 items-center gap-3">
          <p className="min-w-0 flex-1 text-[12px] leading-snug text-[var(--lg-on-surface-variant)]">
            {origen === null
              ? ""
              : faltan.length > 0
                ? `Falta${faltan.length === 1 ? "" : "n"}: ${faltan.map((c) => c.nombre).join(", ")}.`
                : `Listo para enviar ${todos.length} ${todos.length === 1 ? "archivo" : "archivos"}.`}
          </p>
          {origen !== null && todos.length > 0 && (
            <button
              type="button"
              onClick={vaciar}
              disabled={importando || verificandoCadencia}
              className={btnSecundario}
            >
              Vaciar
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              revision
                ? onImportar(todos, true, Object.values(elecciones))
                : void comprobar()
            }
            disabled={!puedeEnviar || !identidadCompleta}
            title={
              faltan.length > 0
                ? `Adjunta primero: ${faltan.map((c) => c.nombre).join(", ")}`
                : undefined
            }
            className={btnPrimario}
          >
            {importando || verificandoCadencia ? (
              <IconLoader2 size={16} className="animate-spin" />
            ) : (
              <IconSend size={16} />
            )}
            {importando
              ? "Importando…"
              : verificandoCadencia
                ? "Revisando…"
                : revision
                  ? "Importar de todos modos"
                  : "Importar lote"}
          </button>
        </div>
    </section>
  );
}

function Casilla({
  casilla: c,
  archivos,
  resaltada,
  deshabilitada,
  onAdjuntar,
  onQuitar,
  onSobre,
  onSoltar,
}: {
  casilla: CasillaExport;
  archivos: File[];
  resaltada: boolean;
  deshabilitada: boolean;
  onAdjuntar: () => void;
  onQuitar: (nombre: string) => void;
  onSobre: (sobre: boolean) => void;
  onSoltar: (e: DragEvent<HTMLElement>) => void;
}) {
  const lleno = archivos.length > 0;
  return (
    <li
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSobre(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) onSobre(false);
      }}
      onDrop={onSoltar}
      className={`rounded-xl border p-3 transition-colors ${
        resaltada
          ? "border-[var(--lg-on-surface)] bg-[var(--lg-overlay-soft)]"
          : lleno
            ? "border-emerald-500/40"
            : c.obligatorio
              ? "border-dashed border-[var(--lg-overlay-border-strong)]"
              : "border-dashed border-[var(--lg-overlay-border)]"
      }`}
    >
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
            lleno
              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
              : "bg-[var(--lg-overlay-medium)] text-[var(--lg-on-surface-variant)]"
          }`}
        >
          {lleno ? <IconCheck size={13} /> : <IconPaperclip size={12} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[13px] font-semibold text-[var(--lg-on-surface)]">
              {c.nombre}
            </span>
            <code className="rounded bg-[var(--lg-overlay-medium)] px-1.5 py-0.5 text-[10px] text-[var(--lg-on-surface-variant)]">
              {c.archivo}
            </code>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                c.obligatorio
                  ? "bg-red-500/15 text-red-600 dark:text-red-400"
                  : "bg-[var(--lg-overlay-medium)] text-[var(--lg-on-surface-variant)]"
              }`}
            >
              {c.obligatorio ? "Obligatorio" : "Opcional"}
            </span>
          </div>
          <p className="mt-1 text-[12px] leading-snug text-[var(--lg-on-surface-variant)]">
            {c.trae}
          </p>
          {lleno && (
            <ul className="mt-2 grid gap-1">
              {archivos.map((f) => (
                <li
                  key={f.name}
                  className="flex items-center gap-2 rounded-lg bg-[var(--lg-overlay-soft)] px-2 py-1 text-[12px]"
                >
                  <IconFileSpreadsheet
                    size={14}
                    className="shrink-0 text-[var(--lg-on-surface-variant)]"
                  />
                  <span className="min-w-0 flex-1 truncate text-[var(--lg-on-surface)]">
                    {f.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => onQuitar(f.name)}
                    disabled={deshabilitada}
                    aria-label={`Quitar ${f.name}`}
                    className="rounded p-0.5 text-[var(--lg-on-surface-variant)] hover:bg-[var(--lg-overlay-medium)] hover:text-[var(--lg-on-surface)] disabled:opacity-40"
                  >
                    <IconX size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="button"
          onClick={onAdjuntar}
          disabled={deshabilitada}
          className={`${btnEnlace} shrink-0 border border-[var(--lg-overlay-border)] !px-2 !py-1`}
          title={lleno ? "Adjuntar el de otro equipo" : `Adjuntar ${c.archivo}`}
        >
          <IconPaperclip size={13} />
          {lleno ? "Otro" : "Adjuntar"}
        </button>
      </div>
    </li>
  );
}
