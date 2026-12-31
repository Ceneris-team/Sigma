'use client';

import { useEffect, useState } from 'react';
import { GlassCard } from '@/components/espacios/ui/GlassCard';
import { getErrorMessage } from '@/lib/api';
import { useCodigoEspacio } from '@/modules/espacios/useRutaEspacio';
import {
  alertas, alternar, canales, consultarPreferencias, eventos, guardarPreferencia,
  opcionesCanal, type Canal, type Evento, type Preferencias,
} from '@/modules/notificaciones/api';

function PreferenciasNotificaciones() {
  const [preferencias, setPreferencias] = useState<Preferencias>();
  const [guardando, setGuardando] = useState<Evento>();
  const [aviso, setAviso] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let vigente = true;
    consultarPreferencias()
      .then((resultado) => { if (vigente) setPreferencias(resultado); })
      .catch((err: unknown) => { if (vigente) setError(getErrorMessage(err, 'No se pudieron cargar tus preferencias.')); });
    return () => { vigente = false; };
  }, []);

  async function cambiar(evento: Evento, canal: Canal) {
    if (!preferencias || guardando) return;
    setGuardando(evento);
    setAviso('');
    setError('');
    try {
      const resultado = await guardarPreferencia(evento, alternar(preferencias[evento], canal));
      setPreferencias({ ...preferencias, [evento]: resultado.canales });
      setAviso('Preferencia guardada.');
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudo guardar tu preferencia.'));
    } finally {
      setGuardando(undefined);
    }
  }

  return (
    <section className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Mis notificaciones</h1>
      <GlassCard>
        <p className="text-sm text-[var(--lg-on-surface-variant)]">
          Elige por qué canales quieres recibir las alertas que tu organización te asigna.
        </p>
        {!preferencias && !error && <p className="mt-4 text-sm" role="status">Cargando preferencias…</p>}
        {preferencias && (
          <div className="mt-4 divide-y divide-[var(--lg-overlay-border)]">
            {eventos.map((evento) => (
              <div key={evento} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <h2 className="text-sm font-semibold">{alertas[evento]}</h2>
                <div className="flex flex-wrap gap-4" role="group" aria-label={alertas[evento]}>
                  {opcionesCanal.map((canal) => (
                    <label key={canal} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" className="accent-project" checked={preferencias[evento].includes(canal)}
                        disabled={!!guardando} onChange={() => void cambiar(evento, canal)} />
                      {canales[canal]}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        {error && <p className="mt-3 text-sm text-red-500" role="alert">{error}</p>}
        {aviso && <p className="mt-3 text-sm" role="status">{aviso}</p>}
      </GlassCard>
    </section>
  );
}

export default function PreferenciasPage() {
  const codigo = useCodigoEspacio();
  return <PreferenciasNotificaciones key={codigo} />;
}
