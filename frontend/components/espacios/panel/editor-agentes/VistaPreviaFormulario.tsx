"use client";
import { useState } from "react";
import type { FormularioEsquema } from "@/modules/espacios/editor-agentes";
import type { ValoresFicha } from "@/modules/campo/ficha-dinamica";
import { RenderizadorFicha } from "@/components/campo/RenderizadorFicha";

/**
 * HU-28: vista previa del formulario tal como lo vería quien llena la ficha.
 * Se puede escribir para probarlo; no guarda nada.
 *
 * HT-43: usa el mismo renderizador que la ficha de campo (/campo/ficha), así
 * que la vista previa ya no es una copia que pueda desviarse de la captura.
 */
export function VistaPreviaFormulario({
  formulario,
  nombre,
}: {
  formulario: FormularioEsquema;
  nombre: string;
}) {
  const [valores, setValores] = useState<ValoresFicha>({});
  // No es un <form>: vive dentro del formulario del editor. Sus controles no
  // llevan `required` ni `name` (no deben bloquear ni enviar la publicación) y
  // Enter no envía nada.
  return (
    <div
      role="form"
      aria-label={`Vista previa de ${nombre}`}
      className="space-y-4"
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT")
          e.preventDefault();
      }}
    >
      <p className="text-xs text-[var(--lg-on-surface-variant)]">
        Así se verá la ficha. Puedes escribir para probarla; no se guarda.
      </p>
      <RenderizadorFicha
        formulario={formulario}
        valores={valores}
        onCambiar={(clave, v) => setValores((prev) => ({ ...prev, [clave]: v }))}
        idPrefijo="vp"
        estilo="panel"
      />
    </div>
  );
}
