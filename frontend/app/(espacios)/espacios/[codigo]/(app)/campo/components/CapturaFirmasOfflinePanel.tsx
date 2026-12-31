'use client';

import { useEffect, useState } from 'react';
import { FirmaImagenUpload } from './FirmaImagenUpload';
import { SignaturePad } from './SignaturePad';
import { SelectorMetodoFirma } from './SelectorMetodoFirma';
import {
  MONITORISTAS_PREDEFINIDOS,
  buscarMonitoristaPredefinido,
  cargarFirmaMonitoristaPredefinido,
  cargarFirmaPropiaUsuario,
} from '../firmas-predefinidas';
import type { FirmaOfflineCapturada } from '../campo-offline';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROL_MONITORISTA } from '@/modules/auth/monitorista-access';

export interface CapturaFirmasOfflinePanelProps {
  hasColaborador: boolean;
  nombreEvaluado?: string;
  dniEvaluado?: string;
  labelCliente?: string;
  onFinalizar: (firmas: FirmaOfflineCapturada[]) => void;
}

const inputNombreCls =
  'mt-1 w-full border border-gray-300 dark:border-white/10 rounded-lg px-3 py-2 text-sm bg-white dark:bg-slate-900/50 text-gray-800 dark:text-white';
const inputNombreReadonlyCls = `${inputNombreCls} bg-gray-50 dark:bg-slate-900/30 cursor-default`;

