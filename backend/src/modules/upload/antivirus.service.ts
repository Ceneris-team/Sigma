import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createConnection } from 'node:net';

/** ClamD INSTREAM: los bytes se analizan sin conceder acceso al disco de SIGMA. */
@Injectable()
export class AntivirusService {
  async escanear(buffer: Buffer): Promise<'limpio' | 'infectado'> {
    const port = Number(process.env.CLAMAV_PORT || 3310);
    if (!Number.isInteger(port) || port < 1 || port > 65535)
      throw new ServiceUnavailableException(
        'El antivirus no está disponible. El administrador debe revisar su configuración.',
      );
    return new Promise((resolve, reject) => {
      const socket = createConnection({
        host: process.env.CLAMAV_HOST || '127.0.0.1',
        port,
      });
      let respuesta = '';
      let terminado = false;
      const timer = setTimeout(() => fallo(), 30_000);
      const fin = () => {
        terminado = true;
        clearTimeout(timer);
        socket.destroy();
      };
      const fallo = () => {
        if (terminado) return;
        fin();
        reject(
          new ServiceUnavailableException({
            codigo: 'ANTIVIRUS_NO_DISPONIBLE',
            message:
              'No se pudo comprobar la seguridad del archivo. No se guardó la subida. Inténtalo más tarde o contacta al administrador.',
          }),
        );
      };
      socket.on('error', fallo);
      socket.on('close', () => {
        if (!terminado) fallo();
      });
      socket.on('data', (bytes: Buffer) => {
        respuesta += bytes.toString('utf8');
        if (respuesta.length > 4096) return fallo();
        if (!respuesta.includes('\0')) return;
        const linea = respuesta.slice(0, respuesta.indexOf('\0'));
        if (linea === 'stream: OK') {
          fin();
          resolve('limpio');
        } else if (/^stream: .+ FOUND$/.test(linea)) {
          fin();
          resolve('infectado');
        } else fallo();
      });
      socket.on('connect', () => {
        socket.write('zINSTREAM\0');
        let offset = 0;
        const enviar = () => {
          if (terminado) return;
          while (offset < buffer.length) {
            const chunk = buffer.subarray(offset, offset + 64 * 1024);
            offset += chunk.length;
            const largo = Buffer.alloc(4);
            largo.writeUInt32BE(chunk.length);
            socket.write(largo);
            if (!socket.write(chunk)) {
              socket.once('drain', enviar);
              return;
            }
          }
          socket.write(Buffer.alloc(4));
        };
        enviar();
      });
    });
  }
}
