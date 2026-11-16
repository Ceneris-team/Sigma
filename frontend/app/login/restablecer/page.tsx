'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { authService } from '@/modules/auth/services/auth.service';
import { ApiError } from '@/lib/api';
import { TarjetaAcceso } from '../TarjetaAcceso';

/** Misma política que el backend (recuperacion-contrasena.ts → validarContrasena). */
function motivoContrasenaInvalida(password: string): string | null {
  if (password.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (new TextEncoder().encode(password).length > 72) return 'La contraseña es demasiado larga (máximo 72 bytes).';
  if (!/\p{L}/u.test(password) || !/\p{N}/u.test(password)) return 'La contraseña debe combinar letras y números.';
  return null;
}

/** Paso 2 de la recuperación: el enlace del correo trae `?token=` (HU-19, SIG-228). */
export default function RestablecerContrasenaPage() {
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);

  // Se lee una vez y se quita de la barra de direcciones (y del historial).
  // Va en un ref: en modo estricto el efecto corre dos veces y la segunda ya
  // no encontraría el token en la URL.
  const leido = useRef<string | null>(null);
  useEffect(() => {
    if (leido.current === null) {
      leido.current = new URLSearchParams(window.location.search).get('token') ?? '';
    }
    setToken(leido.current);
    if (leido.current) window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const motivo = motivoContrasenaInvalida(password);
    if (motivo) return setError(motivo);
    if (password !== confirmacion) return setError('Las contraseñas no coinciden.');
    if (!token) return;

    setEnviando(true);
    try {
      const r = await authService.restablecerContrasena(token, password);
      setHecho(r.message);
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setError('No se pudo contactar al servidor. Revisa tu conexión e inténtalo de nuevo.');
      } else setError(err instanceof ApiError ? err.message : 'No se pudo restablecer la contraseña.');
    } finally {
      setEnviando(false);
    }
  };

  if (hecho) {
    return (
      <TarjetaAcceso titulo="Contraseña actualizada" subtitulo="Ya puedes entrar con tu contraseña nueva.">
        <div className="acc-ok" role="status">{hecho}</div>
        <Link href="/login" className="acc-boton" style={{ textAlign: 'center', textDecoration: 'none' }}>
          Iniciar sesión
        </Link>
      </TarjetaAcceso>
    );
  }

  return (
    <TarjetaAcceso
      titulo="Elige una contraseña nueva"
      subtitulo="Al guardarla se cerrarán tus sesiones abiertas en todos los dispositivos."
    >
      {token === null ? null : !token ? (
        <>
          <div className="acc-error" role="alert">
            El enlace no es válido. Ábrelo tal como llegó en el correo o solicita uno nuevo.
          </div>
          <Link href="/login/recuperar" className="acc-volver">Solicitar un enlace nuevo</Link>
        </>
      ) : (
        <form className="acc-form" onSubmit={enviar} noValidate>
          <label className="acc-label">
            CONTRASEÑA NUEVA
            <input
              type="password"
              className="acc-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              autoFocus
            />
          </label>
          <label className="acc-label">
            REPITE LA CONTRASEÑA
            <input
              type="password"
              className="acc-input"
              value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)}
              autoComplete="new-password"
            />
          </label>
          <p className="acc-ayuda">Mínimo 8 caracteres, con letras y números, y distinta de tu correo.</p>
          {error && (
            <div className="acc-error" role="alert">
              {error}
              {/venci|no es válido/i.test(error) && (
                <>
                  {' '}<Link href="/login/recuperar" style={{ color: '#fecaca' }}>Solicitar otro enlace</Link>
                </>
              )}
            </div>
          )}
          <button type="submit" className="acc-boton" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar contraseña'}
          </button>
        </form>
      )}
    </TarjetaAcceso>
  );
}