export function CapturaFirmasOfflinePanel({
  hasColaborador,
  nombreEvaluado,
  dniEvaluado,
  labelCliente = 'Jefe SSOMAC / Representante SM',
  onFinalizar,
}: CapturaFirmasOfflinePanelProps) {
  const [metodoTrabajador, setMetodoTrabajador] = useState<'imagen' | 'digital'>('imagen');
  const [metodoCliente, setMetodoCliente] = useState<'imagen' | 'digital'>('imagen');
  const [firmaTrabajador, setFirmaTrabajador] = useState<string | null>(null);
  const [firmaMonitorista, setFirmaMonitorista] = useState<string | null>(null);
  const [firmaCliente, setFirmaCliente] = useState<string | null>(null);
  const [nombreMonitorista, setNombreMonitorista] = useState('');
  const [nombreCliente, setNombreCliente] = useState('');
  const [cargandoPredefinida, setCargandoPredefinida] = useState(false);
  const [monitoristaSeleccionado, setMonitoristaSeleccionado] = useState<string | null>(null);

  const { usuario: usuarioAuth } = useAuth();
  const esMonitoristaLogueado = usuarioAuth?.rol?.nombre?.toLowerCase() === ROL_MONITORISTA;
  const limpiar = (s: string | undefined) => (s ?? '').replace(/^[,\s]+|[,\s]+$/g, '').trim();
  const nombreLogueado = usuarioAuth
    ? [limpiar(usuarioAuth.apellidos), limpiar(usuarioAuth.nombres)].filter(Boolean).join(', ')
    : '';
  const predefinidoUsuario = esMonitoristaLogueado && nombreLogueado
    ? buscarMonitoristaPredefinido(nombreLogueado)
    : undefined;
  const firmaPropiaUrl = esMonitoristaLogueado ? (usuarioAuth?.firmaImagenUrl ?? null) : null;
  // Con sesión de monitorista el selector no es una elección: muestra su propio
  // nombre. Solo se cae a la lista de firmas predefinidas cuando quien captura
  // la ficha offline tiene otro rol.
  const monitoristasVisibles = esMonitoristaLogueado
    ? []
    : [...MONITORISTAS_PREDEFINIDOS];

  // Precarga la firma del monitorista logueado: primero la que registró desde el
  // panel de firmas (`/auth/me/firma`, cacheada para uso offline) y si no tiene,
  // la imagen predefinida de su nombre. Sin ninguna de las dos, el recuadro
  // queda vacío para que suba una foto (.png, .jpg, .jpeg).
  useEffect(() => {
    if (!esMonitoristaLogueado || monitoristaSeleccionado || !nombreLogueado) return;
    void (async () => {
      setCargandoPredefinida(true);
      const base64 =
        (firmaPropiaUrl ? await cargarFirmaPropiaUsuario(firmaPropiaUrl) : null) ??
        (predefinidoUsuario
          ? await cargarFirmaMonitoristaPredefinido(predefinidoUsuario.archivo)
          : null);
      setCargandoPredefinida(false);
      setNombreMonitorista(nombreLogueado);
      setMonitoristaSeleccionado(nombreLogueado);
      if (base64) setFirmaMonitorista(base64);
    })();
  }, [
    esMonitoristaLogueado,
    monitoristaSeleccionado,
    nombreLogueado,
    firmaPropiaUrl,
    predefinidoUsuario,
  ]);

  const seleccionarMonitoristaPredefinido = async (m: (typeof MONITORISTAS_PREDEFINIDOS)[number]) => {
    setCargandoPredefinida(true);
    setMonitoristaSeleccionado(m.nombre);
    const base64 = await cargarFirmaMonitoristaPredefinido(m.archivo);
    setCargandoPredefinida(false);
    if (base64) {
      setFirmaMonitorista(base64);
      setNombreMonitorista(m.nombre);
    } else {
      setMonitoristaSeleccionado(null);
    }
  };

  const finalizar = () => {
    const firmas: FirmaOfflineCapturada[] = [];
    if (hasColaborador && firmaTrabajador) {
      firmas.push({
        rolFirmante: 'trabajador_evaluado',
        imagenBase64: firmaTrabajador,
        nombreFirmante: nombreEvaluado,
        dniFirmante: dniEvaluado,
      });
    }
    if (firmaMonitorista) {
      firmas.push({
        rolFirmante: 'monitorista',
        imagenBase64: firmaMonitorista,
        nombreFirmante: nombreMonitorista.trim() || undefined,
      });
    }
    if (firmaCliente) {
      firmas.push({
        rolFirmante: 'cliente',
        imagenBase64: firmaCliente,
        nombreFirmante: nombreCliente.trim() || undefined,
      });
    }
    onFinalizar(firmas);
  };

  return (
    <div>
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-4 text-center">
        Capture las firmas que tenga disponibles ahora. Las que deje en blanco quedarán pendientes en{' '}
        <span className="font-semibold">Firmas pendientes</span> hasta que vuelva la conexión.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
        {/* ── Colaborador ── */}
        <div className="flex flex-col h-full min-h-[280px]">
          {hasColaborador ? (
            <>
              <SelectorMetodoFirma
                metodo={metodoTrabajador}
                onChange={(m) => {
                  setMetodoTrabajador(m);
                  setFirmaTrabajador(null);
                }}
              />
              <div className="flex-1">
                {metodoTrabajador === 'imagen' ? (
                  <FirmaImagenUpload label="Firma: Colaborador" value={firmaTrabajador} onChange={setFirmaTrabajador} />
                ) : (
                  <SignaturePad
                    label="Firma: Colaborador"
                    value={firmaTrabajador}
                    onChange={setFirmaTrabajador}
                    placeholder="Firme aquí con el dedo, mouse o lápiz óptico"
                  />
                )}
              </div>
              <label className="block text-xs text-gray-500 dark:text-gray-400 mt-2">
                Apellidos y nombres:
                <input type="text" readOnly value={nombreEvaluado ?? ''} className={inputNombreReadonlyCls} />
              </label>
            </>
          ) : (
            <div className="flex flex-col flex-1 rounded-2xl border border-gray-200 dark:border-white/10 bg-gray-50/80 dark:bg-slate-900/30 p-4 min-h-[280px] justify-center">
              <p className="text-sm font-semibold text-gray-600 dark:text-gray-400 text-center">
                Colaborador — NO APLICA
              </p>
            </div>
          )}
        </div>

        {/* ── Monitorista ── */}
        <div className="flex flex-col h-full min-h-[280px]">
          <select
            value={monitoristaSeleccionado ?? ''}
            disabled={cargandoPredefinida || esMonitoristaLogueado}
            aria-label="Monitorista que firma"
            onChange={(e) => {
              const nombre = e.target.value;
              if (!nombre) return;
              const m = MONITORISTAS_PREDEFINIDOS.find((x) => x.nombre === nombre);
              if (m) void seleccionarMonitoristaPredefinido(m);
            }}
            className="w-full text-[11px] font-semibold py-1.5 px-2 mb-2 rounded-lg border border-gray-300 dark:border-white/20 bg-gray-100 dark:bg-white/10 text-gray-700 dark:text-gray-300 disabled:opacity-70 disabled:cursor-not-allowed"
          >
            {esMonitoristaLogueado && nombreLogueado ? (
              <option value={nombreLogueado}>{nombreLogueado}</option>
            ) : (
              <option value="">Seleccione monitorista…</option>
            )}
            {monitoristasVisibles.map((m) => (
              <option key={m.nombre} value={m.nombre}>
                {m.nombre}
              </option>
            ))}
          </select>
          <div className="flex-1">
            <FirmaImagenUpload
              label="Firma: Monitorista (opcional)"
              value={firmaMonitorista}
              onChange={(v) => {
                setFirmaMonitorista(v);
                // Con sesión de monitorista la identidad no depende de la firma:
                // quitar la imagen no debe borrar su nombre del selector.
                if (!v && !esMonitoristaLogueado) setMonitoristaSeleccionado(null);
              }}
              placeholder={
                esMonitoristaLogueado
                  ? 'Opcional: suba una foto o escaneo (.png, .jpg, .jpeg), o cárguela una sola vez en "Mi firma"'
                  : undefined
              }
              disabled={cargandoPredefinida}
            />
          </div>
          <label className="block text-xs text-gray-500 dark:text-gray-400 mt-2">
            Apellidos y nombres:
            <input
              type="text"
              value={nombreMonitorista}
              onChange={(e) => setNombreMonitorista(e.target.value)}
              placeholder="Nombre del monitorista"
              readOnly={esMonitoristaLogueado}
              className={esMonitoristaLogueado ? inputNombreReadonlyCls : inputNombreCls}
            />
          </label>
        </div>

        {/* ── Cliente / Jefe SSOMAC ── */}
        <div className="flex flex-col h-full min-h-[280px]">
          <SelectorMetodoFirma
            metodo={metodoCliente}
            onChange={(m) => {
              setMetodoCliente(m);
              setFirmaCliente(null);
            }}
          />
          <div className="flex-1">
            {metodoCliente === 'imagen' ? (
              <FirmaImagenUpload label={`Firma: ${labelCliente}`} value={firmaCliente} onChange={setFirmaCliente} />
            ) : (
              <SignaturePad
                label={`Firma: ${labelCliente}`}
                value={firmaCliente}
                onChange={setFirmaCliente}
                placeholder="Firme aquí con el dedo, mouse o lápiz óptico"
              />
            )}
          </div>
          <label className="block text-xs text-gray-500 dark:text-gray-400 mt-2">
            Apellidos y nombres:
            <input
              type="text"
              value={nombreCliente}
              onChange={(e) => setNombreCliente(e.target.value)}
              placeholder={`Nombre del ${labelCliente}`}
              className={inputNombreCls}
            />
          </label>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <button
          type="button"
          onClick={finalizar}
          className="px-5 py-3 rounded-xl bg-project text-on-project font-bold text-sm hover:bg-project-hover"
        >
          Guardar ficha y firmas capturadas
        </button>
      </div>
    </div>
  );
}
