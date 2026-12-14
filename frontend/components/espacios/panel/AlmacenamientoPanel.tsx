'use client';

import { useEffect, useState } from 'react';
import { apiFetch, getErrorMessage } from '@/lib/api';
import { GlassCard } from '../ui/GlassCard';
import { GlassButton } from '../ui/GlassButton';
import { GlassField, GlassInput } from '../ui/GlassInput';

const MIB = 1024 * 1024;
export interface ConsumoArchivos {
  tenantId: string; nombre: string; cuotaBytes: number; maxArchivoBytes: number; maxPeticionBytes: number;
  usadosBytes: number; disponiblesBytes: number; porcentaje: number;
  discoBytes: number; originalesBytes: number; imagenesBytes: number; cuarentenaBytes: number;
  archivosEnCuarentena: number; archivosNoDisponibles: number; medidoEn: string;
}
export function mostrarBytes(bytes: number) {
  if (bytes < MIB) return `${(bytes / 1024).toLocaleString('es-PE', { maximumFractionDigits: 1 })} KiB`;
  if (bytes < 1024 * MIB) return `${(bytes / MIB).toLocaleString('es-PE', { maximumFractionDigits: 2 })} MiB`;
  return `${(bytes / (1024 * MIB)).toLocaleString('es-PE', { maximumFractionDigits: 2 })} GiB`;
}

