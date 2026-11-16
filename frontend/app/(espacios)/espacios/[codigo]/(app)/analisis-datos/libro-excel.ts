import type * as ExcelJSTipos from "exceljs";
import type { Umbral } from "@/modules/monitoreo/analisis-datos.api";
import type { HojaLibro } from "./exportar-horas";
import { ROTULO_SIMULACION } from "./simulacion";

/**
 * Escribe el libro de `libroHoras()` con formato: banda de título, filtros
 * como ficha, cabecera fija con filtro y cada columna coloreada por lo que
 * dice. Las celdas no cambian: el formato solo se lee de su valor, así que lo
 * que comprueba CP-028 sigue siendo lo que se descarga.
 *
 * Recibe la librería como parámetro: el navegador la carga al pulsar el botón
 * y la prueba de CP-028 le pasa la del backend.
 */

type ExcelJS = typeof ExcelJSTipos;
type Hoja = ExcelJSTipos.Worksheet;
type Celda = HojaLibro["filas"][number][number];

const argb = (hex: string) => ({ argb: `FF${hex}` });
const relleno = (hex: string): ExcelJSTipos.Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: argb(hex),
});

/** Los colores de la plataforma: pizarra oscuro con acento cian. */
const C = {
  noche: "0B1220",
  panel: "1E293B",
  tinta: "0F172A",
  acento: "06B6D4",
  acentoOscuro: "0E7490",
  gris: "64748B",
  grisClaro: "94A3B8",
  linea: "E2E8F0",
  etiqueta: "F1F5F9",
  cebra: "F8FAFC",
  alerta: "FEF2F2",
  blanco: "FFFFFF",
};

/** Los mismos tonos que los chips de la pantalla. */
const TONO = {
  rojo: { fondo: "FEE2E2", texto: "B91C1C" },
  ambar: { fondo: "FEF3C7", texto: "B45309" },
  verde: { fondo: "DCFCE7", texto: "15803D" },
  violeta: { fondo: "EDE9FE", texto: "6D28D9" },
  gris: { fondo: "F1F5F9", texto: "64748B" },
} as const;
type Tono = keyof typeof TONO;

const FUENTE = "Calibri";
const MONO = "Consolas";

/** El tono del estado de un bloque: manda lo más grave que diga. */
function tonoEstado(estado: string): Tono | null {
  if (/Sobre máximo|Bajo mínimo/.test(estado)) return "rojo";
  if (estado.includes("Inflexión")) return "violeta";
  if (/Baja cobertura|Cobertura parcial/.test(estado)) return "ambar";
  if (estado.includes("Normal")) return "verde";
  if (estado.includes("Sin medición")) return "gris";
  return null;
}

/** Pinta una celda como el chip de la pantalla. */
function chip(c: ExcelJSTipos.Cell, tono: Tono) {
  c.fill = relleno(TONO[tono].fondo);
  c.font = { name: FUENTE, size: 10, bold: true, color: argb(TONO[tono].texto) };
  c.alignment = { vertical: "middle", horizontal: "center" };
}

const num = (v: Celda) => (typeof v === "number" ? v : null);

