'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  IconLayoutDashboard,
  IconClipboardList,
  IconLink,
  IconUsers,
  IconListDetails,
  IconSignature,
  IconRubberStamp,
  IconDatabase,
  IconLogout,
  IconChevronLeft,
  IconSettings,
  IconUsersGroup,
  IconChartHistogram,
} from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { rutaConfiguracionProyecto } from '@/modules/auth/acceso-espacios';
import { useEsEntornoDemo } from '@/modules/espacios/useEntornoDemo';
import { ROL_OWNER } from '@/modules/auth/monitorista-access';
import { ROLES_EQUIPO_TRABAJO } from '@/modules/cerro-verde/equipo-trabajo.api';
import { rolesEfectivosDeUsuario } from '@/modules/roles/hibrido';
import { colorDeRol } from '@/modules/roles/roles-colores';
import { acento, useMarcaProyectoCV } from '@/modules/espacios/useMarcaProyectoCV';
import { useTheme } from '@/modules/theme/ThemeContext';
import type { ModuloEspacioId } from '@/modules/espacios/types';

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
  /** Si se indica, el módulo solo aparece para estos roles. */
  roles?: string[];
  /** Solo existe dentro de los entornos demo; en el Cerro Verde real no se muestra. */
  soloDemo?: boolean;
  /**
   * Módulo del catálogo al que pertenece. Hoy NO filtra: ocultar los módulos
   * apagados de un espacio (menú y rutas, para todos sus miembros) es la Fase 3.
   */
  modulo?: ModuloEspacioId;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Inicio', href: '/inicioCV', icon: <IconLayoutDashboard size={18} /> },
  { label: 'Personal', href: '/inicioCV/personal', icon: <IconUsers size={18} />, modulo: 'personal' },
  { label: 'Cadenas', href: '/inicioCV/nueva-ficha', icon: <IconClipboardList size={18} />, modulo: 'cadenas' },
  // Composición de la cuadrilla (monitoristas / gabinetistas / híbridos). Es un
  // módulo de mando: monitoristas y gabinetistas no deben ni verlo.
  {
    label: 'Equipo de trabajo',
    href: '/inicioCV/equipo',
    icon: <IconUsersGroup size={18} />,
    modulo: 'equipo_trabajo',
    roles: ROLES_EQUIPO_TRABAJO,
  },
  {
    label: 'Catálogos',
    href: '/inicioCV/catalogos',
    icon: <IconListDetails size={18} />,
    modulo: 'catalogos',
    // Solo el supervisor (pedido del cliente 2026-08-21). `owner` entra igual
    // por el `esOwner ||` del filtro de abajo. Debe coincidir con
    // `ROLES_GESTION_CATALOGOS` del backend y con `ROLES_PERMITIDOS` de la
    // propia página, o el módulo se vería sin poder guardar nada.
    roles: ['supervisor'],
  },
  // Informes ya no es un módulo del sidebar: se reunió dentro de "Cadenas" como
  // la pestaña a la derecha de "Revisión" (ver `FichasCampoTabs`), porque su
  // audiencia (gabinete) ya trabaja en esa pantalla.
  // Bandeja del Administrador de Contrato: cadenas ya aprobadas por gabinete, listas para su firma final.
  {
    label: 'Cadenas por firmar',
    href: '/inicioCV/firmar-cadenas',
    icon: <IconRubberStamp size={18} />,
    modulo: 'cadenas_por_firmar',
    roles: ['administrador_contrato'],
  },
  // Firma que se estampa en el PDF exportado — solo el administrador de contrato firma.
  {
    label: 'Mi firma',
    href: '/inicioCV/mi-firma',
    icon: <IconSignature size={18} />,
    modulo: 'mi_firma',
    roles: ['administrador_contrato'],
  },
  // Tabla plana en el formato auditado del cliente, una fila por cadena aprobada.
  {
    label: 'Base de Datos',
    href: '/inicioCV/base-datos',
    icon: <IconDatabase size={18} />,
    modulo: 'base_datos',
    roles: ['gabinete', 'administrador_contrato'],
  },
  { label: 'Cadena múltiple', href: '/inicioCV/cadena-multiple', icon: <IconLink size={18} />, modulo: 'cadena_multiple' },
  // Tablero de gráficos sobre las cadenas del espacio. Nació en los demos de
  // CV para probarlo con datos de juguete; el CV real no lo ve todavía.
  {
    label: 'Análisis de datos',
    href: '/inicioCV/analisis-datos',
    icon: <IconChartHistogram size={18} />,
    modulo: 'analisis_datos',
    soloDemo: true,
  },
];

