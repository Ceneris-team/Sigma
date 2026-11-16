'use client';

import { useEffect, useState } from 'react';
import { getErrorMessage } from '@/lib/api';
import { fetchAgentesEspacio, type AgenteEspacio } from '@/modules/espacios/api';
import { SECCIONES_ENTREGABLE, obtenerPlantilla, guardarPlantilla, historialPlantilla, previewPlantilla, type AjustesPlantilla, type EstadoPlantilla, type RevisionPlantilla, type SeccionEntregable, type TipoEntregable } from '@/modules/espacios/plantillas-api';
import { GlassCard } from '../ui/GlassCard';
import { GlassButton } from '../ui/GlassButton';
import { VistaPreviaPdf } from './VistaPreviaPdf';

const campo = 'mt-1 w-full rounded-lg border border-slate-400/40 bg-[var(--lg-surface-container-high)] p-3 text-[var(--lg-on-surface)]';
const tenue = 'text-sm text-[var(--lg-on-surface-variant)]';
const nombres = { proyecto: 'Proyecto', resumen: 'Resumen', resultados: 'Resultados / muestras', sustento: 'Sustento técnico', firmas: 'Firmas', legal: 'Textos legales' };

export function PlantillasEntregablesPanel({ codigo }: { codigo: string }) {
  const [tipo, setTipo] = useState<TipoEntregable>('informe');
  const [agenteId, setAgenteId] = useState('');
  const [agentes, setAgentes] = useState<AgenteEspacio[]>([]);
  const [estado, setEstado] = useState<EstadoPlantilla | null>(null);
  const [ajustes, setAjustes] = useState<AjustesPlantilla>({});
  const [historial, setHistorial] = useState<RevisionPlantilla[]>([]);
  const [ocupado, setOcupado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [preview, setPreview] = useState('');
  const [recarga, setRecarga] = useState(0);
  const dirty = !!estado && JSON.stringify(ajustes) !== JSON.stringify(estado.ajustes);

  useEffect(() => {
    let vigente = true;
    fetchAgentesEspacio(codigo).then(a => { if (vigente) setAgentes(a); }).catch(e => { if (vigente) setError(getErrorMessage(e, 'No se pudieron cargar los agentes.')); });
    return () => { vigente = false; };
  }, [codigo]);
  useEffect(() => {
    let vigente = true;
    obtenerPlantilla(codigo, tipo, agenteId).then(async dato => {
      const h = await historialPlantilla(codigo, tipo, agenteId);
      if (vigente) { setEstado(dato); setAjustes(dato.ajustes); setHistorial(h); setCargando(false); }
    }).catch(e => { if (vigente) { setError(getErrorMessage(e, 'No se pudo cargar la plantilla.')); setCargando(false); } });
    return () => { vigente = false; };
  }, [codigo, tipo, agenteId, recarga]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (!dirty) return;
    const avisar = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [dirty]);

  function cambiar(fn: () => void) {
    if (dirty && !window.confirm('Hay cambios sin guardar. ¿Desea descartarlos?')) return;
    setCargando(true); setEstado(null); setError(''); setMensaje(''); setPreview(''); fn();
  }
  function ajustar<K extends keyof AjustesPlantilla>(key: K, value: AjustesPlantilla[K]) {
    setPreview(''); setMensaje('');
    setAjustes(a => { const next = { ...a }; if (value === undefined) delete next[key]; else next[key] = value; return next; });
  }
  function seccion(key: SeccionEntregable, patch: { titulo?: string; visible?: boolean }) {
    ajustar('secciones', { ...ajustes.secciones, [key]: { ...ajustes.secciones?.[key], ...patch } });
  }
  const actual = estado?.resuelta.configuracion;
  // Los campos sin ajuste muestran el valor heredado, sin convertirlo en override al guardar.
  const heredada = estado?.heredada;
  const orden = ajustes.orden ?? heredada?.orden ?? SECCIONES_ENTREGABLE;
  async function guardar() {
    if (!estado) return;
    setOcupado(true); setError(''); setMensaje('');
    try {
      const next = await guardarPlantilla(codigo, tipo, agenteId, ajustes, estado.resuelta.revision);
      setEstado(next); setAjustes(next.ajustes); setPreview('');
      setHistorial(await historialPlantilla(codigo, tipo, agenteId));
      setMensaje('Nueva versión guardada. Los documentos anteriores conservan su plantilla.');
    } catch (e) { setError(getErrorMessage(e, 'No se pudo guardar.')); }
    finally { setOcupado(false); }
  }
  async function previsualizar() {
    setOcupado(true); setError('');
    try { setPreview(URL.createObjectURL(await previewPlantilla(codigo, tipo, agenteId, ajustes))); }
    catch (e) { setError(getErrorMessage(e, 'No se pudo generar la vista previa.')); }
    finally { setOcupado(false); }
  }

  return <GlassCard>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-widest text-amber-700 dark:text-amber-300">Entregables del cliente</p><h2 className="mt-2 text-2xl font-semibold">Plantillas de documentos</h2><p className={`mt-2 max-w-2xl ${tenue}`}>Personalice títulos, secciones, orden y textos legales. Cada agente hereda la base del espacio y puede tener sus propios ajustes.</p></div>
      {estado && <span className="rounded-full border border-amber-400/30 px-3 py-1 text-sm">Base v{estado.resuelta.versionBase} · Agente v{estado.resuelta.versionAgente}</span>}
    </div>
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      <label>Documento<select className={campo} value={tipo} disabled={ocupado} onChange={e => cambiar(() => setTipo(e.target.value as TipoEntregable))}><option value="informe">Informe técnico</option><option value="cadena">Cadena de custodia</option></select></label>
      <label>Aplicar a<select className={campo} value={agenteId} disabled={ocupado} onChange={e => cambiar(() => setAgenteId(e.target.value))}><option value="">Plantilla base · todos los agentes</option>{agentes.map(a => <option key={a.agenteId} value={a.agenteId}>{a.nombre}</option>)}</select></label>
    </div>
    {error && <div role="alert" className="mt-4 rounded-lg border border-red-400/40 p-3 text-red-300">{error}<button type="button" className="ml-3 underline" disabled={ocupado} onClick={() => cambiar(() => setRecarga(n => n + 1))}>Recargar plantilla</button></div>}
    {mensaje && <p role="status" className="mt-4 text-emerald-400">{mensaje}</p>}
    {cargando && <p role="status" className="mt-4">Cargando plantilla…</p>}
    {estado && actual && <>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <label className="block">Título del documento<input className={campo} maxLength={120} value={ajustes.titulo ?? heredada?.titulo ?? (tipo === 'informe' ? 'INFORME TÉCNICO' : 'CADENA DE CUSTODIA')} onChange={e => ajustar('titulo', e.target.value)} disabled={ocupado} /></label>
          {ajustes.titulo !== undefined && <button type="button" className="text-sm underline" disabled={ocupado} onClick={() => ajustar('titulo', undefined)}>Restablecer título heredado</button>}
          <label className="block">Campos sin información<select className={campo} value={ajustes.omitirVacios === undefined ? 'heredar' : String(ajustes.omitirVacios)} disabled={ocupado} onChange={e => ajustar('omitirVacios', e.target.value === 'heredar' ? undefined : e.target.value === 'true')}><option value="heredar">Heredar ({heredada?.omitirVacios ? 'omitir' : 'mostrar'})</option><option value="true">Omitir campos vacíos</option><option value="false">Mostrar «Sin registrar»</option></select></label>
          <p className={tenue}>Los valores cero y «No» se conservan. Solo se omiten datos ausentes o textos vacíos.</p>
          <label className="block">Texto legal<textarea className={`${campo} min-h-40`} maxLength={8000} value={ajustes.textoLegal ?? heredada?.textoLegal ?? ''} disabled={ocupado} onChange={e => ajustar('textoLegal', e.target.value)} placeholder="Condiciones del cliente y notas del entregable" /></label>
          <button type="button" className="text-sm underline" disabled={ocupado} onClick={() => ajustar('textoLegal', undefined)}>Usar texto legal de la base</button>
        </div>
        <div><h3 className="font-semibold">Secciones y orden</h3><p className={`mt-1 ${tenue}`}>Suba o baje las secciones y desmarque las que no deben aparecer.</p><ol className="mt-3 space-y-2">{orden.map((key, i) => {
          const s = { ...(heredada?.secciones[key] ?? { titulo: nombres[key], visible: true }), ...ajustes.secciones?.[key] };
          return <li key={key} className="rounded-lg border border-slate-400/20 p-3">
            <div className="flex items-center gap-3"><input type="checkbox" aria-label={`Incluir ${nombres[key]}`} checked={s.visible} disabled={ocupado} onChange={e => seccion(key, { visible: e.target.checked })} /><span className="flex-1 text-sm">{nombres[key]} {ajustes.secciones?.[key] ? '· Personalizada' : '· Heredada'}</span>{[-1, 1].map(delta => <button type="button" key={delta} aria-label={`${delta < 0 ? 'Subir' : 'Bajar'} ${nombres[key]}`} disabled={ocupado || i + delta < 0 || i + delta >= orden.length} className="px-2 disabled:opacity-25" onClick={() => { const next = [...orden]; [next[i], next[i + delta]] = [next[i + delta], next[i]]; ajustar('orden', next); }}>{delta < 0 ? '↑' : '↓'}</button>)}</div>
            <input aria-label={`Título de ${nombres[key]}`} className={`${campo} text-sm`} maxLength={100} disabled={ocupado} value={s.titulo} onChange={e => seccion(key, { titulo: e.target.value })} />
            {ajustes.secciones?.[key] && <button type="button" disabled={ocupado} className="mt-1 text-xs underline" onClick={() => { const next = { ...ajustes.secciones }; delete next[key]; ajustar('secciones', Object.keys(next).length ? next : undefined); }}>Restablecer sección heredada</button>}
          </li>;
        })}</ol><button type="button" className="mt-2 text-sm underline" disabled={ocupado} onClick={() => ajustar('orden', undefined)}>Restablecer orden heredado</button></div>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <GlassButton type="button" disabled={ocupado || !dirty} onClick={guardar}>{ocupado ? 'Procesando…' : 'Guardar nueva versión'}</GlassButton>
        <GlassButton type="button" disabled={ocupado} onClick={previsualizar}>Vista previa con datos de ejemplo</GlassButton>
        <button type="button" className="text-sm underline" disabled={ocupado} onClick={() => { setAjustes({}); setPreview(''); setMensaje('Ajustes restablecidos; guarde para crear una nueva versión.'); }}>Restablecer todos los ajustes</button>
        {dirty && <span className="text-sm text-amber-400">Cambios sin guardar</span>}
      </div>
      {preview && <div className="mt-6"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">Vista previa · datos ficticios</p><a className="text-sm underline" href={preview} target="_blank" rel="noreferrer">Abrir PDF en otra pestaña</a></div><VistaPreviaPdf key={preview} url={preview} /></div>}
      <details className="mt-6 border-t border-slate-400/20 pt-4"><summary className="cursor-pointer font-semibold">Historial de versiones ({historial.length}{historial.length === 100 ? '+' : ''})</summary><p className={`mt-2 ${tenue}`}>Cada guardado crea una revisión. Para recuperar una configuración anterior, cárguela y guárdela como una nueva versión.</p>{historial.length ? <ul className="mt-3 space-y-2">{historial.map(h => <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>Versión {h.version} · {new Date(h.createdAt).toLocaleString('es-PE')}</span><button type="button" disabled={ocupado} className="underline" onClick={() => { if (!dirty || window.confirm('¿Descartar los cambios sin guardar?')) { setAjustes(h.ajustes); setPreview(''); setMensaje('Revisión cargada para editar; todavía no está guardada.'); } }}>Cargar ajustes</button></li>)}</ul> : <p className={`mt-3 ${tenue}`}>Se usa la base inicial. Todavía no hay revisiones guardadas.</p>}</details>
    </>}
  </GlassCard>;
}
