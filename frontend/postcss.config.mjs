import { createRequire } from "module";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

globalThis.__tw_resolve = (id, base) => {
  try {
    return require.resolve(id, { paths: [__dirname] });
  } catch {
    return null;
  }
};

export default {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};
