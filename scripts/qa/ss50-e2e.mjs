// Mismo frontend, recorridos y fixtures de paridad; informe separado por ticket.
process.env.UNIFICACION_HISTORIA = "SS-50 / HT-28";
process.env.UNIFICACION_OUTPUT = ".artifacts/ss50/e2e";
process.env.UNIFICACION_INFORME = "docs/arquitectura/SS-50_e2e.json";
process.env.UNIFICACION_DIST ??= ".next-ss50";
process.env.UNIFICACION_MODO = "production";
await import("./ht26-e2e.mjs");
