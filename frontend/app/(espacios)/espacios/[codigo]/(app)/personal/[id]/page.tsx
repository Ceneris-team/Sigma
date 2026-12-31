'use client';

import { useEffect, useState, useCallback, type ElementType } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  IconArrowLeft, IconLoader2, IconCalendar, IconMoon, IconHelmet,
  IconUser, IconMapPin, IconAdjustments,
} from '@tabler/icons-react';
import { authService } from '@/modules/auth/services/auth.service';
import {
  fetchPersonalDetalle,
  fetchJornadasPersonal,
  fetchSaldoDescanso,
} from '@/modules/personal/api';
import { ausenciasService } from '@/modules/ausencias/ausencias.service';
import { lineasNovedadesPersonal, mergeEventosCalendario } from '@/modules/personal/calendario-ausencias';
import type { EventoCalendario } from '@/components/personal/CalendarioDisponibilidad';
import type { PersonalDetalle, JornadaCampo, SaldoDescanso } from '@/modules/personal/types';
import { nombrePersonalDisplay } from '@/modules/personal/format';
import CalendarioJornadas, { type BloqueCronogramaCalendario } from '@/components/personal/CalendarioJornadas';
import SaldoDescansoCard from '@/components/personal/SaldoDescansoCard';
import HistorialAjustes from '@/components/personal/HistorialAjustes';
import RegistrarJornadaForm from '@/components/personal/RegistrarJornadaForm';
import RegistrarAjusteForm from '@/components/personal/RegistrarAjusteForm';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

type Tab = 'jornadas' | 'saldo' | 'ajustes';

function fmtFecha(d: string) {
  const iso = d.split('T')[0];
  const [y, m, day] = iso.split('-');
  return day && m && y ? `${day}/${m}/${y}` : '—';
}

const STATE_COLORS: Record<string, string> = {
  disponible:  'bg-green-100 text-green-700 dark:bg-green-950/60 dark:text-green-400',
  asignado:    'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400',
  gabinete:    'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400',
  descanso:    'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400',
  vacaciones:  'bg-orange-100 text-orange-700 dark:bg-orange-950/60 dark:text-orange-400',
  ausente:     'bg-gray-100 text-gray-500',
  inactivo:    'bg-gray-100 text-gray-500',
};

