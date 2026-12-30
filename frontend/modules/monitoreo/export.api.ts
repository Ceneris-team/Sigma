import { getApiUrl } from '@/lib/api-url';
import { headersPrograma } from '@/lib/programa-activo';

/** Descarga un archivo del backend conservando la cookie de sesión. */
export async function descargar(path: string, nombrePorDefecto: string): Promise<void> {
  const res = await fetch(`${getApiUrl()}${path}`, { credentials: 'include', headers: headersPrograma() });
  if (!res.ok) {
    let mensaje = `Error del servidor (${res.status})`;
    try {
      const j = await res.json();
      if (j?.message) mensaje = Array.isArray(j.message) ? j.message.join('. ') : String(j.message);
    } catch {
      /* respuesta no-JSON: se queda el mensaje genérico */
    }
    throw new Error(mensaje);
  }

  // El backend manda el nombre real en Content-Disposition.
  const disp = res.headers.get('Content-Disposition') ?? '';
  const utf8 = disp.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  const match = disp.match(/filename\s*=\s*(?:"((?:\\.|[^"])*)"|([^;]+))/i);
  let nombre = match?.[1]?.replace(/\\(.)/g, '$1') || match?.[2]?.trim() || nombrePorDefecto;
  if (utf8) {
    try { nombre = decodeURIComponent(utf8[1].trim()); } catch { /* conservar el nombre alternativo */ }
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * HT-43-T04 (SIG-345): ficha de un agente con formulario diseñado. No tiene
 * plantilla propia; el backend la arma desde su definición.
 */
export function descargarFichaDinamicaExcel(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/ficha-dinamica-excel`, `ficha-${fichaId}.xlsx`);
}

/** Exporta la cadena de Dosimetría de plantilla Excel en el formato oficial CEN.DS-01.1 (Excel). */
export function descargarCadenaDosimetriaExcel(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/dosimetria-excel`, `cadena-${fichaId}.xlsx`);
}

/** La misma cadena CEN.DS-01.1 en PDF (A3 vertical, una página). */
export function descargarCadenaDosimetriaPdf(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/dosimetria-pdf`, `cadena-${fichaId}.pdf`);
}

/** Exporta la cadena de Vibración de plantilla Excel (Cuerpo Completo o Mano-Brazo) en el formato oficial CEN.VB-01 (Excel). */
export function descargarCadenaVibracionPlantillaExcel(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/vibracion-plantilla-excel`, `cadena-${fichaId}.xlsx`);
}

/** La misma cadena CEN.VB-01 en PDF (A3 horizontal, una página). */
export function descargarCadenaVibracionPlantillaPdf(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/vibracion-plantilla-pdf`, `cadena-${fichaId}.pdf`);
}

/** Exporta la cadena de Polvo Respirable y Sílice de plantilla Excel en el formato oficial CEN.DS-01.1 (Excel). */
export function descargarCadenaPolvoExcel(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/polvo-excel`, `cadena-${fichaId}.xlsx`);
}

/** La misma cadena CEN.DS-01.1 de Polvo en PDF (A3 vertical, una página). */
export function descargarCadenaPolvoPdf(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/polvo-pdf`, `cadena-${fichaId}.pdf`);
}

/** Cadena de Arsénico en el formato oficial CEN.DS-01.1 (Excel). */
export function descargarCadenaArsenicoExcel(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/arsenico-excel`, `cadena-${fichaId}.xlsx`);
}

/** La misma cadena CEN.DS-01.1 de Arsénico en PDF (carta apaisado, una página). */
export function descargarCadenaArsenicoPdf(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/arsenico-pdf`, `cadena-${fichaId}.pdf`);
}

/** Cadena de Humos Metálicos en el formato oficial del cliente (Excel). */
export function descargarCadenaHumosMetalicosExcel(fichaId: string): Promise<void> {
  return descargar(
    `/monitoreo/fichas/${fichaId}/export/humos-metalicos-excel`,
    `cadena-${fichaId}.xlsx`,
  );
}

/** La misma cadena de Humos Metálicos en PDF (A3 vertical, una página). */
export function descargarCadenaHumosMetalicosPdf(fichaId: string): Promise<void> {
  return descargar(
    `/monitoreo/fichas/${fichaId}/export/humos-metalicos-pdf`,
    `cadena-${fichaId}.pdf`,
  );
}

/** Cadena de Plomo en el formato oficial CEN.DS-01.1 (Excel). */
export function descargarCadenaPlomoExcel(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/plomo-excel`, `cadena-${fichaId}.xlsx`);
}

