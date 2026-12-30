'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { listarCatalogosSap, type CatalogosSap } from '@/modules/personal/personal-sap.api';
import { CAT_GENERAL } from '@/modules/catalogos/campos-catalogo';
import { listarCatalogo, type OpcionCatalogo } from '@/modules/catalogos/api';

/**
 * Bloque "Datos del Puesto y Personal Evaluado" de las fichas de campo de Cerro
 * Verde, compartido por los 10 agentes de higiene.
 *
 * Antes cada `page.tsx` llevaba su propia copia de `ColaboradorBuscador` (diez
 * copias casi idénticas que se fueron desincronizando). Vive aquí para que el
 * flujo de llenado sea uno solo:
 *
 *   COLABORADOR → PUESTO → SUPERINTENDENCIA
 *
 * Se busca al colaborador por su código SAP (es lo que el monitorista tiene a
 * la mano en campo) y de él salen ya rellenos el puesto y la superintendencia,
 * tomados del listado que RRHH entrega e importa `PersonalSapService`. También
 * funciona al revés: elegir primero el puesto acota el buscador a las personas
 * de esa posición.
 *
 * El input propiamente dicho recibe su `inputCls` desde cada formulario: la
 * altura y el tipo varían un poco entre agentes y no se tocan. Lo unificado es
 * el desplegable de sugerencias.
 */

export interface RosterPersonalExcel {
  id: string;
  dni: string;
  nombres: string;
  apellidos: string;
  cargo: string | null;
  area: string | null;
  codSap: string | null;
  /**
   * Superintendencia del listado SAP, servida junto al roster. Antes se pedía
   * aparte con `buscarPersonalSap(codSap)` al elegir al colaborador, pero esa
   * llamada no está cacheada y sin internet dejaba el campo vacío. El roster sí
   * se cachea (`plantillaFetchCache`), así que viniendo aquí el autocompletado
   * funciona igual online y offline.
   */
  superintendencia: string | null;
}

