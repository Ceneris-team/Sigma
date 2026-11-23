"use client";

import { useEffect, useState } from "react";
import { getErrorMessage } from "@/lib/api";
import { GlassCard } from "@/components/espacios/ui/GlassCard";
import {
  alertas,
  alternar,
  canales,
  consultarConfiguracion,
  consultarHistorial,
  eventos,
  guardarRegla,
  opcionesCanal,
  type Configuracion,
  type Envio,
  type Evento,
  type Regla,
} from "./api";

const campo =
  "mt-1 w-full rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface)] p-2.5 text-sm";
const boton =
  "rounded-lg border border-[var(--lg-overlay-border)] px-3 py-2 text-sm disabled:opacity-60";
const estados: Record<Envio["estado"], string> = {
  pendiente: "Pendiente",
  en_proceso: "En proceso",
  aceptado: "Aceptado por el proveedor",
  rebotado: "Rebotado",
  error: "Error",
  omitido: "Omitido",
  sin_confirmar: "Sin confirmar",
};
const detalles: Record<string, string> = {
  smtp_sin_configurar: "Correo sin configurar",
  smtp_destinatario_rechazado: "El servidor de correo rechazó al destinatario",
  smtp_rebote_posterior: "El proveedor informó un rebote posterior",
  smtp_error: "Error del servidor de correo",
  fcm_sin_configurar: "Push sin configurar",
  sin_dispositivos: "Sin dispositivos disponibles",
  envio_interrumpido: "Envío interrumpido",
  error_de_envio: "No se pudo enviar",
  destinatario_inactivo: "Destinatario inactivo",
  preferencia_del_usuario: "Canal desactivado por el usuario",
  regla_actualizada: "La configuración cambió antes del envío",
};

export function ConfiguracionNotificaciones({ codigo }: { codigo: string }) {
  const [config, setConfig] = useState<Configuracion>();
  const [evento, setEvento] = useState<Evento>("calibracion");
  const [busqueda, setBusqueda] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let vigente = true;
    consultarConfiguracion(codigo)
      .then((resultado) => {
        if (vigente) setConfig(resultado);
      })
      .catch((err: unknown) => {
        if (vigente)
          setError(getErrorMessage(err, "No se pudo cargar la configuración."));
      });
    return () => {
      vigente = false;
    };
  }, [codigo]);

  const regla = config?.reglas[evento];
  function editar(cambios: Partial<Regla>) {
    setAviso("");
    setError("");
    setConfig(
      (actual) =>
        actual && {
          ...actual,
          reglas: {
            ...actual.reglas,
            [evento]: { ...actual.reglas[evento], ...cambios },
          },
        },
    );
  }

  async function guardar() {
    if (!regla) return;
    setEnviando(true);
    setAviso("");
    setError("");
    try {
      await guardarRegla(codigo, evento, regla);
      setAviso("Configuración guardada.");
    } catch (err) {
      setError(getErrorMessage(err, "No se pudo guardar la configuración."));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-6">
      <GlassCard>
        <h3 className="text-lg font-semibold">Alertas de la organización</h3>
        <div className="mt-4 flex flex-wrap gap-2" aria-label="Tipo de alerta">
          {eventos.map((tipo) => (
            <button
              key={tipo}
              type="button"
              className={`${boton} aria-pressed:bg-[var(--lg-overlay-medium)] aria-pressed:font-semibold`}
              aria-pressed={evento === tipo}
              disabled={enviando}
              onClick={() => {
                setEvento(tipo);
                setBusqueda("");
                setAviso("");
                if (config) setError("");
              }}
            >
              {alertas[tipo]}
            </button>
          ))}
        </div>
        {config && regla && (
          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              void guardar();
            }}
          >
            <fieldset disabled={enviando} className="min-w-0 space-y-5">
              <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                <div className="space-y-4">
                  <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
                    <legend className="mb-2 text-sm font-semibold">
                      Canales de envío
                    </legend>
                    {opcionesCanal.map((canal) => (
                      <label
                        key={canal}
                        className="flex items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={regla.canales.includes(canal)}
                          onChange={() =>
                            editar({ canales: alternar(regla.canales, canal) })
                          }
                        />
                        {canales[canal]}
                      </label>
                    ))}
                  </fieldset>
                  <fieldset>
                    <legend className="mb-2 text-sm font-semibold">
                      Destinatarios
                    </legend>
                    {evento.startsWith("ficha_") && (
                      <label className="mb-3 flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={regla.autorFicha}
                          onChange={(e) =>
                            editar({ autorFicha: e.target.checked })
                          }
                        />
                        Autor de la ficha
                      </label>
                    )}
                    <label className="block text-sm">
                      Buscar miembros
                      <input
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        type="search"
                        className={campo}
                      />
                    </label>
                    <div className="mt-2 max-h-48 overflow-auto rounded-lg border border-[var(--lg-overlay-border)] p-2">
                      {config.miembros
                        .filter((m) =>
                          m.nombre
                            .toLocaleLowerCase("es")
                            .includes(busqueda.toLocaleLowerCase("es")),
                        )
                        .map((m) => (
                          <label
                            key={m.id}
                            className="flex items-center gap-2 px-1 py-1.5 text-sm"
                          >
                            <input
                              type="checkbox"
                              checked={regla.destinatarios.includes(m.id)}
                              onChange={() =>
                                editar({
                                  destinatarios: alternar(
                                    regla.destinatarios,
                                    m.id,
                                  ),
                                })
                              }
                            />
                            {m.nombre}
                          </label>
                        ))}
                      {regla.destinatarios
                        .filter(
                          (id) => !config.miembros.some((m) => m.id === id),
                        )
                        .map((id) => (
                          <label
                            key={id}
                            className="flex items-center gap-2 px-1 py-1.5 text-sm"
                          >
                            <input
                              type="checkbox"
                              checked
                              onChange={() =>
                                editar({
                                  destinatarios: alternar(
                                    regla.destinatarios,
                                    id,
                                  ),
                                })
                              }
                            />
                            Miembro inactivo o eliminado
                          </label>
                        ))}
                      {!config.miembros.length && (
                        <p className="p-2 text-sm">No hay miembros activos.</p>
                      )}
                    </div>
                  </fieldset>
                </div>

                <div className="space-y-4">
                  <p className="text-xs text-[var(--lg-on-surface-variant)]">
                    Variables disponibles{" "}
                    {evento === "emo"
                      ? "{{organizacion}}, {{fecha}}"
                      : evento === "calibracion"
                        ? "{{organizacion}}, {{referencia}}, {{fecha}}"
                        : "{{organizacion}}, {{referencia}}"}
                  </p>
                  {opcionesCanal.map((canal) => (
                    <fieldset
                      key={canal}
                      className="rounded-lg border border-[var(--lg-overlay-border)] p-3"
                    >
                      <legend className="px-1 text-sm font-semibold">
                        Plantilla de {canales[canal].toLowerCase()}
                      </legend>
                      <label className="block text-sm">
                        Título
                        <input
                          required
                          maxLength={160}
                          value={regla.plantillas[canal].titulo}
                          className={campo}
                          onChange={(e) =>
                            editar({
                              plantillas: {
                                ...regla.plantillas,
                                [canal]: {
                                  ...regla.plantillas[canal],
                                  titulo: e.target.value,
                                },
                              },
                            })
                          }
                        />
                      </label>
                      <label className="mt-2 block text-sm">
                        Mensaje
                        <textarea
                          required
                          maxLength={1000}
                          rows={2}
                          value={regla.plantillas[canal].mensaje}
                          className={campo}
                          onChange={(e) =>
                            editar({
                              plantillas: {
                                ...regla.plantillas,
                                [canal]: {
                                  ...regla.plantillas[canal],
                                  mensaje: e.target.value,
                                },
                              },
                            })
                          }
                        />
                      </label>
                    </fieldset>
                  ))}
                </div>
              </div>
              <button
                type="submit"
                className={`${boton} font-semibold text-[var(--lg-primary)]`}
              >
                {enviando ? "Guardando…" : "Guardar alerta"}
              </button>
            </fieldset>
          </form>
        )}
        {!config && !error && (
          <p className="mt-4 text-sm" role="status">
            Cargando configuración…
          </p>
        )}
        {error && (
          <p className="mt-3 text-sm text-red-500" role="alert">
            {error}
          </p>
        )}
        {aviso && (
          <p className="mt-3 text-sm" role="status">
            {aviso}
          </p>
        )}
      </GlassCard>
      <HistorialEnvios codigo={codigo} />
    </div>
  );
}

