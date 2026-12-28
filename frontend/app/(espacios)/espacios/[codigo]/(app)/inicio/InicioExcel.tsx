'use client';

import { QuickAccessCard } from './QuickAccessCard';
import { IconClipboardList, IconLink } from '@tabler/icons-react';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { useEspacioActivo } from '@/modules/espacios/useEspacioActivo';
import { PorCompletarWidget } from '@/components/fichas-plantilla/PorCompletarWidget';
import type { ModuloEspacioId } from '@/modules/espacios/types';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { PanoramaFichas } from './PanoramaFichas';
import { PanoramaGases } from './PanoramaGases';

interface ModuloCard {
  href: string;
  foto: string;
  titulo: string;
  descripcion: string;
  icon: React.ReactNode;
  /** Módulo del catálogo: la tarjeta solo sale si el espacio lo tiene encendido y el rol lo ve. */
  modulo: ModuloEspacioId;
}

const MODULOS: ModuloCard[] = [
  {
    href: '/cadenas',
    foto: '/espacios/san-martin.jpg',
    titulo: 'Fichas de campo',
    descripcion: 'Registrar una ficha de campo por agente de higiene',
    icon: <IconClipboardList size={24} />,
    modulo: 'cadenas',
  },
  {
    href: '/cadena-multiple',
    foto: '/espacios/cerro-verde.jpg',
    titulo: 'Cadena múltiple',
    descripcion: 'Generar una cadena de custodia para varias muestras',
    icon: <IconLink size={24} />,
    modulo: 'cadena_multiple',
  },
];

export default function InicioExcelPage() {
  const { usuario } = useAuth();
  const esMonitorista = usuario?.rol?.nombre === 'monitorista';
  const espacio = useEspacioActivo();

  // Mismo criterio que el menú: módulos encendidos en el espacio y visibles para el rol.
  const tiene = (modulo: ModuloEspacioId) => espacio.modulosActivos.includes(modulo) && espacio.modulos.some((v) => v.clave === modulo);
  const modulos = MODULOS.filter((m) => tiene(m.modulo));

  return (
    <div className="flex flex-col gap-8">
      {esMonitorista && <PorCompletarWidget />}
      {/* Módulos */}
      {modulos.length > 0 && (
        <section>
          <h2 className="mb-3 px-0.5 text-lg font-semibold tracking-tight text-gray-900 dark:text-slate-100">
            Accesos rápidos
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {modulos.map((m) => (
              <QuickAccessCard
                key={m.href}
                href={enEspacio(m.href)}
                icon={m.icon}
                title={m.titulo}
                subtitle={m.descripcion}
                foto={m.foto}
              />
            ))}
          </div>
        </section>
      )}

      {/* Cada resumen depende de su módulo: los endpoints responderían 403 sin él.
          Esta familia trabaja por cadenas: su resumen sale de las fichas, no de Informes. */}
      {tiene('cadenas') && <PanoramaFichas />}
      {tiene('analisis_datos') && <PanoramaGases />}
    </div>
  );
}
