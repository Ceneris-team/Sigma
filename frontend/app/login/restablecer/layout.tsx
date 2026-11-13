import type { Metadata } from 'next';

// El token del enlace viaja en la URL: que no salga en el Referer de ninguna
// petición a otro sitio (fuentes, imágenes externas).
export const metadata: Metadata = {
  // El layout raíz ya añade « | SIGMA».
  title: 'Restablecer contraseña',
  referrer: 'no-referrer',
};

export default function RestablecerLayout({ children }: { children: React.ReactNode }) {
  return children;
}
