'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { IconArrowLeft, IconDeviceFloppy } from '@tabler/icons-react';

interface FichaCampoCerroVerde {
  fecha: string;
  ubicacion: string;
  responsable: string;
  observaciones: string;
}

const inputCls =
  'w-full px-3 py-2 rounded-lg text-sm bg-[var(--lg-surface-container)] border border-white/10 text-[var(--lg-on-surface)] outline-none focus:border-[var(--lg-primary)]/60 transition-colors';
const labelCls = 'block text-xs font-medium text-[var(--lg-on-surface-variant)] mb-1.5';

export default function NuevaFichaCerroVerdePage() {
  const router = useRouter();
  const [ficha, setFicha] = useState<FichaCampoCerroVerde>({
    fecha: '',
    ubicacion: '',
    responsable: '',
    observaciones: '',
  });
  const [guardando, setGuardando] = useState(false);

  function actualizar<K extends keyof FichaCampoCerroVerde>(campo: K, valor: string) {
    setFicha((prev) => ({ ...prev, [campo]: valor }));
  }

  function handleGuardar() {
    setGuardando(true);
    // TODO: conectar con backend (fichas de campo de Cerro Verde) cuando esté disponible.
    setTimeout(() => {
      setGuardando(false);
      router.push('/inicioCV');
    }, 500);
  }

  return (
    <div className="min-h-screen w-full flex flex-col">
      <header className="h-16 flex items-center justify-between px-6 bg-[var(--lg-surface)]/50 backdrop-blur-xl border-b border-white/5">
        <button
          onClick={() => router.push('/inicioCV')}
          className="flex items-center gap-2 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] transition-colors text-sm"
        >
          <IconArrowLeft size={18} />
          Volver
        </button>
        <span className="font-bold text-xl text-[var(--lg-primary)] tracking-tight">
          Proyecto Cerro Verde
        </span>
      </header>

      <main className="flex-1 p-8 flex justify-center">
        <div className="glass-card rounded-xl p-8 w-full max-w-2xl">
          <h1 className="text-xl font-semibold text-[var(--lg-on-surface)] mb-1">Nueva ficha de campo</h1>
          <p className="text-sm text-[var(--lg-on-surface-variant)] mb-6">
            Registro de campo — Proyecto Cerro Verde
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelCls}>Fecha</label>
              <input
                type="date"
                className={inputCls}
                value={ficha.fecha}
                onChange={(e) => actualizar('fecha', e.target.value)}
              />
            </div>
            <div>
              <label className={labelCls}>Ubicación</label>
              <input
                type="text"
                placeholder="Sector / punto de muestreo"
                className={inputCls}
                value={ficha.ubicacion}
                onChange={(e) => actualizar('ubicacion', e.target.value)}
              />
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>Responsable</label>
              <input
                type="text"
                placeholder="Nombre del monitorista / líder"
                className={inputCls}
                value={ficha.responsable}
                onChange={(e) => actualizar('responsable', e.target.value)}
              />
            </div>
            <div className="md:col-span-2">
              <label className={labelCls}>Observaciones</label>
              <textarea
                rows={4}
                placeholder="Detalle de la ficha de campo"
                className={`${inputCls} resize-y`}
                value={ficha.observaciones}
                onChange={(e) => actualizar('observaciones', e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end mt-6">
            <button
              onClick={handleGuardar}
              disabled={guardando}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[var(--lg-primary)] text-[var(--lg-on-primary)] text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50"
            >
              <IconDeviceFloppy size={18} />
              {guardando ? 'Guardando...' : 'Guardar ficha'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
