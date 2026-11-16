import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const DOCS = 'C:/Proyectos/Sigma/docs/arquitectura';
const out = [];
for (const f of readdirSync(DOCS).filter((x) => x.endsWith('.md'))) {
  const t = readFileSync(`${DOCS}/${f}`, 'utf8').replace(/\r/g, '');
  let n = 0;
  for (const m of t.matchAll(/```mermaid\n([\s\S]*?)```/g)) {
    n++;
    const c = m[1]; const l = c.split('\n').filter((x) => x.trim());
    const tipo = l[0].trim().split(/\s+/)[0];
    const sub = l.filter((x) => /^\s*subgraph\b/.test(x)).length, fin = l.filter((x) => /^\s*end\s*$/.test(x)).length;
    const alt = l.filter((x) => /^\s*alt\b/.test(x)).length;
    const parens = (c.match(/\(/g) || []).length - (c.match(/\)/g) || []).length;
    const corch = (c.match(/\[/g) || []).length - (c.match(/\]/g) || []).length;
    const comillas = (c.match(/"/g) || []).length % 2;
    const tiposOk = ['flowchart', 'sequenceDiagram', 'erDiagram', 'graph'].includes(tipo);
    const endsEsperados = sub + alt;
    const ok = tiposOk && endsEsperados === fin && parens === 0 && corch === 0 && comillas === 0;
    out.push({ doc: f, n, tipo, lineas: l.length, subgraph: sub, alt, end: fin, parentesis_desbalance: parens, corchetes_desbalance: corch, comillas_impares: comillas, ok });
  }
}
writeFileSync('EV-HT14-04_diagramas_estatico.json', JSON.stringify(out, null, 1));
for (const r of out) console.log(`${r.ok ? 'OK   ' : 'REVISAR'} ${r.doc} #${r.n} ${r.tipo} (${r.lineas} líneas, subgraph ${r.subgraph}, alt ${r.alt}, end ${r.end})`);
