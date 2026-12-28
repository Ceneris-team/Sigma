import { createServer, type Server, type Socket } from 'node:net';
import { AntivirusService } from './antivirus.service';

describe('SS-31: protocolo ClamD INSTREAM (daemon simulado, sin malware)', () => {
  let server: Server;
  let sockets: Set<Socket>;
  const puerto = process.env.CLAMAV_PORT,
    host = process.env.CLAMAV_HOST;
  afterEach(async () => {
    for (const s of sockets ?? []) s.destroy();
    if (server?.listening)
      await new Promise<void>((r) => server.close(() => r()));
    if (puerto === undefined) delete process.env.CLAMAV_PORT;
    else process.env.CLAMAV_PORT = puerto;
    if (host === undefined) delete process.env.CLAMAV_HOST;
    else process.env.CLAMAV_HOST = host;
  });
  async function daemon(respuesta: string | null) {
    sockets = new Set();
    const received: Buffer[] = [];
    server = createServer((s) => {
      sockets.add(s);
      s.on('data', (chunk: Buffer) => {
        received.push(chunk);
        const all = Buffer.concat(received);
        // Espera a recibir la orden, longitud, contenido y terminador completo.
        if (all.length >= 10 + 4 + 7 + 4) {
          if (respuesta === null) s.destroy();
          else {
            s.write(respuesta.slice(0, 8));
            setImmediate(() => s.end(respuesta.slice(8)));
          }
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    process.env.CLAMAV_HOST = '127.0.0.1';
    process.env.CLAMAV_PORT = String(
      (server.address() as { port: number }).port,
    );
    return received;
  }
  it('envía bytes exactos, longitud big-endian y acepta solamente OK completo', async () => {
    const recibidos = await daemon('stream: OK\0');
    await expect(
      new AntivirusService().escanear(Buffer.from('prueba!')),
    ).resolves.toBe('limpio');
    const bytes = Buffer.concat(recibidos);
    expect(bytes.subarray(0, 10).toString()).toBe('zINSTREAM\0');
    expect(bytes.readUInt32BE(10)).toBe(7);
    expect(bytes.subarray(14, 21).toString()).toBe('prueba!');
    expect(bytes.readUInt32BE(21)).toBe(0);
  });
  it('interpreta FOUND como infección sin confiar en la extensión', async () => {
    await daemon('stream: Test-Signature FOUND\0');
    await expect(
      new AntivirusService().escanear(Buffer.from('prueba!')),
    ).resolves.toBe('infectado');
  });
  it('una configuración inválida produce 503 y mensaje legible', async () => {
    process.env.CLAMAV_PORT = 'no-es-un-puerto';
    await expect(
      new AntivirusService().escanear(Buffer.from('prueba!')),
    ).rejects.toMatchObject({ status: 503 });
  });
  it.each([
    { caso: 'límite de tamaño excedido', respuesta: 'stream: size limit exceeded ERROR\0' },
    { caso: 'OK inesperado', respuesta: 'unexpected OK\0' },
    { caso: 'conexión cerrada sin respuesta', respuesta: null },
  ])(
    'falla cerrado ante $caso',
    async ({ respuesta }) => {
      await daemon(respuesta);
      await expect(
        new AntivirusService().escanear(Buffer.from('prueba!')),
      ).rejects.toMatchObject({ status: 503 });
    },
  );
});
