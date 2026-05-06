import { defineConfig} from "drizzle-kit";

export default defineConfig({
    schema: './src/db/schema.ts',
    out: './drizzle',
    dialect: 'postgresql',
    dbCredentials: {
        url: process.env.DATABASE_URL_DIRECT as string,
    },
    verbose: true,
    strict: true,
});