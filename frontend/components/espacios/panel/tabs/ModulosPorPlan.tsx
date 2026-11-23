'use client';

import { useEffect, useState } from 'react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { invalidarEspacioActivo } from '@/modules/espacios/useEspacioActivo';
import type { ModuloCatalogo } from '@/modules/espacios/types';
import { GlassCard } from '../../ui/GlassCard';
import { GlassButton } from '../../ui/GlassButton';

interface Politica {
  tenantId: string;
  planActual: string;
  planes: { plan: string; permitidos: string[] | null }[];
  efectivos: string[];
}

export function ModulosPorPlan({ codigo, catalogo }: { codigo: string; catalogo: ModuloCatalogo[] }) {
  const { usuario } = useAuth();
  const owner = usuario?.rol?.nombre === 'owner';
  const [politica, setPolitica] = useState<Politica | null>(null);
  const [plan, setPlan] = useState('');
  const [edicion, setEdicion] = useState<string[] | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ruta = '/configuracion-espacio/' + encodeURIComponent(codigo) + '/politica-modulos';

  useEffect(() => {
    if (!owner) return;
    let vigente = true;
    apiFetch<Politica>(ruta).then((p) => {
      if (!vigente) return;
      setPolitica(p); setPlan(p.planActual); setEdicion(null); setError(null);
    }).catch((e) => { if (vigente) setError(getErrorMessage(e, 'No se pudo cargar el contrato de módulos.')); });
    return () => { vigente = false; };
  }, [owner, ruta]);

  if (!owner) return null;
  const regla = politica?.planes.find((p) => p.plan === plan);
  const elegidos = new Set(edicion ?? regla?.permitidos ?? catalogo.map((m) => m.clave));
  const guardar = async () => {
    setGuardando(true); setError(null); setMensaje(null);
    try {
      const permitidos = catalogo.filter((m) => m.esCore || elegidos.has(m.clave)).map((m) => m.clave);
      const p = await apiFetch<Politica>(ruta, { method: 'PUT', body: JSON.stringify({ plan, permitidos }) });
      setPolitica(p); setEdicion(null);
      // Puede haber varios espacios del mismo tenant: refrescar todas las vistas abiertas de esta pestaña.
      await invalidarEspacioActivo();
      setMensaje('Contrato guardado. Se aplica sin desplegar.');
    } catch (e) { setError(getErrorMessage(e, 'No se pudo guardar el contrato de módulos.')); }
    finally { setGuardando(false); }
  };

  return (
    <GlassCard>
      <h3 className="mb-3 text-lg font-medium">Módulos por tenant y plan</h3>
      <p className="mb-3 text-sm text-[var(--lg-on-surface-variant)]">
        El contrato limita todos los espacios de esta organización. Los módulos de cada espacio
        siguen necesitando estar encendidos y permitidos para el rol.
      </p>
      {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}
      {politica ? <>
        <label className="mb-3 block text-sm">Plan que se configura (contratado: {politica.planActual})
          <select className="ml-2 rounded border p-2 bg-[var(--lg-surface)]" value={plan} disabled={guardando}
            onChange={(e) => { setPlan(e.target.value); setEdicion(null); setMensaje(null); }}>
            {politica.planes.map((p) => <option key={p.plan} value={p.plan}>{p.plan}</option>)}
          </select>
        </label>
        {regla?.permitidos === null && <p className="mb-3 text-sm">
          Este tenant conserva la configuración anterior. Al guardar se fija una lista explícita para este plan.
        </p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {catalogo.map((m) => <label key={m.clave} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={m.esCore || elegidos.has(m.clave)} disabled={m.esCore || guardando}
              onChange={(e) => {
                const nuevos = new Set(elegidos);
                if (e.target.checked) nuevos.add(m.clave); else nuevos.delete(m.clave);
                setEdicion([...nuevos]); setMensaje(null);
              }} />
            {m.etiqueta}{m.esCore ? ' (base)' : ''}
          </label>)}
        </div>
        <p className="my-3 text-xs text-[var(--lg-on-surface-variant)]">
          Cambiar esta lista no cambia el plan contratado. Las dependencias se validan al guardar.
        </p>
        <GlassButton onClick={guardar} disabled={guardando || !catalogo.length}>
          {guardando ? 'Guardando…' : 'Guardar módulos del plan'}
        </GlassButton>
        {mensaje && <p role="status" className="mt-2 text-sm">{mensaje}</p>}
      </> : !error && <p role="status">Cargando contrato…</p>}
    </GlassCard>
  );
}

