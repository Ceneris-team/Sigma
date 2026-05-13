'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authService } from '@/modules/auth/services/auth.service';
import { fetchPersonalList, fetchSedes } from '@/modules/personal/api';
import type { DisponibilidadPersonal, PersonalItem, SedeMinera } from '@/modules/personal/types';

const disponibilidadOptions: Array<{ value: string; label: string }> = [
  { value: '', label: 'Todas' },
  { value: 'disponible', label: 'Disponible' },
  { value: 'asignado', label: 'Asignado a Proyecto' },
  { value: 'gabinete', label: 'Gabinete' },
  { value: 'descanso', label: 'Descanso' },
  { value: 'vacaciones', label: 'Vacaciones' },
  { value: 'ausente', label: 'Ausente' },
  { value: 'inactivo', label: 'Inactivo' },
];

const availabilityColor: Record<DisponibilidadPersonal, string> = {
  disponible: '#10B981',
  asignado: '#2563EB',
  gabinete: '#8B5CF6',
  descanso: '#F59E0B',
  vacaciones: '#0EA5E9',
  ausente: '#EF4444',
  inactivo: '#6B7280',
};

export default function PersonalPage() {
  const router = useRouter();
  const [personal, setPersonal] = useState<PersonalItem[]>([]);
  const [sedes, setSedes] = useState<SedeMinera[]>([]);
  const [disponibilidad, setDisponibilidad] = useState('');
  const [sedeId, setSedeId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const token = authService.getToken();

  const sedeLabel = useMemo(() => {
    if (!sedeId) return 'Todas';
    return sedes.find((s) => s.id === sedeId)?.nombre ?? 'Seleccionada';
  }, [sedeId, sedes]);

  useEffect(() => {
    if (!authService.isAuthenticated()) {
      router.replace('/login');
      return;
    }

    async function loadData() {
      setLoading(true);
      setError('');

      try {
        if (sedes.length === 0) {
          const sedesData = await fetchSedes(token);
          setSedes(sedesData);
        }

        const personalData = await fetchPersonalList(token, {
          disponibilidad: disponibilidad as DisponibilidadPersonal | undefined,
          sedeId: sedeId || undefined,
        });
        setPersonal(personalData);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Error al cargar los datos');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [router, token, disponibilidad, sedeId, sedes.length]);

  return (
    <div className="personal-page">
      <header className="personal-header">
        <div>
          <p className="page-badge">Recursos · Personal</p>
          <h1>Disponibilidad del personal</h1>
          <p className="page-copy">
            Filtra por sede y estado para ver a los monitoristas disponibles, asignados,
            en gabinete, de descanso, de vacaciones o ausentes.
          </p>
        </div>
      </header>

      <section className="filters-card">
        <div className="filter-group">
          <label htmlFor="filtroDisponibilidad">Disponibilidad</label>
          <select
            id="filtroDisponibilidad"
            value={disponibilidad}
            onChange={(event) => setDisponibilidad(event.target.value)}
          >
            {disponibilidadOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <label htmlFor="filtroSede">Sede minera</label>
          <select
            id="filtroSede"
            value={sedeId}
            onChange={(event) => setSedeId(event.target.value)}
          >
            <option value="">Todas</option>
            {sedes.map((sede) => (
              <option key={sede.id} value={sede.id}>
                {sede.nombre}
              </option>
            ))}
          </select>
        </div>
      </section>

      {error && <div className="error-box">{error}</div>}

      <section className="table-card">
        <div className="table-header">
          <div>
            <h2>Monitoristas activos</h2>
            <p>
              {personal.length} trabajador(es) activo(s) - filtro: {disponibilidad || 'Todos'} / {sedeLabel}
            </p>
          </div>
        </div>

        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Cargo</th>
                <th>Disponibilidad</th>
                <th>Sede</th>
                <th>Descanso</th>
                <th>Retorno</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="loading-cell">
                    Cargando personal...
                  </td>
                </tr>
              ) : personal.length === 0 ? (
                <tr>
                  <td colSpan={6} className="loading-cell">
                    No se encontró personal con ese filtro.
                  </td>
                </tr>
              ) : (
                personal.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="name-cell">
                        <strong>{item.nombres} {item.apellidos}</strong>
                        <span>{item.dni}</span>
                      </div>
                    </td>
                    <td>{item.cargo || 'Sin cargo'}</td>
                    <td>
                      <span
                        className="status-badge"
                        style={{ backgroundColor: availabilityColor[item.disponibilidad] }}
                      >
                        {item.disponibilidad.replace('_', ' ').toUpperCase()}
                      </span>
                    </td>
                    <td>{item.sedeNombre || 'Sin sede'}</td>
                    <td>{parseFloat(item.diasDescansoAcumulados).toFixed(1)} días</td>
                    <td>{item.fechaRetornoEstimada || 'Sin fecha'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <style>{`
        .personal-page {
          max-width: 1180px;
          margin: 0 auto;
          color: #1f2937;
        }

        .personal-header {
          margin-bottom: 28px;
          padding: 28px 32px;
          background: #ffffff;
          border-radius: 22px;
          border: 1px solid rgba(148,163,184,.16);
          box-shadow: 0 22px 50px rgba(15,23,42,.06);
        }

        .page-badge {
          margin-bottom: 12px;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 6px 12px;
          border-radius: 999px;
          background: rgba(16,185,129,.12);
          color: #047857;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: .02em;
          text-transform: uppercase;
        }

        h1 {
          font-size: 34px;
          margin-bottom: 10px;
          font-weight: 700;
        }

        .page-copy {
          max-width: 680px;
          color: #475569;
          line-height: 1.8;
          margin-top: 6px;
        }

        .filters-card {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
          gap: 18px;
          margin-bottom: 22px;
        }

        .filter-group {
          background: #ffffff;
          border: 1px solid rgba(148,163,184,.16);
          border-radius: 18px;
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 8px;
        }

        label {
          font-size: 13px;
          color: #475569;
          font-weight: 600;
        }

        select {
          border-radius: 14px;
          border: 1px solid rgba(148,163,184,.28);
          padding: 12px 14px;
          font-size: 15px;
          color: #0f172a;
          background: #f8fafc;
          outline: none;
        }

        .error-box {
          margin-bottom: 18px;
          padding: 14px 18px;
          border-radius: 16px;
          background: #ffebe8;
          color: #991b1b;
          border: 1px solid rgba(248,113,113,.3);
        }

        .table-card {
          background: #ffffff;
          border-radius: 24px;
          border: 1px solid rgba(148,163,184,.16);
          overflow: hidden;
          box-shadow: 0 18px 36px rgba(15,23,42,.06);
        }

        .table-header {
          padding: 22px 24px;
          border-bottom: 1px solid rgba(148,163,184,.16);
        }

        .table-header h2 {
          margin: 0;
          font-size: 20px;
          font-weight: 700;
        }

        .table-header p {
          margin: 6px 0 0;
          color: #64748b;
          font-size: 14px;
        }

        .table-wrapper {
          overflow-x: auto;
        }

        table {
          width: 100%;
          border-collapse: collapse;
          min-width: 860px;
        }

        th,
        td {
          text-align: left;
          padding: 16px 20px;
          border-bottom: 1px solid rgba(148,163,184,.12);
          vertical-align: middle;
        }

        th {
          font-size: 13px;
          color: #475569;
          text-transform: uppercase;
          letter-spacing: .05em;
          font-weight: 700;
        }

        tbody tr:hover {
          background: rgba(241,245,249,.9);
        }

        .name-cell {
          display: grid;
          gap: 4px;
        }

        .name-cell span {
          color: #64748b;
          font-size: 13px;
        }

        .status-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: #fff;
          border-radius: 999px;
          padding: 8px 12px;
          font-size: 12px;
          font-weight: 700;
          text-transform: capitalize;
          min-width: 128px;
        }

        .loading-cell {
          padding: 40px 0;
          text-align: center;
          color: #475569;
          font-size: 14px;
        }

        @media (max-width: 860px) {
          .personal-header,
          .filter-group,
          .table-card {
            padding-left: 18px;
            padding-right: 18px;
          }

          th,
          td {
            padding: 14px 12px;
          }
        }
      `}</style>
    </div>
  );
}
