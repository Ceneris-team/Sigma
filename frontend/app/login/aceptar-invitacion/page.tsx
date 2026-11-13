'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiFetch, ApiError } from '@/lib/api';
import { TarjetaAcceso } from '../TarjetaAcceso';

interface Invitacion {
  organizacion: string;
  email: string;
  requiereDni: boolean;
}

function mensajeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return 'No se pudo contactar al servidor. Revisa tu conexión e inténtalo de nuevo.';
    if (error.status < 500) return error.message;
  }
  return 'No se pudo completar la solicitud. Intenta nuevamente.';
}

export default function AceptarInvitacionPage() {
  const enlace = useRef<{ token: string; consulta: Promise<Invitacion> } | null>(null);
  const [invitacion, setInvitacion] = useState<Invitacion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aceptada, setAceptada] = useState(false);

  useEffect(() => {
    if (!enlace.current) {
      const token = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
      if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
      const consulta = /^[A-Za-z0-9_-]{43}$/.test(token)
        ? apiFetch<Invitacion>('/auth/invitaciones/consultar', { method: 'POST', body: { token } })
        : Promise.reject(new ApiError(400, 'El enlace de invitación no es válido. Abre el enlace del correo.'));
      enlace.current = { token, consulta };
    }

    let activo = true;
    void enlace.current.consulta.then(
      (datos) => { if (activo) setInvitacion(datos); },
      (err: unknown) => { if (activo) setError(mensajeError(err)); },
    );
    return () => { activo = false; };
  }, []);

  async function aceptar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enviando || !enlace.current || !invitacion) return;
    const form = new FormData(e.currentTarget);
    const nombres = String(form.get('nombres') ?? '').trim();
    const apellidos = String(form.get('apellidos') ?? '').trim();
    const contrasena = String(form.get('contrasena') ?? '');
    if (!nombres || !apellidos) return setError('Ingresa tus nombres y apellidos.');
    if (contrasena !== form.get('confirmacion')) return setError('Las contraseñas no coinciden.');

    setEnviando(true);
    setError(null);
    try {
      await apiFetch<void>('/auth/invitaciones/aceptar', {
        method: 'POST',
        body: {
          token: enlace.current.token,
          nombres,
          apellidos,
          contrasena,
          ...(invitacion.requiereDni ? { dni: String(form.get('dni') ?? '').trim() } : {}),
        },
      });
      enlace.current = null;
      setAceptada(true);
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  }

  if (aceptada) {
    return (
      <TarjetaAcceso titulo="Invitación aceptada" subtitulo="Ya puedes iniciar sesión.">
        <p className="acc-ok" role="status">Tu cuenta quedó creada con la contraseña que elegiste.</p>
      </TarjetaAcceso>
    );
  }

  return (
    <TarjetaAcceso
      titulo="Acepta tu invitación"
      subtitulo={invitacion ? `Te invitaron a unirte a ${invitacion.organizacion}.` : 'Configura tu acceso a SIGMA.'}
    >
      {error && <div className="acc-error" role="alert">{error}</div>}
      {!invitacion && !error && <p className="acc-ayuda" role="status">Validando el enlace…</p>}
      {invitacion && (
        <form className="acc-form" onSubmit={aceptar} aria-busy={enviando}>
          <p className="acc-ayuda">Correo de la cuenta: {invitacion.email}</p>
          <label className="acc-label">
            Nombres
            <input className="acc-input" name="nombres" autoComplete="given-name" maxLength={100} required />
          </label>
          <label className="acc-label">
            Apellidos
            <input className="acc-input" name="apellidos" autoComplete="family-name" maxLength={100} required />
          </label>
          {invitacion.requiereDni && (
            <label className="acc-label">
              DNI
              <input className="acc-input" name="dni" inputMode="numeric" pattern="[0-9]{7,15}" maxLength={15} required />
            </label>
          )}
          <label className="acc-label">
            Contraseña
            <input className="acc-input" name="contrasena" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
          </label>
          <label className="acc-label">
            Repite la contraseña
            <input className="acc-input" name="confirmacion" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
          </label>
          <p className="acc-ayuda">Usa al menos 8 caracteres, con letras y números, y una contraseña distinta de tu correo.</p>
          <button className="acc-boton" type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Aceptar invitación'}
          </button>
        </form>
      )}
    </TarjetaAcceso>
  );
}
