"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { IconMessageChatbot, IconSparkles, IconX } from "@tabler/icons-react";
import type { ParamsSerie } from "@/modules/monitoreo/analisis-datos.api";
import { gasLabel } from "./formato";
import { AsistenteIA } from "./AsistenteIA";

const consulta = "(min-width: 1280px)";
function suscribirPantalla(callback: () => void) {
  const media = window.matchMedia(consulta);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const pantallaAncha = () => window.matchMedia(consulta).matches;

/** Panel no modal: permite seguir revisando la jornada mientras se conversa. */
export function AsistenteLateral({
  params,
  contexto,
  disponible,
  error,
  onCambiar,
}: {
  params: ParamsSerie;
  contexto: string;
  disponible: boolean;
  error?: string | null;
  onCambiar: (abierto: boolean) => void;
}) {
  const escritorio = useSyncExternalStore(
    suscribirPantalla,
    pantallaAncha,
    () => false,
  );
  const [preferencia, setPreferencia] = useState<boolean | null>(null);
  const abierto = preferencia ?? escritorio;
  const id = useId();
  const boton = useRef<HTMLButtonElement>(null);
  const cerrar = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    onCambiar(abierto);
  }, [abierto, onCambiar]);
  useEffect(() => {
    if (!abierto) return;
    const escapar = (event: KeyboardEvent) => {
      // Escape solo pertenece al chat cuando el foco está dentro de él.
      if (
        event.key !== "Escape" ||
        !(event.target instanceof Element) ||
        !event.target.closest(`[id="${id}"]`)
      )
        return;
      event.preventDefault();
      setPreferencia(false);
      requestAnimationFrame(() => boton.current?.focus());
    };
    document.addEventListener("keydown", escapar);
    return () => document.removeEventListener("keydown", escapar);
  }, [abierto, id]);

  return (
    <>
      <button
        ref={boton}
        type="button"
        aria-controls={id}
        aria-expanded={abierto}
        onClick={() => {
          setPreferencia(!abierto);
          if (!abierto) requestAnimationFrame(() => cerrar.current?.focus());
        }}
        hidden={abierto}
        className={`fixed bottom-5 right-5 z-40 items-center gap-2 rounded-full border border-[var(--lg-overlay-border)] bg-[var(--lg-on-surface)] px-4 py-3 text-sm font-semibold text-[var(--lg-surface)] shadow-lg focus-visible:outline-2 focus-visible:outline-offset-4 ${abierto ? "hidden" : "inline-flex"}`}
      >
        <IconMessageChatbot size={20} /> Asistente IA
      </button>
      <aside
        id={id}
        aria-label="Asistente de análisis de datos"
        hidden={!abierto}
        className={`${abierto ? "flex" : "hidden"} fixed bottom-4 right-3 z-40 h-[min(720px,calc(100dvh-100px))] w-[calc(100%-24px)] max-w-[390px] flex-col overflow-hidden rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] text-[var(--lg-on-surface)] shadow-2xl xl:right-5 xl:top-24 xl:h-[calc(100dvh-112px)]`}
      >
        <header className="flex shrink-0 items-start gap-3 border-b border-[var(--lg-overlay-border)] px-4 py-3">
          <span
            aria-hidden
            className="rounded-xl bg-[var(--lg-overlay-medium)] p-2"
          >
            <IconSparkles size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold">Asistente de análisis</h2>
            <p
              className="mt-1 truncate text-xs text-[var(--lg-on-surface-variant)]"
              title={`${params.equipo} · ${gasLabel(params.gas)}`}
            >
              {gasLabel(params.gas)} · {params.equipo}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--lg-on-surface-variant)]">
              {params.desde || "Inicio del registro"} →{" "}
              {params.hasta || "Fin del registro"}
            </p>
          </div>
          <button
            ref={cerrar}
            type="button"
            aria-label="Cerrar asistente"
            title="Cerrar asistente"
            onClick={() => {
              setPreferencia(false);
              requestAnimationFrame(() => boton.current?.focus());
            }}
            className="rounded-lg p-2 hover:bg-[var(--lg-overlay-medium)] focus-visible:outline-2"
          >
            <IconX size={18} />
          </button>
        </header>
        <div className={disponible ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
          <AsistenteIA
            key={contexto}
            params={params}
            visible={abierto && disponible}
            habilitado={disponible}
          />
        </div>
        {!disponible && (
          <p
            role={error ? "alert" : "status"}
            className="p-5 text-sm text-[var(--lg-on-surface-variant)]"
          >
            {error
              ? "No se pudo cargar esta selección. Revisa los filtros o pulsa Actualizar."
              : "Actualizando la selección. El asistente estará disponible cuando termine de cargar."}
          </p>
        )}
      </aside>
    </>
  );
}
