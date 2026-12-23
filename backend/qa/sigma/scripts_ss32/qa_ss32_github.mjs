#!/usr/bin/env node
// QA SS-32 (HT-15) · CA-02, CA-03 y DoD. Solo lectura de la API pública de GitHub, sin credenciales.
// Uso: node qa_ss32_github.mjs <carpeta_salida>
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const REPO = "Ceneris-team/Sigma", LIMITE = 600, DESDE_REGLA = "2026-11-06T16:50:01Z", DESDE_CI = "2026-12-21T22:00:00Z";
const salida = process.argv[2] ?? ".";
async function api(ruta) {
  const r = await fetch(`https://api.github.com/repos/${REPO}${ruta}`, {
    headers: { accept: "application/vnd.github+json", "user-agent": "generic-client" }, signal: AbortSignal.timeout(20000) });
  if (r.status === 403 || r.status === 429) throw new Error(`Límite de la API agotado en ${ruta}`);
  return { s: r.status, j: await r.json().catch(() => null) };
}
const seg = (a, b) => Math.round((new Date(b) - new Date(a)) / 1000);
const [rm, rd, rs, runs, pm, pd, act] = await Promise.all([
  api("/rules/branches/main"), api("/rules/branches/develop"), api("/rulesets"), api("/actions/workflows/ci.yml/runs?per_page=100"),
  api("/pulls?state=closed&base=main&per_page=15&sort=created&direction=desc"),
  api("/pulls?state=closed&base=develop&per_page=20&sort=created&direction=desc"), api("/activity?ref=refs/heads/main&per_page=30")]);
const L = { regla: [], main: [], dur: [], pr: [] };
const regla = (t) => rm.j.find((x) => x.type === t)?.parameters;
L.regla.push(`Consulta: ${new Date().toISOString()} · ${REPO} · sin credenciales`, "",
  "GET /rulesets", ...rs.j.map((r) => `  ${r.id} «${r.name}» ${r.enforcement} · creada ${r.created_at} · modificada ${r.updated_at}`), "",
  "GET /rules/branches/main (reglas efectivas)", ...rm.j.map((r) => `  - ${r.type}`),
  `  revisiones exigidas: ${regla("pull_request")?.required_approving_review_count}`,
  `  invalida aprobaciones antiguas: ${regla("pull_request")?.dismiss_stale_reviews_on_push} · aprobación del último push: ${regla("pull_request")?.require_last_push_approval} · resolver conversaciones: ${regla("pull_request")?.required_review_thread_resolution}`,
  "  checks exigidos:", ...(regla("required_status_checks")?.required_status_checks ?? []).map((c) => `    · ${c.context}`), "",
  `GET /rules/branches/develop: ${rd.j.length} reglas`);
const nuevos = runs.j.workflow_runs.filter((r) => r.run_started_at >= DESDE_CI);
const jobs = await Promise.all(nuevos.map((r) => api(`/actions/runs/${r.id}/jobs`)));
L.dur.push("Ejecuciones de CI desde el 21/12 · límite < 600 s · inicio a fin", "");
nuevos.forEach((r, i) => { r.nombres = jobs[i].j.jobs.map((x) => x.name);
  L.dur.push(`#${r.run_number} ${r.head_branch} ${r.head_sha.slice(0, 8)} ${r.conclusion} ${seg(r.run_started_at, r.updated_at)} s · jobs: ${r.nombres.join(" | ")}`); });
const unJob = nuevos.filter((r) => r.nombres.length === 1 && r.nombres[0] === "CI aprobado"), verdes = unJob.filter((r) => r.conclusion === "success");
const t = verdes.map((r) => seg(r.run_started_at, r.updated_at));
L.dur.push("", `CI actual (un job): ${unJob.length} ejecuciones, ${verdes.length} en verde · mín ${Math.min(...t)} s · máx ${Math.max(...t)} s · ${t.every((x) => x < LIMITE) ? "todas" : "NO todas"} < ${LIMITE} s`);
const generados = new Set(verdes.flatMap((r) => r.nombres));
L.regla.push("", "Checks que genera el CI actual: " + [...generados].join(", "));
for (const c of regla("required_status_checks")?.required_status_checks ?? [])
  L.regla.push(`  ${generados.has(c.context) ? "EXISTE   " : "NO EXISTE"} ${c.context}`);
const prs = [...pm.j.filter((p) => p.merged_at > DESDE_REGLA), ...pd.j.filter((p) => p.merged_at)];
const rev = await Promise.all(prs.map((p) => api(`/pulls/${p.number}/reviews`)));
L.pr.push("PR fusionados: revisiones aprobadas y estado del CI al fusionar", "");
let sinRev = 0, sinVerde = 0;
prs.forEach((p, i) => {
  const ap = rev[i].j.filter((x) => x.state === "APPROVED").length, rr = runs.j.workflow_runs.filter((r) => r.head_sha === p.head.sha && r.event === "pull_request");
  const verde = rr.some((r) => r.conclusion === "success" && r.updated_at <= p.merged_at), antes = rr.length ? rr.map((r) => `#${r.run_number} ${r.conclusion}${r.updated_at > p.merged_at ? " (terminó después de fusionar)" : ""}`).join(", ") : "fuera de las 100 últimas ejecuciones";
  if (!ap) sinRev++; if (rr.length && !verde) sinVerde++;
  L.pr.push(`PR ${p.number} → ${p.base.ref} · ${p.merged_at.slice(0, 10)} · aprobaciones: ${ap} · CI: ${antes}`); });
L.pr.push("", `${prs.length} PR fusionados · ${sinRev} sin ninguna aprobación · ${sinVerde} fusionados sin un CI en verde previo`);
L.main.push(`GET /activity?ref=refs/heads/main → ${act.s}`);
if (act.s === 200) for (const a of act.j) L.main.push(`  ${a.timestamp} ${a.activity_type} ${a.before.slice(0, 8)}..${a.after.slice(0, 8)} ${a.actor?.login}`);
L.main.push("", `PR a main fusionados desde la regla: ${pm.j.filter((p) => p.merged_at > DESDE_REGLA).map((p) => p.number).join(", ")}`);
const nombres = { regla: "EV-GITHUB_regla.log", main: "EV-GITHUB_main.log", dur: "EV-GITHUB_duracion.log", pr: "EV-GITHUB_pr.log" };
for (const k in L) { writeFileSync(join(salida, nombres[k]), L[k].join("\n") + "\n"); console.log(`\n=== ${nombres[k]}\n${L[k].join("\n")}`); }
