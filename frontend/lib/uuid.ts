// Generador de IDs para claves de React y filas temporales del cliente.
//
// `crypto.randomUUID()` solo está disponible en contextos seguros (HTTPS o
// localhost). Producción corre sobre HTTP en una IP desnuda, donde la función
// es `undefined` y su llamada tumba el render completo del árbol de React.
// Por eso siempre pasamos por este helper y nunca por `crypto.randomUUID`
// directo.
//
// No es un UUID criptográfico: sirve para identificar elementos en memoria,
// no para nada que dependa de imprevisibilidad.
export function nuevoId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
