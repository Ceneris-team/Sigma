import { AsyncLocalStorage } from 'node:async_hooks';
const contexto = new AsyncLocalStorage<boolean>();
export const enWorkerPdf = () => contexto.getStore() === true;
export const ejecutarEnWorkerPdf = <T>(fn: () => T): T =>
  contexto.run(true, fn);
