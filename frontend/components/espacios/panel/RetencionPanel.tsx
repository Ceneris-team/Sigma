'use client';

import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '@/lib/api';
import {
  crearBloqueo, ejecutarRetencion, guardarRetencion, liberarBloqueo, obtenerRecursosRetencion, obtenerRetencion,
  type BloqueoLegal, type EstadoRetencion, type PoliticaRetencion, type RecursoRetencion, type TipoRetencion,
} from '@/modules/espacios/retencion-api';
import { GlassCard } from '../ui/GlassCard';
import { GlassButton } from '../ui/GlassButton';
import { GlassModal } from '../ui/GlassModal';

const etiquetas = { fichas: 'Fichas', fotos: 'Fotos', documentos: 'Documentos' };
const campo = 'mt-1 w-full rounded-lg border border-slate-400/40 bg-[var(--lg-surface-container-high)] p-3 text-[var(--lg-on-surface)]';
const secundario = 'text-sm text-[var(--lg-on-surface-variant)]';
const fecha = (valor: string) => new Date(valor).toLocaleString('es-PE', { timeZone: 'America/Lima' });
type Accion = { tipo: 'ejecutar' } | { tipo: 'guardar'; regla: PoliticaRetencion } | { tipo: 'liberar'; id: string };

function Paso({ numero, titulo, descripcion }: { numero: number; titulo: string; descripcion: string }) {
  return <div className="flex items-start gap-3">
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-900">{numero}</span>
    <div><h3 className="text-lg font-semibold">{titulo}</h3><p className={`mt-1 ${secundario}`}>{descripcion}</p></div>
  </div>;
}

