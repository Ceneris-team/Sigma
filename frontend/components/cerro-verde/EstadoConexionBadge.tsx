'use client';

import { useEffect, useState } from 'react';
import { IconWifi, IconWifiOff } from '@tabler/icons-react';

/**
 * Indicador de conectividad para el flujo offline de Cerro Verde.
 *
 * Verde parpadeando cuando hay internet, naranja cuando no. Usa el evento
 * `online`/`offline` del navegador — con esto el monitorista sabe si al
 * guardar la ficha va a sincronizar o quedar pendiente en el dispositivo.
 */
export function EstadoConexionBadge() {
  // Arrancamos asumiendo online: en SSR `navigator` no existe y el primer
  // paint del cliente actualiza con el valor real vía useEffect.
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const actualizar = () => setOnline(typeof navigator === 'undefined' ? true : navigator.onLine);
    actualizar();
    window.addEventListener('online', actualizar);
    window.addEventListener('offline', actualizar);
    return () => {
      window.removeEventListener('online', actualizar);
      window.removeEventListener('offline', actualizar);
    };
  }, []);

  const color = online ? '#10b981' : '#f97316';
  const label = online ? 'En línea' : 'Sin conexión';
  const detalle = online
    ? 'Las fichas se sincronizarán al guardar.'
    : 'Las fichas se guardarán en el dispositivo hasta recuperar internet.';

  return (
    <span
      className="inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide"
      style={{
        borderColor: `${color}55`,
        background: `${color}18`,
        color,
      }}
      title={detalle}
      aria-label={`${label}. ${detalle}`}
    >
      <span className="relative flex h-2 w-2 items-center justify-center">
        {online && (
          <span
            className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
            style={{ background: color }}
          />
        )}
        <span
          className="relative inline-flex h-2 w-2 rounded-full"
          style={{ background: color }}
        />
      </span>
      {online ? <IconWifi size={13} /> : <IconWifiOff size={13} />}
      {label}
    </span>
  );
}
