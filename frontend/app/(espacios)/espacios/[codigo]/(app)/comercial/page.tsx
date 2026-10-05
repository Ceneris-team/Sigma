'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { IconBriefcase, IconLoader2, IconPlus } from '@tabler/icons-react';
import { comercialService } from '@/modules/comercial/comercial.service';
import type { ProyectoComercialItem } from '@/modules/comercial/types';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

interface Cliente {
  id: string;
  razonSocial: string;
}
interface Sede {
  id: string;
  nombre: string;
}

function fmt(fecha: string) {
  return new Date(fecha + 'T12:00:00').toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function ComercialPage() {
  const router = useRouter();
  const [proyectos, setProyectos] = useState<ProyectoComercialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const lista = await comercialService.listarProyectos();
      setProyectos(lista);
    } catch {
      setProyectos([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const tMount = window.setTimeout(() => setMounted(true), 0);
    const tLoad = window.setTimeout(() => {
      void cargar();
    }, 0);
    return () => {
      window.clearTimeout(tMount);
      window.clearTimeout(tLoad);
    };
  }, [cargar]);

  return (
    <>
      <div className={modalOpen ? 'blur-sm pointer-events-none select-none' : ''}>
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
              Comercial
            </h1>
            <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">
              Alcance del servicio por proyecto —{' '}
              <Link href={enEspacio("/comercial/pipeline")} className="text-[#185FA5] hover:underline">
                Pipeline de oportunidades
              </Link>
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[13px] font-medium hover:bg-[#145089]"
          >
            <IconPlus size={15} />
            Nuevo proyecto
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-gray-500 flex items-center gap-2 py-12 justify-center">
            <IconLoader2 size={18} className="animate-spin" /> Cargando proyectos…
          </p>
        ) : proyectos.length === 0 ? (
          <div className="text-center py-16 text-gray-500">
            <IconBriefcase size={40} className="mx-auto opacity-30 mb-2" />
            <p className="text-sm">No hay proyectos activos.</p>
          </div>
        ) : (
          <div className="grid gap-3">
            {proyectos.map((p) => (
              <Link
                key={p.id}
                href={enEspacio(`/comercial/${p.id}`)}
                className="block rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] p-4 hover:border-[#185FA5]/30 transition-colors"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm text-[#0B2341] dark:text-white">
                      {p.codigo ? `${p.codigo} — ` : ''}
                      {p.nombre}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {p.clienteRazonSocial} · {p.sedeNombre}
                    </p>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {fmt(p.fechaInicio)} – {fmt(p.fechaFin)}
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2.5 py-1 rounded-full ${
                      p.alcanceDefinido
                        ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400'
                    }`}
                  >
                    {p.alcanceDefinido ? 'Alcance definido' : 'Alcance pendiente'}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {mounted &&
        modalOpen &&
        createPortal(
          <ModalNuevoProyecto
            onClose={() => setModalOpen(false)}
            onCreado={(id) => {
              setModalOpen(false);
              router.push(enEspacio(`/comercial/${id}`));
            }}
          />,
          document.body,
        )}
    </>
  );
}

function ModalNuevoProyecto({
  onClose,
  onCreado,
}: {
  onClose: () => void;
  onCreado: (id: string) => void;
}) {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [form, setForm] = useState({
    nombre: '',
    clienteId: '',
    sedeMineraId: '',
    fechaInicio: '',
    fechaFin: '',
    tipoServicio: '',
  });
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    void Promise.all([
      fetch(`${API}/clientes`, { credentials: 'include' }).then((r) => r.json()),
      fetch(`${API}/sedes-mineras`, { credentials: 'include' }).then((r) => r.json()),
    ]).then(([c, s]) => {
      setClientes(Array.isArray(c) ? c : []);
      setSedes(Array.isArray(s) ? s : []);
    });
  }, []);

  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (!form.nombre.trim() || !form.clienteId || !form.sedeMineraId || !form.fechaInicio || !form.fechaFin) {
      setApiError('Complete todos los campos obligatorios.');
      return;
    }
    setSaving(true);
    setApiError('');
    try {
      const res = await fetch(`${API}/proyectos`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: form.nombre.trim(),
          clienteId: form.clienteId,
          sedeMineraId: form.sedeMineraId,
          fechaInicio: form.fechaInicio,
          fechaFin: form.fechaFin,
          ...(form.tipoServicio.trim() && { tipoServicio: form.tipoServicio.trim() }),
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        setApiError(err.message ?? 'Error al crear el proyecto');
        return;
      }
      const data = await res.json();
      onCreado(data.id);
    } catch {
      setApiError('No se pudo conectar con el servidor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0e1c2f] border dark:border-white/10 shadow-xl p-6">
        <h2 className="text-lg font-bold text-[#0B2341] dark:text-white mb-4">Nuevo proyecto</h2>
        {apiError && (
          <p className="text-sm text-red-600 mb-3">{apiError}</p>
        )}
        <div className="space-y-3 text-sm">
          <input
            placeholder="Nombre del proyecto *"
            value={form.nombre}
            onChange={(e) => set('nombre', e.target.value)}
            className="w-full rounded-lg border px-3 py-2 dark:bg-[#0e1c2f] dark:border-white/10"
          />
          <select
            value={form.clienteId}
            onChange={(e) => set('clienteId', e.target.value)}
            className="w-full rounded-lg border px-3 py-2 dark:bg-[#0e1c2f] dark:border-white/10"
          >
            <option value="">Cliente *</option>
            {clientes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.razonSocial}
              </option>
            ))}
          </select>
          <select
            value={form.sedeMineraId}
            onChange={(e) => set('sedeMineraId', e.target.value)}
            className="w-full rounded-lg border px-3 py-2 dark:bg-[#0e1c2f] dark:border-white/10"
          >
            <option value="">Sede minera *</option>
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={form.fechaInicio}
              onChange={(e) => set('fechaInicio', e.target.value)}
              className="rounded-lg border px-3 py-2 dark:bg-[#0e1c2f] dark:border-white/10"
            />
            <input
              type="date"
              value={form.fechaFin}
              onChange={(e) => set('fechaFin', e.target.value)}
              className="rounded-lg border px-3 py-2 dark:bg-[#0e1c2f] dark:border-white/10"
            />
          </div>
          <input
            placeholder="Tipo de servicio (opcional)"
            value={form.tipoServicio}
            onChange={(e) => set('tipoServicio', e.target.value)}
            className="w-full rounded-lg border px-3 py-2 dark:bg-[#0e1c2f] dark:border-white/10"
          />
        </div>
        <div className="flex justify-end gap-2 mt-6">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg border">
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit()}
            className="px-4 py-2 text-sm rounded-lg bg-[#185FA5] text-white disabled:opacity-60"
          >
            {saving ? 'Guardando…' : 'Crear y definir alcance'}
          </button>
        </div>
      </div>
    </div>
  );
}
