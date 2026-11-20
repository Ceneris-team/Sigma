'use client';

import { useEffect, useState } from 'react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_OWNER } from '@/modules/auth/roles.generated';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { invalidarEspacioActivo } from '@/modules/espacios/useEspacioActivo';
import { GlassButton } from '../../ui/GlassButton';
import { GlassCard } from '../../ui/GlassCard';
import { UsoYPrecioGases } from './UsoYPrecioGases';

interface EstadoGases {
  incluidoEnPlan: boolean;
  contratadoEn: string | null;
  pruebaHasta: string | null;
  pruebaVigente: boolean;
  canceladoEn: string | null;
}

export function ComplementoGasesCard() {
  const { usuario } = useAuth();
  const { espacio, recargar } = useEspacioContext();
  const esOwner = usuario?.rol?.nombre === ROL_OWNER;
  const ruta = `/configuracion-espacio/${encodeURIComponent(espacio.codigo)}/complementos/gases`;
  const [estado, setEstado] = useState<EstadoGases>();
  const [dias, setDias] = useState(14);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!esOwner) return;
    let vigente = true;
    apiFetch<EstadoGases>(ruta)
      .then((datos) => { if (vigente) setEstado(datos); })
      .catch((err: unknown) => {
        if (vigente) setError(getErrorMessage(err, 'No se pudo consultar el complemento.'));
      });
    return () => { vigente = false; };
  }, [esOwner, ruta]);

  if (!esOwner) return null;

  async function guardar(operacion: 'contratar' | 'prueba' | 'cancelar') {
    setGuardando(true);
    setError('');
    try {
      await apiFetch(`${ruta}/${operacion}`, {
        method: 'POST',
        body: operacion === 'prueba' ? { dias } : undefined,
      });
      await invalidarEspacioActivo(espacio.codigo);
      await recargar();
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo guardar el complemento.'));
    } finally {
      setGuardando(false);
    }
  }

  const prueba = estado?.pruebaHasta
    ? new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(estado.pruebaHasta),
      )
    : null;
  const estadoActual = estado?.incluidoEnPlan ? 'Incluido en el plan'
    : estado?.canceladoEn ? 'Complemento cancelado · solo lectura'
    : estado?.contratadoEn ? 'Complemento contratado'
    : estado?.pruebaVigente ? `Prueba hasta el ${prueba}`
    : prueba ? `Prueba vencida el ${prueba}`
    : 'Disponible para contratar o probar';

  return (
    <GlassCard>
      <h3 className="text-lg font-medium text-[var(--lg-on-surface)]">Complemento de análisis de gases</h3>
      {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
      {estado ? (
        <>
          <p className="mt-2 text-sm text-[var(--lg-on-surface-variant)]">{estadoActual}</p>
          {!estado.incluidoEnPlan && (!estado.contratadoEn || estado.canceladoEn) && (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              {!estado.pruebaHasta && !estado.canceladoEn && (
                <>
                  <label className="grid gap-1 text-sm">
                    Duración de la prueba
                    <select
                      className="rounded-lg bg-[var(--lg-surface-container-high)] px-3 py-2"
                      value={dias}
                      onChange={(event) => setDias(Number(event.target.value))}
                      disabled={guardando}
                    >
                      <option value={14}>14 días</option>
                      <option value={30}>30 días</option>
                    </select>
                  </label>
                  <GlassButton type="button" variant="ghost" disabled={guardando} onClick={() => void guardar('prueba')}>
                    Iniciar prueba
                  </GlassButton>
                </>
              )}
              <GlassButton type="button" disabled={guardando} onClick={() => void guardar('contratar')}>
                Registrar contratación
              </GlassButton>
            </div>
          )}
          {!estado.canceladoEn && (estado.contratadoEn || estado.pruebaVigente) && (
            <GlassButton
              className="mt-4"
              type="button"
              variant="danger"
              disabled={guardando}
              onClick={() => {
                const mensaje = estado.incluidoEnPlan
                  ? 'Se cancelará el complemento de este espacio. El acceso seguirá disponible por el plan.'
                  : 'El análisis de gases pasará a solo lectura. Se conservarán los datos para consulta y descarga.';
                if (window.confirm(mensaje)) void guardar('cancelar');
              }}
            >
              {estado.contratadoEn ? 'Cancelar complemento' : 'Cancelar prueba'}
            </GlassButton>
          )}
        </>
      ) : !error && <p role="status" className="mt-2 text-sm">Cargando estado del complemento…</p>}
      <UsoYPrecioGases codigo={espacio.codigo} />
    </GlassCard>
  );
}
