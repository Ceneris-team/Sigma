'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SedeCatalogoHeaderSelect } from '@/components/cronograma/SedeCatalogoHeaderSelect';
import {
  IconArrowLeft,
  IconCheck,
  IconDownload,
  IconLoader2,
  IconUpload,
  IconX,
} from '@tabler/icons-react';
import {
  fetchHistorialMensualSede,
  fetchSedePorId,
  fetchSedesCatalogo,
  guardarConfigSedeMes,
  importarExcelSede,
  urlPlantillaExcelSede,
  type HistorialMesItem,
  type SedeMineraAdmin,
} from '@/modules/sedes/sedes.api';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';

function mesActual(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function SedeDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: sedeId } = use(params);
  const router = useRouter();
  const [sede, setSede] = useState<SedeMineraAdmin | null>(null);
  const [sedesCatalogo, setSedesCatalogo] = useState<SedeMineraAdmin[]>([]);
  const [historial, setHistorial] = useState<HistorialMesItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'err'; msg: string } | null>(null);

  const [anioMes, setAnioMes] = useState(mesActual);
  const anioMesRef = useRef(anioMes);
  const [headcount, setHeadcount] = useState(0);
  const [diasInduccion, setDiasInduccion] = useState(0);
  const [diasTraslado, setDiasTraslado] = useState(0);

  useEffect(() => {
    anioMesRef.current = anioMes;
  }, [anioMes]);

  const aplicarValoresMes = useCallback((
    mes: string,
    sedeData: SedeMineraAdmin,
    items: HistorialMesItem[],
  ) => {
    const cfg = items.find((h) => h.anio_mes === mes);
    if (cfg) {
      setHeadcount(cfg.headcount);
      setDiasInduccion(cfg.dias_induccion);
      setDiasTraslado(cfg.dias_traslado);
    } else {
      setHeadcount(sedeData.headcount);
      setDiasInduccion(sedeData.diasInduccion);
      setDiasTraslado(sedeData.diasTraslado);
    }
  }, []);

  const seleccionarMes = useCallback((mes: string) => {
    setAnioMes(mes);
    if (sede) aplicarValoresMes(mes, sede, historial);
  }, [sede, historial, aplicarValoresMes]);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const [s, h] = await Promise.all([
        fetchSedePorId(sedeId),
        fetchHistorialMensualSede(sedeId),
      ]);
      setSede(s);
      setHistorial(h.items);
      aplicarValoresMes(anioMesRef.current, s, h.items);
    } catch (e) {
      setFeedback({ tipo: 'err', msg: e instanceof Error ? e.message : 'Error al cargar.' });
    } finally {
      setLoading(false);
    }
  }, [sedeId, aplicarValoresMes]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void cargar(); }, [cargar]);

  useEffect(() => {
    void fetchSedesCatalogo().then(setSedesCatalogo).catch(() => setSedesCatalogo([]));
  }, []);

  const handleGuardar = async () => {
    setGuardando(true);
    setFeedback(null);
    try {
      await guardarConfigSedeMes(sedeId, {
        anio_mes: anioMes,
        headcount,
        dias_traslado: diasTraslado,
        dias_induccion: diasInduccion,
      });
      setFeedback({ tipo: 'ok', msg: `Mes ${anioMes} guardado.` });
      await cargar();
    } catch (e) {
      setFeedback({ tipo: 'err', msg: e instanceof Error ? e.message : 'Error al guardar.' });
    } finally {
      setGuardando(false);
    }
  };

  const handleImportar = async (file: File) => {
    setImportando(true);
    setFeedback(null);
    try {
      const res = await importarExcelSede(sedeId, file);
      const n = (res.meses_importados as number) ?? 0;
      setFeedback({ tipo: 'ok', msg: `Excel importado: ${n} mes(es) actualizados.` });
      await cargar();
    } catch (e) {
      setFeedback({ tipo: 'err', msg: e instanceof Error ? e.message : 'Error al importar.' });
    } finally {
      setImportando(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-400">
        <IconLoader2 size={18} className="animate-spin mr-2" /> Cargando sede...
      </div>
    );
  }

  if (!sede) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12 text-center text-gray-500">
        Sede no encontrada.
        <Link href={enEspacio("/cronograma/sedes")} className="block mt-2 text-project text-[12px]">
          Volver al listado
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center gap-2 text-[12px] text-gray-400 dark:text-project-muted">
        <Link href={enEspacio("/cronograma/sedes")} className="flex items-center gap-1 hover:text-gray-600">
          <IconArrowLeft size={13} /> Sedes
        </Link>
      </div>

      <div className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-4 mb-2">
        <SedeCatalogoHeaderSelect
          sedeId={sedeId}
          sedes={sedesCatalogo}
          onChange={(id) => {
            if (id && id !== sedeId) router.push(enEspacio(`/cronograma/sedes/${id}`));
          }}
          label="Ficha de sede"
        />
        <p className="text-[12px] text-gray-500 dark:text-project-muted mt-3">
          Configura headcount y días por mes. Importa Excel solo para esta sede.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-[18px] font-semibold text-gray-800 dark:text-project-label">
            {sede.nombre}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={urlPlantillaExcelSede(sedeId)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-black/[0.08] dark:border-white/[0.08] text-[11.5px] font-medium text-gray-600 dark:text-project-muted hover:bg-gray-50 dark:hover:bg-white/[0.03]"
          >
            <IconDownload size={14} /> Plantilla Excel
          </a>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-project text-on-project text-[11.5px] font-medium hover:bg-project-hover cursor-pointer">
            {importando ? <IconLoader2 size={14} className="animate-spin" /> : <IconUpload size={14} />}
            Importar Excel
            <input
              type="file"
              accept=".xlsx"
              className="hidden"
              disabled={importando}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleImportar(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-2 p-3 rounded-lg text-[12px] border ${
            feedback.tipo === 'ok'
              ? 'bg-green-50 dark:bg-green-950/40 border-green-200 text-green-700 dark:text-green-400'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 text-red-600 dark:text-red-400'
          }`}
        >
          {feedback.tipo === 'ok' ? <IconCheck size={14} /> : <IconX size={14} />}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Editar un mes */}
      <div className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl p-5">
        <h2 className="text-[13px] font-semibold text-gray-700 dark:text-project-label mb-4">
          Configurar mes
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <div>
            <label className="text-[10.5px] text-gray-500 mb-1 block">Mes</label>
            <input
              type="month"
              value={anioMes}
              onChange={(e) => seleccionarMes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input"
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 mb-1 block">Headcount</label>
            <input
              type="number"
              min={0}
              value={headcount}
              onChange={(e) => setHeadcount(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input"
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 mb-1 block">Días inducción</label>
            <input
              type="number"
              min={0}
              value={diasInduccion}
              onChange={(e) => setDiasInduccion(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input"
            />
          </div>
          <div>
            <label className="text-[10.5px] text-gray-500 mb-1 block">Días traslado</label>
            <input
              type="number"
              min={0}
              value={diasTraslado}
              onChange={(e) => setDiasTraslado(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 rounded-lg text-[12px] border border-black/[0.1] dark:border-white/[0.08] bg-white dark:bg-project-input"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleGuardar()}
          disabled={guardando}
          className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-project text-on-project text-[12px] font-medium hover:bg-project-hover disabled:opacity-50"
        >
          {guardando ? <IconLoader2 size={13} className="animate-spin" /> : <IconCheck size={13} />}
          Guardar mes
        </button>
      </div>

      {/* Historial por mes */}
      <div className="bg-white dark:bg-project-panel border border-black/[0.07] dark:border-white/[0.07] rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.05]">
          <h2 className="text-[13px] font-semibold text-gray-700 dark:text-project-label">
            Datos por mes (esta sede)
          </h2>
        </div>
        {historial.length === 0 ? (
          <p className="px-5 py-10 text-center text-[12px] text-gray-400">
            Aún no hay meses guardados. Configura uno arriba o importa Excel.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px]">
              <thead>
                <tr className="bg-gray-50 dark:bg-white/[0.02] text-left text-[10.5px] uppercase text-gray-400">
                  <th className="px-5 py-3">Mes</th>
                  <th className="px-3 py-3">Headcount</th>
                  <th className="px-3 py-3">Inducción</th>
                  <th className="px-3 py-3">Traslado</th>
                </tr>
              </thead>
              <tbody>
                {historial.map((h) => (
                  <tr
                    key={h.anio_mes}
                    className="border-t border-black/[0.04] dark:border-white/[0.04] hover:bg-gray-50/50 dark:hover:bg-white/[0.02] cursor-pointer"
                    onClick={() => seleccionarMes(h.anio_mes)}
                  >
                    <td className="px-5 py-2.5 font-medium text-gray-700 dark:text-project-label">
                      {h.anio_mes}
                    </td>
                    <td className="px-3 py-2.5">{h.headcount}</td>
                    <td className="px-3 py-2.5">{h.dias_induccion}d</td>
                    <td className="px-3 py-2.5">{h.dias_traslado}d</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="text-[11px] text-gray-400 dark:text-project-muted rounded-lg p-4 border border-black/[0.05] dark:border-white/[0.05]">
        <p className="font-semibold text-gray-500 dark:text-project-muted mb-1">Formato Excel (por sede)</p>
        <ul className="list-disc pl-4 space-y-1">
          <li>Columnas: <strong>Mes (YYYY-MM)</strong> · Headcount · Días de inducción · Días de traslado</li>
          <li>O una hoja por mes con nombre <code className="text-[10px]">YYYY-MM</code></li>
          <li>Solo se importan datos de <strong>{sede.nombre}</strong></li>
        </ul>
      </div>
    </div>
  );
}
