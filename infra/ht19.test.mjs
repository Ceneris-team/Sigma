import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = ruta => readFileSync(new URL(ruta, import.meta.url), 'utf8');
for (const ambiente of ['dev', 'staging', 'prod']) {
  test('SS-35: estado aislado y bloqueado para ' + ambiente, () => {
    const raiz = leer(ambiente + '/main.tf');
    assert.match(raiz, /backend "s3"/);
    assert.match(raiz, /use_lockfile\s*=\s*true/);
    assert.match(raiz, /encrypt\s*=\s*true/);
    assert.equal(raiz.match(/key\s*=\s*"([^"]+)"/)[1], 'sigma/' + ambiente + '/terraform.tfstate');
    assert.equal(raiz.match(/ambiente\s*=\s*"([^"]+)"/)[1], ambiente);
    assert.match(raiz, /allowed_account_ids\s*=\s*\[var.account_id\]/);
    assert.equal(leer(ambiente + '/.terraform.lock.hcl'), leer('bootstrap/.terraform.lock.hcl'));
  });
}
test('SS-35: estado y archivos privados con versiones', () => {
  for (const raiz of ['bootstrap', 'modules/ambiente']) {
    assert.match(leer(raiz + '/main.tf'), /source\s*=\s*"\.\.\/([^"]*\/)?bucket"/);
  }
  const bucket = leer('modules/bucket/main.tf');
  for (const control of ['block_public_acls','block_public_policy','ignore_public_acls','restrict_public_buckets','prevent_destroy']) {
    assert.match(bucket, new RegExp(control + '\\s*=\\s*true'));
  }
  assert.match(bucket, /status\s*=\s*"Enabled"/);
  assert.match(bucket, /sse_algorithm\s*=\s*"AES256"/);
});