/** Compara sin tildes ni mayúsculas: el listado SAP mezcla "Lixiviacion" y "Lixiviación". */
export function normalizarBusqueda(v: string): string {
  return v.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/**
 * Coincidencia por PREFIJO, no por "contiene".
 *
 * Pedido explícito del cliente: al teclear "22" deben salir los códigos SAP que
 * EMPIEZAN con 22, no cualquiera que lleve un 2 suelto en medio — con 5.402
 * colaboradores, "contiene" devolvía ruido y obligaba a escribir el código
 * entero.
 *
 * Se evalúa palabra por palabra para que siga sirviendo en textos largos:
 * "palas" encuentra "Tecnico V Palas", y "nuñez" encuentra a "NUÑEZ RAMIREZ,
 * ROSENDO" aunque el apellido no sea la primera palabra del texto buscado.
 */
export function coincidePorPrefijo(texto: string, consulta: string): boolean {
  const buscadas = normalizarBusqueda(consulta).split(/[\s,./-]+/).filter(Boolean);
  const palabras = normalizarBusqueda(texto).split(/[\s,./-]+/).filter(Boolean);
  // Cada término debe coincidir por prefijo, sin exigir apellidos antes del nombre.
  return buscadas.every(termino => palabras.some(palabra => palabra.startsWith(termino)));
}

/**
 * Puestos y superintendencias del listado SAP para los combos del formulario.
 * Son ~531 y ~111: caben de sobra en una sola respuesta, así que se piden una
 * vez al montar y no en cada tecla. Si el listado aún no se importó vienen
 * vacíos y ambos campos siguen siendo texto libre.
 */
export function useCatalogosSap(): CatalogosSap {
  const [catalogos, setCatalogos] = useState<CatalogosSap>({ puestos: [], superintendencias: [] });
  const [maestras, setMaestras] = useState<OpcionCatalogo[]>([]);

  useEffect(() => {
    let activo = true;
    void listarCatalogosSap()
      .then((c) => { if (activo) setCatalogos(c); })
      .catch(() => { /* sin catálogo los combos quedan como texto libre */ });
    void listarCatalogo(CAT_GENERAL.SUPERINTENDENCIA, true)
      .then((filas) => { if (activo) setMaestras(filas); })
      .catch(() => { /* sin cambios se usa el listado SAP */ });
    return () => { activo = false; };
  }, []);

  const administradas = new Set(maestras.map((o) => o.valor));
  return {
    puestos: catalogos.puestos,
    superintendencias: [
      ...maestras.filter((o) => o.activo).map((o) => o.valor),
      ...catalogos.superintendencias.filter((valor) => !administradas.has(valor)),
    ],
  };
}

/**
 * Candidatos del buscador de colaborador, acotados al puesto elegido.
 *
 * La posición SAP NO identifica un área por sí sola: en el listado de RRHH, 143
 * de las 531 posiciones aparecen en varias gerencias/superintendencias a la vez
 * ("Tecnico V Mto Mecanico Procesos" está en 8). Por eso el puesto no
 * autocompleta el área directamente — solo acota la lista de personas, y es al
 * elegir a la persona cuando se rellena su superintendencia real, sin adivinar.
 */
export function useRosterDelPuesto(roster: RosterPersonalExcel[], puesto: string): RosterPersonalExcel[] {
  return useMemo(() => {
    const objetivo = normalizarBusqueda(puesto);
    if (!objetivo) return roster;
    const filtrado = roster.filter((p) => normalizarBusqueda(p.cargo ?? '') === objetivo);
    // Un puesto escrito a mano que no existe en el listado no debe dejar el
    // buscador vacío y sin salida: se cae al roster completo.
    return filtrado.length > 0 ? filtrado : roster;
  }, [roster, puesto]);
}

/** Cierra el desplegable al hacer clic fuera del contenedor. */
function useCerrarAlClicFuera(onCerrar: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onCerrar();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

const listaCls =
  'absolute top-full left-0 right-0 mt-1 max-h-56 overflow-y-auto rounded-lg border border-[#ccc] bg-white shadow-lg z-50';
const opcionCls =
  'w-full text-left px-3 py-2 text-[12px] hover:bg-gray-100 border-b border-[#ccc] last:border-b-0 transition-colors';
const avisoCls =
  'absolute top-full left-0 right-0 mt-1 px-3 py-2 text-[11px] text-gray-500 bg-white border border-[#ccc] rounded-lg shadow-lg z-50';

/**
 * Input con sugerencias sobre un catálogo del listado SAP (531 puestos, 111
 * superintendencias): son demasiadas para un `<select>` y el monitorista rara
 * vez sabe el texto exacto, así que escribe un fragmento y elige.
 *
 * El valor NO se limita al catálogo: se puede escribir libre y queda tal cual.
 * Es a propósito — si RRHH aún no actualizó el listado, la ficha no debe
 * quedarse bloqueada por un puesto que todavía no figura.
 */
export function ComboSap({
  valor, opciones, placeholder, inputCls, onChange, onElegir,
  sinCoincidenciaTexto = 'No está en la lista. Puedes dejarlo escrito tal cual.',
  soloAutocompletado = false,
}: {
  valor: string;
  opciones: string[];
  placeholder: string;
  inputCls: string;
  onChange: (v: string) => void;
  /** Solo al elegir una opción del catálogo (no al teclear): dispara el autocompletado. */
  onElegir?: (v: string) => void;
  /** Este combo se reutiliza para catálogos que no son del listado SAP (531
   *  puestos / 111 superintendencias importados de RRHH) — el aviso por
   *  defecto es genérico; los campos que sí leen ese listado (Puesto de
   *  trabajo, Superintendencia) pasan el texto específico de SAP. */
  sinCoincidenciaTexto?: string;
  /**
   * Modo espejo: el campo NO se teclea ni abre el desplegable, solo refleja lo
   * que llegó al elegir al colaborador. Puesto de trabajo y Superintendencia lo
   * usan porque su único origen válido es la ficha SAP del colaborador. Cuando
   * ya tiene valor se resalta en verde para que el monitorista vea de un
   * vistazo qué campos se autocompletaron.
   *
   * Ojo con el nombre: las fichas ya tienen una variable local `soloLectura`
   * (`modoRevision && !editando`) que bloquea el formulario entero. Esto es
   * otra cosa —el campo está bloqueado siempre, no solo en revisión— y por eso
   * no se llama igual.
   */
  soloAutocompletado?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const ref = useCerrarAlClicFuera(() => setAbierto(false));

  const q = normalizarBusqueda(valor);
  // Sin texto se listan igual las primeras opciones: al enfocar un campo vacío
  // el monitorista ve de una que hay un catálogo detrás, no un input suelto.
  const sugerencias = (q ? opciones.filter((o) => coincidePorPrefijo(o, q)) : opciones).slice(0, 50);
  const coincidenciaExacta = sugerencias.length === 1 && normalizarBusqueda(sugerencias[0]) === q;

  if (soloAutocompletado) {
    // Mismo verde que marca los campos que rellena el PDF del dosímetro
    // (`estiloAuto` en la ficha de dosimetría), para que "esto lo llenó el
    // sistema, no yo" se lea igual en toda la plataforma.
    const estiloAuto = valor.trim()
      ? { background: '#e8f5e9', borderColor: '#34a853' }
      : undefined;
    return (
      <input
        className={`${inputCls} cursor-default`}
        style={estiloAuto}
        placeholder={placeholder}
        value={valor}
        readOnly
        tabIndex={-1}
        aria-readonly="true"
      />
    );
  }

  return (
    <div ref={ref} className="relative">
      <input
        className={inputCls}
        placeholder={placeholder}
        value={valor}
        onChange={(e) => { onChange(e.target.value); setAbierto(true); }}
        onFocus={() => setAbierto(true)}
      />
      {abierto && sugerencias.length > 0 && !coincidenciaExacta && (
        <div className={listaCls}>
          {sugerencias.map((o) => (
            <button key={o} type="button"
              onMouseDown={(e) => { e.preventDefault(); onChange(o); onElegir?.(o); setAbierto(false); }}
              className={`${opcionCls} text-gray-800`}
            >
              {o}
            </button>
          ))}
        </div>
      )}
      {abierto && q && sugerencias.length === 0 && (
        <div className={avisoCls}>
          {sinCoincidenciaTexto}
        </div>
      )}
    </div>
  );
}

/**
 * Buscador de colaborador por CÓDIGO SAP (así lo hacen en campo, según lo
 * confirmó la ingeniera Jenny: identifican al colaborador por su número SAP, no
 * por nombre); también acepta el nombre, por si no tienen el código a la mano.
 * El nombre/DNI/puesto se muestran en la sugerencia como confirmación visual.
 *
 * Si `roster` llega ya filtrado por un puesto (ver `useRosterDelPuesto`), al
 * enfocar el campo vacío se listan directamente sus candidatos.
 */
export function ColaboradorBuscador({
  roster, nombre, inputCls, onNombreChange, onSeleccionar, onLimpiar,
}: {
  roster: RosterPersonalExcel[];
  nombre: string;
  inputCls: string;
  onNombreChange: (valor: string) => void;
  onSeleccionar: (p: RosterPersonalExcel) => void;
  onLimpiar: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const ref = useCerrarAlClicFuera(() => setAbierto(false));

  const q = normalizarBusqueda(nombre);
  const candidatos = q
    ? roster.filter((p) =>
        (p.codSap ?? '').toLowerCase().startsWith(q) ||
        coincidePorPrefijo(`${p.apellidos} ${p.nombres}`, q))
    : roster;
  const sugerencias = candidatos.slice(0, 10);

  return (
    <div ref={ref} className="relative">
      <input
        className={inputCls}
        placeholder="Código SAP o nombre"
        value={nombre}
        onChange={(e) => { onNombreChange(e.target.value); onLimpiar(); setAbierto(true); }}
        onFocus={() => setAbierto(true)}
      />
      {abierto && sugerencias.length > 0 && (
        <div className={listaCls}>
          {sugerencias.map((p) => (
            <button key={p.id} type="button"
              onMouseDown={(e) => { e.preventDefault(); onSeleccionar(p); setAbierto(false); }}
              className={opcionCls}
            >
              <div className="font-medium text-gray-800">
                SAP {p.codSap} · {p.apellidos} {p.nombres}
              </div>
              <div className="text-[11px] text-gray-600 mt-0.5">
                DNI: {p.dni} · {p.cargo || '—'} · {p.area || '—'}
              </div>
            </button>
          ))}
          {candidatos.length > sugerencias.length && (
            <div className="px-3 py-2 text-[11px] text-gray-500 bg-gray-50">
              y {candidatos.length - sugerencias.length} más — escribe el código SAP o el nombre para acotar.
            </div>
          )}
        </div>
      )}
      {abierto && sugerencias.length === 0 && (
        <div className={avisoCls}>
          Sin resultados. Revisa el puesto elegido, o que el colaborador tenga su código SAP cargado en Personal.
        </div>
      )}
    </div>
  );
}
