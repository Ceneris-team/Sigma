"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  PlantillaError,
  PlantillaEsqueleto,
  PlantillaVacio,
} from "@/components/fichas-plantilla/PlantillaPanelUi";
import {
  obtenerFlota,
  obtenerResumen,
  rangoHastaUltimaLectura,
  type FlotaGases,
  type MotivoFlota,
} from "@/modules/monitoreo/analisis-datos.api";
import { enlaceSerieFlota } from "@/modules/monitoreo/flota-enlace";
import { getErrorMessage } from "@/lib/api";
import { rutaEspacio } from "@/lib/rutas-espacio";
import { btnSecundario, inputCls } from "../ui";

const MOTIVOS: Record<MotivoFlota, string> = {
  alarmas: "Alarmas",
  fuera_limite: "Fuera de límite",
  sin_registro: "Sin registro de seguridad",
  calibracion_vencida: "Calibración vencida",
  sin_certificado: "Sin certificado",
};
const CALIBRACION = {
  vigente: "Vigente",
  por_vencer: "Por vencer",
  vencida: "Vencida",
  sin_certificado: "Sin certificado",
};

export default function FlotaPage() {
  // El acceso al módulo lo confirma el layout (HU-06).
  return (
    <Suspense fallback={<PlantillaEsqueleto />}>
      <EntradaFlota />
    </Suspense>
  );
}
function EntradaFlota() {
  const filtros = useSearchParams();
  const conFechas = filtros.has("desde") && filtros.has("hasta");
  // Sin fechas en la URL se abre en el último periodo con lecturas, como Inicio.
  const [porDefecto, setPorDefecto] = useState<{
    desde: string;
    hasta: string;
  } | null>(null);
  const [resuelto, setResuelto] = useState(conFechas);

  useEffect(() => {
    if (conFechas) return;
    let vigente = true;
    obtenerResumen()
      .then((r) => {
        if (vigente) setPorDefecto(rangoHastaUltimaLectura(r));
      })
      .catch(() => {
        // Sin resumen se conserva el periodo de hoy.
      })
      .finally(() => {
        if (vigente) setResuelto(true);
      });
    return () => {
      vigente = false;
    };
  }, [conFechas]);

  if (!resuelto) return <PlantillaEsqueleto />;
  return (
    <VistaFlota
      key={`${filtros.get("desde")}/${filtros.get("hasta")}`}
      desdeInicial={filtros.get("desde") ?? porDefecto?.desde ?? null}
      hastaInicial={filtros.get("hasta") ?? porDefecto?.hasta ?? null}
      solo={!["false", "0"].includes(filtros.get("soloExcepciones") ?? "")}
    />
  );
}

