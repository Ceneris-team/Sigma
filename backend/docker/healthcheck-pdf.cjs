const Redis = require('ioredis');
const { hostname } = require('node:os');
const client = new Redis(process.env.REDIS_URL, {
  maxRetriesPerRequest: 0,
  enableOfflineQueue: false,
  connectTimeout: 1500,
});
const timer = setTimeout(() => {
  client.disconnect();
  process.exit(1);
}, 2500);
client.on('error', () => {});
client.once('ready', async () => {
  try {
    const key =
      (process.env.COLA_TRABAJOS_PREFIJO || 'sigma') +
      ':pdf-worker:' +
      (process.env.PDF_WORKER_ID || hostname());
    const value = await client.get(key);
    process.exitCode = value ? 0 : 1;
  } catch {
    process.exitCode = 1;
  } finally {
    clearTimeout(timer);
    client.disconnect();
  }
});