/** La misma cadena CEN.DS-01.1 de Plomo en PDF (A3 vertical, una página). */
export function descargarCadenaPlomoPdf(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/plomo-pdf`, `cadena-${fichaId}.pdf`);
}

/** Cadena de Ácido Sulfúrico (Neblinas Ácidas) en el formato oficial (Excel). */
export function descargarCadenaNeblinaAcidaExcel(fichaId: string): Promise<void> {
  return descargar(
    `/monitoreo/fichas/${fichaId}/export/neblina-acida-excel`,
    `cadena-${fichaId}.xlsx`,
  );
}

/** La misma cadena de Neblina Ácida en PDF (A3 vertical, una página). */
export function descargarCadenaNeblinaAcidaPdf(fichaId: string): Promise<void> {
  return descargar(
    `/monitoreo/fichas/${fichaId}/export/neblina-acida-pdf`,
    `cadena-${fichaId}.pdf`,
  );
}

/** Cadena de Metales Pesados en el formato oficial (Excel). */
export function descargarCadenaMetalesPesadosExcel(fichaId: string): Promise<void> {
  return descargar(
    `/monitoreo/fichas/${fichaId}/export/metales-pesados-excel`,
    `cadena-${fichaId}.xlsx`,
  );
}

/** La misma cadena de Metales Pesados en PDF (A4 apaisado, una página). */
export function descargarCadenaMetalesPesadosPdf(fichaId: string): Promise<void> {
  return descargar(
    `/monitoreo/fichas/${fichaId}/export/metales-pesados-pdf`,
    `cadena-${fichaId}.pdf`,
  );
}

/** Cadena de Iluminación en el formato oficial CEN.SN-01 (Excel). */
export function descargarCadenaIluminacionPlantillaExcel(fichaId: string): Promise<void> {
  return descargar(
    `/monitoreo/fichas/${fichaId}/export/iluminacion-plantilla-excel`,
    `cadena-${fichaId}.xlsx`,
  );
}

/** La misma cadena CEN.SN-01 de Iluminación en PDF. */
export function descargarCadenaIluminacionPlantillaPdf(fichaId: string): Promise<void> {
  return descargar(
    `/monitoreo/fichas/${fichaId}/export/iluminacion-plantilla-pdf`,
    `cadena-${fichaId}.pdf`,
  );
}

/** Cadena de Sonometría en el formato oficial CEN.SN-01 (Excel). */
export function descargarCadenaSonometriaPlantillaExcel(fichaId: string): Promise<void> {
  return descargar(
    `/monitoreo/fichas/${fichaId}/export/sonometria-plantilla-excel`,
    `cadena-${fichaId}.xlsx`,
  );
}

/** La misma cadena CEN.SN-01 de Sonometría en PDF. */
export function descargarCadenaSonometriaPlantillaPdf(fichaId: string): Promise<void> {
  return descargar(
    `/monitoreo/fichas/${fichaId}/export/sonometria-plantilla-pdf`,
    `cadena-${fichaId}.pdf`,
  );
}

/** Cadena de Gases VOC en el formato oficial CEN.DS-01.1 (Excel). */
export function descargarCadenaGasesVocExcel(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/gases-voc-excel`, `cadena-${fichaId}.xlsx`);
}

/** La misma cadena CEN.DS-01.1 de Gases VOC en PDF (carta apaisado, una página). */
export function descargarCadenaGasesVocPdf(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/gases-voc-pdf`, `cadena-${fichaId}.pdf`);
}

/** Cadena de Gases SO2 y H2S en el formato oficial CEN.DS-01.1 (Excel). */
export function descargarCadenaGasesSo2H2sExcel(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/gases-so2-h2s-excel`, `cadena-${fichaId}.xlsx`);
}

/** La misma cadena CEN.DS-01.1 de Gases SO2 y H2S en PDF (A3 horizontal, una página). */
export function descargarCadenaGasesSo2H2sPdf(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/gases-so2-h2s-pdf`, `cadena-${fichaId}.pdf`);
}

/** Cadena de Ácido Inorgánico Volátil en el formato oficial (Excel). */
export function descargarCadenaAcidoInorganicoVolatilExcel(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/acido-inorganico-volatil-excel`, `cadena-${fichaId}.xlsx`);
}

/** La misma cadena de Ácido Inorgánico Volátil en PDF (A3 vertical, una página). */
export function descargarCadenaAcidoInorganicoVolatilPdf(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/acido-inorganico-volatil-pdf`, `cadena-${fichaId}.pdf`);
}

/** Cadena de Gases VOC Blackline en el formato oficial CEN.GAS-01.1 (Excel). */
export function descargarCadenaGasesVocBlacklineExcel(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/gases-voc-blackline-excel`, `cadena-${fichaId}.xlsx`);
}

/** La misma cadena CEN.GAS-01.1 de Gases VOC Blackline en PDF (A3 vertical, una página). */
export function descargarCadenaGasesVocBlacklinePdf(fichaId: string): Promise<void> {
  return descargar(`/monitoreo/fichas/${fichaId}/export/gases-voc-blackline-pdf`, `cadena-${fichaId}.pdf`);
}
