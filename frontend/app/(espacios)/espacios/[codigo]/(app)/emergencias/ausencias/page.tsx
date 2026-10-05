'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { IconAlertTriangle, IconArrowRight } from '@tabler/icons-react';
import { ausenciasService } from '@/modules/ausencias/ausencias.service';
import { PanelControlAusenciasHu10 } from '@/modules/ausencias/components/PanelControlAusenciasHu10';
import { TablaRegistroRecienteHu10 } from '@/modules/ausencias/components/TablaRegistroRecienteHu10';
import type {
  ControlAusenciasHu10,
  RegistroAusenciaHu10Item,
} from '@/modules/ausencias/ausencias.types';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

export default function AusenciasUrgentesPage() {
  const { usuario } = useAuth();
  const [controlHu10, setControlHu10] = useState<ControlAusenciasHu10 | null>(null);
  const [registroHu10, setRegistroHu10] = useState<RegistroAusenciaHu10Item[]>([]);
  const [loadingHu10, setLoadingHu10] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [panel, registro] = await Promise.all([
          ausenciasService.getControlPanelHu10(),
          ausenciasService.getRegistroRecienteHu10(),
        ]);
        if (!cancelled) {
          setControlHu10(panel);
          setRegistroHu10(registro);
        }
      } catch {
        /* panel HU-10 opcional si falla la API */
      } finally {
        if (!cancelled) setLoadingHu10(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto max-w-[90rem] space-y-5 animate-hab-fade-in">
      <header className="rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 px-5 py-4 text-white shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              SIGMA — Módulo de Emergencias
            </p>
            <h1 className="text-lg font-bold">Gestión de Ausencias por Salud</h1>
            <p className="mt-1 text-[12px] text-slate-300">
              Panel de control y registro reciente de ausencias en campo.
            </p>
          </div>
          <div className="text-right text-[12px]">
            <p className="text-slate-300" suppressHydrationWarning>
              {usuario
                ? `${usuario.nombres} ${usuario.apellidos}`
                : 'Cargando sesión…'}
            </p>
          </div>
        </div>
      </header>

      <Link
        href={enEspacio("/emergencias/ausencias/registro")}
        className="group flex items-center justify-between gap-4 rounded-2xl border border-red-200/80 bg-gradient-to-r from-red-50 to-white p-5 shadow-sm transition-all hover:border-red-300 hover:shadow-md dark:border-red-900/40 dark:from-red-950/30 dark:to-[#0e1c2f] dark:hover:border-red-800/60"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-400">
            <IconAlertTriangle size={20} />
          </div>
          <div>
            <h2 className="text-[15px] font-semibold text-slate-800 dark:text-[#8ab4cc]">
              Registro de interrupción en tiempo real
            </h2>
            <p className="mt-0.5 text-[12px] text-slate-500 dark:text-[#5a7a94]">
              Registrar enfermedad o emergencia personal con impacto operativo, evidencia y
              notificación de flujo crítico.
            </p>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-1 text-[12px] font-semibold text-red-600 transition-transform group-hover:translate-x-0.5 dark:text-red-400">
          Ir al registro
          <IconArrowRight size={16} />
        </span>
      </Link>

      <div className="space-y-4">
        <PanelControlAusenciasHu10 data={controlHu10} loading={loadingHu10} />
        <TablaRegistroRecienteHu10 filas={registroHu10} loading={loadingHu10} />
      </div>
    </div>
  );
}
