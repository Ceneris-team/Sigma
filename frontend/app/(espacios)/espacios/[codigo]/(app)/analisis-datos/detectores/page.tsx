"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  guardarDetector,
  obtenerDetectores,
  type Detector,
  type EntradaDetector,
} from "@/modules/monitoreo/analisis-datos.api";
import {
  authService,
  PERMISOS_ACTUALIZADOS,
} from "@/modules/auth/services/auth.service";
import {
  PlantillaError,
  PlantillaEsqueleto,
  PlantillaVacio,
} from "@/components/fichas-plantilla/PlantillaPanelUi";
import { getErrorMessage } from "@/lib/api";
import { rutaEspacio } from "@/lib/rutas-espacio";
import { btnSecundario, inputCls } from "../ui";
import { MODELOS_DETECTORES, modelosDeMarca } from "./modelos";

const VACIO: EntradaDetector = {
  serie: "",
  marca: "",
  modelo: "",
  fechaCalibracion: "",
  fechaVencimiento: "",
  ultimoBump: "",
};
const ESTADOS = {
  vigente: "Vigente",
  por_vencer: "Por vencer",
  vencida: "Vencido",
  sin_certificado: "Sin calibración registrada",
};

export default function DetectoresPage() {
  return (
    <>
      <CatalogoDetectores />
    </>
  );
}
function CatalogoDetectores() {
  const { codigo } = useParams<{ codigo: string }>();
  const [detectores, setDetectores] = useState<Detector[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permisos, setPermisos] = useState({ crear: false, editar: false });
  const [formulario, setFormulario] = useState<EntradaDetector | null>(null);
  const [id, setId] = useState<string>();
  const [guardando, setGuardando] = useState(false);
  const [busqueda, setBusqueda] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let vigente = true;
    obtenerDetectores()
      .then((r) => {
        if (vigente) setDetectores(r);
      })
      .catch((e) => {
        if (vigente)
          setError(getErrorMessage(e, "No se pudo cargar el catálogo."));
      });
    const actualizar = () => {
      if (vigente)
        setPermisos({
          crear: authService.tienePermiso("equipos", "crear"),
          editar: authService.tienePermiso("equipos", "editar"),
        });
    };
    queueMicrotask(actualizar);
    window.addEventListener(PERMISOS_ACTUALIZADOS, actualizar);
    return () => {
      vigente = false;
      window.removeEventListener(PERMISOS_ACTUALIZADOS, actualizar);
    };
  }, [revision]);
  const editar = (d: Detector) => {
    setId(d.id);
    setError(null);
    setMensaje("");
    setFormulario({
      serie: d.serie,
      marca: d.marca ?? "",
      modelo: d.modelo ?? "",
      fechaCalibracion: d.fechaCalibracion ?? "",
      fechaVencimiento: d.fechaVencimiento ?? "",
      ultimoBump: d.ultimoBump ?? "",
    });
  };
  const guardar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!formulario) return;
    setGuardando(true);
    setError(null);
    setMensaje("");
    try {
      const campos = new FormData(e.currentTarget);
      const datos: EntradaDetector = {
        serie: String(campos.get("serie") ?? ""),
        marca: String(campos.get("marca") ?? ""),
        modelo: String(campos.get("modelo") ?? ""),
        fechaCalibracion: String(campos.get("fechaCalibracion") ?? ""),
        fechaVencimiento: String(campos.get("fechaVencimiento") ?? ""),
        ultimoBump: String(campos.get("ultimoBump") ?? ""),
      };
      setFormulario(datos);
      const d = await guardarDetector(datos, id);
      setDetectores((prev) =>
        [...(prev ?? []).filter((p) => p.id !== d.id), d].sort((a, b) =>
          a.serie.localeCompare(b.serie),
        ),
      );
      setFormulario(null);
      setId(undefined);
      setMensaje("Detector guardado.");
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo guardar el detector."));
    } finally {
      setGuardando(false);
    }
  };
  const cambiar = (campo: keyof EntradaDetector, valor: string) =>
    setFormulario((f) => (f ? { ...f, [campo]: valor } : f));
  const marcas = Object.keys(MODELOS_DETECTORES);
  if (formulario?.marca && !marcas.includes(formulario.marca)) {
    marcas.push(formulario.marca);
  }
  // Mantener disponibles los modelos del propio espacio y los valores históricos.
  const modelos = [
    ...new Set([
      ...modelosDeMarca(formulario?.marca ?? ""),
      ...(detectores ?? [])
        .filter(
          (d) =>
            d.marca?.trim().toLowerCase() ===
            formulario?.marca.trim().toLowerCase(),
        )
        .map((d) => d.modelo?.trim())
        .filter((m): m is string => !!m),
      ...(formulario?.modelo ? [formulario.modelo] : []),
    ]),
  ];
  const visibles = (detectores ?? []).filter((d) =>
    [d.serie, d.marca, d.modelo]
      .join(" ")
      .toLowerCase()
      .includes(busqueda.toLowerCase()),
  );
  return (
    <div className="flex flex-col gap-5 text-[var(--lg-on-surface)]">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Catálogo de detectores</h1>
          <p className="mt-1 text-sm text-[var(--lg-on-surface-variant)]">
            Identidad, calibración y último bump test de los detectores de este
            programa.
          </p>
        </div>
        <Link
          className={btnSecundario}
          href={rutaEspacio(codigo, "/analisis-datos")}
        >
          Volver al análisis
        </Link>
      </header>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-64 text-sm">
          Buscar serie, marca o modelo
          <input
            className={inputCls}
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
          />
        </label>
        {permisos.crear && (
          <button
            className={btnSecundario}
            onClick={() => {
              setId(undefined);
              setFormulario({ ...VACIO });
              setError(null);
              setMensaje("");
            }}
          >
            Registrar detector
          </button>
        )}
        <button
          className={btnSecundario}
          disabled={guardando}
          onClick={() => {
            setError(null);
            setRevision((r) => r + 1);
          }}
        >
          Actualizar catálogo
        </button>
      </div>
      <p className="text-xs text-[var(--lg-on-surface-variant)]">
        La serie es única dentro del programa y no puede cambiarse después del
        registro. La calibración figura por vencer durante sus últimos 30 días.
        Un evento importado no reemplaza las fechas del certificado.
      </p>
      {mensaje && (
        <p role="status" className="text-sm">
          {mensaje}
        </p>
      )}
      {error && <PlantillaError>{error}</PlantillaError>}
      {formulario && (
        <form
          onSubmit={(e) => void guardar(e)}
          className="rounded-xl border border-[var(--lg-overlay-border)] p-4"
        >
          <h2 className="mb-3 text-lg font-medium">
            {id ? "Completar o editar detector" : "Registrar detector"}
          </h2>
          <fieldset
            disabled={guardando}
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          >
            <label className="text-sm">
              Serie
              <input
                required
                name="serie"
                maxLength={60}
                readOnly={!!id}
                className={inputCls}
                value={formulario.serie}
                onChange={(e) => cambiar("serie", e.target.value)}
              />
            </label>
            <label className="text-sm">
              Marca
              <select
                required
                name="marca"
                className={inputCls}
                value={formulario.marca}
                onChange={(e) =>
                  setFormulario((f) =>
                    f ? { ...f, marca: e.target.value, modelo: "" } : f,
                  )
                }
              >
                <option value="" disabled>
                  Selecciona una marca
                </option>
                {marcas.map((marca) => (
                  <option key={marca} value={marca}>
                    {marca}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Modelo
              <select
                required
                name="modelo"
                className={inputCls}
                disabled={!formulario.marca}
                value={formulario.modelo}
                onChange={(e) => cambiar("modelo", e.target.value)}
              >
                <option value="" disabled>
                  {formulario.marca
                    ? "Selecciona un modelo"
                    : "Primero selecciona una marca"}
                </option>
                {modelos.map((modelo) => (
                  <option key={modelo} value={modelo}>
                    {modelo}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Fecha de calibración
              <input
                required
                type="date"
                max={new Date().toLocaleDateString("sv-SE")}
                name="fechaCalibracion"
                value={formulario.fechaCalibracion}
                onChange={(e) => cambiar("fechaCalibracion", e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="text-sm">
              Fecha de vencimiento
              <input
                required
                type="date"
                min={formulario.fechaCalibracion}
                name="fechaVencimiento"
                value={formulario.fechaVencimiento}
                onChange={(e) => cambiar("fechaVencimiento", e.target.value)}
                className={inputCls}
              />
            </label>
            <label className="text-sm">
              Último bump test (opcional)
              <input
                type="datetime-local"
                step="1"
                name="ultimoBump"
                value={formulario.ultimoBump ?? ""}
                onChange={(e) => cambiar("ultimoBump", e.target.value)}
                className={inputCls}
              />
            </label>
          </fieldset>
          <div className="mt-4 flex gap-3">
            <button
              disabled={guardando}
              className={btnSecundario}
              type="submit"
            >
              {guardando ? "Guardando…" : "Guardar detector"}
            </button>
            <button
              disabled={guardando}
              className={btnSecundario}
              type="button"
              onClick={() => setFormulario(null)}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
      {!detectores && !error && <PlantillaEsqueleto filas={5} />}
      {detectores &&
        (visibles.length === 0 ? (
          <PlantillaVacio>
            {detectores.length
              ? "No hay detectores que coincidan con la búsqueda."
              : "Aún no hay detectores. Registra uno o importa sus mediciones para completar sus datos."}
          </PlantillaVacio>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[var(--lg-overlay-border)]">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Detectores de este programa</caption>
              <thead className="bg-[var(--lg-surface-container-high)]">
                <tr>
                  {[
                    "Serie",
                    "Marca y modelo",
                    "Calibración",
                    "Vencimiento",
                    "Último bump",
                    "Estado",
                    "",
                  ].map((t) => (
                    <th
                      key={t}
                      scope="col"
                      className="whitespace-nowrap px-4 py-3 font-medium"
                    >
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibles.map((d) => (
                  <tr
                    key={d.id}
                    className="border-t border-[var(--lg-overlay-border)]"
                  >
                    <th
                      scope="row"
                      className="whitespace-nowrap px-4 py-3 font-medium"
                    >
                      {d.serie}
                    </th>
                    <td className="px-4 py-3">
                      {d.marca ?? "Pendiente"}
                      <span className="block text-xs text-[var(--lg-on-surface-variant)]">
                        {d.modelo ?? "Modelo pendiente"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {d.fechaCalibracion ?? "Sin registro"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {d.fechaVencimiento ?? "Sin registro"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {d.ultimoBump?.replace("T", " ") ?? "Sin registro"}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={
                          d.estado === "vencida"
                            ? "text-red-700 dark:text-red-300"
                            : d.estado === "por_vencer"
                              ? "text-amber-700 dark:text-amber-300"
                              : ""
                        }
                      >
                        {ESTADOS[d.estado]}
                      </span>
                      {d.pendienteCompletar && (
                        <span className="block text-xs text-[var(--lg-on-surface-variant)]">
                          Datos por completar
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {permisos.editar && (
                        <button
                          onClick={() => editar(d)}
                          className={btnSecundario}
                          aria-label={`Editar detector ${d.serie}`}
                        >
                          Editar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </div>
  );
}
