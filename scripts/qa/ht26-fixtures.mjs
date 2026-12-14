export const proyectoId = "11111111-1111-4111-8111-111111111111";
export const fichaId = "22222222-2222-4222-8222-222222222222";
export const nombres = [
  ["dosimetria", "Dosimetría"],
  ["vibracion", "Vibración Cuerpo Completo"],
  ["polvo", "Polvo Respirable y Sílice"],
  ["arsenico", "Arsénico"],
  ["humos-metalicos", "Humos Metálicos"],
  ["plomo", "Plomo"],
  ["neblina-acida", "Ácido Sulfúrico (Neblinas Ácidas)"],
  ["metales-pesados", "Metales Pesados"],
  ["gases-voc", "Gases VOC"],
  ["gases-voc-blackline", "Gases VOC Blackline"],
  ["gases-so2-h2s", "Gases SO2 y H2S"],
  ["acido-inorganico-volatil", "Ácido Inorgánico Volátil"],
  ["iluminacion", "Iluminación"],
  ["sonometria", "Sonometría"],
];
export const agentes = nombres.map(([clave, nombre], i) => ({
  id: `33333333-3333-4333-8333-${String(i + 1).padStart(12, "0")}`,
  clave,
  nombre,
  tipoReferencia: "puesto",
  metaPuntosPorDia: 5,
}));
export const todosModulos = [
  "inicio",
  "campo",
  "cadenas",
  "informes",
  "mi_firma",
  "cadenas_por_firmar",
  "equipo_trabajo",
  "catalogos",
  "analisis_datos",
  "base_datos",
];

export function usuario(
  codigo,
  rol = "monitorista",
  motor = "excel_plantilla",
) {
  return {
    id: `${codigo}-${rol}`,
    nombres: "Usuario",
    apellidos: "E2E",
    email: "prueba@example.invalid",
    rol: { nombre: rol, etiqueta: rol },
    hibrido: false,
    firmaImagenUrl: null,
    programa: {
      codigo,
      nombre: `Espacio ${codigo}`,
      esDemo: false,
      plantillaCodigo: null,
      motorExport: motor,
    },
  };
}

export function crearFixtures() {
  const flags = new Map();
  const peticiones = [];
  let estadoFicha = "borrador";
  const proyectos = [
    { id: proyectoId, nombre: "Proyecto E2E", codigo: "E2E", estado: "activo" },
  ];
  const fila = (config = {}) => ({
    id: fichaId,
    fichaId,
    estado: estadoFicha,
    fechaCampo: "2026-11-24",
    horaInicio: "08:00",
    horaFin: "16:00",
    dniEvaluado: "12345678",
    nombreEvaluado: "Evaluado E2E",
    puestoEvaluado: "Operador",
    areaEvaluado: "Área E2E",
    proyectoId,
    proyectoCodigo: "E2E",
    proyectoNombre: "Proyecto E2E",
    agenteId: (agentes.find(a => a.clave === config.agente) ?? agentes[2]).id,
    agenteNombre: (agentes.find(a => a.clave === config.agente) ?? agentes[2]).nombre,
    codigoCadena: "E2E-001",
    creadoPorNombre: "Usuario E2E",
    aprobadaPorNombre: "Gabinete E2E",
    updatedAt: "2026-11-24T12:00:00Z",
    datosAgente: {},
    datosAgenteCampo: {},
    fotos: [],
  });

  async function atender(req, res) {
    const url = new URL(req.url, "http://localhost");
    const cookie = /sigma_token=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
    let sesion = {};
    try {
      sesion = JSON.parse(
        Buffer.from(cookie.split(".")[1], "base64url").toString(),
      );
    } catch {
      /* request sin cookie */
    }
    const codigo = String(
      req.headers["x-programa"] ?? sesion.programaCodigo ?? "CV",
    );
    const rol = sesion.rolNombre ?? "monitorista";
    const config = flags.get(codigo) ?? {
      motor: "excel_plantilla",
      modulos: todosModulos,
    };
    let body = "";
    for await (const chunk of req) body += chunk;
    peticiones.push({
      ruta: url.pathname,
      query: url.search,
      metodo: req.method,
      codigo,
      body,
    });
    const json = (data, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (url.pathname === "/auth/me")
      return json({
        usuario: usuario(codigo, rol, config.motor),
        permisos: {
          campo: [
            "fichas_crear",
            "fichas_revisar",
            "fichas_ver",
            "fichas_editar",
            "fichas_firmar",
          ],
          informes: ["ver"],
          cadenas: ["ver"],
          personal: ["ver"],
        },
      });
    if (/\/configuracion-espacio\/[^/]+\/navegacion$/.test(url.pathname)) {
      const code = decodeURIComponent(url.pathname.split("/")[2]);
      const c = flags.get(code) ?? config;
      return json({
        codigo: code,
        nombre: `Espacio ${code}`,
        icono: "factory",
        colorRgb: "40, 120, 220",
        presetFicha: "fixture-tecnica",
        motorExport: c.motor,
        firmaFinal: true,
        identidadVisual: null,
        modulosActivos: c.modulos,
        modulos: c.modulos.map((clave, orden) => ({
          clave,
          etiqueta: clave,
          icono: "apps",
          rutaBase: null,
          orden,
        })),
      });
    }
    if (url.pathname === "/monitoreo/proyectos") return json(proyectos);
    if (url.pathname === "/monitoreo/agentes") return json(agentes);
    if (url.pathname === "/personal/sap/catalogos")
      return json({ puestos: [], superintendencias: [] });
    if (/vibracion-cv|iluminacion-cv|sonometria-cv/.test(url.pathname))
      return json({ message: "Ruta retirada" }, 404);
    if (/\/export\//.test(url.pathname)) {
      const pdf = url.pathname.endsWith("-pdf");
      res.writeHead(200, {
        "Content-Type": pdf
          ? "application/pdf"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="e2e.${pdf ? "pdf" : "xlsx"}"`,
      });
      return res.end(
        pdf
          ? "%PDF-1.4\n% fixture de descarga HT26\n%%EOF"
          : "fixture-xlsx-ht26",
      );
    }
    if (req.method === "POST" && /\/monitoreo\/fichas\//.test(url.pathname)) {
      try {
        const datos = JSON.parse(body);
        estadoFicha =
          datos.accion === "pasar_revision" ? "pendiente_oficina" : "borrador";
      } catch {
        /* multipart */
      }
      return json({ fichaId, codigoCadena: "E2E-001" });
    }
    if (req.method === "PATCH" && /\/aprobar$/.test(url.pathname)) {
      estadoFicha = "aprobado";
      return json({ ok: true });
    }
    if (req.method === "PATCH" && /\/firma-final$/.test(url.pathname))
      return json({ ok: true });
    if (url.pathname === `/monitoreo/fichas/${fichaId}`) return json(fila(config));
    if (
      /\/fichas\/(aprobadas|aprobadas-por-mi|pendientes-firma-final|pendientes-revision)$/.test(
        url.pathname,
      )
    )
      return json([fila(config)]);
    if (
      /\/fichas\/(borradores|revisadas-mias|por-completar)$/.test(url.pathname)
    )
      return json([]);
    if (/codigo-cadena/.test(url.pathname))
      return json({ codigoCadena: "E2E-001" });
    if (url.pathname === "/equipo-trabajo") return json([]);
    if (/\/analisis-datos\/configuracion/.test(url.pathname)) return json({});
    // Catálogos, roster, fotos y listados vacíos de la fixture.
    return json([]);
  }
  return {
    atender,
    flags,
    peticiones,
    setEstado: (estado) => {
      estadoFicha = estado;
    },
  };
}
