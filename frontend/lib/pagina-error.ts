/**
 * Página de error con el aspecto de SIGMA (tema Lumina Glass) que el proxy
 * devuelve tal cual, sin pasar por React: se usa cuando no se puede comprobar
 * el acceso a un módulo (503, OBS-53). Es HTML autocontenido —sin scripts,
 * fuentes ni hojas externas— para que se vea igual aunque el backend esté
 * caído. «Reintentar» es un enlace a la misma URL, no JavaScript.
 */

export interface AccionError {
  texto: string;
  href: string;
  principal?: boolean;
}

export interface OpcionesPaginaError {
  codigo: number;
  titulo: string;
  mensaje: string;
  acciones: AccionError[];
}

const ENTIDADES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapa texto para HTML (contenido y atributos entre comillas dobles). */
export function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => ENTIDADES[c]);
}

export function paginaError({ codigo, titulo, mensaje, acciones }: OpcionesPaginaError): string {
  const botones = acciones
    .map(
      (a) =>
        `<a class="${a.principal ? 'btn btn-principal' : 'btn'}" href="${escaparHtml(a.href)}">${escaparHtml(a.texto)}</a>`,
    )
    .join('');
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escaparHtml(titulo)} | SIGMA</title>
<style>
:root{--fondo:#0d1515;--tarjeta:#192121;--borde:#3a494a;--texto:#dce4e4;--suave:#b9caca;--acento:#22d3ee;--sobre-acento:#003739}
@media (prefers-color-scheme:light){:root{--fondo:#f9fafb;--tarjeta:#ffffff;--borde:#e5e7eb;--texto:#111827;--suave:#4b5563;--acento:#0e7490;--sobre-acento:#ffffff}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px;background:var(--fondo);color:var(--texto);font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
main{width:100%;max-width:440px;background:var(--tarjeta);border:1px solid var(--borde);border-radius:16px;padding:32px 28px;text-align:center}
.marca{font-size:13px;font-weight:600;letter-spacing:.18em;color:var(--acento);margin:0 0 20px}
.codigo{font-size:44px;font-weight:700;line-height:1;margin:0 0 12px}
h1{font-size:19px;font-weight:600;margin:0 0 10px}
p{font-size:14px;line-height:1.5;color:var(--suave);margin:0 0 24px}
.acciones{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
.btn{display:inline-block;padding:10px 18px;border-radius:10px;border:1px solid var(--borde);color:var(--texto);text-decoration:none;font-size:14px;font-weight:500}
.btn-principal{background:var(--acento);border-color:var(--acento);color:var(--sobre-acento)}
.btn:focus-visible{outline:2px solid var(--acento);outline-offset:2px}
</style>
</head>
<body>
<main>
<p class="marca">SIGMA</p>
<p class="codigo">${codigo}</p>
<h1>${escaparHtml(titulo)}</h1>
<p>${escaparHtml(mensaje)}</p>
<div class="acciones">${botones}</div>
</main>
</body>
</html>`;
}
