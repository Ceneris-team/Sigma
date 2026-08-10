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

module.exports = {
  'frontend/**/*.{js,jsx,ts,tsx}': (files) => {
    const lista = entrecomillar(files);
    return [
      `npm --prefix frontend run lint:staged -- ${lista}`,
      `npm --prefix frontend exec prettier --write ${lista}`,
    ];
  },
};
