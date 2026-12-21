// Fixture de next/font para pruebas sin conexión a Google Fonts.
// Objeto explícito: Webpack y Turbopack deben poder enumerar sus URLs.
// Solo se activa mediante NEXT_FONT_GOOGLE_MOCKED_RESPONSES en las pruebas.
const css = (familia) => `@font-face { font-family: '${familia}'; src: local('Arial'); font-weight: 100 900; font-style: normal; }`;
module.exports = {
  'https://fonts.googleapis.com/css2?family=Geist:wght@100..900&display=swap': css('Geist'),
  'https://fonts.googleapis.com/css2?family=Geist+Mono:wght@100..900&display=swap': css('Geist Mono'),
  'https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap': css('Inter'),
};
