import { createHash, randomUUID } from 'node:crypto';
import { ClientePdf } from './cliente';
const mockRemove = jest.fn().mockResolvedValue(undefined);
const mockAdd = jest.fn();
const mockGet = jest.fn();
const mockDel = jest.fn().mockResolvedValue(1);
jest.mock('ioredis', () => ({
  __esModule: true,
  default: class {
    on() {
      return this;
    }
    disconnect() {}
    get(...args: unknown[]) {
      return mockGet(...args) as Promise<string | null>;
    }
    del(...args: unknown[]) {
      return mockDel(...args) as Promise<number>;
    }
  },
}));
jest.mock('bullmq', () => ({
  Queue: class {
    on() {
      return this;
    }
    waitUntilReady() {
      return Promise.resolve();
    }
    add(...args: unknown[]) {
      return mockAdd(...args) as Promise<unknown>;
    }
    close() {
      return Promise.resolve();
    }
  },
  QueueEvents: class {
    on() {
      return this;
    }
    waitUntilReady() {
      return Promise.resolve();
    }
    close() {
      return Promise.resolve();
    }
  },
}));
describe('HT-44: transporte, aislamiento y fallos de la API', () => {
  let client: ClientePdf;
  const tenant = randomUUID();
  const bytes = Buffer.from('%PDF-1.7\nPrueba de transporte');
  beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockResolvedValue(bytes.toString('base64'));
    client = new ClientePdf('redis://localhost:16388');
    mockAdd.mockImplementation(
      (_tipo: string, s: { id: string; tenantId: string }) =>
        Promise.resolve({
          remove: mockRemove,
          waitUntilFinished: () =>
            Promise.resolve({
              id: s.id,
              tenantId: s.tenantId,
              pdf: bytes.toString('base64'),
              sha256: createHash('sha256').update(bytes).digest('hex'),
              workerId: 'qa',
              renderMs: 1,
            }),
        }),
    );
  });
  afterEach(async () => client.cerrar());
  it('recupera solo el resultado del trabajo propio y elimina los datos al entregar', async () => {
    expect(
      await client.generar('html', 'renderizar', ['<p>QA</p>'], tenant),
    ).toEqual(bytes);
    expect(mockRemove).toHaveBeenCalledTimes(1);
    expect(mockDel).toHaveBeenCalledTimes(1);
    expect(mockAdd).toHaveBeenCalledWith(
      'html',
      expect.objectContaining({ tenantId: tenant, version: 1 }),
      expect.objectContaining({ attempts: 1 }),
    );
  });
  it.each(['tenantId', 'id', 'sha256'])(
    'rechaza una respuesta con %s alterado',
    async (campo) => {
      mockAdd.mockImplementation(
        (_tipo: string, s: { id: string; tenantId: string }) =>
          Promise.resolve({
            remove: mockRemove,
            waitUntilFinished: () =>
              Promise.resolve({
                id: s.id,
                tenantId: s.tenantId,
                pdf: bytes.toString('base64'),
                sha256: createHash('sha256').update(bytes).digest('hex'),
                [campo]: 'alterado',
              }),
          }),
      );
      await expect(
        client.generar('html', 'renderizar', [''], tenant),
      ).rejects.toMatchObject({ status: 503 });
      expect(mockRemove).toHaveBeenCalled();
    },
  );
  it('devuelve 503 si el worker falla, sin renderizado local', async () => {
    mockAdd.mockResolvedValue({
      remove: mockRemove,
      waitUntilFinished: () =>
        Promise.reject(new Error('Worker fuera de servicio')),
    });
    await expect(
      client.generar('html', 'renderizar', [''], tenant),
    ).rejects.toMatchObject({ status: 503 });
  });
  it('devuelve 503 si falla Redis al encolar', async () => {
    mockAdd.mockRejectedValue(new Error('Redis no disponible'));
    await expect(
      client.generar('html', 'renderizar', [''], tenant),
    ).rejects.toMatchObject({ status: 503 });
  });
});
