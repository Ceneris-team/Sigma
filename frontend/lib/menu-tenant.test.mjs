import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

// Node ejecuta TypeScript sin bundler; Next resuelve estos imports sin extensión.
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith(".") && !path.extname(specifier))
        return next(`${specifier}.ts`, context);
      throw error;
    }
  },
});
const { construirMenuTenant, rutaVisibleParaTenant } =
  await import("./menu-tenant.ts");
const { rutaLegada, rutaEspacio, FORMULARIOS_PLANTILLA_EXCEL } =
  await import("./rutas-espacio.ts");
const root = path.resolve(import.meta.dirname, "../..");
const inventario = JSON.parse(
  fs.readFileSync(
    path.join(root, "docs/arquitectura/HT-26_inventario.json"),
    "utf8",
  ),
);
const modulo = (clave, orden = 0) => ({
  clave,
  etiqueta: clave,
  icono: null,
  orden,
});
const estado = (motor = "excel_plantilla") => ({
  motor,
  modulosActivos: ["inicio", "campo", "cadenas", "informes", "mi_firma"],
  modulos: ["inicio", "campo", "cadenas", "informes", "mi_firma"].map((k, i) =>
    modulo(k, i),
  ),
});

test("menú por módulos encendidos y visibles, sin depender del código de cliente", () => {
  const e = estado();
  assert.deepEqual(
    construirMenuTenant(e).map((m) => m.clave),
    ["inicio", "cadenas", "mi_firma"],
  );
  e.modulosActivos = ["inicio", "campo"];
  assert.deepEqual(
    construirMenuTenant(e).map((m) => m.clave),
    ["inicio"],
  );
  assert.equal(rutaVisibleParaTenant(e, "/informes"), false);
  assert.equal(rutaVisibleParaTenant(e, "/campo/polvo?x=1"), true);
  e.modulos = [modulo("inicio")];
  assert.equal(rutaVisibleParaTenant(e, "/campo/polvo"), false);
});

test("orden del tenant, duplicados, módulo desconocido y motor descriptor", () => {
  const e = estado("pdf_descriptor");
  e.modulos = [
    modulo("mi_firma", 1),
    modulo("campo", 0),
    modulo("campo", 2),
    modulo("desconocido", -1),
  ];
  e.modulosActivos.push("desconocido");
  assert.deepEqual(
    construirMenuTenant(e).map((m) => m.clave),
    ["campo", "mi_firma"],
  );
  assert.equal(construirMenuTenant({ ...e, modulos: [] }).length, 0);
});

test("se retira la redirección de cliente y se conservan rutas genéricas y 14 agentes", () => {
  assert.equal(rutaLegada("/inicioCV/nueva-ficha"), null);
  assert.equal(rutaLegada("/inicioCV"), null);
  assert.deepEqual(rutaLegada("/campo/polvo", "?ficha_id=x"), {
    tipo: "app",
    ruta: "/campo/polvo?ficha_id=x",
  });
  assert.equal(FORMULARIOS_PLANTILLA_EXCEL.length, 14);
  for (const codigo of ["CV", "SM", "OTRO-TENANT"])
    assert.equal(
      rutaEspacio(codigo, "/cadenas"),
      `/espacios/${codigo}/cadenas`,
    );
});

test("no quedan rutas o componentes con nombre de cliente ni sus imports antiguos", () => {
  const listar = (dir) =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .flatMap((e) =>
        e.isDirectory()
          ? listar(path.join(dir, e.name))
          : [path.join(dir, e.name)],
      );
  const archivos = ["app", "components", "modules"].flatMap((dir) =>
    listar(path.join(root, "frontend", dir)),
  );
  for (const file of archivos) {
    assert.doesNotMatch(
      file.replaceAll("\\", "/"),
      /cerro[-_ ]?verde|inicioCV|Formulario(?:CV|SM)|\/Cv[A-Z]/i,
    );
    if (!/\.(tsx?|mjs)$/.test(file)) continue;
    const fuente = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(
      fuente,
      /(?:components|modules)\/cerro-verde|router\.(?:push|replace)\([^\n]*inicioCV/,
      file,
    );
    const sf = ts.createSourceFile(
      file,
      fuente,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    const revisarNombre = (nodo) => {
      if (nodo.name && ts.isIdentifier(nodo.name))
        assert.doesNotMatch(
          nodo.name.text,
          /CerroVerde|SanMartin|Formulario(?:CV|SM)|^Cv[A-Z]/,
          file,
        );
      ts.forEachChild(nodo, revisarNombre);
    };
    revisarNombre(sf);
  }
  for (const m of inventario.movimientos) {
    assert.equal(fs.existsSync(path.join(root, m.anterior)), false, m.anterior);
    assert.equal(fs.existsSync(path.join(root, m.nuevo)), true, m.nuevo);
  }
});

function endpoints(fuente) {
  const sf = ts.createSourceFile(
    "archivo.tsx",
    fuente,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const firmas = [];
  function visitar(n) {
    if (
      ts.isStringLiteral(n) ||
      ts.isNoSubstitutionTemplateLiteral(n) ||
      ts.isTemplateExpression(n)
    ) {
      const texto = n.getText(sf);
      if (
        /^['"`]\/(monitoreo|cadenas-custodia|analisis-datos|equipo-trabajo)(\/|\?|['"`])/.test(
          texto,
        )
      )
        firmas.push(texto);
    }
    ts.forEachChild(n, visitar);
  }
  visitar(sf);
  return firmas.sort();
}

test("conserva contratos del inventario con las rutas canónicas de SS-50", () => {
  assert.ok(inventario.endpointsProtegidos.length > 20);
  for (const { archivo, firmas } of inventario.endpointsProtegidos)
    assert.deepEqual(
      endpoints(fs.readFileSync(path.join(root, archivo), "utf8")),
      firmas.map((firma) => firma.replaceAll('vibracion-cv', 'vibracion-plantilla')
        .replaceAll('sonometria-cv', 'sonometria-plantilla')
        .replaceAll('iluminacion-cv', 'iluminacion-plantilla')).sort(),
      archivo,
    );
});

test("SS-414: la cola y los formularios usan identificadores técnicos", () => {
  const indicador = fs.readFileSync(path.join(root, "frontend/components/offline/IndicadorOffline.tsx"), "utf8");
  assert.doesNotMatch(indicador, /['"](cv|sm)['"]/);
  for (const archivo of fs.globSync("frontend/app/**/campo/**/*.tsx", { cwd: root })) {
    assert.doesNotMatch(fs.readFileSync(path.join(root, archivo), "utf8"), /(?:id|list)=["']cv-/);
  }
});

test("conserva claves persistidas y colección cifrada de fichas pendientes", () => {
  const fuente = fs.readFileSync(
    path.join(root, "frontend/modules/fichas-plantilla/plantilla-offline.ts"),
    "utf8",
  );
  for (const clave of [
    "cv_offline_cache_v1:",
    "cv_offline_pendientes_v1",
    "campo-cv-fichas",
  ])
    assert.ok(fuente.includes(clave));
  assert.match(fuente, /migrarColeccionOffline.*COLECCION_PLANTILLA/);
  assert.match(fuente, /COLECCION_PLANTILLA = 'campo-plantilla-fichas'/);
  const tema = fs.readFileSync(
    path.join(root, "frontend/modules/theme/ThemeContext.tsx"),
    "utf8",
  );
  assert.ok(tema.includes("cerro-verde-theme")); // migración de preferencias históricas
});
