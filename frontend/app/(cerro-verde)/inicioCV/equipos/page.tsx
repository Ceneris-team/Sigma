'use client';

// Reutiliza el mismo contenido de /equipos (San Martín): la lista de equipos
// no está particionada visualmente por programa, solo filtrada en el backend
// por programaId del usuario. Esta página solo cambia el shell (sidebar y
// topbar de Cerro Verde en vez del de San Martín) para que "Equipos" se
// quede dentro de la navegación de Cerro Verde, igual que Personal y
// Proyectos, en vez de sacar al usuario a /equipos.
import { Suspense } from 'react';
import { EquiposPageContent, EquiposPageFallback } from '@/app/(dashboard)/equipos/page';

export default function EquiposCerroVerdePage() {
  return (
    <Suspense fallback={<EquiposPageFallback />}>
      <EquiposPageContent />
    </Suspense>
  );
}
