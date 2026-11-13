import { defineConfig } from 'drizzle-kit';

// Solo genera DDL desde el modelo actual, sin conectarse a una BD ni cargar .env.
export default defineConfig({
  schema: './src/db/schema/index.ts',
  out: './docker/generated',
  dialect: 'postgresql',
});
