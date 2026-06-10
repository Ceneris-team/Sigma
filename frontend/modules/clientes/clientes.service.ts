// frontend/modules/clientes/clientes.service.ts

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface Cliente {
  id: string;
  razonSocial: string;
  ruc: string | null;
  contacto: string | null;
  email: string | null;
  telefono: string | null;
  activo: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CrearClienteInput {
  razonSocial: string;
  ruc?: string;
  contacto?: string;
  email?: string;
  telefono?: string;
}

export interface ActualizarClienteInput extends CrearClienteInput {
  activo?: boolean;
}

async function parseError(res: Response): Promise<string> {
  try {
    const err = await res.json() as { message?: string | string[] };
    return Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? res.statusText;
  } catch {
    return res.statusText;
  }
}

export const clientesService = {
  listarActivos: async (q?: string): Promise<Cliente[]> => {
    const qs = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    const res = await fetch(`${API}/clientes${qs}`, { credentials: 'include' });
    if (!res.ok) throw new Error(await parseError(res));
    return res.json();
  },

  listarTodos: async (q?: string): Promise<Cliente[]> => {
    const qs = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
    const res = await fetch(`${API}/clientes/admin${qs}`, { credentials: 'include' });
    if (!res.ok) throw new Error(await parseError(res));
    return res.json();
  },

  obtenerPorId: async (id: string): Promise<Cliente> => {
    const res = await fetch(`${API}/clientes/${id}`, { credentials: 'include' });
    if (!res.ok) throw new Error(await parseError(res));
    return res.json();
  },

  crear: async (data: CrearClienteInput): Promise<Cliente> => {
    const res = await fetch(`${API}/clientes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await parseError(res));
    return res.json();
  },

  actualizar: async (id: string, data: ActualizarClienteInput): Promise<Cliente> => {
    const res = await fetch(`${API}/clientes/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(await parseError(res));
    return res.json();
  },

  eliminar: async (id: string): Promise<{ id: string; eliminado: boolean }> => {
    const res = await fetch(`${API}/clientes/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) throw new Error(await parseError(res));
    return res.json();
  },
};
