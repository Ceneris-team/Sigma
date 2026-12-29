import { AsyncLocalStorage } from 'node:async_hooks';

export const firmasGuardadas = new AsyncLocalStorage<Set<string>>();

export function registrarFirma(url: string) {
  firmasGuardadas.getStore()?.add(url);
  return url;
}
