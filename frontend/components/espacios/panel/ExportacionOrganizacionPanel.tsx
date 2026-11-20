"use client";

import { useEffect, useState } from "react";
import { ApiError, apiFetch, getErrorMessage } from "@/lib/api";
import { getApiUrl } from "@/lib/api-url";
import { GlassButton } from "../ui/GlassButton";
import { GlassCard } from "../ui/GlassCard";

type Estado =
  | "en_espera"
  | "activo"
  | "reintentando"
  | "completado"
  | "fallido";
type Exportacion = {
  id: string;
  estado: Estado;
  expiraEn?: string | null;
  archivosAusentes?: number | null;
};
type Baja = {
  estado: "pendiente" | "retenida" | "limpiando" | "verificada";
  elegible_desde: string;
};
type RespuestaBaja = {
  baja: Baja | null;
  credencialCertificado: string | null;
};

const mensajes: Record<Estado, string> = {
  en_espera: "Exportación en cola.",
  activo: "Generando el ZIP…",
  reintentando: "Se está reintentando la exportación.",
  completado: "El ZIP está listo para descargar.",
  fallido: "No se pudo generar el ZIP. Puedes solicitar otra exportación.",
};

export function ExportacionOrganizacionPanel({
  codigo,
  usuarioId,
}: {
  codigo: string;
  usuarioId: string;
}) {
  const ruta =
    "/configuracion-espacio/" +
    encodeURIComponent(codigo) +
    "/exportacion-organizacion";
  const clave = "sigma.exportacion-organizacion." + codigo + "." + usuarioId;
  const rutaBaja =
    "/configuracion-espacio/" +
    encodeURIComponent(codigo) +
    "/baja-organizacion";
  const [id, setId] = useState<string | null>(null);
  const [exportacion, setExportacion] = useState<Exportacion | null>(null);
  const [solicitando, setSolicitando] = useState(false);
  const [error, setError] = useState("");
  const [baja, setBaja] = useState<Baja | null>(null);
  const [credencialCertificado, setCredencialCertificado] = useState<
    string | null
  >(null);
  const [bajaCargada, setBajaCargada] = useState(false);
  const [confirmarBaja, setConfirmarBaja] = useState(false);
  const [enviandoBaja, setEnviandoBaja] = useState(false);
  const [errorBaja, setErrorBaja] = useState("");
  const pendiente =
    id !== null &&
    exportacion?.estado !== "completado" &&
    exportacion?.estado !== "fallido";

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        setId(localStorage.getItem(clave));
      } catch {
        /* almacenamiento bloqueado */
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [clave]);

  useEffect(() => {
    let activo = true;
    let timer: ReturnType<typeof setTimeout>;
    async function consultarBaja() {
      try {
        const respuesta = await apiFetch<RespuestaBaja>(rutaBaja);
        if (!activo) return;
        setBaja(respuesta.baja);
        setCredencialCertificado(respuesta.credencialCertificado);
        setBajaCargada(true);
        setErrorBaja("");
        timer = setTimeout(consultarBaja, 60000);
      } catch (err) {
        if (!activo) return;
        setErrorBaja(getErrorMessage(err, "No se pudo consultar la baja."));
        timer = setTimeout(consultarBaja, 10000);
      }
    }
    void consultarBaja();
    return () => {
      activo = false;
      clearTimeout(timer);
    };
  }, [rutaBaja]);

  useEffect(() => {
    if (!id) return;
    let activo = true;
    let timer: ReturnType<typeof setTimeout>;

    async function consultar() {
      try {
        const estado = await apiFetch<Exportacion>(ruta + "/" + id);
        if (!activo) return;
        setExportacion(estado);
        setError("");
        if (estado.estado !== "fallido") {
          const demora = estado.expiraEn
            ? Math.max(1000, new Date(estado.expiraEn).getTime() - Date.now())
            : 3000;
          timer = setTimeout(consultar, demora);
        }
      } catch (err) {
        if (!activo) return;
        if (err instanceof ApiError && [404, 410].includes(err.status)) {
          try {
            localStorage.removeItem(clave);
          } catch {
            /* almacenamiento bloqueado */
          }
          setId(null);
          setExportacion(null);
          setError(
            "La exportación ya no está disponible. Puedes solicitar otra.",
          );
          return;
        }
        setError(getErrorMessage(err, "No se pudo consultar la exportación."));
        timer = setTimeout(consultar, 5000);
      }
    }

    void consultar();
    return () => {
      activo = false;
      clearTimeout(timer);
    };
  }, [clave, id, ruta]);

  async function solicitar() {
    setSolicitando(true);
    setError("");
    try {
      const nueva = await apiFetch<Exportacion>(ruta, { method: "POST" });
      try {
        localStorage.setItem(clave, nueva.id);
      } catch {
        /* almacenamiento bloqueado */
      }
      setExportacion(nueva);
      setId(nueva.id);
    } catch (err) {
      setError(getErrorMessage(err, "No se pudo solicitar la exportación."));
    } finally {
      setSolicitando(false);
    }
  }

  async function solicitarBaja() {
    if (exportacion?.estado !== "completado" || !confirmarBaja) return;
    setEnviandoBaja(true);
    setErrorBaja("");
    try {
      const respuesta = await apiFetch<RespuestaBaja>(rutaBaja, {
        method: "POST",
        body: { exportacionId: exportacion.id, confirmar: true },
      });
      setBaja(respuesta.baja);
      setCredencialCertificado(respuesta.credencialCertificado);
      setConfirmarBaja(false);
    } catch (err) {
      setErrorBaja(getErrorMessage(err, "No se pudo solicitar la baja."));
    } finally {
      setEnviandoBaja(false);
    }
  }

  return (
    <GlassCard className="mt-8 max-w-xl space-y-4">
      <h3 className="text-xl font-semibold">
        Exportar datos de la organización
      </h3>
      <p className="text-sm text-[var(--lg-on-surface-variant)]">
        Descarga un ZIP con los datos en JSON y CSV y los archivos disponibles.
      </p>
      <div role="status" className="space-y-1 text-sm">
        {exportacion && <p>{mensajes[exportacion.estado]}</p>}
        {!!exportacion?.archivosAusentes && (
          <p>
            Archivos no incluidos: {exportacion.archivosAusentes}. Consulta el
            manifiesto del ZIP.
          </p>
        )}
        {exportacion?.expiraEn && (
          <p>
            Disponible hasta{" "}
            {new Date(exportacion.expiraEn).toLocaleString("es-PE")}.
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <GlassButton
          type="button"
          onClick={solicitar}
          disabled={solicitando || pendiente}
        >
          {solicitando ? "Solicitando…" : "Solicitar exportación"}
        </GlassButton>
        {exportacion?.estado === "completado" && (
          <a
            className="text-sm font-semibold underline"
            href={getApiUrl() + ruta + "/" + exportacion.id + "/descargar"}
          >
            Descargar ZIP
          </a>
        )}
      </div>
      <section className="space-y-3 border-t border-white/10 pt-4">
        <h4 className="font-semibold">Dar de baja la organización</h4>
        {baja ? (
          <p role="status" className="text-sm">
            {baja.estado === "retenida"
              ? "La baja está en espera por una política o un bloqueo de retención."
              : baja.estado === "pendiente"
                ? "Baja solicitada. El borrado podrá empezar a partir del " +
                  new Date(baja.elegible_desde).toLocaleString("es-PE") +
                  "."
                : "La baja está en proceso."}
          </p>
        ) : bajaCargada && exportacion?.estado === "completado" ? (
          <>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={confirmarBaja}
                onChange={(event) => setConfirmarBaja(event.target.checked)}
              />
              Solicito la baja y la eliminación irreversible de los datos al
              finalizar la retención.
            </label>
            <GlassButton
              type="button"
              variant="danger"
              onClick={solicitarBaja}
              disabled={!confirmarBaja || enviandoBaja}
            >
              {enviandoBaja ? "Solicitando…" : "Solicitar baja"}
            </GlassButton>
          </>
        ) : bajaCargada ? (
          <p className="text-sm">
            Genera y descarga el ZIP antes de solicitar la baja.
          </p>
        ) : null}
        {credencialCertificado && (
          <p className="text-sm">
            Guarda el enlace privado para descargar el certificado después de la
            baja.{" "}
            <a
              className="font-semibold underline"
              href={"/certificado-eliminacion#" + credencialCertificado}
              target="_blank"
              rel="noopener noreferrer"
            >
              Abrir enlace del certificado
            </a>
          </p>
        )}
        {errorBaja && (
          <p role="alert" className="text-sm">
            {errorBaja}
          </p>
        )}
      </section>
    </GlassCard>
  );
}
