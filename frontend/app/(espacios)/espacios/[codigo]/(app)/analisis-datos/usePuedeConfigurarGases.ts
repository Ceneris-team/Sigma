"use client";

import { useEffect, useState } from "react";
import { authService, PERMISOS_ACTUALIZADOS } from "@/modules/auth/services/auth.service";

/** El servidor no tiene la sesión que el navegador guarda en localStorage. */
export function usePuedeConfigurarGases() {
  const [puede, setPuede] = useState(false);
  useEffect(() => {
    let activo = true;
    const actualizar = () => {
      if (activo) setPuede(authService.tienePermiso("campo", "gases_configurar"));
    };
    queueMicrotask(actualizar);
    window.addEventListener(PERMISOS_ACTUALIZADOS, actualizar);
    window.addEventListener("storage", actualizar);
    return () => {
      activo = false;
      window.removeEventListener(PERMISOS_ACTUALIZADOS, actualizar);
      window.removeEventListener("storage", actualizar);
    };
  }, []);
  return puede;
}