function HistorialEnvios({ codigo }: { codigo: string }) {
  const [envios, setEnvios] = useState<Envio[]>();
  const [version, actualizar] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let vigente = true;
    consultarHistorial(codigo)
      .then((resultado) => {
        if (vigente) setEnvios(resultado);
      })
      .catch((err: unknown) => {
        if (vigente)
          setError(getErrorMessage(err, "No se pudo cargar el historial."));
      });
    return () => {
      vigente = false;
    };
  }, [codigo, version]);
  return (
    <GlassCard>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">Últimos 100 envíos</h3>
        <button
          type="button"
          className={boton}
          onClick={() => {
            setError("");
            actualizar((v) => v + 1);
          }}
        >
          Actualizar
        </button>
      </div>
      {error && (
        <p className="mt-3 text-sm text-red-500" role="alert">
          {error}
        </p>
      )}
      {!envios && !error && (
        <p className="mt-3 text-sm" role="status">
          Cargando historial…
        </p>
      )}
      {envios?.length === 0 && (
        <p className="mt-3 text-sm">Todavía no hay envíos registrados.</p>
      )}
      {!!envios?.length && (
        <div className="mt-3 max-h-96 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-[var(--lg-surface)]">
              <tr>
                {["Fecha", "Alerta", "Destinatario", "Canal", "Resultado"].map(
                  (h) => (
                    <th scope="col" className="p-2 font-semibold" key={h}>
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {envios.map((envio) => (
                <tr
                  key={envio.id}
                  className="border-t border-[var(--lg-overlay-border)] align-top"
                >
                  <td className="p-2">
                    {new Date(
                      envio.rebotadoEn ?? envio.enviadoEn ?? envio.creadoEn,
                    ).toLocaleString("es-PE")}
                  </td>
                  <td className="p-2">{envio.titulo}</td>
                  <td className="p-2">
                    {envio.nombres
                      ? `${envio.nombres} ${envio.apellidos ?? ""}`
                      : "Usuario eliminado"}
                  </td>
                  <td className="p-2">{canales[envio.canal]}</td>
                  <td className="p-2">
                    {estados[envio.estado]}
                    {envio.detalle && (
                      <p className="text-xs text-[var(--lg-on-surface-variant)]">
                        {detalles[envio.detalle] ?? envio.detalle}
                      </p>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </GlassCard>
  );
}
