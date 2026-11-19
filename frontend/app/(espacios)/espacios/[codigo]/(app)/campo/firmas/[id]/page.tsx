'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { CapturaFirmasPanel, type ContextoFirmas } from '../../components/CapturaFirmasPanel';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

export default function CapturaFirmasPage() {
  const params = useParams();
  const router = useRouter();
  const fichaId = typeof params.id === 'string' ? params.id : '';
  const [contexto, setContexto] = useState<ContextoFirmas['ficha'] | null>(null);

  const cargarMeta = useCallback(async () => {
    if (!fichaId) return;
    const data = await apiFetch<ContextoFirmas>(`/monitoreo/fichas/${fichaId}/firmas/contexto`);
    setContexto(data.ficha);
  }, [fichaId]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void cargarMeta();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [cargarMeta]);

  return (
    <div className="max-w-6xl mx-auto pb-10">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-xl font-bold text-[#0B2341] dark:text-white">
            Cierre de Ficha y Validación de Campo
          </h1>
          {contexto && (
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {contexto.proyectoCodigo ? `${contexto.proyectoCodigo} — ` : ''}
              {contexto.proyectoNombre}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-2 text-xs text-gray-500">
          {contexto && (
            <>
              <p>
                <span className="font-semibold">Agente:</span> {contexto.agenteNombre}
              </p>
              <p>
                <span className="font-semibold">Evaluado:</span> {contexto.evaluadoEtiqueta ?? contexto.nombreEvaluado}
              </p>
              <p>
                <span className="font-semibold">Fecha:</span> {contexto.fechaCampo} ·{' '}
                {contexto.horaInicio?.slice(0, 5)} – {contexto.horaFin?.slice(0, 5)}
              </p>
            </>
          )}
          <Link href={enEspacio("/campo")} className="text-blue-600 dark:text-cyan-400 hover:underline">
            Volver al registro de monitoreo
          </Link>
        </div>
      </div>

      {/* La ficha queda en Borradores salvo que el monitorista pulse "Enviar a
          Informes": en ese caso ya no es borrador y hay que llevarlo a Informes,
          o parecería que el envío no se aplicó. */}
      <CapturaFirmasPanel
        fichaId={fichaId}
        onGuardado={(destino) =>
          router.push(
            destino === 'informes' ? enEspacio('/informes') : enEspacio('/campo/seguimiento?vista=borradores'),
          )
        }
      />

      <div className="mt-8 rounded-xl border border-blue-100 bg-blue-50/80 dark:border-cyan-800/40 dark:bg-cyan-900/15 px-4 py-3 text-xs text-blue-900 dark:text-cyan-100/90">
        <p className="font-semibold mb-1">ℹ Nota operativa</p>
        <p>
          La captura digital reemplaza la firma física en papel. Las imágenes quedan vinculadas a
          esta ficha y al proyecto para trazabilidad ante auditorías del cliente.
        </p>
      </div>
    </div>
  );
}
