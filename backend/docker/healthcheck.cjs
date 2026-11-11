const [url, kind] = process.argv.slice(2);
fetch(url, { signal: AbortSignal.timeout(4000) })
  .then(async response => {
    if (!response.ok) throw new Error('HTTP no saludable');
    if (kind === 'api') {
      const body = await response.json();
      if (body.estado !== 'ok' || body.baseDatos !== true) throw new Error('BD no disponible');
    }
  })
  .catch(() => process.exit(1));
