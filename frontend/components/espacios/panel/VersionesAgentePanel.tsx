"use client";
import { useEffect, useState, type FormEvent } from "react";
import { apiFetch, getErrorMessage } from "@/lib/api";
import {
  fetchAgentesEspacio,
  type AgenteEspacio,
} from "@/modules/espacios/api";
import { GlassCard } from "../ui/GlassCard";
import { GlassButton } from "../ui/GlassButton";

interface Revision {
  id: string;
  version: number;
  autor: string;
  fecha: string;
  motivo: string;
  origen: string;
  fichas: number;
  definicion: {
    nombre: string;
    descripcion: string | null;
    metaPuntosPorDia: number;
    tipoReferencia: string;
    clave: string;
    motor: string;
  };
}
interface Historial {
  agente: {
    id: string;
    nombre: string;
    descripcion: string | null;
    metaPuntosPorDia: number;
  };
  versiones: Revision[];
}
const input =
  "w-full rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] px-3 py-2 text-sm text-[var(--lg-on-surface)]";
const fecha = (v: string) =>
  new Date(v).toLocaleString("es-PE", { timeZone: "America/Lima" });

export function VersionesAgentePanel({ codigo }: { codigo: string }) {
  const [agentes, setAgentes] = useState<AgenteEspacio[]>([]);
  const [id, setId] = useState("");
  const [dato, setDato] = useState<Historial | null>(null);
  const [descripcion, setDescripcion] = useState("");
  const [meta, setMeta] = useState("5");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ruta = `/configuracion-espacio/${encodeURIComponent(codigo)}/agentes/${id}/versiones`;
  useEffect(() => {
    let vigente = true;
    fetchAgentesEspacio(codigo)
      .then((a) => {
        if (vigente) setAgentes(a);
      })
      .catch((e) => {
        if (vigente)
          setError(getErrorMessage(e, "No se pudo cargar el catálogo."));
      });
    return () => {
      vigente = false;
    };
  }, [codigo]);
  useEffect(() => {
    if (!id) return;
    let vigente = true;
    apiFetch<Historial>(ruta)
      .then((d) => {
        if (!vigente) return;
        setDato(d);
        setDescripcion(d.agente.descripcion ?? "");
        setMeta(String(d.agente.metaPuntosPorDia));
      })
      .catch((e) => {
        if (vigente)
          setError(getErrorMessage(e, "No se pudo cargar el historial."));
      });
    return () => {
      vigente = false;
    };
  }, [id, ruta]);
  const dirty =
    !!dato &&
    (descripcion.trim() !== (dato.agente.descripcion ?? "") ||
      Number(meta) !== Number(dato.agente.metaPuntosPorDia));
  async function publicar(event: FormEvent) {
    event.preventDefault();
    if (!dato || ocupado) return;
    setOcupado(true);
    setError("");
    setAviso("");
    try {
      await apiFetch(ruta, {
        method: "POST",
        body: {
          versionActual: dato.versiones[0]?.version ?? 0,
          descripcion,
          metaPuntosPorDia: Number(meta),
          motivo,
        },
      });
      setDato(await apiFetch<Historial>(ruta));
      setMotivo("");
      setAviso(
        "Versión publicada. Las fichas existentes conservan su definición.",
      );
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo publicar."));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <GlassCard className="mt-6 space-y-5">
      <header>
        <p className="text-xs uppercase tracking-widest text-[var(--lg-primary)]">
          Trazabilidad de fichas
        </p>
        <h3 className="mt-1 text-xl font-semibold">Versiones de agentes</h3>
        <p className="mt-2 text-sm text-[var(--lg-on-surface-variant)]">
          Publica ajustes para las fichas nuevas. Cada ficha conserva la
          definición que usó al crearse.
        </p>
      </header>
      <label className="block text-sm">
        Agente de higiene
        <select
          aria-label="Agente para versionar"
          className={`${input} mt-2`}
          value={id}
          disabled={ocupado}
          onChange={(e) => {
            if (
              dirty &&
              !window.confirm("Hay ajustes sin publicar. ¿Deseas descartarlos?")
            )
              return;
            setId(e.target.value);
            setDato(null);
            setMotivo("");
            setError("");
            setAviso("");
          }}
        >
          <option value="">Selecciona un agente</option>
          {agentes.map((a) => (
            <option key={a.agenteId} value={a.agenteId}>
              {a.nombre}
            </option>
          ))}
        </select>
      </label>
      {id && !dato && !error && <p role="status">Cargando historial…</p>}
      {error && (
        <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm">
          {error}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setId("");
              setDato(null);
              setError("");
            }}
          >
            Volver a seleccionar
          </button>
        </p>
      )}
      {aviso && (
        <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm">
          {aviso}
        </p>
      )}
      {dato && (
        <>
          <form onSubmit={publicar} className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h4 className="font-medium">Preparar nueva versión</h4>
              <span className="rounded-full bg-[var(--lg-overlay-soft)] px-3 py-1 text-xs">
                Vigente: v{dato.versiones[0]?.version ?? 0}
              </span>
            </div>
            <p className="text-xs text-[var(--lg-on-surface-variant)]">
              La identidad y el formulario del agente se conservan. Aquí se
              versionan su descripción y meta de planificación.
            </p>
            <label className="block text-sm">
              Descripción
              <textarea
                className={`${input} mt-2`}
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                rows={3}
                maxLength={4000}
                disabled={ocupado}
              />
            </label>
            <label className="block text-sm">
              Meta de puntos por día
              <input
                type="number"
                min="0.01"
                max="999.99"
                step="0.01"
                required
                className={`${input} mt-2`}
                value={meta}
                onChange={(e) => setMeta(e.target.value)}
                disabled={ocupado}
              />
            </label>
            <label className="block text-sm">
              Motivo de la versión
              <textarea
                required
                rows={2}
                maxLength={1000}
                className={`${input} mt-2`}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                disabled={ocupado}
              />
            </label>
            <GlassButton
              type="submit"
              disabled={ocupado || !dirty || !motivo.trim()}
            >
              {ocupado ? "Publicando…" : "Publicar nueva versión"}
            </GlassButton>
          </form>
          <div className="border-t border-[var(--lg-overlay-border)] pt-5">
            <h4 className="mb-3 font-medium">Historial de versiones</h4>
            <ol className="space-y-3">
              {dato.versiones.map((v, i) => (
                <li
                  key={v.id}
                  className="rounded-xl border border-[var(--lg-overlay-border)] p-4"
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong>
                      Versión {v.version}
                      {i === 0 ? " · Vigente" : ""}
                    </strong>
                    <span className="text-xs">{v.fichas} ficha(s)</span>
                  </div>
                  <p className="mt-2 text-sm">
                    {v.autor} · <time dateTime={v.fecha}>{fecha(v.fecha)}</time>
                  </p>
                  <p className="mt-2 text-sm text-[var(--lg-on-surface-variant)]">
                    {v.motivo}
                  </p>
                  {v.origen === "linea_base" && (
                    <p className="mt-2 text-xs">
                      Línea base: definición disponible al activar el
                      versionado; no acredita una versión histórica anterior.
                    </p>
                  )}
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer">
                      Consultar definición
                    </summary>
                    <dl className="mt-3 space-y-2">
                      <div>
                        <dt className="font-medium">Nombre</dt>
                        <dd>{v.definicion.nombre}</dd>
                      </div>
                      <div>
                        <dt className="font-medium">Descripción</dt>
                        <dd>{v.definicion.descripcion || "Sin descripción"}</dd>
                      </div>
                      <div>
                        <dt className="font-medium">Meta de puntos por día</dt>
                        <dd>{v.definicion.metaPuntosPorDia}</dd>
                      </div>
                      <div>
                        <dt className="font-medium">Tipo de referencia</dt>
                        <dd>{v.definicion.tipoReferencia}</dd>
                      </div>
                    </dl>
                  </details>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
    </GlassCard>
  );
}
