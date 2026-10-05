'use client';

import { use, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { IconArrowLeft, IconEdit, IconLoader2, IconEye } from '@tabler/icons-react';
import { comercialService } from '@/modules/comercial/comercial.service';
import type { AgenteMonitoreo, AlcanceServicio } from '@/modules/comercial/types';
import type { ProyectoDetalle } from '@/modules/comercial/comercial.service';
import { AlcanceServicioVista } from '../components/AlcanceServicioVista';
import { AlcanceServicioForm } from '../components/AlcanceServicioForm';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

export default function ComercialProyectoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [proyecto, setProyecto] = useState<ProyectoDetalle | null>(null);
  const [alcance, setAlcance] = useState<AlcanceServicio | null>(null);
  const [agentes, setAgentes] = useState<AgenteMonitoreo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editando, setEditando] = useState(false);
  const [exito, setExito] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [p, a, ag] = await Promise.all([
        comercialService.obtenerProyecto(id),
        comercialService.obtenerAlcance(id),
        comercialService.listarAgentes(),
      ]);
      setProyecto(p);
      setAlcance(a);
      setAgentes(ag);
      setEditando(!a.definido);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al cargar el proyecto');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void cargar();
    }, 0);
    return () => window.clearTimeout(t);
  }, [cargar]);

  const handleGuardar = async (payload: Parameters<typeof comercialService.guardarAlcance>[1]) => {
    setSaving(true);
    setExito(false);
    setError(null);
    try {
      const actualizado = await comercialService.guardarAlcance(id, payload);
      setAlcance(actualizado);
      setEditando(false);
      setExito(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el alcance');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <p className="text-sm text-gray-500 flex items-center gap-2 py-16 justify-center">
        <IconLoader2 className="animate-spin" size={18} /> Cargando…
      </p>
    );
  }

  if (!proyecto || !alcance) {
    return (
      <div className="text-center py-16">
        <p className="text-red-600 text-sm">{error ?? 'Proyecto no encontrado'}</p>
        <Link href={enEspacio("/comercial")} className="text-sm text-[#185FA5] mt-4 inline-block">
          ← Volver a Comercial
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto pb-10">
      <Link
        href={enEspacio("/comercial")}
        className="inline-flex items-center gap-1 text-xs text-gray-500 hover:text-[#185FA5] mb-4"
      >
        <IconArrowLeft size={14} /> Comercial
      </Link>

      <div className="mb-6">
        <h1 className="text-xl font-bold text-[#0B2341] dark:text-white">
          {proyecto.codigo ? `${proyecto.codigo} — ` : ''}
          {proyecto.nombre}
        </h1>
        <p className="text-xs text-gray-500 mt-1">
          {proyecto.cliente.razonSocial} · {proyecto.sede.nombre}
          {proyecto.tipoServicio ? ` · ${proyecto.tipoServicio}` : ''}
        </p>
      </div>

      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-bold text-gray-700 dark:text-gray-300">
          Alcance del servicio
        </h2>
        {alcance.definido && (
          <button
            type="button"
            onClick={() => setEditando((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-lg border border-gray-200 dark:border-white/10 hover:bg-gray-50 dark:hover:bg-white/5"
          >
            {editando ? (
              <>
                <IconEye size={14} /> Ver resumen
              </>
            ) : (
              <>
                <IconEdit size={14} /> Editar alcance
              </>
            )}
          </button>
        )}
      </div>

      {exito && (
        <div className="mb-4 rounded-lg bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-700/40 px-4 py-2 text-sm text-green-700 dark:text-green-400">
          Alcance guardado correctamente.
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 px-4 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {!alcance.definido && (
        <div className="mb-4">
          <AlcanceServicioVista alcance={alcance} />
        </div>
      )}

      {editando ? (
        <div className="rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] p-5">
          <AlcanceServicioForm
            agentes={agentes}
            alcance={alcance}
            saving={saving}
            onGuardar={handleGuardar}
          />
        </div>
      ) : (
        alcance.definido && <AlcanceServicioVista alcance={alcance} />
      )}

      <p className="text-[10px] text-gray-400 mt-6">
        El alcance registrado es la referencia contractual para validar ejecución en campo e informes
        finales. Los puntos totales del proyecto se sincronizan con metas de monitoreo.
      </p>
    </div>
  );
}
