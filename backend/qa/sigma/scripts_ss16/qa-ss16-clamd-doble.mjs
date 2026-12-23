/**
 * SS-16 / HU-09 · doble de clamd para el entorno local de QA.
 *
 * Por qué: la pantalla de importación (CA-02) sube el archivo por
 * `POST /monitoreo/analisis-datos/importar-lote`, y `AntivirusService` exige un
 * clamd en CLAMAV_HOST:CLAMAV_PORT (SS-31 / HU-26). Sin motor, la subida
 * responde 503 «No se pudo comprobar la seguridad del archivo» y CA-02 no se
 * puede probar en local. Este doble responde el protocolo INSTREAM de clamd con
 * «stream: OK» para que la prueba llegue al parser y a la base.
 *
 * NO sustituye ninguna parte del módulo de gases: solo la dependencia de
 * infraestructura. El camino real del antivirus lo cubren las pruebas de SS-31.
 *
 * Uso: node qa-ss16-clamd-doble.mjs    (escucha en 127.0.0.1:3310)
 */
import { createServer } from 'node:net';

const PUERTO = Number(process.env.CLAMAV_PORT ?? 3310);
let atendidos = 0;

createServer((socket) => {
  let visto = Buffer.alloc(0);
  socket.on('data', (bytes) => {
    visto = Buffer.concat([visto, bytes]);
    // zINSTREAM\0 seguido de bloques <len uint32 BE><bytes> y un 0 final.
    if (visto.length >= 4 && visto.readUInt32BE(visto.length - 4) === 0) {
      atendidos += 1;
      process.stderr.write(`[clamd-doble] analisis ${atendidos} -> stream: OK\n`);
      socket.write('stream: OK\0');
      socket.end();
    }
  });
  socket.on('error', () => socket.destroy());
}).listen(PUERTO, '127.0.0.1', () => {
  process.stderr.write(`[clamd-doble] escuchando en 127.0.0.1:${PUERTO}\n`);
});
