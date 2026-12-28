#!/usr/bin/env node
// QA SS-32 (HT-15) ronda 2 · re-testing de DEF-62, DEF-63 y DEF-64, y CA-03.
// Solo lectura de la API de GitHub a través de `gh api`. No cambia nada en el repositorio.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const REPO = "Ceneris-team/Sigma", LIMITE = 600, CHECK = "CI aprobado";
const ARREGLO = "2026-12-23T20:54:45Z"; // fusión del PR #202 (commit 462ca6a7)
const salida = process.argv[2] ?? ".";
const api = (ruta) => JSON.parse(execFileSync("gh", ["api", `repos/${REPO}${ruta}`], { encoding: "utf8", maxBuffer: 5e7 }));
const seg = (a, b) => Math.round((new Date(b) - new Date(a)) / 1000);
const L = { regla: [], main: [], dur: [], pr: [] };

// ---------- DEF-62 y DEF-63 · reglas vivas ----------
const rulesets = api("/rulesets");
const rm = api("/rules/branches/main");
const rd = api("/rules/branches/develop");
const regla = (t) => rm.find((x) => x.type === t)?.parameters;
L.regla.push(`Consulta: ${new Date().toISOString()} · ${REPO} · gh api (solo lectura)`, "",
  "GET /rulesets",
  ...rulesets.map((r) => `  ${r.id} «${r.name}» ${r.enforcement} · creada ${r.created_at} · modificada ${r.updated_at}`), "");
for (const r of rulesets) {
  const d = api(`/rulesets/${r.id}`);
  L.regla.push(`GET /rulesets/${r.id}`,
    `  bypass_actors: ${JSON.stringify(d.bypass_actors)}`,
    `  current_user_can_bypass: ${d.current_user_can_bypass}`,
    `  ref_name.include: ${JSON.stringify(d.conditions?.ref_name?.include)}`, "");
  const h = api(`/rulesets/${r.id}/history`);
  L.regla.push(`GET /rulesets/${r.id}/history → ${h.length} versión(es)`,
    ...h.map((v) => `  v${v.version_id} ${v.updated_at}`), "");
}
L.regla.push("GET /rules/branches/main (reglas efectivas)", ...rm.map((r) => `  - ${r.type}`),
  `  revisiones exigidas: ${regla("pull_request")?.required_approving_review_count}`,
  `  invalida aprobaciones antiguas: ${regla("pull_request")?.dismiss_stale_reviews_on_push} · aprobación del último push: ${regla("pull_request")?.require_last_push_approval} · resolver conversaciones: ${regla("pull_request")?.required_review_thread_resolution}`,
  "  checks exigidos:", ...(regla("required_status_checks")?.required_status_checks ?? []).map((c) => `    · ${c.context} (app ${c.integration_id})`), "",
  `GET /rules/branches/develop: ${rd.length} reglas ${rd.length ? "" : "→ develop SIGUE SIN REGLA"}`);

// ---------- CA-03 y DEF-61 · ejecuciones con el ci.yml del arreglo ----------
const runs = api("/actions/workflows/ci.yml/runs?per_page=100").workflow_runs;
const nuevos = runs.filter((r) => r.run_started_at >= ARREGLO);
L.dur.push(`Ejecuciones de ci.yml posteriores al arreglo (${ARREGLO}) · límite ${LIMITE} s · inicio a fin`, "");
const generados = new Set();
for (const r of nuevos) {
  const { jobs } = api(`/actions/runs/${r.id}/jobs`);
  r.jobs = jobs;
  const d = seg(r.run_started_at, r.updated_at);
  L.dur.push(`#${r.run_number} ${r.head_branch} ${r.head_sha.slice(0, 8)} ${r.conclusion} ${d} s ${d < LIMITE ? "<" : ">="} ${LIMITE} s · jobs: ${jobs.map((j) => `${j.name}=${j.conclusion}`).join(" | ")}`);
  if (r.conclusion === "success") jobs.forEach((j) => generados.add(j.name));
  const unico = jobs.find((j) => j.name === CHECK);
  if (unico) {
    const pasos = unico.steps.filter((s) => /lint|Tipos|Pruebas|Compilar|Migrar|Arrancar|Contratos/i.test(s.name));
    L.dur.push(...pasos.map((s) => `      ${s.name} :: ${s.conclusion}`));
  }
}
const t = nuevos.filter((r) => r.jobs.some((j) => j.name === CHECK)).map((r) => seg(r.run_started_at, r.updated_at));
L.dur.push("", t.length ? `«${CHECK}»: ${t.length} ejecuciones · mín ${Math.min(...t)} s · máx ${Math.max(...t)} s · ${t.every((x) => x < LIMITE) ? "todas" : "NO todas"} < ${LIMITE} s` : "Sin ejecuciones del check único");
L.regla.push("", `Checks que generan las ejecuciones en verde posteriores al arreglo: ${[...generados].join(", ") || "ninguna en verde"}`);
for (const c of regla("required_status_checks")?.required_status_checks ?? [])
  L.regla.push(`  ${generados.has(c.context) ? "EXISTE   " : "NO EXISTE"} ${c.context}`);

