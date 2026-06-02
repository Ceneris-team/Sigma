/**
 * URL base del API NestJS.
 * - En el navegador, por defecto `/api` (rewrite de Next → backend, sin CORS).
 * - Override con NEXT_PUBLIC_API_URL (ej. http://localhost:3001 en despliegues separados).
 */
export function getApiUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/$/, '');
  }
  return '/api';
}
