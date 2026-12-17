process.env.UNIFICACION_HISTORIA = "SS-16 / HU-09";
process.env.UNIFICACION_OUTPUT = ".artifacts/ss16/e2e";
process.env.UNIFICACION_INFORME = ".artifacts/ss16/e2e/resultados.json";
process.env.UNIFICACION_DIST ??= ".next-ss16-e2e";
process.env.HT26_CASO = "SS-16 / HU-09";
await import("./ht26-e2e.mjs");
