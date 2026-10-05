'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  IconCalendar,
  IconChevronDown,
  IconChevronLeft,
  IconSettings,
  IconClipboardList,
  IconDeviceDesktopAnalytics,
  IconLayoutDashboard,
  IconLogout,
  IconUsers,
  IconTarget,
  IconAlertTriangle,
  IconBriefcase,
  IconUserCog,
} from '@tabler/icons-react';
import type { MenuType } from '@/app/(dashboard)/layout';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { rutaConfiguracionProyecto } from '@/modules/auth/acceso-espacios';
import { useContadorSolicitudes } from '@/modules/ausencias/hooks/useContadorSolicitudes';
import { ROL_MONITORISTA, ROL_OWNER, esRutaPermitidaParaMonitorista } from '@/modules/auth/monitorista-access';
import SigmaLogo from '@/components/SigmaLogo';

/** Roles (nombre en BD) que pueden administrar monitoristas. Espejo de
 *  ROLES_ADMIN_MONITORISTAS en el backend. */
const ROLES_ADMIN_MONITORISTAS = ['owner', 'administrador', 'lider_proyecto'];


interface SubItem {
  label: string;
  href: string;
  icon?: React.ReactNode;
  badgeKey?: string;
}

interface NavItem {
  icon: React.ReactNode;
  label: string;
  badge?: number;
  href?: string;
  subItems?: SubItem[];
  /** Roles (nombre en BD) que ven el ítem. Ausente = lo ven todos los roles que
   *  ya pasan el filtro de mínimo privilegio de monitorista. */
  roles?: string[];
}

interface NavSection {
  title?: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Principal',
    items: [
      { icon: <IconLayoutDashboard size={17} />, label: 'Inicio', href: '/inicio' },
      {
        icon: <IconCalendar size={17} />,
        label: 'Cronograma',
        subItems: [
          { label: 'Proyectos', href: '/cronograma' },
          { label: 'Vista general', href: '/cronograma/vista-general' },
        ],
      },
    ],
  },
  {
    title: 'Recursos',
    items: [
      {
        icon: <IconUsers size={17} />,
        label: 'Personal',
        subItems: [
          { label: 'Ver personal',  href: '/personal' },
          { label: 'Disponibilidad por periodo', href: '/personal/disponibilidad' },
          { label: 'Habilitaciones', href: '/personal/habilitaciones' },
          { label: 'Ver EMOs',      href: '/personal/emos' },
          { label: 'Alertas EMO',   href: '/personal/alertas' },
        ],
      },
      {
        icon: <IconDeviceDesktopAnalytics size={17} />,
        label: 'Equipos',
        subItems: [
          { label: 'Ver equipos',             href: '/equipos' },
          { label: 'Alertas de calibración',  href: '/equipos/alertas' },
        ],
      },
    ],
  },
  {
    title: 'Comercial',
    items: [
      {
        icon: <IconBriefcase size={17} />,
        label: 'Comercial',
        subItems: [
          { label: 'Pipeline de oportunidades', href: '/comercial/pipeline' },
          { label: 'Alcance de servicio', href: '/comercial' },
        ],
      },
    ],
  },
  {
    title: 'Operaciones',
    items: [
      {
        icon: <IconAlertTriangle size={17} />,
        label: 'Emergencias',
        subItems: [
          { label: 'Ausencias urgentes', href: '/emergencias/ausencias' },
          { label: 'Registro de interrupción', href: '/emergencias/ausencias/registro' },
        ],
      },
      { icon: <IconTarget size={17} />, label: 'Metas de monitoreo', href: '/metas-monitoreo' },
    ],
  },
  {
    title: 'Gestión',
    items: [
      {
        icon: <IconClipboardList size={17} />,
        label: 'Campo',
        subItems: [
          { label: 'Fichas de campo', href: '/campo' },
          { label: 'Mi firma', href: '/mi-firma' },
        ],
      },
      {
        icon: <IconUserCog size={17} />,
        label: 'Administrar monitoristas',
        href: '/admin/monitoristas',
        // Panel de la líder de campo: mismos roles que acepta el backend en
        // /usuarios/monitoristas (MonitoristasController).
        roles: ROLES_ADMIN_MONITORISTAS,
      },
    ],
  },
];

