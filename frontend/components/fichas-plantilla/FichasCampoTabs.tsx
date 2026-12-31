'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  IconClipboardList,
  IconClipboardCheck,
  IconRadar2,
  IconFileText,
  IconProgressCheck,
  IconChecklist,
  IconCloudUpload,
  IconInbox,
  IconCircleCheck,
  IconReportAnalytics,
} from '@tabler/icons-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { contarPendientesPlantilla, suscribirPendientesPlantilla } from '@/modules/fichas-plantilla/plantilla-offline';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { useEspacioActivo } from '@/modules/espacios/useEspacioActivo';
import { rutaVisibleParaTenant } from '@/lib/menu-tenant';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

/**
 * Navegación del módulo de Cadenas de Cerro Verde.
 *
 * Antes eran **7 pestañas planas** (Fichas, Borradores, Por completar, Firmas,
 * Revisión, Aprobadas, Revisadas) que mezclaban dos audiencias distintas en la
 * misma fila. Ahora son 3, agrupadas por a quién le sirven — mismo patrón que
 * el módulo `/campo` de San Martín, que ya agrupa Borradores + Observadas bajo
 * "Seguimiento":
 *
 *  - **Fichas** — el selector de agente para arrancar una cadena nueva.
 *  - **Seguimiento** — todo lo que es "mis cadenas" (una cadena pertenece a una
 *    sola persona): Borradores, Por completar, Revisadas y Sincronización.
 *  - **Revisión** — la bandeja de gabinete: Pendientes y Aprobadas.
 *  - **Informes** — cadenas ya autorizadas por gabinete, listas para exportar
 *    en el formato oficial. Antes era un módulo aparte del sidebar; se reunió
 *    aquí porque su audiencia (gabinete) ya vive en esta pantalla.
 *
 * "Firmas" desapareció: era un listado de solo lectura heredado de San Martín
 * (captura de firmas físicas de colaborador/supervisor) que CV no usa. El flujo
 * real de firma vive en el sidebar: "Mi firma" + "Cadenas por firmar".
 */
export type FichasCampoTab = 'fichas' | 'seguimiento' | 'revision';

export type VistaSeguimiento = 'borradores' | 'por-completar' | 'revisadas' | 'sincronizacion';
export type VistaRevision = 'pendientes' | 'aprobadas' | 'informes';
export type VistaCadenas = VistaSeguimiento | VistaRevision;

interface TabDef {
  id: FichasCampoTab;
  label: string;
  icon: React.ReactNode;
}

const TABS: TabDef[] = [
  { id: 'fichas', label: 'Fichas', icon: <IconClipboardList size={16} /> },
  { id: 'seguimiento', label: 'Seguimiento', icon: <IconRadar2 size={16} /> },
  { id: 'revision', label: 'Revisión', icon: <IconClipboardCheck size={16} /> },
];

export interface VistaDef {
  id: VistaCadenas;
  label: string;
  icon: React.ReactNode;
}

export const VISTAS_SEGUIMIENTO: VistaDef[] = [
  { id: 'borradores', label: 'Borradores', icon: <IconFileText size={15} /> },
  { id: 'por-completar', label: 'Por completar', icon: <IconProgressCheck size={15} /> },
  { id: 'revisadas', label: 'Revisadas', icon: <IconChecklist size={15} /> },
  { id: 'sincronizacion', label: 'Sincronización', icon: <IconCloudUpload size={15} /> },
];

export const VISTAS_REVISION: VistaDef[] = [
  { id: 'pendientes', label: 'Pendientes', icon: <IconInbox size={15} /> },
  { id: 'aprobadas', label: 'Aprobadas', icon: <IconCircleCheck size={15} /> },
  { id: 'informes', label: 'Informes', icon: <IconReportAnalytics size={15} /> },
];

/**
 * Query param con el id de la ficha recién guardada. La vista Borradores lo
 * usa para resaltarla: al guardar un borrador el monitorista aterriza ahí y
 * tiene que reconocer de inmediato cuál es la que acaba de llenar.
 */
export const PARAM_BORRADOR_NUEVO = 'nuevo';

/** URL de la vista Borradores, resaltando opcionalmente una ficha. La usan las
 *  12 pantallas de agente al guardar; la firma no cambió al reestructurar. */
export function urlBorradoresPlantilla(proyectoId: string, fichaId?: string): string {
  const params = new URLSearchParams({ tab: 'seguimiento', vista: 'borradores' });
  if (proyectoId) params.set('proyectoId', proyectoId);
  if (fichaId) params.set(PARAM_BORRADOR_NUEVO, fichaId);
  return enEspacio(`/cadenas?${params.toString()}`);
}

