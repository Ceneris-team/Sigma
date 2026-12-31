'use client';

import { IconMoon, IconCalendar, IconAlertTriangle } from '@tabler/icons-react';
import type { SaldoDescanso } from '@/modules/personal/types';

interface SaldoDescansoCardProps {
  saldo: SaldoDescanso;
}

function formatFecha(iso: string): string {
  const [anio, mes, dia] = iso.split('-');
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${dia} ${meses[parseInt(mes, 10) - 1]} ${anio}`;
}

export default function SaldoDescansoCard({ saldo }: SaldoDescansoCardProps) {
  const { diasAcumulados, periodoProyectado, totalJornadas } = saldo;
  const tienePendiente = diasAcumulados > 0;

  return (
    <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-project-panel overflow-hidden">
      <div className="px-5 py-4 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center gap-2">
        <IconMoon size={16} className="text-sky-500" />
        <h3 className="text-[13px] font-semibold text-gray-700 dark:text-project-label">
          Saldo de Descanso por Régimen
        </h3>
        {tienePendiente && (
          <span className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-orange-100 text-orange-700 dark:bg-orange-950/50 dark:text-orange-400">
            <IconAlertTriangle size={9} />
            Descanso pendiente
          </span>
        )}
      </div>

      <div className="px-5 py-4 grid grid-cols-3 gap-4">
        <div>
          <p className="text-[10px] font-medium text-gray-400 dark:text-project-muted uppercase tracking-wide">
            Días acumulados
          </p>
          <p className="text-[26px] font-bold text-gray-800 dark:text-[#c5daea] leading-none mt-1">
            {diasAcumulados.toFixed(1)}
          </p>
          <p className="text-[10px] text-gray-400 dark:text-project-muted mt-0.5">días de descanso</p>
        </div>

        <div>
          <p className="text-[10px] font-medium text-gray-400 dark:text-project-muted uppercase tracking-wide">
            Jornadas registradas
          </p>
          <p className="text-[26px] font-bold text-gray-800 dark:text-[#c5daea] leading-none mt-1">
            {totalJornadas}
          </p>
          <p className="text-[10px] text-gray-400 dark:text-project-muted mt-0.5">días de campo</p>
        </div>

        <div>
          <p className="text-[10px] font-medium text-gray-400 dark:text-project-muted uppercase tracking-wide">
            Período proyectado
          </p>
          {periodoProyectado ? (
            <div className="mt-1">
              <div className="flex items-center gap-1 text-[12px] font-semibold text-sky-600 dark:text-sky-400">
                <IconCalendar size={11} />
                {formatFecha(periodoProyectado.fechaInicio)}
              </div>
              <div className="text-[10px] text-gray-400 dark:text-project-muted mt-0.5">
                hasta {formatFecha(periodoProyectado.fechaFin)}
              </div>
            </div>
          ) : (
            <p className="text-[12px] text-gray-400 dark:text-project-muted mt-1">Sin período proyectado</p>
          )}
        </div>
      </div>
    </div>
  );
}
