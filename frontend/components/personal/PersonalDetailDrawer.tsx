'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchPersonalDetalle } from '@/modules/personal/api';
import type { PersonalDetalle } from '@/modules/personal/types';
import {
  IconX, IconMapPin, IconCalendar, IconBriefcase, IconShieldCheck,
  IconAlertTriangle, IconCircleX, IconMoon, IconBeach, IconHelmet,
  IconDesk, IconCircleCheckFilled, IconUserOff, IconLoader2,
  IconClipboardList, IconUser, IconBuilding, IconExternalLink, IconPlus, IconClock,
} from '@tabler/icons-react';
import { ausenciasService } from '../../modules/ausencias/ausencias.service';
import { RegistrarAusenciaModal } from './RegistrarAusenciaModal';
import { CalendarioDisponibilidad, type EventoCalendario } from './CalendarioDisponibilidad';
import type { AusenciaItem, SaldoVacacionesResponse } from '@/modules/ausencias/ausencias.types';
import { lineasNovedadesPersonal, mergeEventosCalendario } from '@/modules/personal/calendario-ausencias';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getInitials(nombres = '', apellidos = '') {
  return `${nombres.charAt(0)}${apellidos.charAt(0)}`.toUpperCase();
}

function formatDate(d: string | null | undefined) {
  if (!d) return '—';
  const iso = d.split('T')[0];
  const [y, m, day] = iso.split('-');
  if (!y || !m || !day) return '—';
  return `${day}/${m}/${y}`;
}

const ESTADO_CFG = {
  disponible:  { label: 'Disponible',  pill: 'bg-green-50 text-green-700',   stripe: 'bg-green-500',  avatar: 'bg-green-100 text-green-700',   icon: IconCircleCheckFilled },
  asignado:    { label: 'Asignado',    pill: 'bg-amber-50 text-amber-700',   stripe: 'bg-amber-500',  avatar: 'bg-amber-100 text-amber-700',   icon: IconHelmet },
  gabinete:    { label: 'Gabinete',    pill: 'bg-blue-50 text-blue-700',     stripe: 'bg-blue-500',   avatar: 'bg-blue-100 text-blue-700',     icon: IconDesk },
  descanso:    { label: 'Descanso',    pill: 'bg-sky-50 text-sky-700',       stripe: 'bg-sky-500',    avatar: 'bg-sky-100 text-sky-700',       icon: IconMoon },
  vacaciones:  { label: 'Vacaciones',  pill: 'bg-orange-50 text-orange-700', stripe: 'bg-orange-500', avatar: 'bg-orange-100 text-orange-700', icon: IconBeach },
  ausente:     { label: 'Ausente',     pill: 'bg-gray-100 text-gray-500',    stripe: 'bg-gray-400',   avatar: 'bg-gray-100 text-gray-500',     icon: IconUserOff },
  inactivo:    { label: 'Inactivo',    pill: 'bg-gray-100 text-gray-500',    stripe: 'bg-gray-400',   avatar: 'bg-gray-100 text-gray-500',     icon: IconUserOff },
} as const;

const EMO_CFG = {
  vigente:    { label: 'Vigente',       cls: 'bg-green-50 text-green-700 border-green-200',  icon: IconShieldCheck },
  por_vencer: { label: 'Por vencer',    cls: 'bg-yellow-50 text-yellow-700 border-yellow-200', icon: IconAlertTriangle },
  vencido:    { label: 'Vencido',       cls: 'bg-red-50 text-red-700 border-red-200',        icon: IconCircleX },
  sin_emo:    { label: 'Sin EMO',       cls: 'bg-gray-100 text-gray-500 border-gray-200',    icon: IconUserOff },
} as const;

const APTITUD_CFG = {
  apto:                  { label: 'Apto',                   cls: 'text-green-700' },
  apto_con_restricciones: { label: 'Apto con restricciones', cls: 'text-yellow-700' },
  no_apto:               { label: 'No apto',               cls: 'text-red-700' },
} as const;

const PROYECTO_ESTADO_LABEL: Record<string, string> = {
  activo:          'Activo',
  en_planificacion: 'En planificación',
  completado:      'Completado',
  cerrado:         'Cerrado',
  suspendido:      'Suspendido',
};

// ─── Sección reutilizable ─────────────────────────────────────────────────────

