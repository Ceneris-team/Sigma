// Fixture oficial de next/font para ejecutar E2E sin descargar Google Fonts.
// Solo se activa mediante el entorno del proceso de pruebas.
module.exports = new Proxy(
  {},
  {
    get: (_target, url) => {
      const familia = new URL(url).searchParams.get("family").split(":")[0];
      return `@font-face { font-family: '${familia}'; src: local('Arial'); font-weight: 100 900; font-style: normal; }`;
    },
  },
);