// Flatten for horizontal layout (expand subItems to individual items)
function flattenNavItems(sections: NavSection[]): NavItem[] {
  return sections.flatMap(s =>
    s.items.flatMap(item =>
      item.subItems
        ? item.subItems.map((sub) => ({
            icon: sub.icon ?? item.icon,
            label: sub.label,
            href: sub.href,
          }))
        : [item],
    ),
  );
}

/**
 * Mínimo privilegio: el rol Monitorista de Campo solo ve los módulos
 * habilitados en `esRutaPermitidaParaMonitorista`. Cualquier otro rol ve
 * el menú completo (sin cambios respecto al comportamiento existente).
 */
function filtrarSeccionesPorRol(rolNombre: string | undefined): NavSection[] {
  // Ítems reservados a ciertos roles (p. ej. "Administrar monitoristas"): se
  // ocultan siempre, no solo al monitorista, para no ofrecer un módulo que el
  // backend rechazaría con 403.
  const secciones = NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.roles || (!!rolNombre && item.roles.includes(rolNombre))),
  })).filter((section) => section.items.length > 0);

  if (rolNombre !== ROL_MONITORISTA) return secciones;

  return secciones.map((section) => ({
    ...section,
    items: section.items
      .map((item) => {
        if (item.subItems) {
          const subItems = item.subItems.filter((sub) => esRutaPermitidaParaMonitorista(sub.href));
          return subItems.length ? { ...item, subItems } : null;
        }
        return item.href && esRutaPermitidaParaMonitorista(item.href) ? item : null;
      })
      .filter((item): item is NavItem => item !== null),
  })).filter((section) => section.items.length > 0);
}

interface SidebarProps {
  menuType: MenuType;
  isDark: boolean;
}