// ---------- DEF-63 y DEF-64 · cómo se fusiona de verdad ----------
const pm = api("/pulls?state=closed&base=main&per_page=15&sort=created&direction=desc").filter((p) => p.merged_at);
const pd = api("/pulls?state=closed&base=develop&per_page=25&sort=created&direction=desc").filter((p) => p.merged_at);
L.pr.push("PR fusionados: aprobaciones y estado del CI al momento de fusionar", "");
let sinRev = 0, sinVerde = 0, sinRevPost = 0, sinVerdePost = 0;
for (const p of [...pm, ...pd]) {
  const ap = api(`/pulls/${p.number}/reviews`).filter((x) => x.state === "APPROVED").length;
  const rr = runs.filter((r) => r.head_sha === p.head.sha && r.event === "pull_request");
  const verde = rr.some((r) => r.conclusion === "success" && r.updated_at <= p.merged_at);
  const det = rr.length ? rr.map((r) => `#${r.run_number} ${r.conclusion}${r.updated_at > p.merged_at ? " (terminó DESPUÉS de fusionar)" : ""}`).join(", ") : "fuera de las 100 últimas ejecuciones";
  const post = p.merged_at >= ARREGLO;
  if (!ap) { sinRev++; if (post) sinRevPost++; }
  if (rr.length && !verde) { sinVerde++; if (post) sinVerdePost++; }
  L.pr.push(`PR ${p.number} → ${p.base.ref} · ${p.merged_at} · aprobaciones: ${ap} · CI: ${det}${post ? "   [posterior al arreglo]" : ""}`);
}
L.pr.push("", `${pm.length + pd.length} PR fusionados · ${sinRev} sin ninguna aprobación · ${sinVerde} fusionados sin un CI en verde previo`,
  `Posteriores al arreglo: ${sinRevPost} sin aprobación · ${sinVerdePost} sin CI en verde previo`);

// ---------- DEF-63 · push directos a main ----------
const act = api("/activity?ref=refs/heads/main&per_page=30");
L.main.push("GET /activity?ref=refs/heads/main", ...act.map((a) => `  ${a.timestamp} ${a.activity_type} ${a.before.slice(0, 8)}..${a.after.slice(0, 8)} ${a.actor?.login}`), "");
const pushes = act.filter((a) => a.activity_type.includes("push") || a.activity_type === "force_push");
L.main.push(`Actividad de tipo push en main: ${pushes.length} · la más reciente: ${pushes[0]?.timestamp ?? "ninguna"}`,
  `Posteriores al arreglo: ${pushes.filter((a) => a.timestamp >= ARREGLO).length}`);

const nombres = { regla: "EV-GITHUB_regla.log", main: "EV-GITHUB_main.log", dur: "EV-GITHUB_duracion.log", pr: "EV-GITHUB_pr.log" };
for (const k in L) { writeFileSync(join(salida, nombres[k]), L[k].join("\n") + "\n"); console.log(`\n=== ${nombres[k]}\n${L[k].join("\n")}`); }
