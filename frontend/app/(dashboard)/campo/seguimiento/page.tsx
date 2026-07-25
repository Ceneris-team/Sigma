'use client';

import { useEffect, useState } from 'react';
import {
  IconClipboardList,
  IconClipboardX,
  IconRadar2,
} from '@tabler/icons-react';
import { CampoInformesTabs } from '@/components/campo/CampoInformesTabs';
import { authService } from '@/modules/auth/services/auth.service';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { BorradoresPanel } from './BorradoresPanel';
import { ObservadasPanel } from './ObservadasPanel';

/**
 * Módulo "Seguimiento de campo": unifica en una sola pantalla las dos bandejas
 * que comparten estructura (grid de monitoristas → drill-down de fichas):
 *
 *  - **Borradores**: fichas que el monitorista aún no envía a Informes.
 *  - **Observadas**: fichas que el líder devolvió con observaciones.
 *
 * Ambas vistas viven en `?vista=` para que el enlace sea compartible y para que
 * las rutas antiguas (`/campo/borradores`, `/campo/observadas`) puedan redirigir
 * a la pestaña correspondiente.
 */
type Vista = 'borradores' | 'observadas';

const VISTAS: { key: Vista; label: string; icon: typeof IconClipboardList }[] = [
  { key: 'borradores', label: 'Borradores', icon: IconClipboardList },
  { key: 'observadas', label: 'Observadas', icon: IconClipboardX },
];

function esVista(valor: string | null): valor is Vista {
  return valor === 'borradores' || valor === 'observadas';
}

export default function SeguimientoCampoPage() {
  const { usuario } = useAuth();
  const nombreUsuario = usuario
    ? `${usuario.nombres ?? ''} ${usuario.apellidos ?? ''}`.trim()
    : '';

  // esLider y la vista inicial dependen de datos del navegador (permisos en
  // localStorage, query string): se resuelven tras montar para no provocar
  // hydration mismatch.
  const [esLider, setEsLider] = useState<boolean | null>(null);
  const [vista, setVista] = useState<Vista | null>(null);

  useEffect(() => {
    const enUrl = new URLSearchParams(window.location.search).get('vista');
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEsLider(authService.tienePermiso('campo', 'fichas_revisar'));
    setVista(esVista(enUrl) ? enUrl : 'borradores');
  }, []);

  const cambiarVista = (siguiente: Vista) => {
    setVista(siguiente);
    // Reflejar la pestaña en la URL sin recargar ni ensuciar el historial.
    const params = new URLSearchParams(window.location.search);
    params.set('vista', siguiente);
    window.history.replaceState(null, '', `${window.location.pathname}?${params}`);
  };

  const copy = esLider
    ? {
        titulo: 'Seguimiento por monitorista',
        subtitulo:
          'Panorama del equipo antes de Informes: borradores en curso y fichas devueltas con observaciones.',
      }
    : {
        titulo: nombreUsuario ? `${nombreUsuario} — Mi seguimiento` : 'Mi seguimiento',
        subtitulo:
          'Tus borradores por completar y las fichas que el líder te devolvió para corregir y reenviar.',
      };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-5">
      <CampoInformesTabs />

      {/* Cabecera del módulo */}
      {esLider === null ? null : (
        <div className="flex items-start gap-3.5 animate-fade-in">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#185FA5]/15 to-[#185FA5]/5 border border-[#185FA5]/30 text-[#185FA5] dark:text-[#5a9fd4] shadow-sm">
            <IconRadar2 size={24} stroke={1.8} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#0B2341] dark:text-white leading-tight">
              {copy.titulo}
            </h1>
            <p className="text-[12.5px] text-gray-500 dark:text-[#7a9ab5] mt-0.5">
              {copy.subtitulo}
            </p>
          </div>
        </div>
      )}

      {/* Selector de vista: Borradores | Observadas */}
      {vista !== null && (
        <div className="inline-flex w-full sm:w-auto items-center gap-1 rounded-xl bg-slate-100 dark:bg-black/25 p-1 animate-fade-in">
          {VISTAS.map(({ key, label, icon: Icon }) => {
            const activa = vista === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => cambiarVista(key)}
                aria-current={activa ? 'page' : undefined}
                className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-[12.5px] font-semibold transition-all duration-200 ${
                  activa
                    ? 'bg-white dark:bg-[#16283d] text-[#185FA5] dark:text-[#5a9fd4] shadow-sm'
                    : 'text-gray-500 dark:text-[#7a9ab5] hover:text-gray-700 dark:hover:text-white'
                }`}
              >
                <Icon size={15} />
                {label}
              </button>
            );
          })}
        </div>
      )}

      {/* Panel activo. La `key` fuerza el remontaje al cambiar de vista para que
          cada panel arranque limpio (búsqueda, drill-down y su propia carga). */}
      {esLider !== null && vista !== null && (
        <div key={vista} className="animate-slide-up-fade">
          {vista === 'borradores' ? (
            <BorradoresPanel esLider={esLider} />
          ) : (
            <ObservadasPanel esLider={esLider} />
          )}
        </div>
      )}
    </div>
  );
}
