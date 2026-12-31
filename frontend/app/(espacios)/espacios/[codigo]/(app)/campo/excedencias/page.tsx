"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/modules/auth/hooks/useAuth";
import { getErrorMessage } from "@/lib/api";
import { rutaEspacio } from "@/lib/rutas-espacio";
import {
  consultarNormas,
  consultarConfiguracion,
  consultarReporte,
  configurar,
  crearNorma,
  estadoNorma,
  type NormaLmp,
  type ConfigLmp,
  type ConfiguracionLmp,
  type ReporteLmp,
} from "@/modules/lmp/api";

const input =
  "w-full rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface)] p-2 text-sm";
const boton =
  "rounded-lg border border-project/40 text-project hover:bg-project/10 px-3 py-2 text-sm disabled:opacity-50";
const seccion =
  "space-y-4 rounded-2xl border border-[var(--lg-overlay-border)] p-5";
const estados: Record<string, string> = {
  excedido: "Excedencia",
  conforme: "Conforme",
  sin_resultado: "Sin resultado",
  unidad_incompatible: "Unidad incompatible",
};
export default function Pagina() {
  const { codigo } = useParams<{ codigo: string }>();
  return <Panel key={codigo} codigo={codigo} />;
}

function Panel({ codigo }: { codigo: string }) {
  const { usuario } = useAuth();
  const owner = usuario?.rol?.nombre === "owner";
  const administra = owner || usuario?.rol?.nombre === "administrador";
  const [normas, setNormas] = useState<NormaLmp[]>([]);
  const [config, setConfig] = useState<ConfiguracionLmp>();
  const [error, setError] = useState(""),
    [aviso, setAviso] = useState(""),
    [ocupado, setOcupado] = useState(false);
  const [agente, setAgente] = useState(""),
    [norma, setNorma] = useState(""),
    [valor, setValor] = useState(""),
    [activo, setActivo] = useState(true);
  const [filtroAgente, setFiltroAgente] = useState(""),
    [proyecto, setProyecto] = useState(""),
    [desde, setDesde] = useState(""),
    [hasta, setHasta] = useState(""),
    [estado, setEstado] = useState("excedido");
  const [reporte, setReporte] = useState<ReporteLmp>();
  useEffect(() => {
    let vigente = true;
    Promise.all([
      consultarNormas(),
      consultarConfiguracion(),
      consultarReporte({ pagina: 1, estado: "excedido" }),
    ])
      .then(([n, c, r]) => {
        if (vigente) {
          setNormas(n);
          setConfig(c);
          setReporte(r);
        }
      })
      .catch((e) => {
        if (vigente)
          setError(getErrorMessage(e, "No se pudieron cargar los límites."));
      });
    return () => {
      vigente = false;
    };
  }, []);
  const clave = config?.agentes.find((a) => a.id === agente)?.clave;
  const disponibles = normas.filter((n) => n.agenteClave === clave);
  async function consultar(pagina = 1) {
    setOcupado(true);
    setError("");
    try {
      setReporte(
        await consultarReporte({
          pagina,
          agenteId: filtroAgente,
          proyectoId: proyecto,
          desde,
          hasta,
          estado,
        }),
      );
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo consultar el reporte."));
    } finally {
      setOcupado(false);
    }
  }
  async function guardar(e: FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError("");
    setAviso("");
    try {
      await configurar(agente, {
        normaId: norma,
        valor: Number(valor),
        activo,
      });
      setConfig(await consultarConfiguracion());
      setAviso("Límite guardado. Se aplicará a las próximas aprobaciones.");
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo guardar el límite."));
    } finally {
      setOcupado(false);
    }
  }
  function editar(c: ConfigLmp) {
    setAgente(c.agenteId);
    setNorma(c.normaId);
    setValor(c.valor);
    setActivo(c.activo);
    setAviso("");
  }
  async function retirar(n: NormaLmp) {
    setOcupado(true);
    setError("");
    try {
      await estadoNorma(n.id, !n.activo);
      setNormas(await consultarNormas());
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo cambiar el estado de la norma."));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <Link
          className="text-sm text-project underline"
          href={rutaEspacio(codigo, "/campo")}
        >
          Volver a fichas
        </Link>
        <h1 className="mt-3 text-2xl font-semibold">Límites y excedencias</h1>
        <p className="mt-2 text-sm">
          Los resultados se evalúan al aprobar la ficha. El reporte conserva el
          límite y la fuente usados en esa aprobación.
        </p>
        <p className="mt-1 text-sm">
          Configura los destinatarios y canales de «Excedencia de LMP al
          aprobar» en Notificaciones de la organización.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-500">
          {error}
        </p>
      )}
      {aviso && (
        <p role="status" className="text-sm">
          {aviso}
        </p>
      )}
      {!config && !error && <p role="status">Cargando límites y reporte…</p>}
      {administra && config && (
        <section className={seccion}>
          <h2 className="text-lg font-semibold">Límites de la organización</h2>
          {!normas.some((n) => n.activo) && (
            <p>
              No hay normativa global activa. El owner debe registrar una fuente
              y sus valores antes de configurar límites. No se asignan valores
              por defecto.
            </p>
          )}
          {config.agentes.some(
            (a) =>
              a.activo &&
              !config.configuraciones.some(
                (c) => c.agenteId === a.id && c.activo,
              ),
          ) && (
            <p role="status" className="text-sm">
              Agentes sin límite activo:{" "}
              {config.agentes
                .filter(
                  (a) =>
                    a.activo &&
                    !config.configuraciones.some(
                      (c) => c.agenteId === a.id && c.activo,
                    ),
                )
                .map((a) => a.nombre)
                .join(", ")}
              . No generan evaluaciones LMP hasta que se configuren.
            </p>
          )}
          <form onSubmit={guardar}>
            <fieldset disabled={ocupado} className="grid gap-3 md:grid-cols-4">
              <label className="text-sm">
                Agente
                <select
                  required
                  className={input}
                  value={agente}
                  onChange={(e) => {
                    setAgente(e.target.value);
                    setNorma("");
                    setValor("");
                  }}
                >
                  <option value="">Seleccionar agente</option>
                  {config.agentes.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.nombre}
                      {!a.activo ? " (inactivo)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm md:col-span-2">
                Normativa y parámetro
                <select
                  required
                  className={input}
                  value={norma}
                  onChange={(e) => {
                    setNorma(e.target.value);
                    setValor(
                      normas.find((n) => n.id === e.target.value)?.valor ?? "",
                    );
                  }}
                >
                  <option value="">Seleccionar normativa</option>
                  {disponibles.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.codigo} · {n.version} · {n.parametro}
                      {!n.activo ? " (retirada)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm">
                Límite del cliente
                <input
                  required
                  type="number"
                  step="any"
                  className={input}
                  value={valor}
                  onChange={(e) => setValor(e.target.value)}
                />
              </label>
              {norma && (
                <p className="text-sm md:col-span-4">
                  {(() => {
                    const n = normas.find((n) => n.id === norma);
                    return (
                      n && (
                        <>
                          Base global: {n.valor} {n.unidad} (
                          {n.comparador === "maximo" ? "máximo" : "mínimo"}).
                          Fuente: {n.fuente}. Solo se permiten límites iguales o
                          más estrictos.
                        </>
                      )
                    );
                  })()}
                </p>
              )}
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={activo}
                  onChange={(e) => setActivo(e.target.checked)}
                />
                Evaluar al aprobar
              </label>
              <button
                className={boton}
                disabled={!agente || !norma || valor === ""}
              >
                Guardar límite
              </button>
            </fieldset>
          </form>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  {["Agente", "Parámetro", "Límite", "Estado", "Acción"].map(
                    (h) => (
                      <th key={h} className="p-2">
                        {h}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {config.configuraciones.map((c) => {
                  const n = normas.find((n) => n.id === c.normaId);
                  return (
                    <tr
                      key={c.id}
                      className="border-t border-[var(--lg-overlay-border)]"
                    >
                      <td className="p-2">
                        {
                          config.agentes.find((a) => a.id === c.agenteId)
                            ?.nombre
                        }
                      </td>
                      <td className="p-2">
                        {n?.parametro} · {n?.codigo} {n?.version}
                      </td>
                      <td className="p-2">
                        {c.valor} {n?.unidad}
                      </td>
                      <td className="p-2">
                        {c.activo ? "Activo" : "Inactivo"}
                      </td>
                      <td className="p-2">
                        <button
                          className={boton}
                          disabled={ocupado}
                          onClick={() => editar(c)}
                        >
                          Editar
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className={seccion}>
        <h2 className="text-lg font-semibold">Reporte de excedencias</h2>
        <p className="text-sm">
          Incluye fichas actualmente aprobadas con evaluación LMP registrada. Las aprobaciones anteriores a la configuración no se recalculan automáticamente. Los estados «Sin resultado» y
          «Unidad incompatible» requieren revisión y no generan alertas de
          excedencia.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void consultar();
          }}
        >
          <fieldset disabled={ocupado} className="grid gap-3 md:grid-cols-3">
            
            <label className="text-sm">
              Agente
              <select
                className={input}
                value={filtroAgente}
                onChange={(e) => setFiltroAgente(e.target.value)}
              >
                <option value="">Todos</option>
                {config?.agentes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Proyecto
              <select
                className={input}
                value={proyecto}
                onChange={(e) => setProyecto(e.target.value)}
              >
                <option value="">Todos</option>
                {config?.proyectos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Resultado
              <select
                className={input}
                value={estado}
                onChange={(e) => setEstado(e.target.value)}
              >
                {Object.entries(estados).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
                <option value="todos">Todos</option>
              </select>
            </label>
            <label className="text-sm">
              Desde
              <input
                type="date"
                className={input}
                value={desde}
                onChange={(e) => setDesde(e.target.value)}
              />
            </label>
            <label className="text-sm">
              Hasta
              <input
                type="date"
                className={input}
                value={hasta}
                onChange={(e) => setHasta(e.target.value)}
              />
            </label>
            <button className={boton}>Consultar</button>
          </fieldset>
        </form>
        {reporte?.filas.length === 0 && (
          <p className="text-sm">No hay registros para estos filtros.</p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                {[
                  "Ficha / fecha",
                  "Agente / proyecto",
                  "Parámetro",
                  "Resultado",
                  "Límite",
                  "Estado",
                  "Normativa",
                ].map((h) => (
                  <th key={h} className="p-2">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {reporte?.filas.map((f) => (
                <tr
                  key={f.id}
                  className="border-t border-[var(--lg-overlay-border)]"
                >
                  <td className="p-2">
                    {f.codigo ?? f.fichaId}
                    <br />
                    {f.fecha}
                    <br />
                    <small>
                      Aprobación:{" "}
                      {new Date(f.aprobadoEn).toLocaleString("es-PE")}
                    </small>
                  </td>
                  <td className="p-2">
                    {f.agente}
                    <br />
                    {f.proyecto}
                  </td>
                  <td className="p-2">{f.detalle.parametro}</td>
                  <td className="p-2">
                    {f.detalle.resultado ?? "—"} {f.detalle.unidadResultado}
                  </td>
                  <td className="p-2">
                    {f.detalle.comparador === "minimo" ? "Mín." : "Máx."}{" "}
                    {f.detalle.valor} {f.detalle.unidad}
                  </td>
                  <td className="p-2">{estados[f.estado] ?? f.estado}</td>
                  <td className="p-2">
                    {f.detalle.codigo} · {f.detalle.version}
                    <br />
                    {f.detalle.fuente}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {reporte && (
          <div className="flex items-center gap-3">
            <button
              className={boton}
              disabled={ocupado || reporte.pagina === 1}
              onClick={() => void consultar(reporte.pagina - 1)}
            >
              Anterior
            </button>
            <span>Página {reporte.pagina}</span>
            <button
              className={boton}
              disabled={ocupado || !reporte.hayMas}
              onClick={() => void consultar(reporte.pagina + 1)}
            >
              Siguiente
            </button>
          </div>
        )}
      </section>
      {owner && (
        <section className={seccion}>
          <h2 className="text-lg font-semibold">Normativa global</h2>
          <p className="text-sm">
            Cada alta crea una versión. Usa una fuente aprobada; retirar una
            versión impide nuevas selecciones y conserva las configuraciones
            existentes.
          </p>
          <NuevaNorma
            agentes={config?.agentes ?? []}
            ocupado={ocupado}
            alCrear={async (datos) => {
              setOcupado(true);
              setError("");
              try {
                await crearNorma(datos);
                setNormas(await consultarNormas());
                setAviso("Versión normativa registrada.");
              } catch (e) {
                setError(getErrorMessage(e, "No se pudo registrar la norma."));
              } finally {
                setOcupado(false);
              }
            }}
          />
          {normas.map((n) => (
            <div
              key={n.id}
              className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--lg-overlay-border)] pt-3"
            >
              <span className="text-sm">
                {n.codigo} · {n.version} · {n.agenteClave} · {n.parametro} ·{" "}
                {n.valor} {n.unidad} ({n.activo ? "activa" : "retirada"})
              </span>
              <button
                className={boton}
                disabled={ocupado}
                onClick={() => void retirar(n)}
              >
                {n.activo ? "Retirar" : "Activar"}
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
function NuevaNorma({
  agentes,
  ocupado,
  alCrear,
}: {
  agentes: ConfiguracionLmp["agentes"];
  ocupado: boolean;
  alCrear: (d: Parameters<typeof crearNorma>[0]) => Promise<void>;
}) {
  const [datos, setDatos] = useState({
    codigo: "",
    version: "",
    agenteClave: "",
    parametro: "",
    campo: "valorTwa",
    unidad: "",
    comparador: "maximo" as "maximo" | "minimo",
    valor: "",
    fuente: "",
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void alCrear({ ...datos, valor: Number(datos.valor) });
      }}
    >
      <fieldset disabled={ocupado} className="grid gap-3 md:grid-cols-3">
<label className="text-sm">Agente<select required className={input} value={datos.agenteClave} onChange={e=>setDatos({...datos,agenteClave:e.target.value})}><option value="">Seleccionar agente</option>{agentes.map(a=><option key={a.id} value={a.clave}>{a.nombre}</option>)}</select></label>

        {(
          [
            ["codigo", "Código de norma"],
            ["version", "Versión"],
            ["parametro", "Parámetro"],
            ["unidad", "Unidad"],
            ["fuente", "Fuente y sección normativa"],
          ] as const
        ).map(([k, l]) => (
          <label className="text-sm" key={k}>
            {l}
            <input
              required
              className={input}
              value={datos[k]}
              onChange={(e) => setDatos({ ...datos, [k]: e.target.value })}
            />
          </label>
        ))}
        <label className="text-sm">
          Campo del resultado
          <input
            required
            className={input}
            list="campos-lmp"
            value={datos.campo}
            onChange={(e) => setDatos({ ...datos, campo: e.target.value })}
          />
          <datalist id="campos-lmp">
            {[
              "valorTwa",
              "valorMax",
              "valorMin",
              "valorPico",
              "datosAgente.resultado",
            ].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <small>
            Usa un resultado normalizado o datosAgente.nombreDelCampo del
            formulario.
          </small>
        </label>
        <label className="text-sm">
          Criterio
          <select
            className={input}
            value={datos.comparador}
            onChange={(e) =>
              setDatos({
                ...datos,
                comparador: e.target.value as "maximo" | "minimo",
              })
            }
          >
            <option value="maximo">No superar el máximo</option>
            <option value="minimo">No quedar bajo el mínimo</option>
          </select>
        </label>
        <label className="text-sm">
          Valor global
          <input
            required
            type="number"
            step="any"
            className={input}
            value={datos.valor}
            onChange={(e) => setDatos({ ...datos, valor: e.target.value })}
          />
        </label>
        <button className={boton}>Registrar versión</button>
      </fieldset>
    </form>
  );
}
