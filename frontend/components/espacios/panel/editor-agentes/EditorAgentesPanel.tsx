"use client";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from "react";
import { getErrorMessage } from "@/lib/api";
import {
  TIPOS_CAMPO,
  actualizarCampo,
  crearCampo,
  crearSeccion,
  erroresPorElemento,
  etiquetaTipo,
  insertarCampo,
  mismoFormulario,
  mover,
  moverCampo,
  quitarCampo,
  reemplazarSeccion,
  totalCampos,
  type ErrorEsquema,
  type FormularioEsquema,
  type PosCampo,
  type TipoCampo,
} from "@/modules/espacios/editor-agentes";
import {
  bibliotecaAgentes,
  clonarAgente,
  crearAgenteEditor,
  listarAgentesEditor,
  obtenerAgenteEditor,
  publicarFormularioAgente,
  validarFormularioAgente,
  type AgenteBiblioteca,
  type AgenteEditor,
  type DetalleAgenteEditor,
  type TipoReferencia,
} from "@/modules/espacios/editor-agentes-api";
import { GlassCard } from "../../ui/GlassCard";
import { GlassButton } from "../../ui/GlassButton";
import { PropiedadesCampo } from "./PropiedadesCampo";
import { VistaPreviaFormulario } from "./VistaPreviaFormulario";

type Arrastre =
  | { tipo: "nuevo"; campo: TipoCampo }
  | { tipo: "campo"; pos: PosCampo }
  | { tipo: "seccion"; indice: number };

type Modo = "editar" | "nuevo" | "biblioteca";

const input =
  "w-full rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] px-3 py-2 text-sm text-[var(--lg-on-surface)]";
const chip =
  "flex cursor-grab items-center gap-2 rounded-lg border border-[var(--lg-overlay-border)] bg-[var(--lg-surface-container)] px-3 py-2 text-sm active:cursor-grabbing";
const botonIcono =
  "rounded-md border border-[var(--lg-overlay-border)] px-2 py-1 text-xs disabled:opacity-40";
const REFERENCIAS: { valor: TipoReferencia; etiqueta: string }[] = [
  { valor: "puesto", etiqueta: "Por puesto de trabajo" },
  { valor: "area", etiqueta: "Por área" },
  { valor: "fuente", etiqueta: "Por fuente o equipo" },
];

const claveBorrador = (id: string, version: number) =>
  `sigma.hu28.borrador.${id}.v${version}`;
function leerBorrador(k: string): FormularioEsquema | null {
  try {
    const v = window.localStorage.getItem(k);
    return v ? (JSON.parse(v) as FormularioEsquema) : null;
  } catch {
    return null;
  }
}
function escribirBorrador(k: string, f: FormularioEsquema | null) {
  try {
    if (f) window.localStorage.setItem(k, JSON.stringify(f));
    else window.localStorage.removeItem(k);
  } catch {
    /* sin almacenamiento: el editor funciona igual, sin recuperar borradores */
  }
}

/**
 * HU-28 (SIG-104): editor visual de agentes de higiene.
 * Crear, ajustar (arrastrar y soltar con vista previa), validar, publicar como
 * versión nueva (HU-26) y clonar desde la biblioteca global.
 */
