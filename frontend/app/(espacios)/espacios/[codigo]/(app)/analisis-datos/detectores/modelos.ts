/** Catálogo inicial de modelos; no implica compatibilidad de sus exports.
 * Fuentes de fabricante consultadas el 04/12/2026:
 * https://www.crowcon.com/products/t4/
 * https://www.crowcon.com/es/products/gas-pro/
 * https://www.crowcon.com/es/products/gasman/
 * https://www.hwsensor.com/industrial-gas-detection/portable-single-gas-detector/bx176.html
 * https://www.hwsensor.com/product-detail/bx616.html
 * https://www.blacklinesafety.com/solutions/product-comparison
 * https://help.blacklinesafety.com/en/g8/product-documentation/device-data-management/device-data-management-reference
 */
export const MODELOS_DETECTORES: Record<string, readonly string[]> = {
  Crowcon: ["Gas-Pro", "Gasman", "T4"],
  Hanwei: ["BX176", "BX616"],
  Blackline: ["G6", "G7c", "G7x", "G8", "EXO"],
};

export function modelosDeMarca(marca: string): readonly string[] {
  const clave = Object.keys(MODELOS_DETECTORES).find(
    (m) => m.toLowerCase() === marca.trim().toLowerCase(),
  );
  return clave ? MODELOS_DETECTORES[clave] : [];
}
