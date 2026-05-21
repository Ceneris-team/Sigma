const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export const ausenciasService = {
  crear: async (data: {
    personalId: string;
    tipo: 'permiso' | 'vacaciones';
    fechaInicio: string;
    fechaFin: string;
    motivo?: string;
  }): Promise<{ id: string; mensaje: string }> => {
    const res = await fetch(`${API}/ausencias`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message ?? 'Error al registrar la ausencia');
    }
    return res.json();
  },

  getSaldoVacaciones: async (personalId: string): Promise<any> => {
    const res = await fetch(`${API}/ausencias/personal/${personalId}/saldo-vacaciones`, {
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Error al cargar saldo de vacaciones');
    return res.json();
  },

  getAusenciasPorPersonal: async (personalId: string): Promise<any[]> => {
    const res = await fetch(`${API}/ausencias/personal/${personalId}`, {
      credentials: 'include',
    });
    if (!res.ok) throw new Error('Error al cargar ausencias');
    return res.json();
  },
};
