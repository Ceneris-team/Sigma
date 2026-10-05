'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  IconBell,
  IconChevronDown,
  IconChevronLeft,
  IconLogout,
  IconMoon,
  IconSettings,
  IconSun,
} from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { rutaConfiguracionProyecto } from '@/modules/auth/acceso-espacios';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
import { colorDeRol } from '@/modules/roles/roles-colores';
import { useEspacioActivo, type EspacioActivo } from '@/modules/espacios/useEspacioActivo';
import { useRutaEspacio } from '@/modules/espacios/useRutaEspacio';
import { useTheme } from '@/modules/theme/ThemeContext';
import { acento, variablesAcento } from '@/modules/theme/acento';
import { useContadorSolicitudes } from '@/modules/ausencias/hooks/useContadorSolicitudes';
import { useAlertasCalibracion } from '@/modules/equipos/hooks';
import {
  entradaMenu,
  moduloDeRuta,
  subItemActivo,
  tituloDeRuta,
  type BadgeNav,
  type SubItemNav,
} from '@/lib/modulos-rutas';

/**
 * Shell único de la plataforma (Fase 3, tarea 2): el diseño de Cerro Verde,
 * con día/noche, para San Martín, Cerro Verde y cualquier proyecto nuevo.
 *
 * El menú lo decide el API (módulos encendidos en el programa y visibles para
 * el rol: GET /configuracion-espacio/:codigo/navegacion); a dónde lleva cada
 * módulo, sus subítems y los títulos de página salen de lib/modulos-rutas.
 * De San Martín se conservan los subítems colapsables y los contadores.
 */

interface ItemMenu {
  clave: string;
  label: string;
  icono: string;
  /** Relativo al espacio, como en lib/modulos-rutas; se completa al pintar el enlace. */
  href: string;
  subItems?: SubItemNav[];
  badge?: BadgeNav;
}

function construirMenu(espacio: EspacioActivo): ItemMenu[] {
  return espacio.modulos.flatMap((m) => {
    const entrada = entradaMenu(m.clave, espacio.plantilla);
    if (!entrada) return [];
    return [
      {
        clave: m.clave,
        label: m.etiqueta,
        icono: m.icono ?? 'apps',
        href: entrada.href,
        subItems: entrada.subItems,
        badge: entrada.badge,
      },
    ];
  });
}

function BadgeSolicitudes() {
  const { count } = useContadorSolicitudes();
  return <Contador n={count} />;
}

function BadgeAlertas() {
  const { noLeidas } = useAlertasCalibracion();
  return <Contador n={noLeidas.length} />;
}

function Contador({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="ml-auto min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-semibold flex items-center justify-center leading-none">
      {n > 99 ? '99+' : n}
    </span>
  );
}

function Badge({ tipo }: { tipo?: BadgeNav }) {
  if (tipo === 'solicitudes-ausencia') return <BadgeSolicitudes />;
  if (tipo === 'alertas-calibracion') return <BadgeAlertas />;
  return null;
}

/** Campana de la barra superior: alertas de calibración. Solo con el módulo Equipos visible. */
function CampanaAlertas() {
  const { noLeidas } = useAlertasCalibracion();
  const ruta = useRutaEspacio();
  const n = noLeidas.length;
  return (
    <Link
      href={ruta('/equipos/alertas')}
      className="relative flex items-center justify-center h-10 w-10 rounded-lg border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors"
      aria-label={n > 0 ? `${n} alertas pendientes` : 'Notificaciones'}
    >
      <IconBell size={18} />
      {n > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-[3px] text-[9px] font-bold rounded-full bg-red-500 text-white flex items-center justify-center leading-none">
          {n > 99 ? '99+' : n}
        </span>
      )}
    </Link>
  );
}