/**
 * Monitorista: solo sus propias cadenas — no participa del flujo de revisión.
 * Gabinete NO ve "Seguimiento" ni "Fichas": esas pestañas son para quien llena
 * cadenas en campo (Fichas para arrancar una, Seguimiento para su propio
 * avance — Borradores, Por completar, Revisadas, Sincronización) y gabinete no
 * llena fichas de campo — solo revisa y aprueba lo que ya llegó. Antes se le
 * mostraba Borradores/Revisadas "para dar contexto", pero eran bandejas
 * ajenas: Borradores es privado de cada autor y "Revisadas" lista las cadenas
 * propias, así que para gabinete salían siempre vacías o irrelevantes; lo
 * mismo con "Fichas" (pedido explícito del cliente 2026-08-19: un
 * gabinetista no debe ver el selector de agente para crear cadenas nuevas).
 * Pedido explícito del cliente (2026-08-10 y 2026-08-11): ocultar por rol,
 * no solo bloquear el contenido. La bandeja "Aprobadas" ya cubre el historial
 * de aprobación de TODO gabinete (ver `CadenasAprobadasTabContent`), ahora
 * accesible como sub-vista de "Revisión".
 */
export function tabsVisiblesParaRol(
  rolNombre: string | undefined,
  /** Modo híbrido: SOLO afecta a monitorista — deja en pausa sus pestañas de
   *  campo y ve las de gabinete mientras dure. Un gabinetista no se reasigna
   *  a monitorista por esta vía, así que su flag `hibrido` no cambia nada acá.
   *  Lo activa el líder/supervisor desde "Equipo de trabajo"
   *  (ver `modules/fichas-plantilla/equipo-trabajo.api`). */
  hibrido = false,
  capturaHabilitada = true,
): FichasCampoTab[] {
  const rol = rolNombre?.toLowerCase();
  if (rol === 'monitorista') return hibrido ? ['revision'] : capturaHabilitada ? ['fichas', 'seguimiento'] : ['seguimiento'];
  if (rol === 'gabinete') return ['revision'];
  return TABS.filter(t => t.id !== 'fichas' || capturaHabilitada).map((t) => t.id);
}

/** Sub-vistas habilitadas dentro de una pestaña, según el rol. */
export function vistasVisiblesParaRol(
  tab: FichasCampoTab,
  rolNombre: string | undefined,
  hibrido = false,
  informesHabilitados = true,
): VistaDef[] {
  const rol = hibrido && rolNombre?.toLowerCase() === 'monitorista' ? 'gabinete' : rolNombre?.toLowerCase();
  if (tab === 'revision') return VISTAS_REVISION.filter(v => v.id !== 'informes' || informesHabilitados);
  if (tab !== 'seguimiento') return [];
  // Gabinete ya no llega a "Seguimiento" (ver `tabsVisiblesParaRol`) — ni
  // siquiera en modo híbrido, porque ese flag no aplica a gabinete (un solo
  // sentido: monitorista → gabinete). Si aterriza ahí por una URL vieja no se
  // le abre ninguna sub-vista y la página lo devuelve a una pestaña permitida.
  if (rol === 'gabinete') return [];
  return VISTAS_SEGUIMIENTO;
}

/**
 * Traduce `?tab=` a la pestaña actual. Acepta los valores de la estructura
 * anterior (7 pestañas planas) para que los enlaces ya compartidos —y el
 * historial del navegador— sigan aterrizando donde corresponde.
 */
export function fichasCampoTabFromSearchParams(value: string | null): FichasCampoTab {
  switch (value) {
    case 'seguimiento':
    case 'borradores':
    case 'por-completar':
    case 'revisadas':
    case 'sincronizacion':
    // "Firmas" ya no existe como pestaña; el flujo real está en el sidebar.
    case 'firmas':
      return 'seguimiento';
    case 'revision':
    case 'aprobadas':
    // "Informes" dejó de ser pestaña propia y ahora vive como sub-vista de
    // Revisión (pedido del cliente 2026-08-14: reunirlo con las bandejas de
    // gabinete). Los enlaces antiguos `?tab=informes` siguen aterrizando ahí.
    case 'informes':
      return 'revision';
    default:
      return 'fichas';
  }
}

/** Sub-vista activa, resolviendo también los `?tab=` antiguos. */
export function vistaCadenasFromSearchParams(
  tab: FichasCampoTab,
  tabParam: string | null,
  vistaParam: string | null,
): VistaCadenas | null {
  // Fichas es la única pantalla plana sin sub-navegación.
  if (tab === 'fichas') return null;

  const permitidas: VistaCadenas[] =
    tab === 'revision'
      ? VISTAS_REVISION.map((v) => v.id)
      : VISTAS_SEGUIMIENTO.map((v) => v.id);

  if (vistaParam && (permitidas as string[]).includes(vistaParam)) {
    return vistaParam as VistaCadenas;
  }
  // Enlaces de la estructura anterior: `?tab=por-completar` sin `vista`.
  if (tabParam && (permitidas as string[]).includes(tabParam)) {
    return tabParam as VistaCadenas;
  }
  if (tabParam === 'aprobadas') return 'aprobadas';
  return tab === 'revision' ? 'pendientes' : 'borradores';
}