function Section({ title, icon: Icon, children }: { title: string; icon: React.ElementType; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Icon size={14} className="text-[#185FA5] shrink-0" />
        <span className="text-[11px] font-semibold text-[#185FA5] uppercase tracking-wide">{title}</span>
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function Field({ label, value, className = '' }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-[11px] text-gray-400 dark:text-[#3d5a72] shrink-0">{label}</span>
      <span className={`text-[12px] text-gray-700 dark:text-[#8ab4cc] text-right ${className}`}>{value ?? '—'}</span>
    </div>
  );
}

// ─── Componente principal ─────────────────────────────────────────────────────

interface Props {
  personalId: string | null;
  onClose: () => void;
}

export default function PersonalDetailDrawer({ personalId, onClose }: Props) {
  const [data, setData]     = useState<PersonalDetalle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]   = useState('');
  const [mostrarModal, setMostrarModal] = useState(false);
  const [ausencias, setAusencias] = useState<AusenciaItem[]>([]);
  const [eventosCalendario, setEventosCalendario] = useState<EventoCalendario[]>([]);
  const [novedadesLineas, setNovedadesLineas] = useState<string[]>([]);
  const [saldoVacaciones, setSaldoVacaciones] = useState<SaldoVacacionesResponse | null>(null);
  const [loadingExtras, setLoadingExtras] = useState(false);

  useEffect(() => {
    if (!personalId) return;

    let cancelled = false;

    void (async () => {
      setLoading(true);
      setLoadingExtras(true);
      setError('');
      setData(null);
      setAusencias([]);
      setEventosCalendario([]);
      setNovedadesLineas([]);
      setSaldoVacaciones(null);

      try {
        const detalle = await fetchPersonalDetalle(personalId);
        if (!cancelled) setData(detalle);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Error al cargar datos');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }

      try {
        const [ausData, saldoData, asigData] = await Promise.all([
          ausenciasService.getAusenciasPorPersonal(personalId),
          ausenciasService.getSaldoVacaciones(personalId),
          ausenciasService.getAsignacionesPorPersonal(personalId),
        ]);
        if (!cancelled) {
          setAusencias(ausData);
          setSaldoVacaciones(saldoData);
          setEventosCalendario(mergeEventosCalendario(ausData, asigData));
          setNovedadesLineas(lineasNovedadesPersonal(ausData, asigData));
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (!cancelled) setLoadingExtras(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [personalId]);

  // Cerrar con Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const open = !!personalId;

  return (
    <>
      {/* Overlay */}
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-black/30 z-40 transition-opacity duration-200 ${open ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      />

      {/* Panel */}
      <div
        className={`
          fixed top-0 right-0 h-full w-[400px] max-w-full z-50
          bg-white dark:bg-[#0a1628]
          border-l border-black/[0.07] dark:border-white/[0.07]
          shadow-2xl flex flex-col
          transition-transform duration-300 ease-in-out
          ${open ? 'translate-x-0' : 'translate-x-full'}
        `}
      >
        {/* Header fijo */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/[0.07] dark:border-white/[0.07] shrink-0">
          <span className="text-[13px] font-semibold text-gray-700 dark:text-[#8ab4cc]">
            Detalle del trabajador
          </span>
          <div className="flex items-center gap-2">
            {personalId && (
              <Link
                href={enEspacio(`/personal/${personalId}`)}
                onClick={onClose}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-[#185FA5] dark:text-[#5ba3d9] hover:bg-[#185FA5]/10 dark:hover:bg-[#5ba3d9]/10 transition-colors"
                title="Ver perfil completo con jornadas y descanso"
              >
                <IconExternalLink size={13} />
                Ver perfil completo
              </Link>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-[#5ba3d9] hover:bg-gray-100 dark:hover:bg-white/6 transition-colors"
            >
              <IconX size={16} />
            </button>
          </div>
        </div>

        {/* Contenido con scroll */}
        <div className="flex-1 overflow-y-auto">
          {loading && (
            <div className="flex items-center justify-center h-48 text-gray-400 dark:text-[#3d5a72]">
              <IconLoader2 size={20} className="animate-spin mr-2" /> Cargando...
            </div>
          )}

          {error && (
            <div className="m-5 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-[12px] text-red-600 dark:text-red-400">
              {error}
            </div>
          )}

          {data && (
            <DrawerBody
              data={data}
              ausencias={ausencias}
              eventosCalendario={eventosCalendario}
              novedadesLineas={novedadesLineas}
              saldoVacaciones={saldoVacaciones}
              loadingExtras={loadingExtras}
              onRegistrar={() => setMostrarModal(true)}
            />
          )}
        </div>
      </div>

      {mostrarModal && data && (
        <RegistrarAusenciaModal
          personalId={data.id}
          nombreCompleto={`${data.nombres} ${data.apellidos}`}
          onClose={() => setMostrarModal(false)}
          onSuccess={() => {
            setMostrarModal(false);
            // Recargar ausencias y saldo
            setLoadingExtras(true);
            Promise.all([
              ausenciasService.getAusenciasPorPersonal(data.id),
              ausenciasService.getSaldoVacaciones(data.id),
              ausenciasService.getAsignacionesPorPersonal(data.id),
            ])
              .then(([ausData, saldoData, asigData]) => {
                setAusencias(ausData);
                setSaldoVacaciones(saldoData);
                setEventosCalendario(mergeEventosCalendario(ausData, asigData));
                setNovedadesLineas(lineasNovedadesPersonal(ausData, asigData));
              })
              .catch(console.error)
              .finally(() => setLoadingExtras(false));
          }}
        />
      )}
    </>
  );
}

// ─── Cuerpo del drawer ────────────────────────────────────────────────────────

function ListaNovedades({
  lineas,
  loading,
}: {
  lineas: string[];
  loading: boolean;
}) {
  if (loading) {
    return (
      <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mt-2 flex items-center gap-1.5">
        <IconLoader2 size={12} className="animate-spin shrink-0" />
        Cargando ausencias y asignaciones…
      </p>
    );
  }
  if (lineas.length === 0) return null;
  return (
    <ul className="mt-2.5 space-y-1 max-w-full">
      {lineas.map((linea, i) => (
        <li
          key={`${i}-${linea}`}
          className="text-[11px] text-gray-600 dark:text-[#7a9ab5] leading-snug flex gap-1.5"
        >
          <span className="text-gray-400 dark:text-[#3d5a72] shrink-0">•</span>
          <span>{linea}</span>
        </li>
      ))}
    </ul>
  );
}

function DrawerBody({
  data,
  ausencias,
  eventosCalendario,
  novedadesLineas,
  saldoVacaciones,
  loadingExtras,
  onRegistrar,
}: {
  data: PersonalDetalle;
  ausencias: AusenciaItem[];
  eventosCalendario: EventoCalendario[];
  novedadesLineas: string[];
  saldoVacaciones: SaldoVacacionesResponse | null;
  loadingExtras: boolean;
  onRegistrar: () => void;
}) {
  const disp   = data.activo ? data.disponibilidad : 'inactivo';
  const cfg    = ESTADO_CFG[disp] ?? ESTADO_CFG.inactivo;
  const Icon   = cfg.icon;
  const activo = data.activo;

  return (
    <div>
      {/* Franja + avatar + nombre */}
      <div className={`h-1.5 ${cfg.stripe}`} />
      <div className="px-5 py-5 border-b border-black/[0.07] dark:border-white/[0.07]">
        <div className="flex items-center gap-4">
          <div className={`w-14 h-14 rounded-full flex items-center justify-center text-[18px] font-bold shrink-0 ${cfg.avatar}`}>
            {getInitials(data.nombres, data.apellidos)}
          </div>
          <div>
            <p className="text-[15px] font-semibold text-gray-800 dark:text-[#8ab4cc] leading-tight">
              {data.nombres} {data.apellidos}
            </p>
            {data.cargo && (
              <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] mt-0.5">{data.cargo}</p>
            )}
            <div className={`inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full mt-2 ${cfg.pill}`}>
              <Icon size={10} /> {cfg.label}
            </div>
            <ListaNovedades lineas={novedadesLineas} loading={loadingExtras} />
          </div>
        </div>
      </div>

      <div className="px-5 py-4 space-y-5">

        {/* Botón registrar ausencia */}
        {activo && (
          <button
            onClick={onRegistrar}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-[12px] font-medium bg-[#185FA5] text-white hover:bg-[#145089] transition-colors"
          >
            <IconPlus size={14} />
            Registrar permiso o vacaciones
          </button>
        )}

        {/* Información personal */}
        <Section title="Información personal" icon={IconUser}>
          <Field label="DNI" value={data.dni || '—'} />
          <Field label="Cargo" value={data.cargo || '—'} />
          {(() => {
            const sedeNombre = data.sedeNombre ?? data.proyecto?.sedeMineraNombre ?? null;
            const sedeUbicacion = data.sedeUbicacion ?? data.proyecto?.sedeMineraUbicacion ?? null;
            const origenProyecto = !data.sedeNombre && !!data.proyecto?.sedeMineraNombre;
            return (
              <>
                <Field
                  label="Sede"
                  value={sedeNombre
                    ? <span className="flex items-center gap-1 justify-end">
                        <IconMapPin size={11} className="shrink-0" />
                        {sedeNombre}
                        {origenProyecto && (
                          <span className="text-[10px] text-gray-400 dark:text-[#3d5a72] italic ml-1">
                            (proyecto)
                          </span>
                        )}
                      </span>
                    : '—'}
                />
                {sedeUbicacion && (
                  <Field label="Ubicación" value={sedeUbicacion} />
                )}
              </>
            );
          })()}
          <Field label="Registrado" value={formatDate(data.createdAt?.split('T')[0])} />
        </Section>

        {/* Proyecto asignado (si tiene asignación vigente en BD) */}
        {activo && (
          <Section title="Proyecto asignado" icon={IconClipboardList}>
            <ProyectoBlock proyecto={data.proyecto} />
          </Section>
        )}

        {/* Calendario de disponibilidad */}
        {activo && (
          <Section title="Calendario de disponibilidad" icon={IconCalendar}>
            {loadingExtras ? (
              <div className="flex items-center justify-center h-24 text-gray-400 dark:text-[#3d5a72]">
                <IconLoader2 size={16} className="animate-spin mr-2" />
                <span className="text-[12px]">Cargando calendario...</span>
              </div>
            ) : (
              <CalendarioDisponibilidad eventos={eventosCalendario} />
            )}
          </Section>
        )}

        {/* Estado actual — solo activos */}
        {activo && (
          <Section title="Estado actual" icon={IconCalendar}>
            {disp === 'descanso' && (
              <Field
                label="Días de descanso acumulados"
                value={data.diasDescansoAcumulados ? `${data.diasDescansoAcumulados} días` : '—'}
              />
            )}
            {data.fechaRetornoEstimada && (
              <Field label="Retorno estimado" value={formatDate(data.fechaRetornoEstimada)} />
            )}
            {disp === 'disponible' && (
              <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] italic">Sin novedades activas.</p>
            )}
          </Section>
        )}

        {/* Saldo de vacaciones e historial */}
        {activo && (
          <Section title="Vacaciones" icon={IconBeach}>
            <Field
              label="Saldo disponible"
              value={
                <span className="font-semibold text-amber-700 dark:text-amber-400">
                  {saldoVacaciones?.saldoVacaciones ?? 0} días
                </span>
              }
            />

            {/* Vacaciones en trámite (pendientes, aprobadas por líder, pendientes RRHH) */}
            {(() => {
              const enTramite = ausencias.filter(
                (a) => a.tipo === 'vacaciones' && a.estado !== 'aprobada',
              );
              if (enTramite.length === 0) return null;
              return (
                <div className="mt-2 space-y-2">
                  <p className="text-[10px] font-medium text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">En trámite</p>
                  {enTramite.map((v) => (
                    <div key={v.id} className="flex items-start gap-2 p-2 rounded-lg bg-gray-50 dark:bg-white/[0.02] border border-black/[0.04] dark:border-white/[0.04]">
                      <IconClock size={13} className="text-gray-400 dark:text-[#3d5a72] mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-[11px] text-gray-700 dark:text-[#7a9ab5]">
                          {formatDate(v.fechaInicio)} — {formatDate(v.fechaFin)}
                        </p>
                        <p className="text-[10px] text-gray-400 dark:text-[#3d5a72]">
                          {v.estado === 'pendiente' ? 'Pendiente' : v.estado === 'aprobado_lider' ? 'Aprobado por líder' : 'Pendiente RRHH'}
                          {v.motivo ? ` · ${v.motivo}` : ''}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}

            {/* Vacaciones aprobadas */}
            {(saldoVacaciones?.historialVacaciones?.length ?? 0) > 0 && (
              <div className="mt-2 space-y-2">
                <p className="text-[10px] font-medium text-gray-400 dark:text-[#3d5a72] uppercase tracking-wide">Aprobadas</p>
                {saldoVacaciones!.historialVacaciones.map((v) => (
                  <div key={v.id} className="flex items-start gap-2 p-2 rounded-lg bg-gray-50 dark:bg-white/[0.02] border border-black/[0.04] dark:border-white/[0.04]">
                    <IconCircleCheckFilled size={13} className="text-green-500 mt-0.5 flex-shrink-0" />
                    <div>
                      <p className="text-[11px] text-gray-700 dark:text-[#7a9ab5]">
                        {formatDate(v.fechaInicio)} — {formatDate(v.fechaFin)}
                      </p>
                      <p className="text-[10px] text-gray-400 dark:text-[#3d5a72]">
                        {v.dias} días · Aprobado por {v.aprobadoPorNombre} · {formatDate(v.aprobadoEn?.split('T')[0])}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {(!saldoVacaciones?.historialVacaciones || saldoVacaciones.historialVacaciones.length === 0) &&
              ausencias.filter((a) => a.tipo === 'vacaciones').length === 0 && (
              <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] italic">Sin vacaciones registradas.</p>
            )}
          </Section>
        )}

        {/* EMO — solo personal activo que no está en vacaciones/inactivo */}
        {activo && disp !== 'vacaciones' && disp !== 'inactivo' && (
          <Section title="Examen Médico Ocupacional" icon={IconShieldCheck}>
            <EmoBlock emo={data.emo} />
          </Section>
        )}

        {/* Inactivo */}
        {!activo && (
          <div className="p-3 rounded-lg bg-gray-50 dark:bg-white/4 border border-black/6 dark:border-white/6 text-[12px] text-gray-400 dark:text-[#3d5a72]">
            Este trabajador está inactivo en el sistema.
          </div>
        )}

      </div>
    </div>
  );
}

// ─── Bloque EMO ───────────────────────────────────────────────────────────────

function EmoBlock({ emo }: { emo: PersonalDetalle['emo'] }) {
  if (!emo) {
    const cfg = EMO_CFG.sin_emo;
    const Icon = cfg.icon;
    return (
      <div className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-[12px] font-medium ${cfg.cls}`}>
        <Icon size={14} /> Sin EMO registrado
      </div>
    );
  }

  const estadoCfg = EMO_CFG[emo.estadoEmo] ?? EMO_CFG.sin_emo;
  const EmoIcon   = estadoCfg.icon;
  const aptCfg    = emo.estadoAptitud ? APTITUD_CFG[emo.estadoAptitud] : null;

  return (
    <div className="space-y-2">
      <div className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-[12px] font-medium ${estadoCfg.cls}`}>
        <EmoIcon size={14} /> {estadoCfg.label}
        {emo.diasParaVencer !== null && emo.estadoEmo !== 'vencido' && (
          <span className="ml-auto font-normal opacity-80">{emo.diasParaVencer} días restantes</span>
        )}
        {emo.estadoEmo === 'vencido' && emo.diasParaVencer !== null && (
          <span className="ml-auto font-normal opacity-80">Venció hace {Math.abs(emo.diasParaVencer)} días</span>
        )}
      </div>
      <Field label="Emisión"    value={formatDate(emo.fechaEmision)} />
      <Field label="Vencimiento" value={formatDate(emo.fechaVencimiento)} />
      {aptCfg && (
        <Field
          label="Aptitud"
          value={<span className={`font-medium ${aptCfg.cls}`}>{aptCfg.label}</span>}
        />
      )}
      {emo.restricciones && (
        <div className="mt-1">
          <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] mb-1">Restricciones</p>
          <p className="text-[12px] text-yellow-700 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-950/30 border border-yellow-200 dark:border-yellow-800 rounded-lg px-3 py-2">
            {emo.restricciones}
          </p>
        </div>
      )}
    </div>
  );
}

// ─── Bloque Proyecto ──────────────────────────────────────────────────────────

function ProyectoBlock({ proyecto }: { proyecto: PersonalDetalle['proyecto'] }) {
  if (!proyecto) {
    return (
      <p className="text-[12px] text-gray-400 dark:text-[#3d5a72] italic">
        Sin proyecto asignado actualmente.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800">
        <IconBuilding size={14} className="text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
        <div>
          <p className="text-[12px] font-semibold text-amber-800 dark:text-amber-300 leading-tight">
            {proyecto.proyectoNombre}
          </p>
          {proyecto.proyectoCodigo && (
            <p className="text-[11px] text-amber-600 dark:text-amber-500 mt-0.5">{proyecto.proyectoCodigo}</p>
          )}
        </div>
      </div>
      {proyecto.clienteNombre && (
        <Field label="Cliente" value={proyecto.clienteNombre} />
      )}
      {proyecto.tipoServicio && (
        <Field label="Tipo de servicio" value={proyecto.tipoServicio} />
      )}
      <Field label="Estado" value={PROYECTO_ESTADO_LABEL[proyecto.proyectoEstado] ?? proyecto.proyectoEstado} />
      <Field
        label="Inicio"
        value={formatDate(proyecto.proyectoFechaInicio)}
      />
      <Field
        label="Fin"
        value={formatDate(proyecto.proyectoFechaFin)}
      />
      {proyecto.rolEnProyecto && (
        <Field label="Rol" value={<span className="flex items-center gap-1"><IconBriefcase size={11} />{proyecto.rolEnProyecto}</span>} />
      )}
      <Field label="Asignado desde" value={formatDate(proyecto.fechaAsignacion)} />
    </div>
  );
}
