// Decodifica un JWT sin verificar la firma (la verificación es del backend).
// Solo extraemos `exp` para detectar tokens expirados antes de mandarlos.

type JwtPayload = {
  sub?: string;
  exp?: number;  // segundos desde epoch
  iat?: number;
  [key: string]: unknown;
};

export function decodeJwt(token: string): JwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = parts[1];
    // base64url → base64
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const json = typeof atob === 'function'
      ? atob(padded)
      : Buffer.from(padded, 'base64').toString('utf-8');
    return JSON.parse(json) as JwtPayload;
  } catch {
    return null;
  }
}

export function isTokenExpired(token: string | null): boolean {
  if (!token) return true;
  const payload = decodeJwt(token);
  if (!payload?.exp) return true;             // sin exp → tratamos como inválido
  const nowSec = Math.floor(Date.now() / 1000);
  return payload.exp <= nowSec;
}