function BarraLateral({ espacio, menu }: { espacio: EspacioActivo; menu: ItemMenu[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const ruta = useRutaEspacio();
  const { usuario, logout } = useAuth();
  const { theme } = useTheme();
  const A = acento(espacio.colorRgb, theme === 'light');
  const moduloActual = moduloDeRuta(pathname);
  const [abierto, setAbierto] = useState<string | null>(moduloActual);

  // Al navegar, se despliega el grupo de la página actual.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (moduloActual) setAbierto(moduloActual);
  }, [moduloActual]);

  const claseItem = (activo: boolean) =>
    `group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-300 ease-out ${
      activo
        ? 'font-semibold text-[var(--lg-on-surface)]'
        : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)]'
    }`;

  return (
    <aside
      style={{ visibility: espacio.resuelta ? 'visible' : 'hidden' }}
      className="fixed left-0 top-0 bottom-0 z-40 flex w-[250px] flex-col border-r border-[var(--lg-overlay-border)] bg-[var(--lg-surface)]/95 backdrop-blur-xl"
    >
      <div className="flex items-center gap-3 px-5 h-[74px] border-b border-[var(--lg-overlay-border)]">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{
            border: `1px solid ${A.alfa(0.45)}`,
            color: A.solido,
            boxShadow: `0 0 16px ${A.alfa(0.22)}`,
            background: A.alfa(0.06),
          }}
        >
          <span className="material-symbols-outlined">{espacio.icono}</span>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--lg-on-surface)] leading-tight truncate">{espacio.nombre}</p>
          <p className="text-[10px] tracking-wider text-[var(--lg-on-surface-variant)] uppercase truncate">
            Gestión operativa
          </p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <span className="block px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
          Módulos
        </span>
        <div className="flex flex-col gap-1">
          {menu.map((item) => {
            const activo = moduloActual === item.clave;
            const desplegado = !!item.subItems && abierto === item.clave;
            const icono = (
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-300"
                style={{
                  color: activo ? A.solido : undefined,
                  background: activo ? A.alfa(0.12) : 'var(--lg-overlay-medium)',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                  {item.icono}
                </span>
              </span>
            );
            const marcaActiva = activo && (
              <span
                className="animate-nav-bar-in absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full"
                style={{ background: A.solido, boxShadow: `0 0 8px ${A.alfa(0.5)}` }}
              />
            );
            const estiloActivo = activo
              ? { background: A.alfa(0.1), boxShadow: `inset 0 0 0 1px ${A.alfa(0.3)}` }
              : undefined;

            if (!item.subItems) {
              return (
                <Link key={item.clave} href={ruta(item.href)} className={claseItem(activo)} style={estiloActivo}>
                  {marcaActiva}
                  {icono}
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.badge ? (
                    <Badge tipo={item.badge} />
                  ) : (
                    activo && (
                      <span className="h-1.5 w-1.5 rounded-full animate-pulse-dot" style={{ background: A.solido }} />
                    )
                  )}
                </Link>
              );
            }

            const subActivo = activo ? subItemActivo(item.subItems, pathname) : null;
            return (
              <div key={item.clave}>
                <button
                  type="button"
                  onClick={() => setAbierto(desplegado ? null : item.clave)}
                  className={claseItem(activo)}
                  style={estiloActivo}
                  aria-expanded={desplegado}
                >
                  {marcaActiva}
                  {icono}
                  <span className="flex-1 truncate text-left">{item.label}</span>
                  <IconChevronDown
                    size={14}
                    className={`shrink-0 transition-transform duration-200 ${desplegado ? 'rotate-180' : ''}`}
                  />
                </button>
                {desplegado && (
                  <div className="ml-[22px] mt-1 mb-1 flex flex-col gap-0.5 border-l border-[var(--lg-overlay-border)] pl-3">
                    {item.subItems.map((sub) => {
                      const esActivo = sub.href === subActivo;
                      return (
                        <Link
                          key={sub.href}
                          href={ruta(sub.href)}
                          className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${
                            esActivo
                              ? 'font-semibold'
                              : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)]'
                          }`}
                          style={esActivo ? { color: A.solido, background: A.alfa(0.08) } : undefined}
                        >
                          <span className="flex-1 truncate">{sub.label}</span>
                          <Badge tipo={sub.badge} />
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </nav>

      {/* El selector de espacios es solo del owner. */}
      {usuario?.rol?.nombre === ROL_OWNER && (
        <div className="px-3 pb-2">
          <button
            onClick={() => router.push('/seleccionar-espacio')}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-[13px] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors"
          >
            <IconChevronLeft size={16} />
            Volver a proyectos
          </button>
        </div>
      )}

      {/* Un administrador configura SU proyecto desde aquí. Ver modules/auth/acceso-espacios. */}
      {rutaConfiguracionProyecto(usuario) && (
        <div className="px-3 pb-2">
          <button
            onClick={() => router.push(rutaConfiguracionProyecto(usuario)!)}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-[13px] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors"
          >
            <IconSettings size={16} />
            Configuración del proyecto
          </button>
        </div>
      )}

      <div className="border-t border-[var(--lg-overlay-border)] px-4 py-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold"
            style={{
              background: `${colorDeRol(usuario?.rol?.nombre)}26`,
              color: colorDeRol(usuario?.rol?.nombre),
              border: `1px solid ${colorDeRol(usuario?.rol?.nombre)}66`,
            }}
          >
            {usuario ? `${usuario.nombres[0] ?? ''}${usuario.apellidos[0] ?? ''}`.toUpperCase() : '?'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium text-[var(--lg-on-surface)]">
              {usuario ? `${usuario.nombres} ${usuario.apellidos}` : 'Usuario'}
            </p>
            <p className="truncate text-[10px]" style={{ color: colorDeRol(usuario?.rol?.nombre) }}>
              {usuario?.rol?.etiqueta ?? ''}
              {usuario?.hibrido && ' · Híbrido'}
            </p>
          </div>
          <button
            onClick={() => void logout()}
            className="shrink-0 text-[var(--lg-on-surface-variant)] transition-colors hover:text-red-400"
            aria-label="Cerrar sesión"
          >
            <IconLogout size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
}

export function AppShell({
  children,
  sinShell = false,
  contenidoClassName,
}: {
  children: React.ReactNode;
  /** Sin barra lateral ni superior (p. ej. una ficha incrustada en el iframe de "Ver versión"). */
  sinShell?: boolean;
  /** Por defecto, el margen al que están hechas las pantallas de cada plantilla. */
  contenidoClassName?: string;
}) {
  const pathname = usePathname();
  const espacio = useEspacioActivo();
  const { theme, toggleTheme } = useTheme();
  const menu = useMemo(() => construirMenu(espacio), [espacio]);
  const A = acento(espacio.colorRgb, theme === 'light');

  const clave = moduloDeRuta(pathname);
  const titulo =
    tituloDeRuta(pathname, espacio.plantilla) ?? espacio.modulos.find((m) => m.clave === clave)?.etiqueta ?? espacio.nombre;
  const conEquipos = espacio.modulos.some((m) => m.clave === 'equipos');

  useEffect(() => {
    if (titulo) document.title = `${titulo} | SIGMA`;
  }, [titulo]);

  const estilo = variablesAcento(espacio.resuelta ? espacio.colorRgb : null, theme === 'light');

  if (sinShell) {
    return (
      <div className="min-h-screen w-full" style={estilo}>
        <main className="flex-1">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full" style={estilo}>
      <BarraLateral espacio={espacio} menu={menu} />

      <div className="flex min-h-screen flex-col ml-[250px]">
        <header
          style={{ visibility: espacio.resuelta ? 'visible' : 'hidden' }}
          className="sticky top-0 z-30 flex h-[74px] items-center justify-between border-b border-[var(--lg-overlay-border)] bg-[var(--lg-surface)]/90 px-8 backdrop-blur-xl"
        >
          <h1 className="text-lg font-semibold text-[var(--lg-on-surface)]">{titulo}</h1>
          <div className="flex items-center gap-4">
            {conEquipos && <CampanaAlertas />}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex items-center justify-center h-10 w-10 rounded-lg border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors"
              aria-label={`Cambiar a modo ${theme === 'light' ? 'oscuro' : 'claro'}`}
            >
              {theme === 'light' ? <IconMoon size={18} /> : <IconSun size={18} />}
            </button>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: A.solido, background: A.alfa(0.1), border: `1px solid ${A.alfa(0.25)}` }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: A.solido }} />
              Proyecto {espacio.nombre}
            </span>
          </div>
        </header>

        <main className={contenidoClassName ?? (espacio.plantilla === 'CV' ? 'flex-1 p-6 md:p-10' : 'flex-1 p-6')}>
          {children}
        </main>
      </div>
    </div>
  );
}