export function CerroVerdeSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { usuario, logout } = useAuth();
  const esDemo = useEsEntornoDemo();
  const marca = useMarcaProyectoCV();
  const { theme } = useTheme();
  const CV = acento(marca.colorRgb, theme === 'light' && marca.oscurecerEnClaro);
  const CV_ACCENT = CV.solido;

  // `owner` es el dueño de la plataforma: ve todos los módulos de Cerro Verde,
  // aunque un módulo declare `roles` acotados (Base de Datos, Informes, etc.).
  const esOwner = usuario?.rol?.nombre === ROL_OWNER;
  // Un monitorista en modo híbrido ve los módulos de gabinete ("Informes",
  // "Base de Datos"…) en vez de los suyos: mientras dura el préstamo trabaja
  // como gabinete, no ve ambos a la vez. Un solo sentido — un gabinetista no
  // se reasigna a monitorista por esta vía. Ver `modules/roles/hibrido.ts`.
  const rolesUsuario = rolesEfectivosDeUsuario(usuario);
  const navItems = NAV_ITEMS.filter(
    (item) =>
      (!item.soloDemo || esDemo) &&
      (esOwner || !item.roles || item.roles.some((rol) => rolesUsuario.includes(rol))),
  );

  const isActive = (href: string) =>
    href === '/inicioCV' ? pathname === '/inicioCV' : pathname.startsWith(href);

  return (
    <aside
      // Hasta saber la marca del proyecto se reserva el espacio sin pintar nada.
      style={{ visibility: marca.resuelta ? 'visible' : 'hidden' }}
      className="fixed left-0 top-0 bottom-0 z-40 flex w-[250px] flex-col border-r border-[var(--lg-overlay-border)] bg-[var(--lg-surface)]/95 backdrop-blur-xl"
    >
      {/* Marca */}
      <div className="flex items-center gap-3 px-5 h-[74px] border-b border-[var(--lg-overlay-border)]">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{
            border: `1px solid ${CV.alfa(0.45)}`,
            color: CV_ACCENT,
            boxShadow: `0 0 16px ${CV.alfa(0.22)}`,
            background: CV.alfa(0.06),
          }}
        >
          <span className="material-symbols-outlined">{marca.icono}</span>
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--lg-on-surface)] leading-tight truncate">
            {marca.nombre}
          </p>
          <p className="text-[10px] tracking-wider text-[var(--lg-on-surface-variant)] uppercase truncate">
            Gestión operativa
          </p>
        </div>
      </div>

      {/* Navegación */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <span className="block px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--lg-on-surface-variant)]">
          Módulos
        </span>
        <div className="flex flex-col gap-1">
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-300 ease-out ${
                  active
                    ? 'font-semibold text-[var(--lg-on-surface)]'
                    : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)]'
                }`}
                style={
                  active
                    ? {
                        background: CV.alfa(0.1),
                        boxShadow: `inset 0 0 0 1px ${CV.alfa(0.3)}`,
                      }
                    : undefined
                }
              >
                {active && (
                  <span
                    className="animate-nav-bar-in absolute left-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full"
                    style={{ background: CV_ACCENT, boxShadow: `0 0 8px ${CV.alfa(0.5)}` }}
                  />
                )}
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-300"
                  style={{
                    color: active ? CV_ACCENT : undefined,
                    background: active ? CV.alfa(0.12) : 'var(--lg-overlay-medium)',
                  }}
                >
                  {item.icon}
                </span>
                <span className="flex-1 truncate">{item.label}</span>
                {active && (
                  <span className="h-1.5 w-1.5 rounded-full animate-pulse-dot" style={{ background: CV_ACCENT }} />
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* "Volver a proyectos" lleva a `/seleccionar-espacio`, el dashboard de
          selección de espacios del owner — para cualquier otro rol es un
          destino sin sentido (ni el guard de esa ruta los deja quedarse). */}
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

      {/* Un administrador configura SU proyecto desde aquí (sin selector):
          módulos, usuarios, agentes, portada. Ver modules/auth/acceso-espacios. */}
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

      {/* Usuario */}
      <div className="border-t border-[var(--lg-overlay-border)] px-4 py-3">
        <div className="flex items-center gap-3">
          {/* El avatar lleva el color del rol (paleta única de
              `modules/roles/roles-colores`), para reconocer de un vistazo con
              qué rol se está trabajando. */}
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
