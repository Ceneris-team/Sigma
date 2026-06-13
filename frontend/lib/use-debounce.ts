import { useEffect, useState } from 'react';

/** Retorna `value` retrasado `delay` ms tras el último cambio (para inputs de búsqueda). */
export function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState<T>(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
