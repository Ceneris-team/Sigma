"use client";

import { useCallback, useEffect, useState } from "react";
import { getApiUrl } from "@/lib/api-url";

type Resultado =
  | { estado: "pendiente" }
  | {
      estado: "emitido";
      datos: { folio: string; verificadoEn: string; alcance: string };
      documento: string;
      sha256: string;
    };

export default function CertificadoEliminacionPage() {
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [verificacion, setVerificacion] = useState("");

  const consultar = useCallback(async (signal?: AbortSignal) => {
    const credencial = window.location.hash.slice(1);
    setCargando(true);
    setError("");
    try {
      if (!/^[a-f0-9]{64}$/.test(credencial)) {
        throw new Error(
          "Abre el enlace privado que guardaste al solicitar la baja.",
        );
      }
      const respuesta = await fetch(
        getApiUrl() + "/certificados-eliminacion/consultar",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credencial }),
          credentials: "omit",
          cache: "no-store",
          signal,
        },
      );
      if (respuesta.status === 404)
        throw new Error("El enlace del certificado no es válido.");
      if (!respuesta.ok)
        throw new Error(
          "No se pudo consultar el certificado. Inténtalo más tarde.",
        );
      setResultado((await respuesta.json()) as Resultado);
    } catch (err) {
      if (!signal?.aborted)
        setError(
          err instanceof Error
            ? err.message
            : "No se pudo consultar el certificado.",
        );
    } finally {
      if (!signal?.aborted) setCargando(false);
    }
  }, []);

  useEffect(() => {
    const control = new AbortController();
    const timer = setTimeout(() => void consultar(control.signal), 0);
    return () => {
      clearTimeout(timer);
      control.abort();
    };
  }, [consultar]);

  function descargar(certificado: Extract<Resultado, { estado: "emitido" }>) {
    const enlace = document.createElement("a");
    const url = URL.createObjectURL(
      new Blob([certificado.documento], { type: "application/json" }),
    );
    enlace.href = url;
    enlace.download =
      "certificado-eliminacion-" + certificado.datos.folio + ".json";
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function verificar(archivo: File, huella: string) {
    try {
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        await archivo.arrayBuffer(),
      );
      const calculada = Array.from(new Uint8Array(bytes), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
      setVerificacion(
        calculada === huella
          ? "El archivo coincide con el certificado emitido por SIGMA."
          : "El archivo difiere del certificado emitido por SIGMA.",
      );
    } catch {
      setVerificacion("No se pudo leer el archivo para verificarlo.");
    }
  }

  const boton =
    "rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";
  return (
    <main
      lang="es"
      className="min-h-screen bg-slate-50 px-5 py-16 text-slate-900"
    >
      <section className="mx-auto max-w-xl space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <h1 className="text-2xl font-semibold tracking-tight">
          Certificado de eliminación
        </h1>
        {cargando && <p role="status">Consultando el certificado…</p>}
        {error && <p role="alert">{error}</p>}
        {resultado?.estado === "pendiente" && (
          <p role="status">
            El certificado estará disponible cuando termine el borrado
            verificable. Guarda este enlace para volver a consultarlo.
          </p>
        )}
        {resultado?.estado === "emitido" ? (
          <>
            <dl className="grid gap-3 text-sm">
              <div>
                <dt className="font-semibold">Folio</dt>
                <dd className="break-all font-mono">{resultado.datos.folio}</dd>
              </div>
              <div>
                <dt className="font-semibold">Borrado verificado</dt>
                <dd>
                  {new Date(resultado.datos.verificadoEn).toLocaleString(
                    "es-PE",
                  )}
                </dd>
              </div>
            </dl>
            <p className="text-sm text-slate-600">{resultado.datos.alcance}</p>
            <button
              className={boton}
              type="button"
              onClick={() => descargar(resultado)}
            >
              Descargar certificado firmado
            </button>
            <div className="space-y-2 border-t border-slate-200 pt-4">
              <label
                className="block text-sm font-semibold"
                htmlFor="verificar-certificado"
              >
                Verificar un certificado descargado
              </label>
              <input
                id="verificar-certificado"
                type="file"
                accept=".json"
                className="max-w-full text-sm"
                onChange={(event) => {
                  const archivo = event.target.files?.[0];
                  if (archivo) void verificar(archivo, resultado.sha256);
                }}
              />
              {verificacion && (
                <p role="status" className="text-sm">
                  {verificacion}
                </p>
              )}
            </div>
          </>
        ) : (
          !cargando && (
            <button
              className={boton}
              type="button"
              onClick={() => void consultar()}
            >
              Volver a consultar
            </button>
          )
        )}
      </section>
    </main>
  );
}
