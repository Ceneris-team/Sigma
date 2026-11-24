'use client';

import { useState } from 'react';
import { IconFileSpreadsheet, IconFileTypePdf } from '@tabler/icons-react';
import { descargarCadenaPlantilla, formatosExportablesPlantilla } from '@/modules/monitoreo/cadenas-plantilla.util';
import { getErrorMessage } from '@/lib/api';

/**
 * Botones "Excel / PDF" de una cadena. Antes cada bandeja traía su propio
 * estado `exportando`, su propio `switch` de 8 agentes y su propio manejo de
 * error — copiado tres veces (Aprobadas, Revisadas, Cadenas por firmar).
 *
 * El estado vive por fila: solo el botón pulsado muestra "…", y un fallo no
 * bloquea las demás filas.
 */
export function PlantillaBotonesExport({
  fichaId,
  agenteNombre,
  formularioDisenado = false,
  onError,
}: {
  fichaId: string;
  agenteNombre: string;
  /** HT-43-T04: ficha única → exportación genérica. */
  formularioDisenado?: boolean;
  /** El panel decide dónde mostrar el error (arriba del listado, normalmente). */
  onError: (mensaje: string) => void;
}) {
  const [ocupado, setOcupado] = useState<'excel' | 'pdf' | null>(null);
  const formatos = formatosExportablesPlantilla(agenteNombre, formularioDisenado);

  if (!formatos.excel && !formatos.pdf) return null;

  const exportar = async (formato: 'excel' | 'pdf') => {
    setOcupado(formato);
    try {
      await descargarCadenaPlantilla(fichaId, agenteNombre, formato, formularioDisenado);
    } catch (e) {
      onError(getErrorMessage(e, `No se pudo exportar la cadena a ${formato === 'excel' ? 'Excel' : 'PDF'}.`));
    } finally {
      setOcupado(null);
    }
  };

  return (
    <>
      {formatos.excel && (
        <button
          type="button"
          onClick={() => void exportar('excel')}
          disabled={ocupado !== null}
          title="Exportar en el formato oficial (Excel)"
          className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full border border-green-500/40 text-green-400 hover:bg-green-500/10 transition-colors disabled:opacity-50"
        >
          <IconFileSpreadsheet size={14} />
          {ocupado === 'excel' ? '...' : 'Excel'}
        </button>
      )}
      {formatos.pdf && (
        <button
          type="button"
          onClick={() => void exportar('pdf')}
          disabled={ocupado !== null}
          title="Exportar en el formato oficial (PDF)"
          className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-full border border-red-500/40 text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-50"
        >
          <IconFileTypePdf size={14} />
          {ocupado === 'pdf' ? '...' : 'PDF'}
        </button>
      )}
    </>
  );
}
