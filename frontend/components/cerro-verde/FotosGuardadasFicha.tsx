'use client';

import { useEffect, useState } from 'react';
import { IconLoader2, IconPhoto, IconTrash } from '@tabler/icons-react';
import { apiFetch, getErrorMessage } from '@/lib/api';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

interface FotoFicha {
  id: string;
  fotoUrl: string;
  fotoNombre: string | null;
  createdAt: string;
}

/**
 * Confirma visualmente que las fotos ya subidas para esta ficha (borrador o
 * ya generada) se guardaron. No distingue de qué campo del formulario vino
 * cada una (el backend las guarda como una lista única por ficha), pero deja
 * verlas y eliminarlas sin necesidad de volver a subir nada.
 */
export function FotosGuardadasFicha({ fichaId }: { fichaId: string | undefined }) {
  const [fotos, setFotos] = useState<FotoFicha[]>([]);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);

  useEffect(() => {
    if (!fichaId) {
      setFotos([]);
      return;
    }
    let activo = true;
    setCargando(true);
    apiFetch<FotoFicha[]>(`/monitoreo/fichas/${fichaId}/fotos`)
      .then((data) => {
        if (activo) setFotos(data);
      })
      .catch((e) => {
        if (activo) setError(getErrorMessage(e, 'No se pudieron cargar las fotos guardadas.'));
      })
      .finally(() => {
        if (activo) setCargando(false);
      });
    return () => {
      activo = false;
    };
  }, [fichaId]);

  const eliminar = async (fotoId: string) => {
    if (!fichaId) return;
    if (!window.confirm('¿Eliminar esta foto guardada?')) return;
    setEliminandoId(fotoId);
    setError(null);
    try {
      await apiFetch(`/monitoreo/fichas/${fichaId}/fotos/${fotoId}`, { method: 'DELETE' });
      setFotos((prev) => prev.filter((f) => f.id !== fotoId));
    } catch (e) {
      setError(getErrorMessage(e, 'No se pudo eliminar la foto.'));
    } finally {
      setEliminandoId(null);
    }
  };

  if (!fichaId) return null;
  if (!cargando && fotos.length === 0 && !error) return null;

  return (
    <div className="bg-white border border-[#ccc] rounded-lg shadow-sm p-5 flex flex-col gap-3 w-full">
      <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-gray-600">
        <IconPhoto size={14} />
        Fotos guardadas en esta ficha {fotos.length > 0 ? `(${fotos.length})` : ''}
      </h3>
      {error && <p className="text-[11px] text-red-600">{error}</p>}
      {cargando ? (
        <p className="text-[12px] text-gray-500 flex items-center gap-1.5">
          <IconLoader2 size={13} className="animate-spin" /> Cargando…
        </p>
      ) : (
        <div className="flex flex-wrap gap-3">
          {fotos.map((f) => (
            <div key={f.id} className="relative w-24 h-24 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`${API}${f.fotoUrl}`}
                alt={f.fotoNombre ?? 'Foto guardada'}
                className="w-24 h-24 object-cover rounded border border-[#ccc]"
              />
              <button
                type="button"
                onClick={() => void eliminar(f.id)}
                disabled={eliminandoId === f.id}
                title="Eliminar"
                className="absolute -top-2 -right-2 flex items-center justify-center w-6 h-6 rounded-full bg-red-600 text-white shadow disabled:opacity-50"
              >
                {eliminandoId === f.id ? <IconLoader2 size={12} className="animate-spin" /> : <IconTrash size={12} />}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