export default function Sidebar({ menuType, isDark }: SidebarProps) {
  const [hovered, setHovered] = useState(false);
  const [expandedItem, setExpandedItem] = useState<string | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const { logout, usuario } = useAuth();
  const esOwner = usuario?.rol?.nombre === ROL_OWNER;
  const { count: contadorSolicitudes } = useContadorSolicitudes();

  const navSections = useMemo(() => filtrarSeccionesPorRol(usuario?.rol?.nombre), [usuario?.rol?.nombre]);
  const allNavItems = useMemo(() => flattenNavItems(navSections), [navSections]);

  const isSlim       = menuType === 'slim';
  const isHorizontal = menuType === 'horizontal';
  const expanded     = !isSlim || hovered;

  // Auto-expand items whose subItems include the current route
  useEffect(() => {
    for (const section of navSections) {
      for (const item of section.items) {
        if (item.subItems?.some(sub => pathname.startsWith(sub.href))) {
          const label = item.label;
          Promise.resolve().then(() => setExpandedItem(label));
          return;
        }
      }
    }
  }, [pathname]);

  const bg        = isDark ? 'bg-[#0e1c2f]'          : 'bg-white';
  const border    = isDark ? 'border-white/[0.07]'    : 'border-black/[0.08]';
  const divider   = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)';
  const textMain  = isDark ? 'text-[#7a9ab5]'         : 'text-[#5b7a8e]';
  const textMuted = isDark ? 'text-[#3d5a72]'         : 'text-[#8faab8]';
  const activeBg  = isDark ? 'bg-[#1a3a5c]'           : 'bg-[#deeef9]';
  const activeText= isDark ? 'text-[#5ba3d9]'         : 'text-[#185FA5]';
  const hoverCls  = isDark
    ? 'hover:bg-[#1a3a5c] hover:text-[#5ba3d9]'
    : 'hover:bg-[#deeef9] hover:text-[#185FA5]';

  const isActive = (href?: string) => {
    if (!href) return false;
    if (href === '/') return pathname === '/';
    if (href === '/cronograma') {
      return (
        pathname === '/cronograma' ||
        (/^\/cronograma\/[^/]+/.test(pathname) &&
          !pathname.startsWith('/cronograma/sedes') &&
          !pathname.startsWith('/cronograma/vista-general'))
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  // For sub-items: rutas hermanas no deben activarse con startsWith del prefijo padre
  const isSubActive = (href: string) => {
    if (href === '/cronograma') {
      return (
        pathname === '/cronograma' ||
        (/^\/cronograma\/[^/]+/.test(pathname) &&
          !pathname.startsWith('/cronograma/sedes') &&
          !pathname.startsWith('/cronograma/vista-general'))
      );
    }
    if (href === '/cronograma/sedes') {
      return pathname === '/cronograma/sedes' || pathname.startsWith('/cronograma/sedes/');
    }
    if (href === '/cronograma/vista-general') {
      return pathname === '/cronograma/vista-general';
    }
    if (href === '/personal') {
      return pathname === '/personal';
    }
    if (href === '/personal/disponibilidad') {
      return pathname === '/personal/disponibilidad';
    }
    if (href === '/equipos') {
      return pathname === '/equipos';
    }
    if (href === '/emergencias/ausencias') {
      return pathname === '/emergencias/ausencias';
    }
    if (href === '/comercial') {
      return (
        pathname === '/comercial' ||
        (/^\/comercial\/[^/]+$/.test(pathname) && !pathname.startsWith('/comercial/pipeline'))
      );
    }
    if (href === '/comercial/pipeline') {
      return pathname === '/comercial/pipeline' || pathname.startsWith('/comercial/pipeline/');
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const isParentActive = (item: NavItem) => {
    if (item.href) return isActive(item.href);
    return item.subItems?.some(sub => isSubActive(sub.href)) ?? false;
  };

  const itemBaseCls = (active: boolean, slim: boolean) => `
    flex items-center gap-[10px] w-full rounded-lg text-[13px] cursor-pointer
    transition-colors duration-150 whitespace-nowrap overflow-hidden
    ${slim ? 'justify-center p-[10px]' : 'px-[10px] py-[8px]'}
    ${active ? `${activeBg} ${activeText} font-medium` : `${textMain} ${hoverCls}`}
  `;

  // Botón padre con hijos: solo cambia color de texto, nunca fondo sombreado
  const parentBtnCls = (parentActive: boolean, slim: boolean) => `
    flex items-center gap-[10px] w-full rounded-lg text-[13px] cursor-pointer
    transition-colors duration-150 whitespace-nowrap overflow-hidden
    ${slim ? 'justify-center p-[10px]' : 'px-[10px] py-[8px]'}
    ${parentActive ? `${activeText} font-medium ${hoverCls}` : `${textMain} ${hoverCls}`}
  `;

  // ── HORIZONTAL ──────────────────────────────────────────────────────────────
  if (isHorizontal) {
    return (
      <header className={`flex items-center h-[50px] px-4 border-b ${bg} ${border} flex-shrink-0`}>

        {/* Logo */}
        <div className="flex items-center pr-4 flex-shrink-0" style={{ borderRight: `1px solid ${divider}` }}>
          <SigmaLogo size={38} />
        </div>

        {/* Nav centrada */}
        <nav className="flex-1 flex items-center justify-center gap-[2px]">
          {allNavItems.map((item, i) => {
            const active = isActive(item.href);
            const itemClassName = `
              flex items-center gap-[7px] px-3 h-[34px] rounded-lg text-[12.5px]
              font-medium transition-colors relative flex-shrink-0
              ${active ? `${activeBg} ${activeText}` : `${textMain} ${hoverCls}`}
            `;

            const content = (
              <>
                {item.icon}
                <span>{item.label}</span>
                {(item.badge || (item.label === 'Solicitudes de Ausencia' && contadorSolicitudes > 0)) && (
                  <span className="absolute -top-[3px] -right-[3px] w-[15px] h-[15px] text-[8px] font-medium rounded-full bg-[#185FA5] text-white flex items-center justify-center">
                    {item.label === 'Solicitudes de Ausencia' ? contadorSolicitudes : item.badge}
                  </span>
                )} 
              </>
            );

            return item.href ? (
              <Link key={i} href={item.href} className={itemClassName}>
                {content}
              </Link>
            ) : (
              <button key={i} className={itemClassName}>
                {content}
              </button>
            );
          })}
        </nav>

        {/* Usuario derecha */}
        <div className="flex items-center gap-2 pl-4 flex-shrink-0" style={{ borderLeft: `1px solid ${divider}` }}>
          <div className={`w-[26px] h-[26px] rounded-full flex items-center justify-center text-[10px] font-medium ${activeBg} ${activeText}`}>
            {usuario ? `${usuario.apellidos[0] ?? ''}${usuario.nombres[0] ?? ''}`.toUpperCase() : '?'}
          </div>
          <span className={`text-[12px] font-medium ${textMain}`}>
            {usuario ? [usuario.apellidos, usuario.nombres].filter(Boolean).join(', ') : ''}
          </span>
          <button onClick={() => void logout()} className={`${textMuted} transition-colors ml-1`} aria-label="Cerrar sesión">
            <IconLogout size={14} />
          </button>
        </div>

      </header>
    );
  }

  // ── STATIC / SLIM (vertical) ─────────────────────────────────────────────
  const sidebarWidth = isSlim
    ? hovered ? 'w-[240px]' : 'w-[60px]'
    : 'w-[240px]';

  return (
    <aside
      className={`flex flex-col flex-shrink-0 border-r h-screen sticky top-0 transition-all duration-200 ease-in-out ${bg} ${border} ${sidebarWidth} ${isSlim ? 'overflow-hidden z-20' : ''}`}
      onMouseEnter={() => isSlim && setHovered(true)}
      onMouseLeave={() => isSlim && setHovered(false)}
    >
      {/* Brand */}
      <div className={`flex border-b flex-shrink-0 ${border} ${isSlim && !hovered ? 'items-center justify-center h-[66px]' : 'items-center px-3 h-[90px] gap-[8px]'}`}>
        <SigmaLogo size={isSlim && !hovered ? 42 : 68} />
        {expanded && (
          <div className="flex flex-col min-w-0 brand-text-anim">
            <span className={`text-[14px] font-semibold ${activeText} brand-title`}>SIGMA</span>
            <span className={`text-[9px] ${textMuted} brand-subtitle`}>San Martín · Gestión Operativa</span>
            <style jsx>{`
              .brand-text-anim .brand-title {
                animation: fadeSlideIn 0.4s ease-out both;
              }
              .brand-text-anim .brand-subtitle {
                animation: fadeSlideIn 0.4s ease-out 0.15s both;
              }
              @keyframes fadeSlideIn {
                0% { opacity: 0; transform: translateX(-8px); }
                100% { opacity: 1; transform: translateX(0); }
              }
            `}</style>
            <style jsx global>{`
              .sidebar-section {
                opacity: 0;
                transform: translateX(-12px);
                animation: sidebarItemIn 0.4s ease-out forwards;
              }
              @keyframes sidebarItemIn {
                0% { opacity: 0; transform: translateX(-12px); }
                100% { opacity: 1; transform: translateX(0); }
              }
            `}</style>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 px-2 py-2 flex flex-col gap-[1px] overflow-y-auto overflow-x-hidden sidebar-nav-anim">
        {navSections.map((section, si) => (
          <div key={si} className="sidebar-section" style={{ animationDelay: `${si * 0.1}s` }}>
            {si > 0 && !section.title && (
              <div className={`h-px mx-2 my-[5px] ${isDark ? 'bg-white/[0.07]' : 'bg-black/[0.06]'}`} />
            )}
            {section.title && expanded && (
              <span className={`block text-[9.5px] font-medium uppercase tracking-[0.08em] px-2 pt-[10px] pb-[3px] whitespace-nowrap ${textMuted}`}>
                {section.title}
              </span>
            )}
            {section.items.map((item, ii) => {
              // ── Item with sub-menu ──────────────────────────────────────
              if (item.subItems) {
                const parentActive = isParentActive(item);
                const isExpanded   = expandedItem === item.label;
                const hasPendingBadge = item.subItems.some(
                  sub => sub.badgeKey === 'solicitudes' && contadorSolicitudes > 0,
                );

                return (
                  <div key={ii}>
                    <button
                      title={isSlim && !hovered ? item.label : undefined}
                      onClick={() => setExpandedItem(isExpanded ? null : item.label)}
                      className={parentBtnCls(parentActive, isSlim && !hovered)}
                    >
                      <span className="relative flex-shrink-0">
                        {item.icon}
                        {hasPendingBadge && !isExpanded && (
                          <span className="absolute -top-[2px] -right-[2px] w-[6px] h-[6px] rounded-full bg-[#185FA5]" />
                        )}
                      </span>
                      {expanded && (
                        <>
                          <span className="flex-1 text-left overflow-hidden text-ellipsis">{item.label}</span>
                          {hasPendingBadge && !isExpanded && (
                            <span className={`text-[9px] font-medium px-[6px] py-[2px] rounded-full flex-shrink-0 ${activeBg} ${activeText}`}>
                              {contadorSolicitudes}
                            </span>
                          )}
                          <IconChevronDown
                            size={13}
                            className={`flex-shrink-0 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
                          />
                        </>
                      )}
                    </button>

                    {/* Sub-items — siempre en DOM, animados con max-height */}
                    {expanded && (
                      <div
                        className={`
                          ml-3 pl-3 flex flex-col gap-px overflow-hidden
                          transition-all duration-200 ease-in-out
                          ${isDark ? 'border-l border-white/[0.07]' : 'border-l border-black/[0.07]'}
                          ${isExpanded ? 'max-h-50 opacity-100 mt-0.5' : 'max-h-0 opacity-0 mt-0'}
                        `}
                      >
                        {item.subItems.map((sub) => {
                          const subActive = isSubActive(sub.href);
                          return (
                            <Link
                              key={sub.href}
                              href={sub.href}
                              className={`
                                flex items-center gap-[8px] w-full rounded-lg text-[12.5px] cursor-pointer
                                transition-colors duration-150 whitespace-nowrap overflow-hidden
                                px-[10px] py-[7px]
                                ${subActive ? `${activeBg} ${activeText} font-medium` : `${textMain} ${hoverCls}`}
                              `}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${subActive ? 'bg-current' : 'bg-current opacity-30'}`} />
                              <span className="flex-1 text-left overflow-hidden text-ellipsis">{sub.label}</span>
                              {sub.badgeKey === 'solicitudes' && contadorSolicitudes > 0 && (
                                <span className={`text-[9px] font-medium px-[6px] py-[2px] rounded-full flex-shrink-0 ${activeBg} ${activeText}`}>
                                  {contadorSolicitudes}
                                </span>
                              )}
                            </Link>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              }

              // ── Regular item ────────────────────────────────────────────
              const active = isActive(item.href);
              const itemClassName = itemBaseCls(active, isSlim && !hovered);

              const content = (
                <>
                  <span className="flex-shrink-0">{item.icon}</span>
                  {expanded && (
                    <>
                      <span className="flex-1 text-left overflow-hidden text-ellipsis">{item.label}</span>
                      {(item.badge || (item.label === 'Solicitudes de Ausencia' && contadorSolicitudes > 0)) && (
                        <span className={`text-[9px] font-medium px-[6px] py-[2px] rounded-full flex-shrink-0 ${activeBg} ${activeText}`}>
                          {item.label === 'Solicitudes de Ausencia' ? contadorSolicitudes : item.badge}
                        </span>
                      )}
                    </>
                  )}
                </>
              );

              return item.href ? (
                <Link
                  key={ii}
                  href={item.href}
                  title={isSlim && !hovered ? item.label : undefined}
                  className={itemClassName}
                >
                  {content}
                </Link>
              ) : (
                <button
                  key={ii}
                  title={isSlim && !hovered ? item.label : undefined}
                  className={itemClassName}
                >
                  {content}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Volver a proyectos (solo owner) */}
      {esOwner && (
        <div className="px-2 pb-1 flex-shrink-0">
          <button
            onClick={() => router.push('/seleccionar-espacio')}
            title={isSlim && !hovered ? 'Volver a proyectos' : undefined}
            className={`flex items-center gap-[10px] w-full rounded-lg text-[13px] cursor-pointer transition-colors duration-150 whitespace-nowrap overflow-hidden ${isSlim && !hovered ? 'justify-center p-[10px]' : 'px-[10px] py-[8px]'} ${textMain} ${hoverCls}`}
          >
            <IconChevronLeft size={17} className="flex-shrink-0" />
            {expanded && <span className="flex-1 text-left overflow-hidden text-ellipsis">Volver a proyectos</span>}
          </button>
        </div>
      )}

      {/* Configuración del proyecto (administrador de este programa, sin selector).
          Ver modules/auth/acceso-espacios. */}
      {rutaConfiguracionProyecto(usuario) && (
        <div className="px-2 pb-1 flex-shrink-0">
          <button
            onClick={() => router.push(rutaConfiguracionProyecto(usuario)!)}
            title={isSlim && !hovered ? 'Configuración del proyecto' : undefined}
            className={`flex items-center gap-[10px] w-full rounded-lg text-[13px] cursor-pointer transition-colors duration-150 whitespace-nowrap overflow-hidden ${isSlim && !hovered ? 'justify-center p-[10px]' : 'px-[10px] py-[8px]'} ${textMain} ${hoverCls}`}
          >
            <IconSettings size={17} className="flex-shrink-0" />
            {expanded && <span className="flex-1 text-left overflow-hidden text-ellipsis">Configuración del proyecto</span>}
          </button>
        </div>
      )}

      {/* Footer usuario */}
      <div className={`px-2 py-[10px] border-t flex-shrink-0 ${border}`}>
        <div className={`flex items-center gap-[10px] px-[10px] py-[8px] rounded-lg overflow-hidden ${isSlim && !hovered ? 'justify-center' : ''}`}>
          <div className={`w-[30px] min-w-[30px] h-[30px] rounded-full flex items-center justify-center text-[11px] font-medium flex-shrink-0 ${activeBg} ${activeText}`}>
            {usuario ? `${usuario.apellidos[0] ?? ''}${usuario.nombres[0] ?? ''}`.toUpperCase() : '?'}
          </div>
          {expanded && (
            <>
              <div className="flex-1 overflow-hidden">
                <div className={`text-[12.5px] font-medium truncate ${textMain}`}>
                  {usuario ? [usuario.apellidos, usuario.nombres].filter(Boolean).join(', ') : 'Usuario'}
                </div>
                <div className={`text-[10px] truncate ${textMuted}`}>
                  {usuario?.rol?.etiqueta ?? ''}
                </div>
              </div>
              <button
                onClick={() => void logout()}
                className={`shrink-0 transition-colors hover:text-red-400 ${textMuted}`}
                aria-label="Cerrar sesión"
              >
                <IconLogout size={15} />
              </button>
            </>
          )}
        </div>
      </div>
    </aside>
  );
}