export function FichasCampoTabsNav({
  active,
  vista,
  onVista,
}: {
  active: FichasCampoTab;
  /** Sub-vista activa; `null` en la pestaña Fichas, que no tiene. */
  vista: VistaCadenas | null;
  onVista: (v: VistaCadenas) => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  const espacio = useEspacioActivo();
  // Avisos in-app: cadenas devueltas a corregir y cadenas sin subir.
  const [porCorregir, setPorCorregir] = useState(0);
  const [porSincronizar, setPorSincronizar] = useState(0);

  const visibles = tabsVisiblesParaRol(usuario?.rol?.nombre, usuario?.hibrido, rutaVisibleParaTenant(espacio, '/campo'));
  const tabsMostrados = TABS.filter((tab) => visibles.includes(tab.id));
  const vistas = vistasVisiblesParaRol(active, usuario?.rol?.nombre, usuario?.hibrido, rutaVisibleParaTenant(espacio, '/informes'));

  useEffect(() => {
    let vivo = true;
    apiFetch<{ estado: string }[]>('/monitoreo/fichas/revisadas-mias')
      .then((data) => {
        if (vivo) setPorCorregir(data.filter((f) => f.estado === 'observado').length);
      })
      .catch(() => {
        /* sin permisos o sin sesión: el aviso simplemente no se muestra */
      });
    return () => {
      vivo = false;
    };
  }, [active, vista]);

  // El badge de sincronización cuenta lo guardado en ESTE dispositivo, no en la
  // API: es exactamente lo que al usuario le falta subir.
  useEffect(() => {
    let vivo = true;
    const recontar = () => {
      void contarPendientesPlantilla()
        .then((n) => {
          if (vivo) setPorSincronizar(n);
        })
        .catch(() => {});
    };
    const timer = window.setTimeout(recontar, 0);
    const desuscribir = suscribirPendientesPlantilla(recontar);
    return () => {
      vivo = false;
      window.clearTimeout(timer);
      desuscribir();
    };
  }, []);

  const irATab = (tab: FichasCampoTab) => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete('vista');
    if (tab === 'fichas') params.delete('tab');
    else params.set('tab', tab);
    const query = params.toString();
    router.push(enEspacio(`/cadenas${query ? `?${query}` : ''}`));
  };

  const badgeDeTab = (tab: FichasCampoTab): number =>
    tab === 'seguimiento' ? porCorregir + porSincronizar : 0;

  const badgeDeVista = (id: VistaCadenas): number => {
    if (id === 'revisadas') return porCorregir;
    if (id === 'sincronizacion') return porSincronizar;
    return 0;
  };

  return (
    <div className="w-full flex flex-col gap-3">
      <div className="flex w-full items-center gap-1.5 rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] p-1.5">
        {tabsMostrados.map((tab) => {
          const isActive = tab.id === active;
          const badge = badgeDeTab(tab.id);
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => irATab(tab.id)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm transition-all duration-300 ease-out ${
                isActive
                  ? 'font-semibold'
                  : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)]'
              }`}
              style={
                isActive
                  ? {
                      color: PLANTILLA_ACCENT,
                      background: 'color-mix(in srgb, var(--lg-primary) 10%, transparent)',
                      boxShadow:
                        'inset 0 0 0 1px color-mix(in srgb, var(--lg-primary) 35%, transparent), 0 4px 14px color-mix(in srgb, var(--lg-primary) 12%, transparent)',
                    }
                  : undefined
              }
            >
              <span
                className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors duration-300"
                style={{
                  color: isActive ? PLANTILLA_ACCENT : undefined,
                  background: isActive ? 'color-mix(in srgb, var(--lg-primary) 14%, transparent)' : 'var(--lg-overlay-medium)',
                }}
              >
                {tab.icon}
              </span>
              {tab.label}
              {!isActive && badge > 0 && (
                <span
                  className="ml-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white"
                  style={{ background: '#e5484d' }}
                  title={`${badge} cadena(s) requieren tu atención`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Sub-navegación de la pestaña activa */}
      {vistas.length > 0 && vista && (
        <div className="inline-flex w-full sm:w-auto items-center gap-1 self-start rounded-xl bg-[var(--lg-overlay-soft)] p-1">
          {vistas.map((v) => {
            const activa = v.id === vista;
            const badge = badgeDeVista(v.id);
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onVista(v.id)}
                aria-current={activa ? 'page' : undefined}
                className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-[12.5px] font-semibold transition-all duration-200 ${
                  activa
                    ? ''
                    : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)]'
                }`}
                style={
                  activa
                    ? {
                        color: PLANTILLA_ACCENT,
                        background: 'color-mix(in srgb, var(--lg-primary) 12%, transparent)',
                        boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--lg-primary) 28%, transparent)',
                      }
                    : undefined
                }
              >
                {v.icon}
                {v.label}
                {badge > 0 && (
                  <span
                    className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
                    style={{ background: '#e5484d' }}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
