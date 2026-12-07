"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@/modules/auth/hooks/useAuth";
import { fetchUsuariosReales } from "@/modules/espacios/usuarios-api";
import type { UsuarioEspacio } from "@/modules/espacios/types";
import { RolesTenantPanel } from "@/components/espacios/panel/RolesTenantPanel";
import { apiFetch, getErrorMessage } from "@/lib/api";
import { rutaEspacio } from "@/lib/rutas-espacio";
import { btnSecundario } from "../../ui";

type Rol = {
  id: string;
  rol_base: string;
  rol_base_id: string;
  etiqueta: string;
  permisos: string[];
  activo: boolean;
  protegido: boolean;
  es_base: boolean;
};
type Datos = {
  roles: Rol[];
  plantillas: { id: string; permisos: string[] }[];
  asignaciones: { usuario_id: string; rol_tenant_id: string }[];
};
const PERMISO = "campo:gases_configurar";
const funcional = (rol: string) => (rol === "lider" ? "lider_proyecto" : rol);

export default function PermisosGasesPage() {
  const { codigo } = useParams<{ codigo: string }>();
  const { usuario } = useAuth();
  const owner = usuario?.rol.nombre === "owner";
  const [datos, setDatos] = useState<Datos | null>(null);
  const [usuarios, setUsuarios] = useState<UsuarioEspacio[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const ruta = `/configuracion-espacio/${encodeURIComponent(codigo)}/roles-tenant`;
  const cargar = useCallback(async () => {
    const [d, u] = await Promise.all([
      apiFetch<Datos>(ruta),
      fetchUsuariosReales(codigo),
    ]);
    return { d, u };
  }, [codigo, ruta]);
  useEffect(() => {
    if (!owner) return;
    let vigente = true;
    cargar()
      .then(({ d, u }) => {
        if (vigente) {
          setDatos(d);
          setUsuarios(u);
          setError(null);
        }
      })
      .catch((e) => {
        if (vigente)
          setError(getErrorMessage(e, "No se pudieron cargar los permisos."));
      });
    return () => {
      vigente = false;
    };
  }, [owner, cargar]);
  async function operar(accion?: () => Promise<unknown>) {
    setOcupado(true);
    setError(null);
    setMensaje("");
    try {
      if (accion) await accion();
      const { d, u } = await cargar();
      setDatos(d);
      setUsuarios(u);
      if (accion)
        setMensaje(
          "Permiso guardado y auditado. Se aplica en las siguientes peticiones a la API.",
        );
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo guardar el cambio."));
    } finally {
      setOcupado(false);
    }
  }
  if (!usuario) return <p role="status">Comprobando sesión…</p>;
  if (!owner)
    return (
      <p role="alert">
        Solo el owner puede abrir esta administración de permisos de gases.
      </p>
    );
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Permisos de gases</h1>
        <Link
          className={btnSecundario}
          href={rutaEspacio(codigo, "/analisis-datos/configuracion")}
        >
          Volver a Configuración
        </Link>
      </header>
      <p className="text-sm">
        Decide quién puede editar umbrales y justificaciones en {codigo}. El
        permiso gases_configurar se administra por rol: un cambio afecta a todos
        sus usuarios. Para dar un acceso diferente a una persona, crea una
        variante de su rol y asígnala abajo.
      </p>
      <p className="text-sm text-[var(--lg-on-surface-variant)]">
        El owner mantiene su acceso. El administrador base está protegido. Solo
        se pueden conceder permisos disponibles en la plantilla funcional; los
        demás permisos del rol se conservan.
      </p>
      <button
        type="button"
        disabled={ocupado}
        className={`${btnSecundario} self-start`}
        onClick={() => void operar()}
      >
        Actualizar permisos
      </button>
      {error && (
        <p role="alert" className="text-red-600">
          {error}
        </p>
      )}
      {mensaje && <p role="status">{mensaje}</p>}
      {!datos && !error && <p role="status">Cargando permisos…</p>}
      {datos && (
        <>
          <section className="rounded-2xl border border-[var(--lg-outline-variant)] p-5">
            <h2 className="mb-4 text-lg font-semibold">
              Permitir edición por rol
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {datos.roles.map((r) => {
                const delegable = datos.plantillas
                  .find((p) => p.id === r.rol_base_id)
                  ?.permisos.includes(PERMISO);
                return (
                  <label
                    key={r.id}
                    className="flex items-center justify-between gap-4 rounded-xl border border-[var(--lg-outline-variant)] p-4"
                  >
                    <span>
                      <span className="block font-medium">{r.etiqueta}</span>
                      <span className="block text-xs text-[var(--lg-on-surface-variant)]">
                        {r.protegido
                          ? "Administrador base protegido"
                          : !r.activo
                            ? "Rol inactivo"
                            : !delegable
                              ? "No disponible en esta plantilla"
                              : "Editar umbrales y justificaciones"}
                      </span>
                    </span>
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-[var(--lg-primary)]"
                      aria-label={`Permitir configurar gases: ${r.etiqueta}`}
                      checked={r.permisos.includes(PERMISO)}
                      disabled={
                        ocupado || r.protegido || !r.activo || !delegable
                      }
                      onChange={(e) => {
                        const permitir = e.target.checked;
                        void operar(() =>
                          apiFetch(ruta + "/" + r.id, {
                            method: "PATCH",
                            body: JSON.stringify({
                              permisos: permitir
                                ? [...new Set([...r.permisos, PERMISO])]
                                : r.permisos.filter((p) => p !== PERMISO),
                            }),
                          }),
                        );
                      }}
                    />
                  </label>
                );
              })}
            </div>
          </section>
          <section className="rounded-2xl border border-[var(--lg-outline-variant)] p-5">
            <h2 className="mb-4 text-lg font-semibold">
              Usuarios y acceso actual
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className="p-2">Usuario</th>
                    <th className="p-2">Rol asignado</th>
                    <th className="p-2">Edición</th>
                  </tr>
                </thead>
                <tbody>
                  {usuarios.map((u) => {
                    const asignacion = datos.asignaciones.find(
                      (a) => a.usuario_id === u.id,
                    );
                    const r = asignacion
                      ? datos.roles.find(
                          (r) => r.id === asignacion.rol_tenant_id,
                        )
                      : datos.roles.find(
                          (r) => r.es_base && r.rol_base === funcional(u.rol),
                        );
                    const compatibles = datos.roles.filter(
                      (r) =>
                        r.activo &&
                        !r.protegido &&
                        r.rol_base === funcional(u.rol),
                    );
                    return (
                      <tr
                        key={u.id}
                        className="border-t border-[var(--lg-outline-variant)]"
                      >
                        <td className="p-3">
                          {u.nombre}
                          <span className="block text-xs">{u.email}</span>
                        </td>
                        <td className="p-3">
                          {["owner", "administrador"].includes(u.rol) ? (
                            (r?.etiqueta ?? u.rol)
                          ) : (
                            <select
                              aria-label={`Rol de ${u.nombre}`}
                              className="w-full rounded-lg border border-[var(--lg-outline-variant)] bg-[var(--lg-surface)] p-2"
                              disabled={ocupado || u.activo === false}
                              value={r?.id ?? ""}
                              onChange={(e) => {
                                const id = e.target.value;
                                void operar(() =>
                                  apiFetch(
                                    ruta + "/" + id + "/usuarios/" + u.id,
                                    { method: "PUT" },
                                  ),
                                );
                              }}
                            >
                              <option value="" disabled>
                                Seleccionar rol
                              </option>
                              {r && !compatibles.some((c) => c.id === r.id) && (
                                <option value={r.id} disabled>
                                  {r.etiqueta} (no disponible)
                                </option>
                              )}
                              {compatibles.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.etiqueta}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        <td className="p-3">
                          {u.activo === false
                            ? "Cuenta inactiva"
                            : u.rol === "owner"
                              ? "Puede editar"
                              : !r
                                ? "Rol no resuelto"
                                : r.activo && r.permisos.includes(PERMISO)
                                  ? "Puede editar"
                                  : "Sin permiso para editar"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!usuarios.length && (
              <p>No hay usuarios registrados en este espacio.</p>
            )}
          </section>
          <details className="rounded-2xl border border-[var(--lg-outline-variant)] p-5">
            <summary className="cursor-pointer font-semibold">
              Crear variantes de roles y consultar su auditoría
            </summary>
            <RolesTenantPanel codigo={codigo} usuarios={usuarios} />
            <p className="text-sm">
              Después de guardar una variante, pulsa Actualizar permisos para
              verla en las listas.
            </p>
          </details>
        </>
      )}
    </div>
  );
}
