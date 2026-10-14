/**
 * CPU y memoria del API (y memoria de PostgreSQL) leidas del sistema operativo
 * mientras corre una prueba de carga. Lo comparten el generador en Node
 * (`qa-estres-plataforma.mjs`) y el orquestador de k6 (`qa-estres-k6.mjs`):
 * k6 mide lo que ve el cliente, pero no puede ver los recursos del servidor.
 */
import { execFile, execFileSync } from 'child_process';
import { promisify } from 'util';
import { platform } from 'os';

const execFileP = promisify(execFile);
const media = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);
const maximo = (v) => v.reduce((a, b) => (b > a ? b : a), 0);
const r2 = (n) => Math.round(n * 100) / 100;

/**
 * CPU y memoria del proceso que escucha en el puerto del API y de PostgreSQL,
 * leidos del sistema operativo. Solo tiene sentido en local: contra un servidor
 * remoto no hay forma de verlos desde aqui y el informe lo dice.
 */
export function pidDelPuerto(puerto) {
  try {
    if (platform() === 'win32') {
      const s = execFileSync(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          `(Get-NetTCPConnection -LocalPort ${puerto} -State Listen | Select-Object -First 1).OwningProcess`,
        ],
        { encoding: 'utf8' },
      );
      return Number(s.trim()) || null;
    }
    const s = execFileSync('sh', ['-c', `ss -lptnH 'sport = :${puerto}'`], {
      encoding: 'utf8',
    });
    return Number(/pid=(\d+)/.exec(s)?.[1]) || null;
  } catch {
    return null;
  }
}

/**
 * Segundos de CPU acumulados y memoria residente (MB) de api y postgres.
 * Asincrono a proposito: lanzar PowerShell tarda casi un segundo, y hacerlo en
 * sincrono congela al generador de carga justo mientras mide.
 */
export async function leerProcesos(pidApi) {
  try {
    if (platform() === 'win32') {
      const { stdout: s } = await execFileP(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          `$a=Get-Process -Id ${pidApi}; $p=@(Get-Process postgres -ErrorAction SilentlyContinue);` +
            `"{0}|{1}|{2}" -f $a.CPU,$a.WorkingSet64,($p|Measure-Object WorkingSet64 -Sum).Sum`,
        ],
        { encoding: 'utf8', windowsHide: true },
      );
      // PostgreSQL corre como servicio de Windows y sin permisos de administrador
      // no deja leer su CPU; de el solo se reporta la memoria. La CPU total de la
      // maquina se descarto: leerla con PowerShell mide el arranque de PowerShell.
      const [ac, am, pm] = s.trim().split('|').map(Number);
      return { apiCpu: ac, apiMb: am / 2 ** 20, pgMb: pm / 2 ** 20 };
    }
    const { stdout } = await execFileP(
      'sh',
      ['-c', `ps -o pid=,comm=,cputimes=,rss= -p ${pidApi}; ps -C postgres -o pid=,comm=,cputimes=,rss=`],
      { encoding: 'utf8' },
    );
    const lineas = stdout
      .trim()
      .split('\n')
      .map((l) => l.trim().split(/\s+/));
    const api = lineas.find((l) => Number(l[0]) === pidApi);
    const pg = lineas.filter((l) => l[1] === 'postgres');
    return {
      apiCpu: Number(api?.[2] ?? 0),
      apiMb: Number(api?.[3] ?? 0) / 1024,
      pgMb: pg.reduce((a, l) => a + Number(l[3]), 0) / 1024,
    };
  } catch {
    return null;
  }
}

/**
 * Muestrea mientras corre `tarea` y devuelve el uso medio y pico. El CPU se da
 * en "nucleos": 1.0 es un nucleo entero al 100 %. Node atiende las peticiones
 * en un solo hilo, asi que el API se satura cerca de 1.0 aunque la maquina
 * tenga doce.
 */
export async function conRecursos(pidApi, tarea) {
  if (!pidApi) return { resultado: await tarea(), recursos: null };
  const muestras = [];
  let previa = { t: performance.now(), ...(await leerProcesos(pidApi)) };
  let activo = true;
  const bucle = (async () => {
    while (activo) {
      await new Promise((r) => setTimeout(r, 2000));
      const ahora = { t: performance.now(), ...(await leerProcesos(pidApi)) };
      const dt = (ahora.t - previa.t) / 1000;
      if (ahora.apiCpu != null && previa.apiCpu != null)
        muestras.push({
          api: (ahora.apiCpu - previa.apiCpu) / dt,
          apiMb: ahora.apiMb,
          pgMb: ahora.pgMb,
        });
      previa = ahora;
    }
  })();
  const resultado = await tarea();
  activo = false;
  await bucle;
  const de = (k) => muestras.map((m) => m[k]);
  return {
    resultado,
    recursos: muestras.length
      ? {
          apiNucleosMedio: r2(media(de('api'))),
          apiNucleosPico: r2(maximo(de('api'))),
          apiMbPico: Math.round(maximo(de('apiMb'))),
          pgMbPico: Math.round(maximo(de('pgMb'))),
        }
      : null,
  };
}


/**
 * Muestreo continuo con marca de tiempo, para cuando la carga la genera otro
 * proceso (k6) y no se puede envolver en `conRecursos`. Cada muestra es el uso
 * del intervalo que termina en `t` (epoch ms); `resumir` las agrupa por ventana.
 */
export function muestrear(pidApi, cadaMs = 2000) {
  const muestras = [];
  let activo = true;
  const bucle = (async () => {
    if (!pidApi) return;
    let previa = { t: Date.now(), ...(await leerProcesos(pidApi)) };
    while (activo) {
      await new Promise((r) => setTimeout(r, cadaMs));
      const ahora = { t: Date.now(), ...(await leerProcesos(pidApi)) };
      if (ahora.apiCpu != null && previa.apiCpu != null)
        muestras.push({
          t: ahora.t,
          api: (ahora.apiCpu - previa.apiCpu) / ((ahora.t - previa.t) / 1000),
          apiMb: ahora.apiMb,
          pgMb: ahora.pgMb,
        });
      previa = ahora;
    }
  })();
  return {
    muestras,
    async detener() {
      activo = false;
      await bucle;
      return muestras;
    },
  };
}

/** Uso medio y pico de las muestras que caen entre `desde` y `hasta` (epoch ms). */
export function resumir(muestras, desde, hasta) {
  const m = muestras.filter((x) => x.t > desde && x.t <= hasta);
  if (!m.length) return null;
  const de = (k) => m.map((x) => x[k]);
  return {
    apiNucleosMedio: r2(media(de('api'))),
    apiNucleosPico: r2(maximo(de('api'))),
    apiMbPico: Math.round(maximo(de('apiMb'))),
    pgMbPico: Math.round(maximo(de('pgMb'))),
  };
}
