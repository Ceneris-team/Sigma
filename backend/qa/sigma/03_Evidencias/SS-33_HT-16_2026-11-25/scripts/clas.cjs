const fs = require('fs');
const L = (d) => {
  const j = JSON.parse(fs.readFileSync(__dirname + '/logs/jest_' + d + '.json', 'utf8'));
  const m = new Map();
  for (const s of j.testResults) {
    for (const a of s.assertionResults) {
      if (a.status !== 'failed') continue;
      const arch = s.name.split('\\').join('/').split('/backend/')[1];
      const msg = (a.failureMessages[0] || '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 6).join(' ').slice(0, 170);
      m.set(arch + ' > ' + a.fullName, msg);
    }
    if (s.status === 'failed' && !s.assertionResults.some((a) => a.status === 'failed')) m.set(s.name.split('\\').join('/').split('/backend/')[1] + ' > (no carga)', (s.message || '').slice(0, 200));
  }
  return m;
};
const A = L('ci'); const g = {};
for (const [k, v] of A) {
  const s = k.split(' > ')[0]; g[s] ??= { n: 0, c: {} }; g[s].n++;
  const c = v.replace(/[0-9a-f-]{36}/g, 'ID').slice(0, 110); g[s].c[c] = (g[s].c[c] || 0) + 1;
}
for (const [s, x] of Object.entries(g)) console.log(x.n, s, '|', Object.entries(x.c).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c, n]) => n + 'x ' + c).join(' ## '));
if (fs.existsSync(__dirname + '/logs/jest_c.json')) {
  const B = L('c');
  console.log('ci', A.size, 'c', B.size, 'comunes', [...A.keys()].filter((k) => B.has(k)).length);
  console.log('solo c:'); for (const [k, v] of B) if (!A.has(k)) console.log('  ', k, '|', v);
  console.log('solo ci:'); for (const [k, v] of A) if (!B.has(k)) console.log('  ', k, '|', v);
}
