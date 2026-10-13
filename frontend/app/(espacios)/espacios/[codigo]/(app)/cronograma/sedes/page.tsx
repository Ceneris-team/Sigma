'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  IconArrowLeft,
  IconBuilding,
  IconChevronRight,
  IconLoader2,
  IconUsers,
} from '@tabler/icons-react';
import {
  fetchSedesCatalogo,
  sembrarCatalogoSedes,
  type SedeMineraAdmin,
} from '@/modules/sedes/sedes.api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

const SEDES_REFERENCIA = [
  { nombre: 'ATOCONGO', headcount: 168 },
  { nombre: 'PUCARA', headcount: 27 },
  { nombre: 'TARMA', headcount: 116 },
  { nombre: 'TEMBLADERA', headcount: 3 },
  { nombre: 'CRDC', headcount: 19 },
  { nombre: 'SHOUGANG', headcount: 1744 },
  { nombre: 'SEDE CENTRAL', headcount: 131 },
  { nombre: 'LA TAPADA', headcount: 759 },
];

export default function SedesCronogramaPage() {
  const [sedes, setSedes] = useState<SedeMineraAdmin[]>([]);
  const [loading, setLoading] = useState(true);
  const [sembrando, setSembrando] = useState(false);
  const [feedback, setFeedback] = useState('');

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      setSedes(await fetchSedesCatalogo());
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Error al cargar sedes.');
    } finally {
      setLoading(false);
    }
  }, []);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar(); }, [cargar]);

  const handleSembrar = async () => {
    setSembrando(true);
    setFeedback('');
    try {
      await sembrarCatalogoSedes();
      setFeedback('Catálogo de 8 sedes verificado.');
      await cargar();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Error al cargar catálogo.');
    } finally {
      setSembrando(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center gap-2 text-[12px] text-gray-400 dark:text-[#3d5a72]">
        <Link href={enEspacio("/cronograma")} className="flex items-center gap-1 hover:text-gray-600 dark:hover:text-[#5a7a95]">
          <IconArrowLeft size={13} /> Cronograma
        </Link>
      </div>

      <div>
        <div className="flex items-center gap-2 mb-1">
          <IconBuilding size={18} className="text-[#185FA5]" />
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-[#8ab4cc]">
            Sedes San Martín
          </h1>
        </div>
        <p className="text-[12px] text-gray-500 dark:text-[#5a7a95]">
          Selecciona una sede para configurar headcount y días de traslado/inducción por mes.
          La importación Excel se hace dentro de cada sede.
        </p>
      </div>

      {feedback && (
        <p className="text-[12px] text-gray-600 dark:text-[#7a9ab5] bg-gray-50 dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.06] rounded-lg px-3 py-2">
          {feedback}
        </p>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20 text-gray-400">
          <IconLoader2 size={18} className="animate-spin mr-2" /> Cargando sedes...
        </div>
      ) : sedes.length === 0 ? (
        <div className="text-center py-16 space-y-4">
          <p className="text-[13px] text-gray-500">No hay sedes del catálogo en la base de datos.</p>
          <button
            type="button"
            onClick={() => void handleSembrar()}
            disabled={sembrando}
            className="px-4 py-2 rounded-lg bg-[#185FA5] text-white text-[12px] font-medium disabled:opacity-50"
          >
            {sembrando ? 'Cargando...' : 'Cargar catálogo de 8 sedes'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {sedes.map((sede, i) => (
            <Link
              key={sede.id}
              href={enEspacio(`/cronograma/sedes/${sede.id}`)}
              className="group flex items-center gap-4 p-4 rounded-xl border border-black/[0.07] dark:border-white/[0.07] bg-white dark:bg-[#0e1c2f] hover:border-[#185FA5]/40 dark:hover:border-[#5ba3d9]/40 hover:shadow-sm transition-all"
            >
              <div className="w-9 h-9 rounded-lg bg-[#185FA5]/10 dark:bg-[#185FA5]/20 flex items-center justify-center text-[12px] font-bold text-[#185FA5] dark:text-[#5ba3d9]">
                {i + 1}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-semibold text-gray-800 dark:text-[#8ab4cc] truncate">
                  {sede.nombre}
                </p>
                <p className="text-[11px] text-gray-400 dark:text-[#3d5a72] flex items-center gap-2 mt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <IconUsers size={11} /> HC {sede.headcount}
                  </span>
                  <span>·</span>
                  <span>Ind. {sede.diasInduccion}d</span>
                  <span>·</span>
                  <span>Tras. {sede.diasTraslado}d</span>
                </p>
              </div>
              <IconChevronRight
                size={16}
                className="text-gray-300 dark:text-[#3d5a72] group-hover:text-[#185FA5] dark:group-hover:text-[#5ba3d9] flex-shrink-0"
              />
            </Link>
          ))}
        </div>
      )}

      <div className="text-[11px] text-gray-400 dark:text-[#3d5a72] bg-gray-50 dark:bg-white/[0.02] rounded-lg p-4 border border-black/[0.05] dark:border-white/[0.05]">
        <p className="font-semibold text-gray-500 dark:text-[#5a7a95] mb-2">Catálogo de referencia</p>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1">
          {SEDES_REFERENCIA.map((s, i) => (
            <li key={s.nombre}>
              {i + 1}) {s.nombre} — headcount {s.headcount}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