export function EditorAgentesPanel({ codigo }: { codigo: string }) {
  const [agentes, setAgentes] = useState<AgenteEditor[]>([]);
  const [biblioteca, setBiblioteca] = useState<AgenteBiblioteca[] | null>(null);
  const [modo, setModo] = useState<Modo>("editar");
  const [id, setId] = useState("");
  const [detalle, setDetalle] = useState<DetalleAgenteEditor | null>(null);
  const [formulario, setFormulario] = useState<FormularioEsquema | null>(null);
  const [descripcion, setDescripcion] = useState("");
  const [meta, setMeta] = useState("5");
  const [motivo, setMotivo] = useState("");
  const [seleccion, setSeleccion] = useState<PosCampo | null>(null);
  // `para`: el formulario exacto que se validó; si cambió, la validación está pendiente.
  const [validacion, setValidacion] = useState<{
    valido: boolean;
    errores: ErrorEsquema[];
    para: FormularioEsquema;
  } | null>(null);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  const [anuncio, setAnuncio] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [borradorRecuperado, setBorradorRecuperado] = useState(false);
  const [sobre, setSobre] = useState("");
  const arrastre = useRef<Arrastre | null>(null);

  const recargarLista = useCallback(
    () =>
      listarAgentesEditor(codigo)
        .then(setAgentes)
        .catch((e) =>
          setError(getErrorMessage(e, "No se pudo cargar los agentes.")),
        ),
    [codigo],
  );
  useEffect(() => {
    void recargarLista();
  }, [recargarLista]);

  const cargarAgente = useCallback(
    async (agenteId: string) => {
      setDetalle(null);
      setFormulario(null);
      setValidacion(null);
      setSeleccion(null);
      setMotivo("");
      setBorradorRecuperado(false);
      if (!agenteId) return;
      try {
        const d = await obtenerAgenteEditor(codigo, agenteId);
        setDetalle(d);
        setDescripcion(d.descripcion ?? "");
        setMeta(String(d.metaPuntosPorDia));
        const borrador = d.formulario
          ? leerBorrador(claveBorrador(d.id, d.versionActual))
          : null;
        if (borrador && !mismoFormulario(borrador, d.formulario)) {
          setFormulario(borrador);
          setBorradorRecuperado(true);
        } else setFormulario(d.formulario);
      } catch (e) {
        setError(getErrorMessage(e, "No se pudo cargar el agente."));
      }
    },
    [codigo],
  );

  // Validación en el servidor, con espera para no pedirla en cada tecla.
  useEffect(() => {
    if (!formulario || !detalle?.editable) return;
    let vigente = true;
    const t = setTimeout(() => {
      validarFormularioAgente(codigo, formulario)
        .then((r) => vigente && setValidacion({ ...r, para: formulario }))
        .catch(
          (e) =>
            vigente &&
            setError(getErrorMessage(e, "No se pudo validar el formulario.")),
        );
    }, 400);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [codigo, formulario, detalle?.editable]);

  const cambiosFormulario =
    !!detalle &&
    !!formulario &&
    !mismoFormulario(formulario, detalle.formulario);
  const dirty =
    !!detalle &&
    (cambiosFormulario ||
      descripcion.trim() !== (detalle.descripcion ?? "") ||
      Number(meta) !== Number(detalle.metaPuntosPorDia));

  // Borrador local por agente y versión: sobrevive a recargar la página.
  useEffect(() => {
    if (!detalle?.editable || !formulario) return;
    escribirBorrador(
      claveBorrador(detalle.id, detalle.versionActual),
      cambiosFormulario ? formulario : null,
    );
  }, [detalle, formulario, cambiosFormulario]);

  const validando = !!formulario && validacion?.para !== formulario;
  const errores = useMemo(
    () => erroresPorElemento(validacion?.errores ?? []),
    [validacion],
  );

  function cambiarAgente(nuevo: string) {
    if (
      dirty &&
      !window.confirm(
        "Hay cambios sin publicar. Se guardan como borrador en este navegador. ¿Cambiar de agente?",
      )
    )
      return;
    setError("");
    setAviso("");
    setModo("editar");
    setId(nuevo);
    void cargarAgente(nuevo);
  }

  function editar(f: FormularioEsquema, mensaje?: string) {
    setFormulario(f);
    if (mensaje) setAnuncio(mensaje);
  }

  // ── Arrastrar y soltar ────────────────────────────────────────────────────
  function iniciar(e: DragEvent, a: Arrastre) {
    arrastre.current = a;
    e.dataTransfer.effectAllowed = a.tipo === "nuevo" ? "copy" : "move";
    e.dataTransfer.setData("text/plain", "sigma-hu28");
  }
  /** true si este destino acepta lo que se arrastra (si no, el evento sigue a la sección). */
  function permitir(
    e: DragEvent,
    objetivo: string,
    acepta: Arrastre["tipo"][],
  ) {
    const a = arrastre.current;
    if (!a || !acepta.includes(a.tipo)) return false;
    e.preventDefault();
    e.dataTransfer.dropEffect = a.tipo === "nuevo" ? "copy" : "move";
    if (sobre !== objetivo) setSobre(objetivo);
    return true;
  }
  const arrastraCampo = () =>
    arrastre.current?.tipo === "nuevo" || arrastre.current?.tipo === "campo";
  function terminar() {
    arrastre.current = null;
    setSobre("");
  }
  function soltarCampo(e: DragEvent, destino: PosCampo) {
    e.preventDefault();
    const a = arrastre.current;
    terminar();
    if (!formulario || !a) return;
    const s = formulario.secciones[destino.seccion];
    if (a.tipo === "nuevo") {
      const campo = crearCampo(a.campo, formulario);
      editar(
        insertarCampo(formulario, campo, destino),
        `Campo «${campo.etiqueta}» agregado a «${s.titulo}».`,
      );
      setSeleccion(destino);
    } else if (a.tipo === "campo") {
      const nombre =
        formulario.secciones[a.pos.seccion].campos[a.pos.campo]?.etiqueta;
      editar(
        moverCampo(formulario, a.pos, destino),
        `Campo «${nombre}» movido a «${s.titulo}».`,
      );
      setSeleccion(null);
    }
  }
  function soltarSeccion(e: DragEvent, antesDe: number) {
    e.preventDefault();
    const a = arrastre.current;
    terminar();
    if (!formulario || a?.tipo !== "seccion") return;
    const hasta = antesDe > a.indice ? antesDe - 1 : antesDe;
    editar(
      {
        ...formulario,
        secciones: mover(formulario.secciones, a.indice, hasta),
      },
      `Sección «${formulario.secciones[a.indice].titulo}» movida a la posición ${hasta + 1}.`,
    );
    setSeleccion(null);
  }

  // ── Alternativas con teclado o clic ───────────────────────────────────────
  function agregarConClic(tipo: TipoCampo) {
    if (!formulario) return;
    let f = formulario;
    if (f.secciones.length === 0) f = { ...f, secciones: [crearSeccion(f)] };
    const sec = seleccion ? seleccion.seccion : f.secciones.length - 1;
    const pos = { seccion: sec, campo: f.secciones[sec].campos.length };
    const campo = crearCampo(tipo, f);
    editar(
      insertarCampo(f, campo, pos),
      `Campo «${campo.etiqueta}» agregado al final de «${f.secciones[sec].titulo}».`,
    );
    setSeleccion(pos);
  }
  function subirBajarCampo(pos: PosCampo, delta: -1 | 1) {
    if (!formulario) return;
    const s = formulario.secciones[pos.seccion];
    let destino: PosCampo;
    if (delta === -1 && pos.campo === 0) {
      if (pos.seccion === 0) return;
      destino = {
        seccion: pos.seccion - 1,
        campo: formulario.secciones[pos.seccion - 1].campos.length,
      };
    } else if (delta === 1 && pos.campo === s.campos.length - 1) {
      if (pos.seccion === formulario.secciones.length - 1) return;
      destino = { seccion: pos.seccion + 1, campo: 0 };
    } else
      destino = {
        seccion: pos.seccion,
        campo: pos.campo + (delta === 1 ? 2 : -1),
      };
    const f = moverCampo(formulario, pos, destino);
    const final =
      destino.seccion === pos.seccion
        ? { seccion: pos.seccion, campo: pos.campo + delta }
        : {
            seccion: destino.seccion,
            campo: Math.min(
              destino.campo,
              f.secciones[destino.seccion].campos.length - 1,
            ),
          };
    editar(
      f,
      `«${s.campos[pos.campo].etiqueta}» ahora es el campo ${final.campo + 1} de «${f.secciones[final.seccion].titulo}».`,
    );
    setSeleccion(final);
  }
  function subirBajarSeccion(i: number, delta: -1 | 1) {
    if (!formulario) return;
    const j = i + delta;
    if (j < 0 || j >= formulario.secciones.length) return;
    editar(
      { ...formulario, secciones: mover(formulario.secciones, i, j) },
      `Sección «${formulario.secciones[i].titulo}» movida a la posición ${j + 1}.`,
    );
    setSeleccion(null);
  }

  async function publicar(e: FormEvent) {
    e.preventDefault();
    if (!detalle || !formulario || ocupado) return;
    setOcupado(true);
    setError("");
    setAviso("");
    try {
      const v = await publicarFormularioAgente(codigo, detalle.id, {
        versionActual: detalle.versionActual,
        formulario,
        descripcion,
        metaPuntosPorDia: Number(meta),
        motivo,
      });
      escribirBorrador(claveBorrador(detalle.id, detalle.versionActual), null);
      await cargarAgente(detalle.id);
      void recargarLista();
      setAviso(
        `Versión ${v.version} publicada. Las fichas existentes conservan la versión con la que se crearon.`,
      );
    } catch (err) {
      setError(getErrorMessage(err, "No se pudo publicar."));
    } finally {
      setOcupado(false);
    }
  }

  async function abrirBiblioteca() {
    if (
      dirty &&
      !window.confirm(
        "Hay cambios sin publicar. Se guardan como borrador en este navegador. ¿Continuar?",
      )
    )
      return;
    setModo("biblioteca");
    setError("");
    setAviso("");
    if (!biblioteca)
      bibliotecaAgentes(codigo)
        .then(setBiblioteca)
        .catch((e) =>
          setError(
            getErrorMessage(e, "No se pudo cargar la biblioteca global."),
          ),
        );
  }

  async function crearOClonar(
    accion: () => Promise<{ id: string; nombre: string }>,
    verbo: string,
  ) {
    setOcupado(true);
    setError("");
    setAviso("");
    try {
      const nuevo = await accion();
      await recargarLista();
      setModo("editar");
      setId(nuevo.id);
      await cargarAgente(nuevo.id);
      setAviso(
        `«${nuevo.nombre}» ${verbo}. Ajusta su formulario y publícalo como versión nueva.`,
      );
    } catch (e) {
      setError(getErrorMessage(e, `No se pudo completar la acción.`));
    } finally {
      setOcupado(false);
    }
  }

  const sel =
    seleccion &&
    formulario?.secciones[seleccion.seccion]?.campos[seleccion.campo];
  const puedePublicar =
    dirty && !!validacion?.valido && !validando && !!motivo.trim() && !ocupado;

  return (
    <GlassCard className="mt-6 space-y-5" aria-labelledby="hu28-titulo">
      <header>
        <p className="text-xs uppercase tracking-widest text-[var(--lg-primary)]">
          Agentes sin código
        </p>
        <h3 id="hu28-titulo" className="mt-1 text-xl font-semibold">
          Editor visual de agentes
        </h3>
        <p className="mt-2 text-sm text-[var(--lg-on-surface-variant)]">
          Crea o clona un agente, arma su formulario arrastrando campos y
          secciones, revisa la vista previa y publícalo como versión nueva. Las
          fichas ya registradas no cambian.
        </p>
      </header>

      <p aria-live="polite" className="sr-only">
        {anuncio}
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block min-w-[16rem] flex-1 text-sm">
          Agente
          <select
            aria-label="Agente para editar"
            className={`${input} mt-2`}
            value={modo === "editar" ? id : ""}
            disabled={ocupado}
            onChange={(e) => cambiarAgente(e.target.value)}
          >
            <option value="">Selecciona un agente</option>
            <optgroup label="Diseñados en el editor">
              {agentes
                .filter((a) => a.editable)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre} · v{a.versionActual}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Formulario en código (solo lectura)">
              {agentes
                .filter((a) => !a.editable)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
            </optgroup>
          </select>
        </label>
        <GlassButton
          type="button"
          variant="ghost"
          disabled={ocupado}
          onClick={() => {
            if (
              dirty &&
              !window.confirm(
                "Hay cambios sin publicar. Se guardan como borrador en este navegador. ¿Continuar?",
              )
            )
              return;
            setModo("nuevo");
            setError("");
            setAviso("");
          }}
        >
          Nuevo agente
        </GlassButton>
        <GlassButton
          type="button"
          variant="ghost"
          disabled={ocupado}
          onClick={() => void abrirBiblioteca()}
        >
          Clonar de la biblioteca global
        </GlassButton>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm">
          {error}
          {detalle && /otra versión/.test(error) && (
            <>
              {" "}
              <button
                type="button"
                className="underline"
                onClick={() => void cargarAgente(detalle.id)}
              >
                Recargar el agente
              </button>
            </>
          )}
        </p>
      )}
      {aviso && (
        <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm">
          {aviso}
        </p>
      )}

      {modo === "nuevo" && (
        <FormNuevoAgente
          ocupado={ocupado}
          onCancelar={() => setModo("editar")}
          onCrear={(d) =>
            void crearOClonar(() => crearAgenteEditor(codigo, d), "se creó")
          }
        />
      )}

      {modo === "biblioteca" && (
        <Biblioteca
          lista={biblioteca}
          ocupado={ocupado}
          onCancelar={() => setModo("editar")}
          onClonar={(origen, nombre) =>
            void crearOClonar(
              () => clonarAgente(codigo, { origen, nombre }),
              "se clonó de la biblioteca global",
            )
          }
        />
      )}

      {modo === "editar" && id && !detalle && !error && (
        <p role="status">Cargando agente…</p>
      )}

      {modo === "editar" && detalle && !detalle.editable && (
        <div className="rounded-xl border border-[var(--lg-overlay-border)] p-4 text-sm">
          <p>
            <strong>{detalle.nombre}</strong> usa un formulario programado en
            código, con sus formatos propios de ficha y exportación. No se
            convierte desde aquí para no alterar las fichas ni los reportes de
            campo.
          </p>
          <p className="mt-2 text-[var(--lg-on-surface-variant)]">
            Para diseñar uno propio, clónalo desde la biblioteca global. Su
            descripción y meta se versionan en «Versiones de agentes».
          </p>
          <GlassButton
            type="button"
            variant="ghost"
            className="mt-3"
            onClick={() => void abrirBiblioteca()}
          >
            Ir a la biblioteca global
          </GlassButton>
        </div>
      )}

      {modo === "editar" && detalle?.editable && formulario && (
        <form onSubmit={publicar} className="space-y-5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-[var(--lg-overlay-soft)] px-3 py-1">
              Vigente: v{detalle.versionActual}
            </span>
            <span className="rounded-full bg-[var(--lg-overlay-soft)] px-3 py-1">
              {formulario.secciones.length}{" "}
              {formulario.secciones.length === 1 ? "sección" : "secciones"} ·{" "}
              {totalCampos(formulario)}{" "}
              {totalCampos(formulario) === 1 ? "campo" : "campos"}
            </span>
            {detalle.clonadoDe && (
              <span className="rounded-full bg-[var(--lg-overlay-soft)] px-3 py-1">
                Clonado de: {detalle.clonadoDe}
              </span>
            )}
            {/* HT-43: con la ficha única, activarlo lo lleva a campo. */}
            <span
              className={`rounded-full px-3 py-1 ${detalle.activo ? "bg-emerald-500/15" : "bg-amber-500/15"}`}
            >
              {detalle.activo ? "Activo en campo" : "Inactivo en campo"}
            </span>
            {borradorRecuperado && (
              <span className="rounded-full bg-sky-500/15 px-3 py-1">
                Borrador recuperado de este navegador ·{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    escribirBorrador(
                      claveBorrador(detalle.id, detalle.versionActual),
                      null,
                    );
                    setFormulario(detalle.formulario);
                    setBorradorRecuperado(false);
                  }}
                >
                  Descartar
                </button>
              </span>
            )}
          </div>

          {/* El ancho lo da el panel (no la ventana): @container. */}
          <div className="@container space-y-4">
            {/* Paleta */}
            <aside aria-label="Tipos de campo" className="space-y-2">
              <h4 className="text-sm font-medium">Campos</h4>
              <p className="text-xs text-[var(--lg-on-surface-variant)]">
                Arrastra un tipo a una sección, o haz clic para agregarlo al
                final de la sección elegida.
              </p>
              <ul className="flex flex-wrap gap-2">
                {TIPOS_CAMPO.map((t) => (
                  <li key={t.tipo}>
                    <button
                      type="button"
                      draggable
                      className={chip}
                      onDragStart={(e) =>
                        iniciar(e, { tipo: "nuevo", campo: t.tipo })
                      }
                      onDragEnd={terminar}
                      onClick={() => agregarConClic(t.tipo)}
                      aria-label={`Agregar campo ${t.etiqueta}`}
                    >
                      <span aria-hidden className="w-5 text-center">
                        {t.icono}
                      </span>
                      {t.etiqueta}
                    </button>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    className={`${chip} cursor-pointer border-dashed`}
                    onClick={() => {
                      const s = crearSeccion(formulario);
                      editar(
                        {
                          ...formulario,
                          secciones: [...formulario.secciones, s],
                        },
                        `Sección «${s.titulo}» agregada.`,
                      );
                    }}
                  >
                    + Sección
                  </button>
                </li>
              </ul>
            </aside>

            <div className="grid gap-4 @3xl:grid-cols-2">
              {/* Lienzo */}
              <section
                aria-label="Estructura del formulario"
                className="space-y-3"
              >
                <h4 className="text-sm font-medium">Estructura</h4>
                {errores.get("form")?.map((m) => (
                  <p
                    key={m}
                    role="alert"
                    className="rounded-lg bg-red-500/10 p-2 text-xs"
                  >
                    {m}
                  </p>
                ))}
                {formulario.secciones.map((s, i) => {
                  const errSec = errores.get(`s${i}`) ?? [];
                  return (
                    <div
                      key={s.id}
                      data-testid={`seccion-${i}`}
                      className={`rounded-xl border p-3 ${
                        sobre === `sec${i}`
                          ? "border-t-4 border-t-[var(--lg-primary)]"
                          : ""
                      } ${errSec.length ? "border-red-400/60" : "border-[var(--lg-overlay-border)]"}`}
                      onDragOver={(e) => permitir(e, `sec${i}`, ["seccion"])}
                      onDrop={(e) => soltarSeccion(e, i)}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          draggable
                          role="button"
                          tabIndex={-1}
                          aria-label={`Arrastrar sección ${s.titulo}`}
                          title="Arrastrar sección"
                          className="cursor-grab select-none px-1 text-lg leading-none"
                          onDragStart={(e) =>
                            iniciar(e, { tipo: "seccion", indice: i })
                          }
                          onDragEnd={terminar}
                        >
                          ⠿
                        </span>
                        <input
                          aria-label={`Título de la sección ${i + 1}`}
                          className={`${input} font-semibold`}
                          maxLength={120}
                          value={s.titulo}
                          onChange={(e) =>
                            editar(
                              reemplazarSeccion(formulario, i, {
                                ...s,
                                titulo: e.target.value,
                              }),
                            )
                          }
                        />
                        <button
                          type="button"
                          className={botonIcono}
                          aria-label={`Subir sección ${s.titulo}`}
                          disabled={i === 0}
                          onClick={() => subirBajarSeccion(i, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className={botonIcono}
                          aria-label={`Bajar sección ${s.titulo}`}
                          disabled={i === formulario.secciones.length - 1}
                          onClick={() => subirBajarSeccion(i, 1)}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className={botonIcono}
                          aria-label={`Eliminar sección ${s.titulo}`}
                          onClick={() => {
                            if (
                              s.campos.length &&
                              !window.confirm(
                                `¿Eliminar «${s.titulo}» y sus ${s.campos.length} campos?`,
                              )
                            )
                              return;
                            editar(
                              {
                                ...formulario,
                                secciones: formulario.secciones.filter(
                                  (_, j) => j !== i,
                                ),
                              },
                              `Sección «${s.titulo}» eliminada.`,
                            );
                            setSeleccion(null);
                          }}
                        >
                          ✕
                        </button>
                      </div>
                      {errSec.map((m) => (
                        <p key={m} className="mt-1 text-xs text-red-400">
                          {m}
                        </p>
                      ))}
                      <ol className="mt-3 space-y-2">
                        {s.campos.map((c, j) => {
                          const k = `s${i}c${j}`;
                          const errCampo = errores.get(k) ?? [];
                          const activo =
                            seleccion?.seccion === i && seleccion.campo === j;
                          return (
                            <li
                              key={c.id}
                              data-testid={`campo-${c.clave}`}
                              draggable
                              onDragStart={(e) =>
                                iniciar(e, {
                                  tipo: "campo",
                                  pos: { seccion: i, campo: j },
                                })
                              }
                              onDragEnd={terminar}
                              onDragOver={(e) => {
                                if (permitir(e, k, ["nuevo", "campo"]))
                                  e.stopPropagation();
                              }}
                              onDrop={(e) => {
                                if (!arrastraCampo()) return;
                                e.stopPropagation();
                                soltarCampo(e, { seccion: i, campo: j });
                              }}
                              className={`flex items-center gap-2 rounded-lg border px-2 py-2 text-sm ${
                                sobre === k
                                  ? "border-t-4 border-t-[var(--lg-primary)]"
                                  : ""
                              } ${activo ? "border-[var(--lg-primary)] bg-[var(--lg-overlay-soft)]" : errCampo.length ? "border-red-400/60" : "border-[var(--lg-overlay-border)]"}`}
                            >
                              <span
                                aria-hidden
                                className="cursor-grab select-none"
                              >
                                ⠿
                              </span>
                              <button
                                type="button"
                                className="min-w-0 flex-1 truncate text-left"
                                aria-pressed={activo}
                                onClick={() =>
                                  setSeleccion(
                                    activo ? null : { seccion: i, campo: j },
                                  )
                                }
                              >
                                {c.etiqueta || <em>Sin etiqueta</em>}
                                {c.obligatorio && (
                                  <span aria-label="obligatorio"> *</span>
                                )}
                                <span className="ml-2 text-xs text-[var(--lg-on-surface-variant)]">
                                  {etiquetaTipo(c.tipo)}
                                </span>
                                {errCampo.length > 0 && (
                                  <span className="ml-2 text-xs text-red-400">
                                    ⚠ {errCampo.length}
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                className={botonIcono}
                                aria-label={`Subir ${c.etiqueta}`}
                                disabled={i === 0 && j === 0}
                                onClick={() =>
                                  subirBajarCampo({ seccion: i, campo: j }, -1)
                                }
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                className={botonIcono}
                                aria-label={`Bajar ${c.etiqueta}`}
                                disabled={
                                  i === formulario.secciones.length - 1 &&
                                  j === s.campos.length - 1
                                }
                                onClick={() =>
                                  subirBajarCampo({ seccion: i, campo: j }, 1)
                                }
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                className={botonIcono}
                                aria-label={`Eliminar ${c.etiqueta}`}
                                onClick={() => {
                                  editar(
                                    quitarCampo(formulario, {
                                      seccion: i,
                                      campo: j,
                                    }),
                                    `Campo «${c.etiqueta}» eliminado.`,
                                  );
                                  setSeleccion(null);
                                }}
                              >
                                ✕
                              </button>
                            </li>
                          );
                        })}
                      </ol>
                      <div
                        data-testid={`soltar-seccion-${i}`}
                        onDragOver={(e) => {
                          if (permitir(e, `fin${i}`, ["nuevo", "campo"]))
                            e.stopPropagation();
                        }}
                        onDrop={(e) => {
                          if (!arrastraCampo()) return;
                          e.stopPropagation();
                          soltarCampo(e, {
                            seccion: i,
                            campo: s.campos.length,
                          });
                        }}
                        className={`mt-2 rounded-lg border border-dashed px-3 py-3 text-center text-xs text-[var(--lg-on-surface-variant)] ${
                          sobre === `fin${i}`
                            ? "border-[var(--lg-primary)] bg-[var(--lg-overlay-soft)]"
                            : "border-[var(--lg-overlay-border)]"
                        }`}
                      >
                        Suelta aquí un campo
                      </div>
                    </div>
                  );
                })}
                <div
                  onDragOver={(e) => permitir(e, "secfin", ["seccion"])}
                  onDrop={(e) => soltarSeccion(e, formulario.secciones.length)}
                  className={`h-3 rounded ${sobre === "secfin" ? "bg-[var(--lg-primary)]" : ""}`}
                />
                {sel && seleccion && (
                  <PropiedadesCampo
                    campo={sel}
                    errores={
                      errores.get(`s${seleccion.seccion}c${seleccion.campo}`) ??
                      []
                    }
                    onCambiar={(cambios) =>
                      editar(actualizarCampo(formulario, seleccion, cambios))
                    }
                    onCerrar={() => setSeleccion(null)}
                  />
                )}
              </section>

              {/* Vista previa */}
              <section aria-label="Vista previa" className="space-y-3">
                <h4 className="text-sm font-medium">Vista previa</h4>
                <div className="max-h-[70vh] overflow-auto rounded-xl bg-[var(--lg-overlay-soft)] p-3">
                  <VistaPreviaFormulario
                    formulario={formulario}
                    nombre={detalle.nombre}
                  />
                </div>
              </section>
            </div>
          </div>

          <div className="space-y-4 border-t border-[var(--lg-overlay-border)] pt-5">
            <div
              role="status"
              aria-live="polite"
              className={`rounded-lg p-3 text-sm ${
                validando || !validacion
                  ? "bg-[var(--lg-overlay-soft)]"
                  : validacion.valido
                    ? "bg-emerald-500/10"
                    : "bg-red-500/10"
              }`}
            >
              {validando || !validacion ? (
                "Validando el esquema…"
              ) : validacion.valido ? (
                "Esquema válido: se puede publicar."
              ) : (
                <>
                  <strong>
                    El esquema tiene {validacion.errores.length} error(es):
                  </strong>
                  <ul className="mt-1 list-disc pl-5 text-xs">
                    {validacion.errores.slice(0, 8).map((er) => (
                      <li key={`${er.ruta}-${er.mensaje}`}>{er.mensaje}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                Descripción
                <textarea
                  className={`${input} mt-2`}
                  rows={2}
                  maxLength={4000}
                  value={descripcion}
                  onChange={(e) => setDescripcion(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                Meta de puntos por día
                <input
                  type="number"
                  min="0.01"
                  max="999.99"
                  step="0.01"
                  required
                  className={`${input} mt-2`}
                  value={meta}
                  onChange={(e) => setMeta(e.target.value)}
                />
              </label>
            </div>
            <label className="block text-sm">
              Motivo de la versión
              <textarea
                required
                rows={2}
                maxLength={1000}
                className={`${input} mt-2`}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
            </label>
            <GlassButton type="submit" disabled={!puedePublicar}>
              {ocupado
                ? "Publicando…"
                : `Publicar como versión ${detalle.versionActual + 1}`}
            </GlassButton>
            {!dirty && (
              <p className="text-xs text-[var(--lg-on-surface-variant)]">
                Sin cambios respecto a la versión vigente.
              </p>
            )}
          </div>
        </form>
      )}
    </GlassCard>
  );
}

function FormNuevoAgente({
  ocupado,
  onCrear,
  onCancelar,
}: {
  ocupado: boolean;
  onCrear: (d: {
    nombre: string;
    tipoReferencia: TipoReferencia;
    metaPuntosPorDia: number;
    descripcion?: string;
  }) => void;
  onCancelar: () => void;
}) {
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<TipoReferencia>("puesto");
  const [meta, setMeta] = useState("5");
  const [descripcion, setDescripcion] = useState("");
  return (
    <form
      aria-label="Nuevo agente"
      className="space-y-3 rounded-xl border border-[var(--lg-overlay-border)] p-4"
      onSubmit={(e) => {
        e.preventDefault();
        onCrear({
          nombre,
          tipoReferencia: tipo,
          metaPuntosPorDia: Number(meta),
          descripcion: descripcion || undefined,
        });
      }}
    >
      <h4 className="font-medium">Nuevo agente</h4>
      <p className="text-xs text-[var(--lg-on-surface-variant)]">
        Empieza con un formulario base que puedes cambiar por completo. Nace
        inactivo en campo; actívalo en «Agentes de higiene» y se llenará en la
        ficha única generada desde su formulario publicado.
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          Nombre
          <input
            required
            minLength={2}
            maxLength={150}
            className={`${input} mt-2`}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Referencia
          <select
            className={`${input} mt-2`}
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoReferencia)}
          >
            {REFERENCIAS.map((r) => (
              <option key={r.valor} value={r.valor}>
                {r.etiqueta}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Meta de puntos por día
          <input
            type="number"
            min="0.01"
            max="999.99"
            step="0.01"
            required
            className={`${input} mt-2`}
            value={meta}
            onChange={(e) => setMeta(e.target.value)}
          />
        </label>
      </div>
      <label className="block text-sm">
        Descripción (opcional)
        <input
          maxLength={4000}
          className={`${input} mt-2`}
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
        />
      </label>
      <div className="flex gap-2">
        <GlassButton
          type="submit"
          disabled={ocupado || nombre.trim().length < 2}
        >
          Crear agente
        </GlassButton>
        <GlassButton type="button" variant="ghost" onClick={onCancelar}>
          Cancelar
        </GlassButton>
      </div>
    </form>
  );
}

function Biblioteca({
  lista,
  ocupado,
  onClonar,
  onCancelar,
}: {
  lista: AgenteBiblioteca[] | null;
  ocupado: boolean;
  onClonar: (origen: string, nombre: string) => void;
  onCancelar: () => void;
}) {
  const [elegido, setElegido] = useState("");
  const [nombre, setNombre] = useState("");
  const [vista, setVista] = useState("");
  if (!lista) return <p role="status">Cargando biblioteca global…</p>;
  return (
    <section aria-label="Biblioteca global de agentes" className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="font-medium">
          Biblioteca global · {lista.length} agentes
        </h4>
        <button
          type="button"
          className="text-sm underline"
          onClick={onCancelar}
        >
          Volver
        </button>
      </div>
      <p className="text-xs text-[var(--lg-on-surface-variant)]">
        Catálogo oficial de agentes de higiene. Al clonar se crea una copia en
        tu espacio, con un formulario base editable y su propia versión 1. El
        original no cambia.
      </p>
      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {lista.map((a) => (
          <li
            key={a.clave}
            className="rounded-xl border border-[var(--lg-overlay-border)] p-3 text-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <strong>{a.nombre}</strong>
              {a.enEspacio && (
                <span className="rounded-full bg-[var(--lg-overlay-soft)] px-2 py-0.5 text-[10px]">
                  En tu espacio
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-[var(--lg-on-surface-variant)]">
              {a.descripcion ?? "Sin descripción"} · {totalCampos(a.formulario)}{" "}
              campos
            </p>
            {elegido === a.clave ? (
              <form
                className="mt-2 space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  onClonar(a.clave, nombre);
                }}
              >
                <label className="block text-xs">
                  Nombre de la copia
                  <input
                    autoFocus
                    required
                    minLength={2}
                    maxLength={150}
                    className={`${input} mt-1`}
                    value={nombre}
                    onChange={(e) => setNombre(e.target.value)}
                  />
                </label>
                <div className="flex gap-2">
                  <GlassButton
                    type="submit"
                    className="px-3 py-2"
                    disabled={ocupado || nombre.trim().length < 2}
                  >
                    Clonar
                  </GlassButton>
                  <GlassButton
                    type="button"
                    variant="ghost"
                    className="px-3 py-2"
                    onClick={() => setElegido("")}
                  >
                    Cancelar
                  </GlassButton>
                </div>
              </form>
            ) : (
              <div className="mt-2 flex gap-3 text-xs">
                <button
                  type="button"
                  className="underline"
                  aria-label={`Clonar ${a.nombre}`}
                  onClick={() => {
                    setElegido(a.clave);
                    setNombre(`${a.nombre} (copia)`);
                  }}
                >
                  Clonar
                </button>
                <button
                  type="button"
                  className="underline"
                  aria-expanded={vista === a.clave}
                  onClick={() => setVista(vista === a.clave ? "" : a.clave)}
                >
                  {vista === a.clave ? "Ocultar formulario" : "Ver formulario"}
                </button>
              </div>
            )}
            {vista === a.clave && (
              <div className="mt-3 rounded-lg bg-[var(--lg-overlay-soft)] p-2">
                <VistaPreviaFormulario
                  formulario={a.formulario}
                  nombre={a.nombre}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
