'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  IconBell,
  IconChevronDown,
  IconChevronLeft,
  IconDevices,
  IconLogout,
  IconMenu2,
  IconMoon,
  IconSettings,
  IconSun,
  IconX,
} from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { IndicadorOffline } from '@/components/offline/IndicadorOffline';
import { rutaConfiguracionProyecto } from '@/modules/auth/acceso-espacios';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
import { colorDeRol } from '@/modules/roles/roles-colores';
import { useEspacioActivo, type EspacioActivo } from '@/modules/espacios/useEspacioActivo';
import { useRutaEspacio } from '@/modules/espacios/useRutaEspacio';
import { useTheme } from '@/modules/theme/ThemeContext';
import { variablesAcento } from '@/modules/theme/acento';
import { construirPendientes, useResumenProyecto } from '@/modules/informes/resumen-proyecto';
import { construirMenuTenant, rutaVisibleParaTenant, type ItemMenuTenant } from '@/lib/menu-tenant';
import {
  moduloDeRuta,
  subItemActivo,
  tituloDeRuta,
} from '@/lib/modulos-rutas';

/**
 * Shell único de la plataforma (Fase 3, tarea 2): un solo diseño, con
 * día/noche, para todos los programas, también los nuevos.
 *
 * El menú lo decide el API (módulos encendidos en el programa y visibles para
 * el rol: GET /configuracion-espacio/:codigo/navegacion); a dónde lleva cada
 * módulo, sus subítems y los títulos de página salen de lib/modulos-rutas.
 * De San Martín se conservan los subítems colapsables.
 */