function VistaFlota({
  desdeInicial,
  hastaInicial,
  solo,
}: {
  desdeInicial: string | null;
  hastaInicial: string | null;
  solo: boolean;
}) {
  const { codigo } = useParams<{ codigo: string }>();
  const router = useRouter();
  const hoy = new Date().toLocaleDateString("sv-SE");
  const desde = desdeInicial ?? hoy;
  const hasta = hastaInicial ?? hoy;
  const [inicio, setInicio] = useState(desde);
  const [fin, setFin] = useState(hasta);
  const [marcado, setMarcado] = useState(solo);
  const limite = Date.parse(inicio + "T00:00:00Z") + 30 * 86400000;
  const [datos, setDatos] = useState<FlotaGases | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let vigente = true;
    obtenerFlota({ desde, hasta, soloExcepciones: solo })
      .then((r) => {
        if (vigente) setDatos(r);
      })
      .catch((e) => {
        if (vigente)
          setError(
            getErrorMessage(
              e,
              "No se pudo consultar la flota. Intenta nuevamente.",
            ),
          );
      });
    return () => {
      vigente = false;
    };
  }, [desde, hasta, solo, revision]);

  const consultar = (soloExcepciones = solo, aplicarFechas = true) => {
    if (inicio === desde && fin === hasta && soloExcepciones === solo) {
      setDatos(null);
      setError(null);
      setRevision((r) => r + 1);
      return;
    }
    const q = new URLSearchParams({
      desde: aplicarFechas ? inicio : desde,
      hasta: aplicarFechas ? fin : hasta,
      soloExcepciones: String(soloExcepciones),
    });
    router.replace(rutaEspacio(codigo, "/analisis-datos/flota") + "?" + q);
  };
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    consultar();
  };
  return (
    <div className="flex flex-col gap-5 text-[var(--lg-on-surface)]">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Vista de flota</h1>
          <p className="mt-1 text-sm text-[var(--lg-on-surface-variant)]">
            Revisa las mediciones y los detectores con calibración vencida o sin certificado, incluso sin lecturas.
          </p>
        </div>
        <Link
          className={btnSecundario}
          href={rutaEspacio(codigo, "/analisis-datos")}
        >
          Volver al análisis
        </Link>
      </header>
      <form onSubmit={enviar} className="flex flex-wrap items-end gap-4">
        <label className="text-sm">
          Desde
          <input
            required
            type="date"
            value={inicio}
            onChange={(e) => setInicio(e.target.value)}
            className={inputCls}
          />
        </label>
        <label className="text-sm">
          Hasta
          <input
            required
            type="date"
            min={inicio}
            max={Number.isFinite(limite) ? new Date(limite).toISOString().slice(0, 10) : undefined}
            value={fin}
            onChange={(e) => setFin(e.target.value)}
            className={inputCls}
          />
        </label>
        <button className={btnSecundario} type="submit">
          Consultar flota
        </button>
        <label className="flex cursor-pointer items-center gap-2 py-2 text-sm">
          <input
            type="checkbox"
            checked={marcado}
            disabled={marcado !== solo}
            onChange={(e) => {
              setMarcado(e.target.checked);
              setDatos(null);
              setError(null);
              consultar(e.target.checked, false);
            }}
          />
          Solo excepciones
        </label>
      </form>
      <p className="text-xs text-[var(--lg-on-surface-variant)]">
        Hasta 31 días. Excepciones: alarmas, tiempo fuera de límite, días con
        mediciones sin registro de seguridad y calibración vencida o sin
        certificado. La calibración se contrasta con el último día del periodo;
        los tramos simultáneos cuentan una sola vez.
      </p>
      <details className="rounded-xl border border-[var(--lg-overlay-border)] p-4 text-sm">
        <summary className="cursor-pointer font-medium">
          ¿Qué detectores aparecen como excepción?
        </summary>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-[var(--lg-on-surface-variant)]">
          <li>
            Alarmas: uno o más episodios en el periodo, incluso si no tienen
            duración medible.
          </li>
          <li>
            Fuera de límite: cualquier tiempo medido fuera de los límites del
            espacio. Los intervalos simultáneos no se suman dos veces.
          </li>
          <li>
            Sin registro de seguridad: al menos un día con mediciones que no
            tiene registro.
          </li>
          <li>
            Calibración vencida: su fecha de vencimiento es anterior al último
            día consultado.
          </li>
          <li>
            Sin certificado: no hay certificado o fecha de vencimiento
            disponible.
          </li>
        </ul>
        <p className="mt-3 text-[var(--lg-on-surface-variant)]">
          Basta una condición para aparecer. Se muestran todos los motivos de
          cada detector. Una calibración solo «Por vencer» no activa este
          filtro. Si no hubo mediciones válidas, el detector solo aparece por
          calibración vencida o falta de certificado.
        </p>
      </details>
      {error && <PlantillaError>{error}</PlantillaError>}
      {!datos && !error && <PlantillaEsqueleto filas={5} />}
      {datos && (
        <>
          <p className="text-sm" role="status">
            {datos.equipos.length} de {datos.totalEquipos} detectores ·{" "}
            {datos.equiposConExcepciones} con excepciones · {datos.desde} a{" "}
            {datos.hasta}
          </p>
          {datos.equipos.length === 0 ? (
            <PlantillaVacio>
              {datos.totalEquipos === 0
                ? "No hay mediciones válidas en este periodo. Selecciona otras fechas."
                : "Ningún detector requiere atención. Desactiva «Solo excepciones» para ver toda la flota."}
            </PlantillaVacio>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-[var(--lg-overlay-border)]">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  Flota de detectores del {datos.desde} al {datos.hasta}
                </caption>
                <thead className="bg-[var(--lg-surface-container-high)]">
                  <tr>
                    {[
                      "Detector",
                      "Alarmas",
                      "Horas fuera de límite",
                      "Jornadas sin registrar",
                      "Calibración",
                      "Motivos de atención",
                    ].map((c) => (
                      <th
                        key={c}
                        scope="col"
                        className="whitespace-nowrap px-4 py-3 font-medium"
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {datos.equipos.map((d) => (
                    <tr
                      key={d.equipo}
                      className="border-t border-[var(--lg-overlay-border)] hover:bg-[var(--lg-overlay-medium)]"
                    >
                      <th
                        scope="row"
                        className="whitespace-nowrap px-4 py-3 font-medium"
                      >
                        {d.gases.length ? <Link
                          className="underline underline-offset-4 focus-visible:outline focus-visible:outline-2"
                          href={enlaceSerieFlota(
                            codigo,
                            d.equipo,
                            d.gas,
                            datos.desde,
                            datos.hasta,
                          )}
                        >
                          {d.equipo}
                        </Link> : d.equipo}
                        <span className="mt-1 block text-xs font-normal text-[var(--lg-on-surface-variant)]">
                          {d.gases.join(", ") || "Sin lecturas"}
                        </span>
                      </th>
                      <td className="px-4 py-3 tabular-nums">{d.alarmas}</td>
                      <td
                        className="px-4 py-3 tabular-nums"
                        title={`${Math.round(d.horasFueraLimite * 3600)} segundos`}
                      >
                        {d.horasFueraLimite.toLocaleString("es-PE", {
                          maximumFractionDigits: 3,
                        })}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {d.jornadasSinRegistrar}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {CALIBRACION[d.estadoCalibracion]}
                        {d.fechaProximaCalibracion && (
                          <span className="block text-xs text-[var(--lg-on-surface-variant)]">
                            Vence {d.fechaProximaCalibracion}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {d.motivos.length ? (
                            d.motivos.map((m) => (
                              <span
                                key={m}
                                className={`rounded-md px-2 py-1 text-xs ${m === "alarmas" || m === "fuera_limite" ? "bg-red-500/10 text-red-600 dark:text-red-300" : "bg-amber-500/10 text-amber-700 dark:text-amber-300"}`}
                              >
                                {MOTIVOS[m]}
                                <span className="mt-1 block font-normal">
                                  {m === "alarmas" &&
                                    `${d.alarmas} episodio(s) en el periodo`}
                                  {m === "fuera_limite" &&
                                    `${(d.horasFueraLimite * 60).toLocaleString("es-PE", { maximumFractionDigits: 2 })} min fuera de los límites`}
                                  {m === "sin_registro" &&
                                    `${d.jornadasSinRegistrar} día(s) con mediciones sin registro`}
                                  {m === "calibracion_vencida" &&
                                    `Venció ${d.fechaProximaCalibracion ?? "según el estado del inventario"}`}
                                  {m === "sin_certificado" &&
                                    "Registra o completa el certificado de calibración"}
                                </span>
                              </span>
                            ))
                          ) : (
                            <span className="text-[var(--lg-on-surface-variant)]">
                              Sin excepciones
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
