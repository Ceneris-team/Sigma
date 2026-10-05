'use client';

import Link from 'next/link';
import { IconArrowLeft, IconAlertTriangle } from '@tabler/icons-react';
import { RegistroInterrupcionTiempoReal } from '@/modules/ausencias/components/RegistroInterrupcionTiempoReal';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

export default function RegistroInterrupcionPage() {
  const { usuario } = useAuth();

  return (
    <div className="mx-auto max-w-[90rem] space-y-5 animate-hab-fade-in">
      <header className="rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 px-5 py-4 text-white shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link
              href={enEspacio("/emergencias/ausencias")}
              className="mb-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 transition-colors hover:text-white"
            >
              <IconArrowLeft size={14} />
              Volver a ausencias urgentes
            </Link>
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              SIGMA — Módulo de Emergencias
            </p>
            <h1 className="flex items-center gap-2 text-lg font-bold">
              <IconAlertTriangle size={20} className="text-red-400" />
              Registro de interrupción en tiempo real
            </h1>
            <p className="mt-1 text-[12px] text-slate-300">
              Enfermedad o emergencia personal con impacto operativo inmediato.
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

      <RegistroInterrupcionTiempoReal />
    </div>
  );
}
