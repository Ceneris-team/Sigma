'use client';

import { useState } from 'react';
import { getErrorMessage } from '@/lib/api';
import { crearSubproyectoEspacio } from '@/modules/espacios/api';
import { useEspacioContext } from '@/modules/espacios/EspacioContext';
import { useSubproyectosEspacio } from '@/modules/espacios/hooks';
import { GlassButton } from '../../ui/GlassButton';
import { GlassCard } from '../../ui/GlassCard';
import { GlassField, GlassInput } from '../../ui/GlassInput';

const FORM_VACIO = { nombre: '', sedeNombre: '', fechaInicio: '', fechaFin: '' };

/** Ejemplo del código que tendrá el próximo subproyecto, a partir de la plantilla del programa. */
function ejemploCodigo(formato: string | undefined, codigoPrograma: string): string {
  return (formato ?? '{CODIGO}-{####}')
    .replace(/\{CODIGO\}/g, codigoPrograma)
    .replace(/\{(#+)\}/, (_, n: string) => '0'.repeat(n.length - 1) + '1');
}

const ESTADO_LABEL: Record<string, string> = {
  en_planificacion: 'En planificación',
  activo: 'Activo',
  reprogramado: 'Reprogramado',
  completado: 'Completado',
  cerrado: 'Cerrado',
};

export function SubproyectosTab() {
  const { espacio } = useEspacioContext();
  const codigoPrograma = espacio.programaCodigo ?? espacio.id;
  const {
    subproyectos,
    loading: cargandoSubproyectos,
    recargar,
  } = useSubproyectosEspacio(codigoPrograma);
  const [form, setForm] = useState(FORM_VACIO);
  const [creando, setCreando] = useState(false);
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setCreando(true);
    setMensaje(null);
    try {
      const nuevo = await crearSubproyectoEspacio(codigoPrograma, form);
      setForm(FORM_VACIO);
      setMensaje({ tipo: 'ok', texto: `Subproyecto creado con el código ${nuevo.codigo}.` });
      await recargar();
    } catch (err) {
      setMensaje({ tipo: 'error', texto: getErrorMessage(err, 'No se pudo crear el subproyecto.') });
    } finally {
      setCreando(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-6 md:px-10">
      <header className="mb-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--lg-primary)] mb-1 tracking-widest uppercase">
            {espacio.nombre}
          </p>
          <h2 className="text-4xl font-bold text-[var(--lg-on-surface)] neon-text-glow leading-none">
            Subproyectos
          </h2>
        </div>
        <p className="text-sm text-[var(--lg-on-surface-variant)]">
          {!cargandoSubproyectos && `${subproyectos.length} subproyecto${subproyectos.length !== 1 ? 's' : ''}`}
        </p>
      </header>

      <GlassCard className="mb-8">
        <form className="grid gap-4 md:grid-cols-2" onSubmit={crear}>
          <div className="md:col-span-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-base font-semibold text-[var(--lg-on-surface)]">Nuevo subproyecto</h3>
            <p className="text-xs text-[var(--lg-on-surface-variant)]">
              El código lo asigna el sistema con la plantilla del programa (
              <span className="font-mono">{espacio.formatoCodigoProyecto ?? '{CODIGO}-{####}'}</span>), p. ej.{' '}
              <span className="font-mono text-[var(--lg-primary)]">
                {ejemploCodigo(espacio.formatoCodigoProyecto, codigoPrograma)}
              </span>
              .
            </p>
          </div>
          <GlassField label="Nombre">
            <GlassInput
              value={form.nombre}
              onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
              required
            />
          </GlassField>
          <GlassField label="Sede">
            <GlassInput
              value={form.sedeNombre}
              onChange={(e) => setForm((f) => ({ ...f, sedeNombre: e.target.value }))}
              placeholder="Se crea si no existe"
              required
            />
          </GlassField>
          <GlassField label="Inicio">
            <GlassInput
              type="date"
              value={form.fechaInicio}
              onChange={(e) => setForm((f) => ({ ...f, fechaInicio: e.target.value }))}
              required
            />
          </GlassField>
          <GlassField label="Fin">
            <GlassInput
              type="date"
              value={form.fechaFin}
              onChange={(e) => setForm((f) => ({ ...f, fechaFin: e.target.value }))}
              required
            />
          </GlassField>
          <div className="md:col-span-2 flex flex-wrap items-center gap-4">
            <GlassButton type="submit" disabled={creando}>
              {creando ? 'Creando…' : 'Crear subproyecto'}
            </GlassButton>
            {mensaje && (
              <p
                role="status"
                className={`text-sm ${mensaje.tipo === 'error' ? 'text-[var(--lg-error,#ffb4ab)]' : 'text-emerald-400'}`}
              >
                {mensaje.texto}
              </p>
            )}
          </div>
        </form>
      </GlassCard>

      <GlassCard className="!p-0 overflow-hidden">
        <div className="px-8 pt-7 pb-5 border-b border-white/10">
          <h3 className="text-base font-semibold text-[var(--lg-on-surface)]">
            Listado de Subproyectos
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-[var(--lg-on-surface-variant)] bg-white/[0.03]">
                <th className="px-8 py-4 font-semibold">Nombre</th>
                <th className="px-6 py-4 font-semibold whitespace-nowrap">Código</th>
                <th className="px-6 py-4 font-semibold">Sede</th>
                <th className="px-6 py-4 font-semibold whitespace-nowrap">Inicio</th>
                <th className="px-8 py-4 font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {cargandoSubproyectos && (
                <tr>
                  <td colSpan={5} className="px-8 py-14 text-center text-[var(--lg-on-surface-variant)]">
                    Cargando subproyectos...
                  </td>
                </tr>
              )}
              {!cargandoSubproyectos && subproyectos.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-8 py-14 text-center text-[var(--lg-on-surface-variant)]">
                    Este proyecto aún no tiene subproyectos.
                  </td>
                </tr>
              )}
              {subproyectos.map((sub) => (
                <tr key={sub.id} className="hover:bg-white/[0.04] transition-colors">
                  <td className="px-8 py-5 text-[var(--lg-on-surface)] font-medium max-w-xs">
                    {sub.nombre}
                  </td>
                  <td className="px-6 py-5 text-[var(--lg-primary)] font-semibold whitespace-nowrap">
                    {sub.codigo}
                  </td>
                  <td className="px-6 py-5 text-[var(--lg-on-surface-variant)] whitespace-nowrap">
                    {sub.sedeNombre}
                  </td>
                  <td className="px-6 py-5 text-[var(--lg-on-surface-variant)] whitespace-nowrap">
                    {sub.fechaInicio ? new Date(sub.fechaInicio).toLocaleDateString('es-PE') : '—'}
                  </td>
                  <td className="px-8 py-5">
                    <span
                      className={`px-3 py-1.5 rounded-full text-xs font-medium border inline-flex items-center gap-1.5 whitespace-nowrap ${
                        sub.estado === 'activo'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                          : sub.estado === 'en_planificacion'
                          ? 'bg-blue-500/10 border-blue-500/30 text-blue-400'
                          : sub.estado === 'reprogramado'
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                          : sub.estado === 'completado'
                          ? 'bg-purple-500/10 border-purple-500/30 text-purple-400'
                          : 'bg-[var(--lg-surface-bright)] border-[var(--lg-outline-variant)] text-[var(--lg-on-surface-variant)]'
                      }`}
                    >
                      {ESTADO_LABEL[sub.estado] ?? sub.estado}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
