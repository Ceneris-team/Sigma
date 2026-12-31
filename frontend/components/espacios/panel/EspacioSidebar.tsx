'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Espacio } from '@/modules/espacios/types';
import { rutaEspacio, rutaPanelEspacio } from '@/lib/rutas-espacio';
import { SECCIONES_PANEL_DE_MODULO } from '@/lib/modulos-rutas';

/** Secciones del panel; las de un módulo apagado no salen (ver SECCIONES_PANEL_DE_MODULO). */
function tabs(codigo: string, modulosActivos: string[]) {
  return [
    { seccion: 'detalles', label: 'Detalles', icon: 'analytics' },
    { seccion: 'subproyectos', label: 'Subproyectos', icon: 'account_tree' },
    { seccion: 'usuarios', label: 'Usuarios', icon: 'group' },
    { seccion: 'notificaciones', label: 'Notificaciones', icon: 'notifications_active' },
    { seccion: 'configuracion', label: 'Configuración', icon: 'settings' },
  ]
    .filter((t) => {
      const modulo = SECCIONES_PANEL_DE_MODULO[t.seccion];
      return !modulo || modulosActivos.includes(modulo);
    })
    .map(({ seccion, ...t }) => ({ ...t, href: rutaPanelEspacio(codigo, seccion) }));
}

interface EspacioSidebarProps {
  espacio: Espacio;
  onSalir: () => void;
  mobile?: boolean;
}

/** La app del espacio; qué pantalla de inicio pinta lo decide el motor de su preset. */
function rutaSitioOperativo(espacio: Espacio): string {
  return rutaEspacio(espacio.programaCodigo ?? espacio.id);
}

export function EspacioSidebar({ espacio, onSalir, mobile }: EspacioSidebarProps) {
  const pathname = usePathname();


  const notificacionesNoLeidas = espacio.notificaciones.filter((n) => !n.leida).length;

  return (
    <aside className={mobile ? 'lg-drawer' : 'lg-sidebar'}>
      <button className="lg-project" onClick={onSalir} title="Salir del proyecto">
        <span>{espacio.codigo}</span>{espacio.nombre} ⌄
      </button>
      <nav aria-label="Administración del proyecto">
        {tabs(espacio.id, espacio.modulos).map(tab => (
          <Link key={tab.href} href={tab.href} aria-current={pathname === tab.href ? 'page' : undefined}>
            {tab.label}
            {tab.label === 'Notificaciones' && notificacionesNoLeidas > 0 && <b> ({notificacionesNoLeidas})</b>}
          </Link>
        ))}
      </nav>
      <Link className="lg-operation" href={rutaSitioOperativo(espacio)}>Ir a operación ↗</Link>
    </aside>
  );
}
