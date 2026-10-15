"use client";

import { useSyncExternalStore } from "react";
import { authService } from "@/modules/auth/services/auth.service";

const sinSuscripcion = () => () => {};

/** El servidor no tiene la sesión que el navegador guarda en localStorage. */
export function usePuedeConfigurarGases() {
  return useSyncExternalStore(
    sinSuscripcion,
    () => authService.tienePermiso("campo", "gases_configurar"),
    () => false,
  );
}
