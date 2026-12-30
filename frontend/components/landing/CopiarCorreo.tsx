"use client";

import { IconCheck, IconCopy } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import styles from "./landing.module.css";

export function CopiarCorreo({ correo }: { correo: string }) {
  const [estado, setEstado] = useState("Copiar correo");

  useEffect(() => {
    if (estado === "Copiar correo") return;
    const timer = window.setTimeout(() => setEstado("Copiar correo"), 3500);
    return () => window.clearTimeout(timer);
  }, [estado]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(correo);
      setEstado("Correo copiado");
    } catch {
      setEstado("Selecciona y copia el correo");
    }
  }

  const Icono = estado === "Correo copiado" ? IconCheck : IconCopy;
  return (
    <button type="button" className={styles.copiar} onClick={copiar}>
      <Icono size={19} aria-hidden />
      <span aria-live="polite">{estado}</span>
    </button>
  );
}
