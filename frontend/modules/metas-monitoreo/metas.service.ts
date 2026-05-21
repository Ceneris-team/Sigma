import type {
  AgenteMonitoreo,
  MetasProyectoResponse,
  ProyectoListItem,
  RegistrarMetasPayload,
  RegistrarMetasResponse,
} from './types';

const BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

/** Rutas HU-48 bajo /api/proyectos */
function apiPath(path: string): string {
  const root = BASE.replace(/\/$/, '');
  const prefix = root.endsWith('/api') ? root : `${root}/api`;
  return `${prefix}${path}`;
}

function extractMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== 'object') return fallback;
  const record = body as Record<string, unknown>;
  const msg = record.message;
  if (typeof msg === 'string') return msg;
  if (Array.isArray(msg)) return msg.join(' · ');
  if (msg && typeof msg === 'object' && 'message' in msg) {
    const nested = (msg as Record<string, unknown>).message;
    if (typeof nested === 'string') return nested;
  }
  return fallback;
}

async function parseError(res: Response, fallback: string): Promise<never> {
  const text = await res.text();
  try {
    const body = JSON.parse(text) as unknown;
    throw new Error(extractMessage(body, fallback));
  } catch (e) {
    if (e instanceof Error && e.message !== fallback) throw e;
    throw new Error(text || fallback);
  }
}

export const metasMonitoreoService = {
  listarProyectos: async (): Promise<ProyectoListItem[]> => {
    const res = await fetch(`${BASE.replace(/\/$/, '')}/proyectos`, { credentials: 'include' });
    if (!res.ok) await parseError(res, 'Error al cargar proyectos');
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  },

  listarAgentes: async (): Promise<AgenteMonitoreo[]> => {
    const res = await fetch(apiPath('/proyectos/agentes/monitoreo'), { credentials: 'include' });
    if (!res.ok) await parseError(res, 'Error al cargar agentes');
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  },

  listarMetas: async (proyectoId: string): Promise<MetasProyectoResponse> => {
    const res = await fetch(apiPath(`/proyectos/${proyectoId}/metas`), { credentials: 'include' });
    if (!res.ok) await parseError(res, 'Error al cargar metas');
    return res.json();
  },

  registrarMetas: async (
    proyectoId: string,
    payload: RegistrarMetasPayload,
  ): Promise<RegistrarMetasResponse> => {
    const res = await fetch(apiPath(`/proyectos/${proyectoId}/metas`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });
    if (!res.ok) await parseError(res, 'Error al guardar metas');
    return res.json();
  },
};