/** Presentación separada para verificar estados con el componente real. */
export function ResumenAlmacenamiento({ dato }: { dato: ConsumoArchivos }) {
  return <div className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-sm text-[var(--lg-on-surface-variant)]">Organización: {dato.nombre}</p>
        <p className="mt-2 text-2xl font-semibold">{mostrarBytes(dato.usadosBytes)} <span className="text-base font-normal text-[var(--lg-on-surface-variant)]">de {mostrarBytes(dato.cuotaBytes)}</span></p></div>
      <p className="text-sm">{mostrarBytes(dato.disponiblesBytes)} disponibles</p>
    </div>
    <progress aria-label="Consumo de almacenamiento" value={Math.min(100, dato.porcentaje)} max={100} className="h-3 w-full accent-[var(--lg-primary)]" />
    {dato.porcentaje >= 90 && <p role="alert" className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{dato.porcentaje >= 100 ? 'Almacenamiento agotado. No se aceptan nuevas subidas.' : 'Queda menos del 10 % de espacio. Revisa el almacenamiento o solicita ampliar la cuota.'}</p>}
    <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
      {[['Documentos e imágenes', dato.discoBytes], ['Originales de gases', dato.originalesBytes], ['Identidad y portada', dato.imagenesBytes], ['Archivos aislados', dato.cuarentenaBytes]].map(([etiqueta, bytes]) =>
        <div key={String(etiqueta)} className="rounded-xl bg-[var(--lg-surface-container)] p-3"><dt className="text-[var(--lg-on-surface-variant)]">{etiqueta}</dt><dd className="mt-1 font-semibold">{mostrarBytes(Number(bytes))}</dd></div>)}
    </dl>
    <p className="text-sm text-[var(--lg-on-surface-variant)]">Hasta {mostrarBytes(dato.maxArchivoBytes)} por archivo y {mostrarBytes(dato.maxPeticionBytes)} por solicitud. Cada formulario puede tener un límite menor.</p>
    {dato.archivosEnCuarentena > 0 && <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm">{dato.archivosEnCuarentena} archivo(s) aislado(s) por seguridad. No se pueden abrir ni descargar desde la plataforma y ocupan espacio. Contacta al responsable de seguridad para su revisión.</p>}
    {dato.archivosNoDisponibles > 0 && <p className="text-sm text-[var(--lg-on-surface-variant)]">Hay {dato.archivosNoDisponibles} referencia(s) a archivos que no están disponibles en este servidor. Sus bytes no se incluyen.</p>}
    <p className="text-xs text-[var(--lg-on-surface-variant)]">Última medición: {new Date(dato.medidoEn).toLocaleString('es-PE')}</p>
  </div>;
}

export function AlmacenamientoPanel({ codigo, puedeConfigurar }: { codigo: string; puedeConfigurar: boolean }) {
  const [dato, setDato] = useState<ConsumoArchivos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [cuota, setCuota] = useState('1024');
  const [archivo, setArchivo] = useState('25');
  const [lote, setLote] = useState('100');
  function aplicar(d: ConsumoArchivos) {
    setDato(d); setCuota(String(d.cuotaBytes / MIB)); setArchivo(String(d.maxArchivoBytes / MIB)); setLote(String(d.maxPeticionBytes / MIB));
  }
  useEffect(() => {
    let activo = true;
    apiFetch<ConsumoArchivos>('/almacenamiento').then(d => { if (activo) aplicar(d); })
      .catch(e => { if (activo) setError(getErrorMessage(e, 'No se pudo consultar el consumo.')); })
      .finally(() => { if (activo) setCargando(false); });
    return () => { activo = false; };
  }, [codigo]);
  async function actualizar() {
    setCargando(true); setError(''); setMensaje('');
    try { aplicar(await apiFetch<ConsumoArchivos>('/almacenamiento')); }
    catch (e) { setError(getErrorMessage(e, 'No se pudo consultar el consumo.')); }
    finally { setCargando(false); }
  }
  async function guardar(e: React.FormEvent) {
    e.preventDefault(); setCargando(true); setError(''); setMensaje('');
    try {
      aplicar(await apiFetch<ConsumoArchivos>('/almacenamiento/cuotas', { method: 'PUT', body: {
        cuotaBytes: Math.round(Number(cuota) * MIB), maxArchivoBytes: Math.round(Number(archivo) * MIB), maxPeticionBytes: Math.round(Number(lote) * MIB),
      } }));
      setMensaje('Cuotas guardadas. Se aplicarán a las siguientes subidas.');
    } catch (err) { setError(getErrorMessage(err, 'No se pudieron guardar las cuotas.')); }
    finally { setCargando(false); }
  }
  return <GlassCard className="my-8 space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-xl font-semibold">Almacenamiento y seguridad de archivos</h3>
      <GlassButton type="button" variant="ghost" onClick={actualizar} disabled={cargando}>{cargando ? 'Consultando…' : 'Actualizar consumo'}</GlassButton></div>
    <p className="text-sm text-[var(--lg-on-surface-variant)]">El consumo corresponde a esta organización. Las subidas se analizan antes de usarse; si el antivirus no está disponible, la subida se bloquea.</p>
    {error && <p role="alert" className="rounded-xl border border-red-500/30 p-3 text-sm">{error}</p>}
    {mensaje && <p role="status" className="text-sm">{mensaje}</p>}
    {dato && <ResumenAlmacenamiento dato={dato} />}
    {dato && puedeConfigurar && <form onSubmit={guardar} className="space-y-4 border-t border-[var(--lg-outline-variant)] pt-5">
      <h4 className="font-semibold">Cuotas de la organización</h4>
      <div className="grid gap-4 sm:grid-cols-3">
        <GlassField label="Almacenamiento (MiB)"><GlassInput type="number" min="1" max="1048576" step="any" required value={cuota} onChange={e => setCuota(e.target.value)} /></GlassField>
        <GlassField label="Por archivo (MiB)"><GlassInput type="number" min="0.000001" max="25" step="any" required value={archivo} onChange={e => setArchivo(e.target.value)} /></GlassField>
        <GlassField label="Por solicitud (MiB)"><GlassInput type="number" min="0.000001" max="100" step="any" required value={lote} onChange={e => setLote(e.target.value)} /></GlassField>
      </div><p className="text-xs text-[var(--lg-on-surface-variant)]">1 MiB equivale a 1 048 576 bytes. El límite por solicitud debe ser al menos el de un archivo. Los cambios quedan registrados en auditoría.</p>
      <GlassButton type="submit" disabled={cargando}>Guardar cuotas</GlassButton>
    </form>}
  </GlassCard>;
}