/** Campana de la barra superior: los mismos pendientes de "Requiere atención" en Inicio. */
function CampanaPendientes() {
  const pathname = usePathname();
  const ruta = useRutaEspacio();
  const { avance, monitoristas } = useResumenProyecto(true, pathname);
  const n = useMemo(() => (avance ? construirPendientes(avance, monitoristas).length : 0), [avance, monitoristas]);
  return (
    <Link
      href={ruta('/inicio#atencion')}
      className="relative flex items-center justify-center h-10 w-10 rounded-lg border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors"
      aria-label={n > 0 ? `${n} pendientes` : 'Sin pendientes'}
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

function BarraLateral({ espacio, menu, cerrar }: {
  espacio: EspacioActivo;
  menu: ItemMenuTenant[];
  cerrar?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const ruta = useRutaEspacio();
  const { usuario, logout, cerrarSesionEnTodos } = useAuth();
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
        ? 'font-semibold text-[var(--lg-primary)]'
        : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)]'
    }`;

  return (
    <aside
      style={{ visibility: espacio.resuelta ? 'visible' : 'hidden' }}
      className={cerrar
        ? 'flex h-full min-h-0 w-full flex-col bg-[var(--lg-surface)]'
        : 'fixed inset-y-0 left-0 z-40 hidden w-[250px] flex-col border-r border-[var(--lg-overlay-border)] bg-[var(--lg-surface)]/95 backdrop-blur-xl lg:flex'}
    >
      <div className="flex items-center gap-3 px-5 h-[74px] border-b border-[var(--lg-overlay-border)]">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{
            border: '1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)',
            color: 'var(--lg-primary)',
            boxShadow: '0 0 16px color-mix(in srgb, var(--lg-primary) 22%, transparent)',
            background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
          }}
        >
          <>{espacio.identidadVisual?.logo ? <img src={espacio.identidadVisual.logo} alt={espacio.nombre} className="h-9 w-9 object-contain" /> : <span className="material-symbols-outlined">{espacio.icono}</span>}</>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--lg-on-surface)] leading-tight truncate">{`Proyecto ${espacio.nombre}`}</p>
          <p className="text-[10px] tracking-wider text-[var(--lg-on-surface-variant)] uppercase truncate">
            Gestión operativa
          </p>
        </div>
        {cerrar && (
          <button type="button" onClick={cerrar} aria-label="Cerrar menú principal"
            className="ml-auto grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-[var(--lg-overlay-medium)]">
            <IconX size={20} />
          </button>
        )}
      </div>

      <nav aria-label="Módulos del espacio" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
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
                  color: activo ? 'var(--lg-primary)' : undefined,
                  background: activo ? 'color-mix(in srgb, var(--lg-primary) 12%, transparent)' : 'var(--lg-overlay-medium)',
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
                style={{ background: 'var(--lg-primary)', boxShadow: '0 0 8px color-mix(in srgb, var(--lg-primary) 50%, transparent)' }}
              />
            );
            const estiloActivo = activo
              ? { background: 'color-mix(in srgb, var(--lg-primary) 9%, transparent)' }
              : undefined;

            if (!item.subItems) {
              return (
                <Link key={item.clave} href={ruta(item.href)} onNavigate={cerrar} className={claseItem(activo)} style={estiloActivo}>
                  {marcaActiva}
                  {icono}
                  <span className="flex-1 truncate">{item.label}</span>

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
                <div inert={!desplegado} className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-200 ${desplegado ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                  <div className="overflow-hidden">
                  <div className="ml-[22px] mt-1 mb-1 flex flex-col gap-0.5 border-l border-[var(--lg-overlay-border)] pl-3">
                    {item.subItems
                      .filter((sub) => !sub.roles || (usuario?.rol?.nombre && sub.roles.includes(usuario.rol.nombre)))
                      .map((sub) => {
                      const esActivo = sub.href === subActivo;
                      return (
                        <Link
                          key={sub.href}
                          href={ruta(sub.href)}
                          onNavigate={cerrar}
                          className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${
                            esActivo
                              ? 'font-semibold'
                              : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)]'
                          }`}
                          style={esActivo ? { color: 'var(--lg-primary)', background: 'color-mix(in srgb, var(--lg-primary) 8%, transparent)' } : undefined}
                        >
                          <span className="flex-1 truncate">{sub.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                  </div>
                </div>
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

      {rutaVisibleParaTenant(espacio, '/campo/excedencias') && [ROL_OWNER, "administrador"].includes(usuario?.rol?.nombre ?? "") && <Link href={ruta("/campo/excedencias")} className="block px-4 py-3 text-sm text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-primary)]">Límites y excedencias</Link>}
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
          {usuario && usuario.rol?.nombre !== ROL_OWNER && (
            <Link
              href={ruta('/preferencias-notificaciones')}
              className="shrink-0 text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-primary)]"
              aria-label="Mis notificaciones"
              title="Mis notificaciones"
            >
              <IconBell size={16} />
            </Link>
          )}
          {/* HU-19 (SIG-228): cerrar la sesión en todos los dispositivos. */}
          <button
            onClick={() => void cerrarSesionEnTodos()}
            className="shrink-0 text-[var(--lg-on-surface-variant)] transition-colors hover:text-red-400"
            aria-label="Cerrar sesión en todos los dispositivos"
            title="Cerrar sesión en todos los dispositivos"
          >
            <IconDevices size={16} />
          </button>
          <button
            onClick={() => void logout()}
            className="shrink-0 text-[var(--lg-on-surface-variant)] transition-colors hover:text-red-400"
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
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
  const menu = useMemo(() => construirMenuTenant(espacio), [espacio]);
  const menuMovil = useRef<HTMLDialogElement>(null);
  const [menuAbierto, setMenuAbierto] = useState(false);

  const clave = moduloDeRuta(pathname);
  const titulo =
    tituloDeRuta(pathname, espacio.motor) ?? espacio.modulos.find((m) => m.clave === clave)?.etiqueta ?? `Proyecto ${espacio.nombre}`;
  // Los pendientes salen de Informes y solo esta familia tiene el panel al que lleva la campana.
  const conPendientes = espacio.motor === 'pdf_descriptor' && rutaVisibleParaTenant(espacio, '/informes') && rutaVisibleParaTenant(espacio, '/inicio');

  useEffect(() => {
    if (titulo) document.title = `${titulo} | SIGMA`;
  }, [titulo]);

  useEffect(() => { menuMovil.current?.close(); }, [pathname]);
  useEffect(() => {
    if (menuAbierto && !menuMovil.current?.open) menuMovil.current?.showModal();
  }, [menuAbierto]);
  useEffect(() => {
    const escritorio = window.matchMedia('(min-width: 64rem)');
    const cerrarEnEscritorio = () => {
      if (escritorio.matches) menuMovil.current?.close();
    };
    escritorio.addEventListener('change', cerrarEnEscritorio);
    return () => escritorio.removeEventListener('change', cerrarEnEscritorio);
  }, []);

  const hex = espacio.identidadVisual?.primario;
  // El acento elegido en Administración prevalece sobre el primario corporativo.
  const respaldo = hex && /^#[0-9a-f]{6}$/i.test(hex)
    ? [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ')
    : null;
  const estilo = variablesAcento(espacio.resuelta ? espacio.colorRgb || respaldo : null, theme === 'light');

  if (sinShell) {
    return (
      <div data-operacion="" className="min-h-screen w-full" style={estilo}>
        <div id="operacion-portales" />
        <main className="flex-1">{children}</main>
      </div>
    );
  }

  return (
    <div data-operacion="" className="min-h-screen w-full" style={estilo}>
      {/* Los diálogos heredan el acento sin alterar el tema del body ni el de otro proyecto. */}
      <div id="operacion-portales" />
      <BarraLateral espacio={espacio} menu={menu} />
      <dialog
        ref={menuMovil}
        id="menu-espacio-movil"
        aria-label="Menú principal"
        onClose={() => setMenuAbierto(false)}
        className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[calc(100%_-_2rem)] p-0 text-[var(--lg-on-surface)] backdrop:bg-black/50 lg:hidden"
      >
        {menuAbierto && <BarraLateral espacio={espacio} menu={menu} cerrar={() => menuMovil.current?.close()} />}
      </dialog>

      <div className="flex min-h-screen min-w-0 flex-col lg:ml-[250px]">
        <header
          style={{ visibility: espacio.resuelta ? 'visible' : 'hidden' }}
          className={`${moduloDeRuta(pathname) === "inicio" ? "motion-safe:animate-fade-in-up" : ""} sticky top-0 z-30 flex h-[74px] items-center justify-between gap-2 border-b border-[var(--lg-overlay-border)] bg-[var(--lg-surface)]/90 px-3 backdrop-blur-xl lg:px-8`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              aria-label="Abrir menú principal"
              aria-haspopup="dialog"
              aria-controls="menu-espacio-movil"
              aria-expanded={menuAbierto}
              onClick={() => setMenuAbierto(true)}
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-[var(--lg-overlay-border)] lg:hidden"
            >
              <IconMenu2 size={20} />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-[var(--lg-on-surface)] lg:text-lg">{titulo}</h1>
              {espacio.identidadVisual?.encabezado && <p className="truncate text-xs">{espacio.identidadVisual.encabezado}</p>}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 lg:gap-4">
            <IndicadorOffline motor={espacio.resuelta ? espacio.motor : null} />
            {conPendientes && <CampanaPendientes />}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex items-center justify-center h-10 w-10 rounded-lg border border-[var(--lg-overlay-border)] text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)] transition-colors"
              aria-label={`Cambiar a modo ${theme === 'light' ? 'oscuro' : 'claro'}`}
            >
              {theme === 'light' ? <IconMoon size={18} /> : <IconSun size={18} />}
            </button>
          </div>
        </header>

        <main className={`min-w-0 ${contenidoClassName ?? (espacio.motor === 'excel_plantilla' ? 'flex-1 p-3 sm:p-6 md:p-10' : 'flex-1 p-3 sm:p-6')}`}>
          {children}
        </main>
        {espacio.identidadVisual?.pie && <footer className="px-8 py-3 text-white" style={{ background: espacio.identidadVisual.secundario }}>{espacio.identidadVisual.pie}</footer>}
      </div>
    </div>
  );
}
