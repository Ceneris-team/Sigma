/** Nombre para mostrar: prioriza el texto exacto del Excel / RRHH. */
export function nombrePersonalDisplay(p: {
  nombresCompletos?: string | null;
  nombres?: string | null;
  apellidos?: string | null;
}): string {
  if (p.nombresCompletos?.trim()) return p.nombresCompletos.trim();
  const ap = (p.apellidos ?? '').trim();
  const nom = (p.nombres ?? '').trim();
  if (ap && nom) return `${ap} ${nom}`;
  return nom || ap || '';
}

export function inicialesPersonal(p: {
  nombresCompletos?: string | null;
  nombres?: string | null;
  apellidos?: string | null;
}): string {
  const full = nombrePersonalDisplay(p);
  const parts = full.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
  }
  return full.slice(0, 2).toUpperCase();
}