function escribirHoja(
  wb: ExcelJSTipos.Workbook,
  h: HojaLibro,
  umbral: Pick<Umbral, "limiteInferior" | "limiteSuperior">,
) {
  const cabecera = h.filas[h.cabecera] as string[];
  const ncol = cabecera.length;
  const ws: Hoja = wb.addWorksheet(h.nombre, {
    properties: {
      tabColor: argb(h.tipo === "alarmas" ? "DC2626" : C.acentoOscuro),
    },
    views: [{ state: "frozen", ySplit: h.cabecera + 1, showGridLines: false }],
    pageSetup: {
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });
  ws.columns = h.anchos.map((width) => ({ width }));
  for (const fila of h.filas) ws.addRow(fila);

  const col = (nombre: string) =>
    cabecera.findIndex((c) => c === nombre || c.startsWith(`${nombre} (`)) + 1;

  // Título: banda oscura a todo el ancho con el filo cian.
  ws.mergeCells(1, 1, 1, ncol);
  const titulo = ws.getRow(1);
  titulo.height = 34;
  const t = ws.getCell(1, 1);
  t.font = { name: FUENTE, size: 16, bold: true, color: argb(C.blanco) };
  t.fill = relleno(C.noche);
  t.alignment = { vertical: "middle", indent: 1 };
  t.border = { bottom: { style: "thick", color: argb(C.acento) } };

  // Filtros y avisos: etiqueta gris a la izquierda, valor en negrita.
  for (let i = 1; i < h.cabecera; i++) {
    const datos = h.filas[i];
    if (datos.length === 0) continue;
    const r = ws.getRow(i + 1);
    r.height = 18;
    if (datos.length === 1) {
      // "2 alarmas empezaron en el rango." o el aviso de que faltan.
      const c = r.getCell(1);
      const falta = String(datos[0]).startsWith("El rango trae más");
      // HU-18: el aviso de escenario simulado, en ámbar como lo que falta.
      const simulado = String(datos[0]).startsWith(ROTULO_SIMULACION);
      const ambar = falta || simulado;
      ws.mergeCells(i + 1, 1, i + 1, ncol);
      c.font = {
        name: FUENTE,
        size: 11,
        bold: true,
        color: argb(ambar ? TONO.ambar.texto : C.acentoOscuro),
      };
      if (ambar) c.fill = relleno(TONO.ambar.fondo);
      c.alignment = { vertical: "middle", indent: 1 };
      continue;
    }
    const etiqueta = r.getCell(1);
    etiqueta.font = { name: FUENTE, size: 10, bold: true, color: argb(C.gris) };
    etiqueta.fill = relleno(C.etiqueta);
    etiqueta.alignment = { vertical: "middle", indent: 1 };
    for (let j = 2; j <= datos.length; j++) {
      const c = r.getCell(j);
      const nota = j === 4 || datos.length === 2 && String(datos[1]).length > 40;
      c.font = {
        name: j <= 3 && /^\d{4}-/.test(String(c.value)) ? MONO : FUENTE,
        size: 10.5,
        bold: !nota,
        italic: nota,
        color: argb(nota ? C.gris : C.tinta),
      };
      c.alignment = { vertical: "middle" };
    }
    for (let j = 1; j <= ncol; j++)
      r.getCell(j).border = { bottom: { style: "thin", color: argb(C.linea) } };
  }

  // Cabecera de la tabla.
  const cab = ws.getRow(h.cabecera + 1);
  cab.height = 32;
  for (let j = 1; j <= ncol; j++) {
    const c = cab.getCell(j);
    c.fill = relleno(C.panel);
    c.font = { name: FUENTE, size: 10.5, bold: true, color: argb(C.blanco) };
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    c.border = { bottom: { style: "medium", color: argb(C.acento) } };
  }

  const cuerpo = h.filas.length - h.cabecera - 1;
  if (cuerpo > 0)
    ws.autoFilter = {
      from: { row: h.cabecera + 1, column: 1 },
      to: { row: h.filas.length, column: ncol },
    };

  for (let k = 0; k < cuerpo; k++) {
    const n = h.cabecera + 2 + k;
    const r = ws.getRow(n);
    const v = (nombre: string) => r.getCell(col(nombre)).value as Celda;
    const conAlarma =
      h.tipo === "bloques" &&
      (String(v("Alarmas") ?? "") !== "" ||
        tonoEstado(String(v("Estado") ?? "")) === "rojo");
    r.height = 20;
    for (let j = 1; j <= ncol; j++) {
      const c = r.getCell(j);
      c.font = { name: FUENTE, size: 10.5, color: argb(C.tinta) };
      c.fill = relleno(conAlarma ? C.alerta : k % 2 ? C.cebra : C.blanco);
      c.alignment = {
        vertical: "middle",
        horizontal: typeof c.value === "number" ? "right" : "left",
      };
      // `thin` y no `hair`: Excel imprime la línea fina en negro.
      c.border = { bottom: { style: "thin", color: argb(C.linea) } };
    }
    const fuente = (nombre: string, f: Partial<ExcelJSTipos.Font>) => {
      const j = col(nombre);
      if (j > 0) r.getCell(j).font = { name: FUENTE, size: 10.5, ...f };
    };
    const hora = (nombre: string) => {
      const j = col(nombre);
      if (j === 0) return;
      const c = r.getCell(j);
      c.font = { name: MONO, size: 10, color: argb(C.tinta) };
      c.alignment = { vertical: "middle", horizontal: "center" };
    };
    const pintarChip = (nombre: string, tono: Tono | null) => {
      const j = col(nombre);
      if (j > 0 && tono) chip(r.getCell(j), tono);
    };

    if (h.tipo === "alarmas") {
      const tono: Tono = v("Nivel") === "Alarma alta" ? "rojo" : "ambar";
      fuente("Gas", { bold: true, color: argb(C.tinta) });
      pintarChip("Nivel", tono);
      fuente("Valor", { bold: true, color: argb(TONO[tono].texto) });
      ["Inicio", "Fin", "Valor a las"].forEach(hora);
      const dur = col("Duración");
      if (dur > 0)
        r.getCell(dur).alignment = { vertical: "middle", indent: 1 };
      const cierre = String(v("Cierre") ?? "");
      fuente("Cierre", {
        color: argb(
          cierre.startsWith("Medido")
            ? TONO.verde.texto
            : cierre.startsWith("Aproximado")
              ? TONO.ambar.texto
              : C.gris,
        ),
        italic: cierre.startsWith("Sin lectura"),
      });
      for (const g of ["Límite", "Unidad", "Sentido", "Anotado por el detector"])
        fuente(g, { color: argb(C.gris) });
    } else {
      ["Inicio", "Fin"].forEach(hora);
      const min = num(v("Mínimo"));
      const max = num(v("Máximo"));
      if (umbral.limiteInferior !== null && min !== null && min <= umbral.limiteInferior)
        fuente("Mínimo", { bold: true, color: argb(TONO.rojo.texto) });
      if (umbral.limiteSuperior !== null && max !== null && max >= umbral.limiteSuperior)
        fuente("Máximo", { bold: true, color: argb(TONO.rojo.texto) });
      fuente("Promedio", { bold: true, color: argb(C.tinta) });
      fuente("Δ vs. bloque previo", { color: argb(C.gris) });
      pintarChip("Estado", tonoEstado(String(v("Estado") ?? "")));
      if (String(v("Alarmas") ?? "") !== "") pintarChip("Alarmas", "rojo");
    }
    const just = col("Justificación");
    if (just > 0)
      r.getCell(just).alignment = { vertical: "middle", wrapText: true };
  }
  return ws;
}

/** El .xlsx con formato, listo para descargar o para leerlo de vuelta. */
export async function escribirLibro(
  ExcelJS: ExcelJS,
  libro: { hojas: HojaLibro[] },
  umbral: Pick<Umbral, "limiteInferior" | "limiteSuperior">,
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SIGMA · Análisis de gases";
  wb.created = new Date();
  for (const h of libro.hojas) escribirHoja(wb, h, umbral);
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}
