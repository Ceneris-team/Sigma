/**
 * pdf.js publica el worker como archivo suelto, sin tipos. Se importa solo por
 * su efecto secundario (define `globalThis.pdfjsWorker`, lo que permite correr
 * pdf.js sin descargar el worker por red — ver `modules/fichas-plantilla/dosimetria-pdf.ts`).
 */
declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs';