export default function PersonalDetallePage() {
  const params  = useParams();
  const router  = useRouter();
  const id      = params.id as string;

  const [tab,      setTab]      = useState<Tab>('jornadas');
  const [personal, setPersonal] = useState<PersonalDetalle | null>(null);
  const [jornadas, setJornadas] = useState<JornadaCampo[]>([]);
  const [eventosAusencia, setEventosAusencia] = useState<EventoCalendario[]>([]);
  const [bloquesCronograma, setBloquesCronograma] = useState<BloqueCronogramaCalendario[]>([]);
  const [novedadesLineas, setNovedadesLineas] = useState<string[]>([]);
  const [saldo,    setSaldo]    = useState<SaldoDescanso | null>(null);
  const [loading,  setLoading]  = useState(true);
  const [error,    setError]    = useState('');

  const puedeRegistrar = authService.isAuthenticated();

  const cargarDatos = useCallback(async () => {
    if (!authService.isAuthenticated()) { router.push('/login'); return; }
    try {
      const [detResult, jornResult, salResult, ausResult, asigResult, bloquesResult] = await Promise.allSettled([
        fetchPersonalDetalle(id),
        fetchJornadasPersonal(id, null),
        fetchSaldoDescanso(id, null),
        ausenciasService.getAusenciasPorPersonal(id),
        ausenciasService.getAsignacionesPorPersonal(id),
        ausenciasService.getBloquesCronogramaPorPersonal(id),
      ]);

      if (detResult.status === 'rejected') {
        setError('No se pudo cargar la información del trabajador.');
        return;
      }

      setPersonal(detResult.value);
      if (jornResult.status === 'fulfilled') setJornadas(jornResult.value);
      if (salResult.status === 'fulfilled') setSaldo(salResult.value);
      if (ausResult.status === 'fulfilled') {
        const asignaciones =
          asigResult.status === 'fulfilled' ? asigResult.value : [];
        setEventosAusencia(mergeEventosCalendario(ausResult.value, asignaciones));
        setNovedadesLineas(lineasNovedadesPersonal(ausResult.value, asignaciones));
      }
      if (bloquesResult.status === 'fulfilled') {
        setBloquesCronograma(bloquesResult.value);
      }
    } catch {
      setError('No se pudo cargar la información del trabajador.');
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargarDatos(); }, [cargarDatos]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <IconLoader2 size={24} className="animate-spin text-project" />
      </div>
    );
  }

  if (error || !personal) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-12 text-center">
        <p className="text-red-500 mb-4">{error || 'No encontrado.'}</p>
        <Link href={enEspacio("/personal")} className="text-project text-[13px] underline">
          Volver a personal
        </Link>
      </div>
    );
  }

  const estadoColor = STATE_COLORS[personal.disponibilidad] ?? STATE_COLORS.ausente;

  return (
    <div className="max-w-5xl mx-auto px-6 py-6 space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2">
        <Link
          href={enEspacio("/personal")}
          className="flex items-center gap-1 text-[12px] text-gray-400 dark:text-project-muted hover:text-project transition-colors"
        >
          <IconArrowLeft size={14} />
          Personal
        </Link>
        <span className="text-[12px] text-gray-300 dark:text-[#1e3a50]">/</span>
        <span className="text-[12px] text-gray-600 dark:text-project-label">
          {nombrePersonalDisplay(personal)}
        </span>
      </div>

      {/* Header del trabajador */}
      <div className="flex items-start gap-4 p-5 rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-project-panel">
        <div className="w-14 h-14 rounded-full bg-project/10 dark:bg-project/20 flex items-center justify-center flex-shrink-0">
          <IconUser size={24} className="text-project" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-[18px] font-bold text-gray-800 dark:text-[#c5daea]">
              {nombrePersonalDisplay(personal)}
            </h1>
            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${estadoColor}`}>
              {personal.disponibilidad}
            </span>
          </div>
          <p className="text-[12px] text-gray-400 dark:text-project-muted mt-0.5">
            DNI {personal.dni}{personal.cargo ? ` · ${personal.cargo}` : ''}
          </p>
          {novedadesLineas.length > 0 && (
            <ul className="mt-2.5 space-y-1">
              {novedadesLineas.map((linea, i) => (
                <li
                  key={`${i}-${linea}`}
                  className="text-[11px] text-gray-600 dark:text-project-muted flex gap-1.5"
                >
                  <span className="text-gray-400 shrink-0">•</span>
                  <span>{linea}</span>
                </li>
              ))}
            </ul>
          )}
          {personal.sedeNombre && (
            <p className="flex items-center gap-1 text-[11px] text-gray-400 dark:text-project-muted mt-1">
              <IconMapPin size={11} /> {personal.sedeNombre}
              {personal.sedeUbicacion ? ` — ${personal.sedeUbicacion}` : ''}
            </p>
          )}
          {personal.proyecto && (
            <div className="mt-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800">
              <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                {personal.proyecto.proyectoCodigo
                  ? `[${personal.proyecto.proyectoCodigo}] `
                  : ''}
                {personal.proyecto.proyectoNombre}
              </p>
              <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">
                Inicio {fmtFecha(personal.proyecto.proyectoFechaInicio)}
                {' · '}
                Fin {fmtFecha(personal.proyecto.proyectoFechaFin)}
              </p>
            </div>
          )}
        </div>

        {/* Métricas rápidas */}
        <div className="flex gap-5 flex-shrink-0">
          <div className="text-center">
            <p className="text-[20px] font-bold text-gray-800 dark:text-[#c5daea]">
              {parseFloat(personal.diasDescansoAcumulados ?? '0').toFixed(1)}
            </p>
            <p className="text-[9px] text-gray-400 dark:text-project-muted uppercase tracking-wide">días descanso</p>
          </div>
          <div className="text-center">
            <p className="text-[20px] font-bold text-gray-800 dark:text-[#c5daea]">
              {saldo?.totalJornadas ?? 0}
            </p>
            <p className="text-[9px] text-gray-400 dark:text-project-muted uppercase tracking-wide">jornadas campo</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-black/[0.06] dark:border-white/[0.06]">
        {([
          { key: 'jornadas', label: 'Calendario', icon: IconCalendar },
          { key: 'saldo',    label: 'Saldo descanso', icon: IconMoon },
          { key: 'ajustes',  label: 'Ajustes',    icon: IconAdjustments },
        ] as { key: Tab; label: string; icon: ElementType }[]).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`
              flex items-center gap-1.5 px-4 py-2.5 text-[12px] font-medium border-b-2 transition-colors
              ${tab === key
                ? 'border-project text-project dark:text-[#60a5fa]'
                : 'border-transparent text-gray-400 dark:text-project-muted hover:text-gray-600 dark:hover:text-[#5a8ca8]'
              }
            `}
          >
            <Icon size={13} />
            {label}
          </button>
        ))}

        {puedeRegistrar && (
          <button
            onClick={() => setTab('jornadas')}
            className={`
              ml-auto flex items-center gap-1.5 px-3 py-1.5 mb-1 rounded-lg text-[11px] font-semibold transition-colors
              bg-project hover:bg-project-hover text-on-project
            `}
          >
            <IconHelmet size={12} />
            Registrar jornada
          </button>
        )}
      </div>

      {/* Contenido de tabs */}
      {tab === 'jornadas' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2">
            <CalendarioJornadas
              jornadas={jornadas}
              periodoDescanso={saldo?.periodoProyectado ?? null}
              eventosAusencia={eventosAusencia}
              bloquesCronograma={bloquesCronograma}
            />
          </div>
          <div className="space-y-4">
            {saldo && <SaldoDescansoCard saldo={saldo} />}
            {puedeRegistrar && (
              <RegistrarJornadaForm
                personalId={id}
                onJornadaRegistrada={cargarDatos}
              />
            )}
          </div>
        </div>
      )}

      {tab === 'saldo' && saldo && (
        <div className="space-y-5">
          <SaldoDescansoCard saldo={saldo} />
          <HistorialAjustes ajustes={saldo.ajustes} />
        </div>
      )}

      {tab === 'ajustes' && (
        <div className="space-y-5">
          {puedeRegistrar && (
            <RegistrarAjusteForm
              personalId={id}
              onAjusteRegistrado={cargarDatos}
            />
          )}
          <HistorialAjustes ajustes={saldo?.ajustes ?? []} />
        </div>
      )}
    </div>
  );
}
