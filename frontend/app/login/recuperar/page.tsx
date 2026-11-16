'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { authService } from '@/modules/auth/services/auth.service';
import { ApiError } from '@/lib/api';
import { TarjetaAcceso } from '../TarjetaAcceso';

/** Paso 1 de la recuperación de contraseña por correo (HU-19, SIG-228). */
export default function RecuperarContrasenaPage() {
  const [email, setEmail] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.title = 'Recuperar contraseña | SIGMA';
  }, []);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError('Escribe un correo válido.');
      return;
    }
    setEnviando(true);
    try {
      const r = await authService.solicitarRecuperacion(email);
      setMensaje(r.message);
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) setError(err.message);
      else if (err instanceof ApiError && err.status === 0) {
        setError('No se pudo contactar al servidor. Revisa tu conexión e inténtalo de nuevo.');
      } else setError('No se pudo procesar la solicitud. Inténtalo de nuevo en unos minutos.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <TarjetaAcceso
      titulo="Recuperar contraseña"
      subtitulo="Escribe el correo de tu cuenta y te enviaremos un enlace para elegir una contraseña nueva."
    >
      {mensaje ? (
        <div className="acc-ok" role="status">{mensaje}</div>
      ) : (
        <form className="acc-form" onSubmit={enviar} noValidate>
          <label className="acc-label">
            CORREO ELECTRÓNICO
            <input
              type="email"
              className="acc-input"
              placeholder="usuario@sigma.pe"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              autoFocus
            />
          </label>
          {error && <div className="acc-error" role="alert">{error}</div>}
          <button type="submit" className="acc-boton" disabled={enviando}>
            {enviando ? 'Enviando…' : 'Enviar enlace'}
          </button>
        </form>
      )}
    </TarjetaAcceso>
  );
}
