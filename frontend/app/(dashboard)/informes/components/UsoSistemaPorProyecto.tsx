'use client';

import { useEffect, useState } from 'react';
import { IconBuilding, IconLoader2, IconUsersGroup } from '@tabler/icons-react';
import { informesService } from '@/modules/informes/informes.service';
import type { UsoProyecto } from '@/modules/informes/informes.types';

function getErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Error inesperado';
}

function colorPorPorcentaje(pct: number): string {
  if (pct >= 80) return 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30';
  if (pct >= 30) return 'text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30';
  return 'text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/30';
}

function colorBarra(pct: number): string {
  if (pct >= 80) return 'bg-emerald-500';
  if (pct >= 30) return 'bg-amber-500';
  return 'bg-red-500';
}

export default function UsoSistemaPorProyecto() {
  const [data, setData] = useState<UsoProyecto[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;
    informesService
      .obtenerUsoPorProyecto()
      .then((res) => {
        if (!cancelado) setData(res);
      })
      .catch((e) => {
        if (!cancelado) setError(getErrorMessage(e));
      })
      .finally(() => {
        if (!cancelado) setLoading(false);
      });
    return () => {
      cancelado = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="rounded-xl border border-[#185FA5]/25 dark:border-[#185FA5]/35 bg-[#185FA5]/[0.04] dark:bg-[#185FA5]/10 px-4 py-10 flex items-center justify-center gap-2 text-gray-400 dark:text-[#5b7a8e] text-[12px]">
        <IconLoader2 size={16} className="animate-spin" />
        Cargando uso del sistema por proyecto...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/20 px-4 py-4 text-[12px] text-red-700 dark:text-red-400">
        {error}
      </div>
    );
  }

  if (!data || data.length === 0) return null;

  return (
    <div className="rounded-xl border border-[#185FA5]/25 dark:border-[#185FA5]/35 bg-[#185FA5]/[0.04] dark:bg-[#185FA5]/10 px-4 py-4 space-y-4">
      <div className="flex items-center gap-2">
        <IconUsersGroup size={18} className="text-[#185FA5] dark:text-[#5a9fd4]" />
        <div>
          <p className="text-[12.5px] font-semibold text-[#0B2341] dark:text-[#8ab4cc]">
            Uso del sistema por proyecto
          </p>
          <p className="text-[11px] text-gray-500 dark:text-[#5b7a8e]">
            Agentes de higiene con al menos una ficha registrada — mide qué proyectos están usando la plataforma.
          </p>
        </div>
      </div>

      <div className="rounded-lg border border-gray-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] overflow-hidden">
        <div className="grid grid-cols-[1fr_110px_90px_110px] gap-2 px-4 py-2.5 bg-gray-50 dark:bg-white/[0.02] border-b border-black/[0.06] dark:border-white/[0.06]">
          {['Proyecto', 'Agentes usados', 'Fichas', '% Adopción'].map((h) => (
            <span
              key={h}
              className="text-[10.5px] font-semibold text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide"
            >
              {h}
            </span>
          ))}
        </div>

        <div className="divide-y divide-black/[0.04] dark:divide-white/[0.04]">
          {data.map((p) => (
            <div
              key={p.proyectoId}
              className="grid grid-cols-[1fr_110px_90px_110px] gap-2 px-4 py-3 items-center"
            >
              <div className="flex items-center gap-2 min-w-0">
                <IconBuilding size={14} className="text-gray-400 dark:text-[#5b7a8e] shrink-0" />
                <span className="text-[12.5px] font-medium text-gray-800 dark:text-[#8ab4cc] truncate">
                  {p.proyectoCodigo ? `${p.proyectoCodigo} - ${p.proyectoNombre}` : p.proyectoNombre}
                </span>
              </div>

              <span className="text-[12px] text-gray-600 dark:text-[#7a9ab5]">
                {p.agentesUsados} de {p.totalAgentes}
              </span>

              <span className="text-[12px] text-gray-600 dark:text-[#7a9ab5]">{p.fichasTotales}</span>

              <div className="flex items-center gap-2">
                <div className="flex-1 h-1.5 rounded-full bg-gray-100 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${colorBarra(p.porcentajeUso)}`}
                    style={{ width: `${p.porcentajeUso}%` }}
                  />
                </div>
                <span
                  className={`text-[10.5px] font-semibold px-1.5 py-0.5 rounded ${colorPorPorcentaje(p.porcentajeUso)}`}
                >
                  {p.porcentajeUso}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
