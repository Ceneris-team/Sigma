/**
 * lint-staged debe revisar SOLO los archivos que van al commit.
 *
 * Antes esta config llamaba a `npm --prefix frontend run lint:fix`, cuyo script
 * es `eslint . --fix`: al añadir lint-staged la lista de archivos al final, el
 * `.` seguía ahí y ESLint linteaba TODO el frontend. Cualquier error viejo en
 * un archivo ajeno al commit bloqueaba el pre-commit.
 *
 * La forma de función permite intercalar el `--` que npm necesita para pasarle
 * los archivos al script en vez de interpretarlos como flags propios.
 */
const entrecomillar = (files) => files.map((f) => JSON.stringify(f)).join(' ');

/**
 * Windows corta una línea de comandos en 8191 caracteres, y con rutas absolutas
 * un commit de ~40 archivos ya lo supera ("La línea de comandos es demasiado
 * larga"). Se parte la lista en tandas que quepan con margen.
 */
const LARGO_MAXIMO = 6000;

function enTandas(files) {
  const tandas = [];
  let actual = [];
  let largo = 0;
  for (const f of files) {
    const n = JSON.stringify(f).length + 1;
    if (actual.length && largo + n > LARGO_MAXIMO) {
      tandas.push(actual);
      actual = [];
      largo = 0;
    }
    actual.push(f);
    largo += n;
  }
  if (actual.length) tandas.push(actual);
  return tandas;
}

module.exports = {
  'frontend/**/*.{js,jsx,ts,tsx}': (files) =>
    enTandas(files).flatMap((tanda) => {
      const lista = entrecomillar(tanda);
      return [
        `npm --prefix frontend run lint:staged -- ${lista}`,
        `npm --prefix frontend exec prettier --write ${lista}`,
      ];
    }),
};
