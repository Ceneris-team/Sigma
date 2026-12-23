import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const leer = ruta => readFileSync(new URL(ruta, import.meta.url), 'utf8');
test('SS-35: los cinco directorios conservan los hashes de Linux y Windows', () => {
  for (const dir of ['bootstrap', 'dev', 'staging', 'prod', 'modules/ambiente']) {
    const lock = leer(dir + '/.terraform.lock.hcl');
    const aws = lock.split('provider "registry.terraform.io/hashicorp/aws" {')[1]?.split('}')[0];
    const hashes = new Set(aws?.match(/h1:[A-Za-z0-9+/]{43}=/g));
    // Terraform providers lock, hashicorp/aws 5.100.0, paquetes firmados.
    assert.ok(hashes.has('h1:edXOJWE4ORX8Fm+dpVpICzMZJat4AX0VRCAy/xkcOc0='), dir + ': falta linux_amd64');
    assert.ok(hashes.has('h1:H3mU/7URhP0uCRGK8jeQRKxx2XFzEqLiOq/L2Bbiaxs='), dir + ': falta windows_amd64');
    assert.equal(lock, leer('bootstrap/.terraform.lock.hcl'));
  }
});
for (const ambiente of ['dev', 'staging', 'prod']) {
  test('SS-35: estado aislado y bloqueado para ' + ambiente, () => {
    const raiz = leer(ambiente + '/main.tf');
    assert.match(raiz, /backend "s3"/);
    assert.match(raiz, /use_lockfile\s*=\s*true/);
    assert.match(raiz, /encrypt\s*=\s*true/);
    assert.equal(raiz.match(/key\s*=\s*"([^"]+)"/)[1], 'sigma/' + ambiente + '/terraform.tfstate');
    assert.equal(raiz.match(/ambiente\s*=\s*"([^"]+)"/)[1], ambiente);
    assert.match(raiz, /allowed_account_ids\s*=\s*\[var.account_id\]/);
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
