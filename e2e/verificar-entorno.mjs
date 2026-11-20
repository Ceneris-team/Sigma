/** Precondición de infraestructura: fallar antes de 30 escenarios si el login no funciona. */
const base = process.env.E2E_BASE_URL;
const clave = process.env.E2E_CLAVE;
if (!base || !clave) throw new Error('Faltan E2E_BASE_URL o E2E_CLAVE para verificar el entorno.');
for (const [espacio, rol] of [['sm', 'monitorista'], ['cv', 'monitorista'], ['sm', 'supervisor'], ['cv', 'supervisor'], ['cv', 'aprobador']]) {
  const login = await fetch(new URL('/api/auth/login', base), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({email:`${rol}.${espacio}@e2e-ht52.test`,password:clave}),
    signal: AbortSignal.timeout(30_000),
  });
  if (login.status !== 200) throw new Error(`Entorno ${espacio.toUpperCase()}: login respondió ${login.status}; revisar semilla y logs del backend.`);
  const cookies = login.headers.getSetCookie().map((c) => c.split(';', 1)[0]).join('; ');
  if (!cookies) throw new Error(`Entorno ${espacio.toUpperCase()}: login sin cookies.`);
  try {
    const me = await fetch(new URL('/api/auth/me', base), { headers:{ Cookie:cookies }, signal:AbortSignal.timeout(30_000) });
    if (me.status !== 200) throw new Error(`Entorno ${espacio.toUpperCase()}: sesión respondió ${me.status}.`);
    const perfil = await me.json();
    if (rol !== 'monitorista' && !perfil.permisos?.campo?.includes('fichas_revisar')) {
      throw new Error(`Entorno ${espacio.toUpperCase()}: ${rol} sin permiso campo:fichas_revisar.`);
    }
    if (espacio === 'cv' && rol === 'monitorista') {
      const respuesta = await fetch(new URL('/api/catalogos', base), {headers:{Cookie:cookies},signal:AbortSignal.timeout(30_000)});
      if (respuesta.status !== 200) throw new Error(`Catálogos CV: HTTP ${respuesta.status}.`);
      const catalogos = await respuesta.json();
      for (const campo of ['cv_condiciones_ambientales_clima', 'cv_supervisor_responsable']) {
        if (!Array.isArray(catalogos) || !catalogos.some((c) => c.campo === campo && c.activo)) {
          throw new Error(`Catálogos CV: falta una opción activa para ${campo}.`);
        }
      }
    }
  } finally {
    const logout = await fetch(new URL('/api/auth/logout', base), { method:'POST', headers:{ Cookie:cookies }, signal:AbortSignal.timeout(30_000) });
    if (!logout.ok) throw new Error(`Entorno ${espacio.toUpperCase()}: cierre de sesión respondió ${logout.status}.`);
  }
  console.log(`Precondición HTTP ${espacio.toUpperCase()} / ${rol}: login, sesión y permisos correctos; sesión de comprobación cerrada.`);
}
