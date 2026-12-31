'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { IconUsersGroup } from '@tabler/icons-react';

import { EquipoTrabajoPanel } from '@/components/fichas-plantilla/EquipoTrabajoPanel';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { ROLES_EQUIPO_TRABAJO } from '@/modules/fichas-plantilla/equipo-trabajo.api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const PLANTILLA_ACCENT = 'var(--lg-primary)';

/**
 * "Equipo de trabajo" (Cerro Verde): composición de la cuadrilla — quién
 * monitorea, quién gabinetea y a qué monitoristas se les reasignó
 * temporalmente a gabinete (modo híbrido, un solo sentido).
 *
 * Solo el líder de proyecto y el supervisor entran aquí. El sidebar ya oculta
 * la entrada para los demás roles, pero el rol se vuelve a comprobar en esta
 * pantalla (URL directa) y una tercera vez en el backend, que responde 403.
 */
export default function EquipoTrabajoPage() {
  const router = useRouter();
  const { usuario } = useAuth();

  // `usuario` es null mientras se verifica la sesión: no se expulsa a nadie
  // hasta saber su rol de verdad.
  const rol = usuario?.rol?.nombre?.toLowerCase();
  const permitido = !usuario || ROLES_EQUIPO_TRABAJO.includes(rol ?? '');

  useEffect(() => {
    if (!permitido) router.replace(enEspacio('/inicio'));
  }, [permitido, router]);

  if (!permitido) return null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex items-start gap-4">
        <div
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl"
          style={{
            border: '1px solid color-mix(in srgb, var(--lg-primary) 45%, transparent)',
            color: PLANTILLA_ACCENT,
            boxShadow: '0 0 24px color-mix(in srgb, var(--lg-primary) 25%, transparent)',
            background: 'color-mix(in srgb, var(--lg-primary) 6%, transparent)',
          }}
        >
          <IconUsersGroup size={26} />
        </div>
        <div>
          <h1 className="text-2xl font-semibold leading-tight text-[var(--lg-on-surface)] md:text-3xl">
            Equipo de trabajo
          </h1>
          <p className="mt-1 text-sm text-[var(--lg-on-surface-variant)]">
            Monitoristas y gabinetistas del sistema — y a quién se reasignó temporalmente a gabinete.
          </p>
        </div>
      </div>

      <EquipoTrabajoPanel />
    </div>
  );
}
