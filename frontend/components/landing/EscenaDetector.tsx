"use client";
import { useEffect, useRef } from "react";
import styles from "./landing.module.css";

/**
 * Fondo 3D de la landing. three.js se descarga aparte, después de pintar el
 * texto; si falla o no hay WebGL, la página queda completa sobre fondo liso.
 */
export function EscenaDetector() {
  const lienzo = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = lienzo.current;
    const escenario = canvas?.closest<HTMLElement>("[data-escenario]");
    if (!canvas || !escenario) return;
    const oculto = matchMedia("(max-height: 460px)");
    const reducido = matchMedia("(prefers-reduced-motion: reduce)");
    let desmontar: (() => void) | undefined;
    let version = 0;

    const sincronizar = () => {
      const turno = ++version;
      desmontar?.();
      desmontar = undefined;
      delete canvas.dataset.lista;
      escenario.toggleAttribute(
        "data-compacto",
        oculto.matches || reducido.matches,
      );
      escenario.toggleAttribute("data-sin-arte", oculto.matches);
      if (oculto.matches) return;
      if (!canvas.getContext("webgl2", { antialias: true, alpha: true })) {
        escenario.toggleAttribute("data-compacto", true);
        escenario.toggleAttribute("data-sin-arte", true);
        return;
      }

      void Promise.all([import("./escena-detector"), document.fonts.ready])
        .then(([{ montarEscena }]) => {
          if (turno !== version) return;
          desmontar = montarEscena(
            canvas,
            escenario,
            getComputedStyle(canvas).fontFamily,
          );
          canvas.dataset.lista = "true";
        })
        .catch(() => {
          if (turno !== version) return;
          escenario.toggleAttribute("data-compacto", true);
          escenario.toggleAttribute("data-sin-arte", true);
        });
    };
    sincronizar();
    oculto.addEventListener("change", sincronizar);
    reducido.addEventListener("change", sincronizar);
    return () => {
      version++;
      oculto.removeEventListener("change", sincronizar);
      reducido.removeEventListener("change", sincronizar);
      desmontar?.();
      delete canvas.dataset.lista;
    };
  }, []);

  return (
    <div className={styles.fondo} aria-hidden="true">
      <canvas ref={lienzo} className={styles.lienzo} />
    </div>
  );
}
