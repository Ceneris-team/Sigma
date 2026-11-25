'use client';

import { useEffect, useRef, useState } from 'react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { invalidarEspacioActivo } from '@/modules/espacios/useEspacioActivo';

export interface IdentidadVisual {
  logo: string | null;
  encabezado: string;
  pie: string;
  primario: string;
  secundario: string;
}
const INICIAL: IdentidadVisual = { logo: null, encabezado: '', pie: '', primario: '#2563eb', secundario: '#475569' };

export function IdentidadPanel({ codigo }: { codigo: string }) {
  const [draft, setDraft] = useState<IdentidadVisual>(INICIAL);
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [valido, setValido] = useState(false);
  const revision = useRef(0);
  const base = '/configuracion-espacio/' + encodeURIComponent(codigo) + '/identidad';
  useEffect(() => {
    let activo = true;
    apiFetch<IdentidadVisual | null>(base).then(v => {
      if (activo) { setDraft(v ?? INICIAL); setCargando(false); }
    }).catch(e => { if (activo) setMensaje(getErrorMessage(e, 'No se pudo cargar la identidad.')); });
    return () => { activo = false; };
  }, [base]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function cambiar(p: Partial<IdentidadVisual>) {
    revision.current++;
    setDraft(d => ({ ...d, ...p }));
    setValido(false);
    setPreview(null);
    setMensaje('');
  }
  async function cargarLogo(file?: File) {
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setMensaje('Selecciona un PNG o JPEG de hasta 2 MiB.');
      return;
    }
    setOcupado(true);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
        reader.readAsDataURL(file);
      });
      cambiar({ logo: data });
    } catch (e) { setMensaje(getErrorMessage(e, 'No se pudo leer el logo.')); }
    finally { setOcupado(false); }
  }
  async function previsualizar(formato: 'pdf' | 'xlsx') {
    setOcupado(true); setMensaje('');
    const actual = revision.current;
    try {
      const blob = await apiFetch<Blob>(base + '/previsualizar/' + formato, { method: 'POST', body: draft, responseType: 'blob' });
      if (revision.current !== actual) return;
      const url = URL.createObjectURL(blob);
      if (formato === 'pdf') setPreview(url);
      else {
        const link = document.createElement('a'); link.href = url; link.download = 'vista-previa.xlsx'; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
      setValido(true);
      setMensaje('Vista previa validada. Aún no se han guardado los cambios.');
    } catch (e) { setValido(false); setMensaje(getErrorMessage(e, 'No se pudo generar la vista previa.')); }
    finally { setOcupado(false); }
  }
  async function guardar() {
    setOcupado(true); setMensaje('');
    try {
      const saved = await apiFetch<IdentidadVisual>(base, { method: 'PUT', body: draft });
      setDraft(saved);
      await invalidarEspacioActivo(codigo);
      setMensaje('Identidad guardada para la organización y sus nuevos entregables.');
    } catch (e) { setMensaje(getErrorMessage(e, 'No se pudo guardar.')); }
    finally { setOcupado(false); }
  }

  if (cargando) return <p role="status">{mensaje || 'Cargando identidad…'}</p>;
  const input = 'block w-full rounded border border-white/20 bg-transparent p-2';
  return <section className="my-8 space-y-4 rounded-xl border border-white/15 p-5" aria-label="Identidad de la organización">
    <h3 className="text-xl font-semibold">Identidad de la organización</h3>
    <p className="text-sm">Logo, colores, encabezado y pie para la interfaz y los nuevos PDF y Excel.</p>
    <fieldset disabled={ocupado} className="space-y-4 disabled:opacity-60">
      <label className="block">Logo (PNG o JPEG, hasta 2 MiB y 4096 × 4096 píxeles)
        <input type="file" accept="image/png,image/jpeg" onChange={e => { void cargarLogo(e.target.files?.[0]); e.target.value = ''; }} className={input} />
      </label>
      <button type="button" onClick={() => cambiar({ logo: null })} className="underline">Quitar logo</button>
      <label className="block">Encabezado<input maxLength={160} value={draft.encabezado} onChange={e => cambiar({ encabezado: e.target.value })} className={input} /></label>
      <label className="block">Pie<input maxLength={160} value={draft.pie} onChange={e => cambiar({ pie: e.target.value })} className={input} /></label>
      <div className="flex gap-6">
        <label>Color principal<input type="color" value={draft.primario} onChange={e => cambiar({ primario: e.target.value })} className="block" /></label>
        <label>Color secundario<input type="color" value={draft.secundario} onChange={e => cambiar({ secundario: e.target.value })} className="block" /></label>
      </div>
      <div className="overflow-hidden rounded border bg-white text-black" aria-label="Vista previa de interfaz">
        <div style={{ background: draft.primario }} className="flex items-center gap-4 p-4 text-white">
          {draft.logo && <img src={draft.logo} alt="Logo en vista previa" className="h-12 max-w-36 object-contain" />}
          <span>{draft.encabezado || 'Encabezado de la organización'}</span>
        </div>
        <p className="p-5">Contenido de ejemplo</p>
        <div style={{ background: draft.secundario }} className="p-3 text-white">{draft.pie || 'Pie del entregable'}</div>
      </div>
      <div className="flex flex-wrap gap-4">
        <button type="button" onClick={() => void previsualizar('pdf')} className="rounded border px-4 py-2">Vista previa PDF</button>
        <button type="button" onClick={() => void previsualizar('xlsx')} className="rounded border px-4 py-2">Vista previa Excel</button>
        <button type="button" disabled={!valido} onClick={() => void guardar()} className="rounded border px-4 py-2 disabled:opacity-50">Guardar identidad</button>
      </div>
      <p className="text-xs">Genera una vista previa para validar los cambios antes de guardarlos. Las versiones ya generadas y los PDF firmados conservan su identidad original.</p>
    </fieldset>
    {mensaje && <p role="status">{mensaje}</p>}
    {preview && <iframe title="Vista previa PDF sin guardar" src={preview} className="h-[500px] w-full bg-white" />}
  </section>;
}