export function RetencionPanel({ codigo }: { codigo: string }) {
  const [estado, setEstado] = useState<EstadoRetencion | null>(null);
  const [recursos, setRecursos] = useState<RecursoRetencion[]>([]);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [accion, setAccion] = useState<Accion | null>(null);
  const [motivo, setMotivo] = useState('');
  const [motivoLiberacion, setMotivoLiberacion] = useState('');
  const [alcance, setAlcance] = useState('proyecto');
  const [recurso, setRecurso] = useState('');
  const [proyecto, setProyecto] = useState('');
  const cargar = useCallback(async () => {
    const [datos, lista] = await Promise.all([obtenerRetencion(codigo), obtenerRecursosRetencion(codigo)]);
    setEstado(datos); setRecursos(lista);
  }, [codigo]);
  useEffect(() => {
    let vigente = true;
    Promise.all([obtenerRetencion(codigo), obtenerRecursosRetencion(codigo)]).then(([datos, lista]) => {
      if (vigente) { setEstado(datos); setRecursos(lista); }
    }).catch(err => { if (vigente) setError(getErrorMessage(err, 'No se pudo cargar la configuración.')); });
    return () => { vigente = false; };
  }, [codigo]);

  async function realizar(fn: () => Promise<unknown>, texto: string, completado?: () => void) {
    setOcupado(true); setError(''); setMensaje('');
    try {
      await fn(); await cargar(); setMensaje(texto); setAccion(null); setMotivoLiberacion(''); completado?.();
    } catch (err) { setError(getErrorMessage(err, 'No se pudo completar la operación.')); }
    finally { setOcupado(false); }
  }
  function nombreProteccion(h: BloqueoLegal) {
    if (h.recurso_id) return recursos.find(r => r.recurso_id === h.recurso_id)?.nombre
      ?? (h.tipo === 'fotos' ? 'Foto protegida' : h.tipo === 'fichas' ? 'Ficha protegida' : 'Documento protegido');
    if (h.proyecto_id) return estado?.proyectos.find(p => p.id === h.proyecto_id)?.nombre ?? 'Proyecto seleccionado';
    return h.tipo ? h.tipo === 'documentos' ? 'Todos los documentos' : `Todas las ${h.tipo}` : 'Toda la organización';
  }
  const activas = estado?.politicas.filter(r => r.activa).length ?? 0;
  const protecciones = estado?.bloqueos.filter(h => !h.liberado_en) ?? [];
  const todaOrganizacion = protecciones.some(h => !h.tipo && !h.recurso_id && !h.proyecto_id);
  const total = (clave: 'vencidos' | 'eliminables' | 'bloqueados' | 'con_dependencias') =>
    estado?.vistaPrevia.reduce((suma, fila) => suma + fila[clave], 0) ?? 0;
  const proteccionSeleccionada = accion?.tipo === 'liberar' ? estado?.bloqueos.find(h => h.id === accion.id) : undefined;

  return <GlassCard><section className="space-y-7" aria-labelledby="titulo-retencion">
    <header className="space-y-3">
      <h2 id="titulo-retencion" className="text-xl font-semibold">Conservación y eliminación de datos</h2>
      <p className={secundario}>Decide cuánto tiempo guardar la información y qué datos deben quedar protegidos contra eliminación.</p>
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">
        <p className="font-semibold">¿Cómo funciona?</p>
        <p className="mt-1">Guardas los datos → se cumple el plazo que definiste → el sistema elimina los vencidos que no estén protegidos.</p>
        <p className="mt-2">Ejemplo: si guardas las fotos durante 365 días, al cumplir ese plazo podrán eliminarse. Si un proyecto está protegido por una auditoría, sus fotos se conservarán.</p>
      </div>
    </header>
    {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-100 p-3 text-red-900">{error}</p>}
    {mensaje && <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-100 p-3 text-emerald-900">{mensaje}</p>}
    {!estado ? <div className="space-y-3"><p className={secundario}>Cargando configuración…</p>
      {error && <GlassButton onClick={() => cargar().catch(err => setError(getErrorMessage(err, 'No se pudo cargar.')))}>Volver a intentar</GlassButton>}</div> : <>
      <div className="flex flex-wrap gap-2 text-xs font-medium" aria-label="Estado actual">
        <span className="rounded-full bg-sky-100 px-3 py-2 text-sky-900">{activas} de 3 reglas de eliminación activas</span>
        <span className="rounded-full bg-emerald-100 px-3 py-2 text-emerald-900">{protecciones.length} protecciones activas en los registros recientes</span>
      </div>
      {todaOrganizacion && <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
        <p className="font-semibold">Toda la organización está protegida contra eliminación</p>
        <p className="mt-1 text-sm">Las reglas pueden seguir activas, pero no se eliminarán los datos protegidos. Revisa la protección en el paso 2; solo retírala cuando ya no sea necesaria.</p>
      </div>}

      <section className="space-y-4" aria-labelledby="plazos-retencion">
        <div id="plazos-retencion"><Paso numero={1} titulo="Define cuánto tiempo conservar los datos"
          descripcion="Configura cada tipo por separado. Guardar un plazo solo activa la eliminación si marcas la casilla correspondiente." /></div>
        <div className="space-y-3">{estado.politicas.map(regla => <form key={`${regla.tipo}-${regla.version}`}
          className="space-y-4 rounded-xl border border-slate-400/30 p-4"
          onSubmit={event => {
            event.preventDefault(); const datos = new FormData(event.currentTarget); setError('');
            setAccion({ tipo: 'guardar', regla: { ...regla, dias: Number(datos.get('dias')), activa: datos.get('activa') === 'on' } });
          }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-semibold">{etiquetas[regla.tipo]}</h4>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${regla.activa ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'}`}>
              {regla.activa ? `Eliminación activa · ${regla.dias} días` : 'Sin eliminación por antigüedad'}
            </span>
          </div>
          <label className="block text-sm">Conservar durante (días)
            <input required type="number" name="dias" min={1} max={36500} placeholder="Escribe el plazo de tu organización" defaultValue={regla.dias ?? ''} className={campo} disabled={ocupado} />
          </label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="activa" defaultChecked={regla.activa} disabled={ocupado} className="mt-1" />
            <span>Eliminar automáticamente al cumplir este plazo<span className={`mt-1 block ${secundario}`}>Los datos protegidos se conservan aunque hayan cumplido el plazo.</span></span>
          </label>
          {regla.tipo === 'documentos' && <p className={secundario}>Incluye los archivos originales importados.</p>}
          <GlassButton type="submit" disabled={ocupado}>Guardar regla de {regla.tipo}</GlassButton>
        </form>)}</div>
        <p className={secundario}>El plazo se cuenta desde la creación de cada registro. Si la regla está inactiva, este proceso no elimina ese tipo de dato por antigüedad.</p>
      </section>

      <section className="space-y-4 border-t border-slate-400/25 pt-6" aria-labelledby="proteccion-retencion">
        <div id="proteccion-retencion"><Paso numero={2} titulo="Protege lo que necesites conservar"
          descripcion="Opcional. Úsalo ante una auditoría, investigación o reclamo. La protección impide la eliminación automática y manual hasta que la retires." /></div>
        {protecciones.length === 0 ? <p className="rounded-xl border border-slate-400/25 p-4 text-sm">No hay protecciones activas en los registros recientes.</p> :
          <div className="space-y-3"><h4 className="font-semibold">Protecciones activas</h4>{protecciones.map(h => <article key={h.id}
            className="space-y-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
            <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="font-semibold">{nombreProteccion(h)}</h5>
              <span className="rounded-full bg-emerald-200 px-2.5 py-1 text-xs font-semibold">No se puede eliminar</span></div>
            <p><span className="font-medium">Motivo:</span> {h.motivo}</p>
            <p>Protegido desde {fecha(h.creado_en)}. Sin vencimiento automático.</p>
            <GlassButton variant="ghost" disabled={ocupado} onClick={() => { setError(''); setMotivoLiberacion(''); setAccion({ tipo: 'liberar', id: h.id }); }}>Retirar protección</GlassButton>
          </article>)}</div>}
        <details className="rounded-xl border border-emerald-300 p-4">
          <summary className="cursor-pointer font-semibold">Añadir protección contra eliminación</summary>
          <form className="mt-4 space-y-4" onSubmit={event => {
            event.preventDefault();
            void realizar(() => crearBloqueo(codigo, { motivo,
              ...(alcance === 'recurso' ? { recursoRegistroId: recurso } : alcance === 'proyecto' ? { proyectoId: proyecto }
                : alcance !== 'organizacion' ? { tipo: alcance as TipoRetencion } : {}) }), 'Protección registrada. Estos datos no podrán eliminarse.', () => setMotivo(''));
          }}>
            <label className="block text-sm">¿Qué necesitas proteger?<select aria-label="¿Qué necesitas proteger?" className={campo} value={alcance} disabled={ocupado} onChange={event => setAlcance(event.target.value)}>
              <option value="proyecto">Un proyecto</option><option value="recurso">Una ficha, foto o documento</option>
              <option value="fichas">Todas las fichas</option><option value="fotos">Todas las fotos</option><option value="documentos">Todos los documentos</option>
              <option value="organizacion">Toda la organización</option>
            </select></label>
            {alcance === 'organizacion' && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Esta opción impedirá eliminar todos los datos cubiertos por estas reglas en la organización.</p>}
            {alcance === 'recurso' && <label className="block text-sm">Registro a proteger<select aria-label="Registro a proteger" required className={campo} value={recurso} disabled={ocupado} onChange={event => setRecurso(event.target.value)}>
              <option value="">Selecciona un registro</option>{recursos.map(r => <option key={r.id} value={r.id}>{etiquetas[r.tipo]} · {r.nombre}</option>)}
            </select><span className={`mt-1 block ${secundario}`}>Se muestran hasta 500 registros, empezando por los más antiguos. También se protegen los datos asociados al registro elegido.</span></label>}
            {alcance === 'proyecto' && <label className="block text-sm">Proyecto<select aria-label="Proyecto" required className={campo} value={proyecto} disabled={ocupado} onChange={event => setProyecto(event.target.value)}>
              <option value="">Selecciona un proyecto</option>{estado.proyectos.map(p => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select></label>}
            <label className="block text-sm">¿Por qué deben conservarse?<textarea aria-label="¿Por qué deben conservarse?" required minLength={3} maxLength={2000} className={campo} value={motivo} disabled={ocupado}
              placeholder="Ejemplo: auditoría del proyecto pendiente de cierre." onChange={event => setMotivo(event.target.value)} /></label>
            <p className={secundario}>Esta protección se conoce como retención legal. No caduca sola: retirarla requiere un motivo y queda registrado.</p>
            <GlassButton type="submit" disabled={ocupado}>Proteger datos</GlassButton>
          </form>
        </details>
      </section>

      <section className="space-y-4 border-t border-slate-400/25 pt-6" aria-labelledby="revision-retencion">
        <div id="revision-retencion"><Paso numero={3} titulo="Revisa qué se eliminará"
          descripcion="El sistema aplica las reglas guardadas cada hora (hora de Lima). También puedes aplicarlas ahora con el botón de abajo." /></div>
        {activas === 0 ? <p className="rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-950">La eliminación por antigüedad está desactivada. Para usarla, guarda y activa una regla en el paso 1.</p> : <>
          <div className="grid grid-cols-2 gap-3">
            {[['Cumplieron el plazo', total('vencidos')], ['Se pueden eliminar ahora', total('eliminables')], ['Con protección legal', total('bloqueados')], ['Con datos asociados pendientes', total('con_dependencias')]].map(([titulo, cantidad]) =>
              <div key={titulo} className="rounded-xl border border-slate-400/30 p-3"><p className="text-2xl font-semibold">{cantidad}</p><p className={secundario}>{titulo}</p></div>)}
          </div>
          {estado.vistaPrevia.length === 0 && <p className={secundario}>Todavía no hay registros que hayan cumplido los plazos activos.</p>}
          {estado.vistaPrevia.length > 0 && <div className="overflow-x-auto rounded-xl border border-slate-400/30"><table className="w-full text-left text-sm">
            <caption className="sr-only">Resultado de las reglas guardadas por tipo de dato</caption>
            <thead className="bg-[var(--lg-surface-container-high)]"><tr><th scope="col" className="p-3">Tipo</th><th scope="col" className="p-3">Por plazo</th><th scope="col" className="p-3">Eliminables</th><th scope="col" className="p-3">Protegidos</th></tr></thead>
            <tbody>{estado.vistaPrevia.map(v => <tr key={v.tipo} className="border-t border-slate-400/25"><th scope="row" className="p-3">{etiquetas[v.tipo]}</th><td className="p-3">{v.vencidos}</td><td className="p-3">{v.eliminables}</td><td className="p-3">{v.bloqueados}</td></tr>)}</tbody>
          </table></div>}
        </>}
        <p className={secundario}>Una ficha se conserva mientras sus fotos o documentos sigan pendientes de eliminación. Los archivos compartidos se conservan mientras otro registro los use.</p>
        <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <p className="text-sm">La eliminación es permanente. Solo se aplicarán las reglas guardadas y activas; los datos protegidos se conservarán.</p>
          <GlassButton disabled={ocupado || activas === 0} onClick={() => { setError(''); setAccion({ tipo: 'ejecutar' }); }}>Aplicar reglas ahora</GlassButton>
          <p className="text-xs">Este botón adelanta la revisión automática. No necesitas pulsarlo para que funcionen las reglas.</p>
          <p className="text-xs">Cada revisión procesa hasta 100 registros; los restantes se revisan en las siguientes.</p>
        </div>
        <details className="rounded-xl border border-slate-400/30 p-4">
          <summary className="cursor-pointer font-semibold">Ver historial de eliminaciones ({estado.ejecuciones.length} revisiones recientes)</summary>
          <div className="mt-4 space-y-3">
            {estado.ejecuciones.length === 0 && <p className={secundario}>Todavía no se han aplicado las reglas. Las revisiones automáticas y las que inicies aparecerán aquí.</p>}
            {estado.ejecuciones.map(e => <article key={e.id} className="space-y-1 border-b border-slate-400/25 pb-3 text-sm">
              <p className="font-medium">{fecha(e.inicio)} · {e.origen === 'cron' ? 'Automática' : 'Iniciada por un usuario'} · {e.fin ? 'Finalizada' : 'En curso o interrumpida'}</p>
              <p>{e.eliminados} eliminados · {e.bloqueados} protegidos · {e.errores} errores</p>
              {e.detalle_error && <p className="rounded-lg bg-red-100 p-2 text-red-900">{e.detalle_error}</p>}
            </article>)}
            <p className={secundario}>Se muestran las últimas 30 revisiones.</p>
            <details className="text-sm"><summary className="cursor-pointer">Estado de limpieza de archivos</summary>
              <p className="mt-2">{estado.archivos.map(a => `${a.cantidad} ${a.estado}`).join(' · ') || 'Sin archivos pendientes de limpieza.'}</p>
              <p className="mt-1">Los archivos compartidos o protegidos se conservan hasta que puedan eliminarse.</p>
            </details>
          </div>
        </details>
      </section>
      <details className="border-t border-slate-400/25 pt-4 text-sm">
        <summary className="cursor-pointer font-medium">Ver registro de protecciones recientes</summary>
        <div className="mt-4 space-y-3">{estado.bloqueos.length === 0 && <p>No hay protecciones registradas.</p>}
          {estado.bloqueos.map(h => <article key={h.id} className="space-y-1 rounded-lg border border-slate-400/30 p-3">
            <p className="font-semibold">{nombreProteccion(h)} · {h.liberado_en ? 'Protección retirada' : 'Protección activa'}</p>
            <p>{h.motivo}</p><p>Creada: {fecha(h.creado_en)}</p>
            {h.liberado_en && <p>Retirada: {fecha(h.liberado_en)} · {h.motivo_liberacion}</p>}
            <details><summary className="cursor-pointer text-xs">Detalles de auditoría</summary>
              <p className="mt-1 break-all text-xs">Registro: {h.id} · Usuario que creó la protección: {h.creado_por ?? 'No disponible'}</p>
            </details>
          </article>)}
          <p className={secundario}>Se muestran los últimos 100 registros de protección.</p>
        </div>
      </details>
    </>}
    <GlassModal open={!!accion} onClose={() => { if (!ocupado) setAccion(null); }}
      tone={accion?.tipo === 'liberar' ? 'warning' : accion?.tipo === 'guardar' && !accion.regla.activa ? 'info' : 'danger'}
      title={accion?.tipo === 'guardar' ? 'Confirmar tiempo de conservación' : accion?.tipo === 'liberar' ? 'Retirar protección contra eliminación' : 'Aplicar reglas de eliminación'}>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault(); if (!accion) return;
        if (accion.tipo === 'guardar') void realizar(() => guardarRetencion(codigo, accion.regla), 'Regla guardada.');
        else if (accion.tipo === 'liberar') void realizar(() => liberarBloqueo(codigo, accion.id, motivoLiberacion), 'Protección retirada. Los datos vencidos podrán eliminarse según las reglas activas.');
        else void realizar(() => ejecutarRetencion(codigo), 'Revisión finalizada. Consulta el historial de eliminaciones.');
      }}>
        {error && <p role="alert" className="rounded-lg bg-red-100 p-3 text-red-900">{error}</p>}
        {accion?.tipo === 'guardar' ? <>
          <p className="font-semibold">{etiquetas[accion.regla.tipo]} · {accion.regla.dias} días desde la creación</p>
          <p>{accion.regla.activa ? 'Se activará la eliminación automática de los registros que cumplan este plazo. Esto también incluye registros antiguos que ya lo hayan cumplido.' : 'El plazo quedará guardado y la eliminación automática de este tipo quedará desactivada.'}</p>
          {accion.regla.activa && <p>Los datos protegidos no se eliminarán.</p>}
        </> : accion?.tipo === 'liberar' ? <>
          <p className="font-semibold">{proteccionSeleccionada ? nombreProteccion(proteccionSeleccionada) : 'Datos protegidos'}</p>
          <p>Se retirará esta protección. Si no existe otra protección, los datos que hayan cumplido su plazo podrán eliminarse en la próxima revisión.</p>
          <label className="block">Motivo para retirar la protección<textarea required minLength={3} maxLength={2000} className={campo} value={motivoLiberacion} onChange={event => setMotivoLiberacion(event.target.value)} /></label>
        </> : <><p>Se revisarán las reglas activas y se eliminarán permanentemente los registros vencidos que no estén protegidos.</p><p>El resultado quedará en el historial.</p></>}
        <div className="flex flex-wrap justify-end gap-3"><GlassButton variant="ghost" type="button" disabled={ocupado} onClick={() => setAccion(null)}>Cancelar</GlassButton>
          <GlassButton type="submit" disabled={ocupado}>{ocupado ? 'Procesando…' : 'Confirmar'}</GlassButton></div>
      </form>
    </GlassModal>
  </section></GlassCard>;
}
