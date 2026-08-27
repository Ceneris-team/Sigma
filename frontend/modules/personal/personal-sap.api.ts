import { apiFetch } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';

/**
 * Listado SAP de referencia (Cerro Verde). Se usa para dos cosas en la cadena:
 * precargar "Superintendencia" al elegir colaborador (queda editable) y, con
 * `SuperintendenciaSap`, alertar si el monitorista la corrige y diverge de SAP
 * (puede que el colaborador esté apoyando otra área ese día).
 */
export interface PersonalSap {
  codSap: string;
  nombreCompletoSap: string;
  nombreColaborador: string | null;
  puesto: string | null;
  gerenciaGeneral: string | null;
  gerencia: string | null;
  superintendencia: string | null;
}

export interface ResultadoImportacionSap {
  total: number;
  creados: number;
  actualizados: number;
  /** Registros reales creados/actualizados en `personal` (usables ya mismo en cualquier cadena). */
  personalCreados: number;
  personalActualizados: number;
}

/** Importa (upsert por código SAP) el Excel que RRHH le entrega al monitorista. */
export async function importarPersonalSapExcel(archivo: File): Promise<ResultadoImportacionSap> {
  const form = new FormData();
  form.append('archivo', archivo);
  return apiFetch<ResultadoImportacionSap>('/personal/sap/importar-excel', {
    method: 'POST',
    body: form,
    isFormData: true,
  });
}

/**
 * Descarga el formato .xlsx que espera `importarPersonalSapExcel`, ya precargado
 * con el listado actual: según la ingeniera Jenny, entre entregas las personas
 * son las mismas y solo cambian área / cargo / superintendencia, así que se baja,
 * se corrigen esas columnas y se vuelve a subir.
 *
 * No pasa por `apiFetch` porque la respuesta es un binario, no JSON.
 */
export async function descargarPlantillaPersonalSap(): Promise<void> {
  const res = await fetch(`${getApiUrl()}/personal/sap/plantilla-excel`, { credentials: 'include' });
  if (!res.ok) {
    throw new Error('No se pudo descargar el formato del listado SAP.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `formato-personal-sap-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** null si el código no está en el listado importado (o no hay código para consultar). */
export async function buscarPersonalSap(codSap: string): Promise<PersonalSap | null> {
  const cod = codSap.trim();
  if (!cod) return null;
  try {
    return await apiFetch<PersonalSap | null>(`/personal/sap/${encodeURIComponent(cod)}`);
  } catch (e) {
    // Cuando el código no está importado el backend responde `null`, que Nest
    // serializa como un 200 con cuerpo VACÍO. `apiFetch` intenta parsearlo como
    // JSON y revienta con un SyntaxError — que no es un fallo real: es
    // justamente el "no encontrado" que esta función promete devolver como
    // null. Cualquier otro error (red, 500, sesión vencida) sí se propaga.
    if (e instanceof SyntaxError) return null;
    throw e;
  }
}

/**
 * Valores distintos del listado SAP para los desplegables de la ficha de campo:
 * ~531 puestos y ~111 superintendencias. Se piden una sola vez al montar el
 * formulario (no por tecla) — ver `listarCatalogos` en el backend.
 */
export interface CatalogosSap {
  puestos: string[];
  superintendencias: string[];
}

export async function listarCatalogosSap(): Promise<CatalogosSap> {
  return apiFetch<CatalogosSap>('/personal/sap/catalogos');
}

export interface ListaPersonalSap {
  items: PersonalSap[];
  total: number;
}

/** Listado paginado/buscable, para la tabla de administración en /inicioCV/personal. */
export async function listarPersonalSap(params: {
  buscar?: string;
  page?: number;
  pageSize?: number;
}): Promise<ListaPersonalSap> {
  const qs = new URLSearchParams();
  if (params.buscar?.trim()) qs.set('buscar', params.buscar.trim());
  if (params.page) qs.set('page', String(params.page));
  if (params.pageSize) qs.set('pageSize', String(params.pageSize));
  const q = qs.toString();
  return apiFetch<ListaPersonalSap>(`/personal/sap${q ? `?${q}` : ''}`);
}

export type ActualizarPersonalSapInput = Partial<Omit<PersonalSap, 'codSap' | 'nombreColaborador'>>;

/** Corrige una fila ya importada. El código SAP no se edita: es la clave del registro. */
export async function actualizarPersonalSap(
  codSap: string,
  datos: ActualizarPersonalSapInput,
): Promise<PersonalSap> {
  return apiFetch<PersonalSap>(`/personal/sap/${encodeURIComponent(codSap)}`, {
    method: 'PUT',
    body: datos,
  });
}

/** Elimina una fila importada por error. */
export async function eliminarPersonalSap(codSap: string): Promise<void> {
  await apiFetch(`/personal/sap/${encodeURIComponent(codSap)}`, { method: 'DELETE' });
}
